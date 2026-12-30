import { NextRequest } from "next/server";
import { getClient, getModelMetadata, parseKeepAlive, withThinkOffPrefill } from "@/lib/ollama";
import { webSearch } from "@/lib/search";
import { decideSearch } from "@/lib/search/decide";
import type { SearchResult } from "@/lib/search/types";
import { buildSystemPrompt } from "@/lib/prompts";
import type { ChatRequest, StreamEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  let body: ChatRequest;
  try {
    body = (await req.json()) as ChatRequest;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { model, host, settings } = body;
  const messages = (body.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({
      role: m.role,
      content: m.content,
      ...(Array.isArray(m.images) && m.images.length
        ? { images: m.images.filter((i): i is string => typeof i === "string") }
        : {}),
    }));
  const docs = (Array.isArray(body.docs) ? body.docs : [])
    .filter((d) => d && typeof d.name === "string" && typeof d.text === "string" && !!d.text.trim())
    .slice(0, 8);
  if (!model || !messages.length) {
    return Response.json({ error: "model and messages are required" }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const client = getClient(host);

  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: StreamEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          /* client went away */
        }
      };

      let active: { abort(): void } | null = null;
      const onAbort = () => active?.abort();
      req.signal.addEventListener("abort", onAbort);

      try {
        const metadata = await getModelMetadata(client, model);
        const caps = metadata.capabilities;
        const canThink = caps.includes("thinking");
        const think = canThink && !!settings.think;
        const now = new Date().toLocaleString("en-US", { dateStyle: "full", timeStyle: "short" });

        const hasImages = messages.some((m) => m.images?.length);
        if (hasImages && !caps.includes("vision")) {
          send({
            type: "error",
            message: `${model} can't read images. Remove the image, or switch to a vision model such as llava, gemma3 or qwen2.5vl.`,
          });
          return;
        }

        // ---- 1. Decide whether to search, and search ----
        let searchCtx: { query: string; results: SearchResult[] } | null = null;
        if (settings.searchMode !== "off") {
          const decision = await decideSearch(client, model, {
            messages,
            now,
            canThink,
            renderer: metadata.renderer,
            force: settings.searchMode === "always",
          });

          if (decision.search && decision.query) {
            send({ type: "status", text: `Searching the web for “${decision.query}”…` });
            try {
              const results = await webSearch(decision.query, {
                provider: settings.searchProvider,
                maxResults: Math.min(Math.max(settings.maxResults || 5, 1), 10),
                readPages: settings.readPages,
                signal: req.signal,
              });
              if (results.length) {
                searchCtx = { query: decision.query, results };
                send({
                  type: "search",
                  query: decision.query,
                  sources: results.map(({ title, url, snippet }) => ({ title, url, snippet })),
                });
              } else {
                send({ type: "search", query: decision.query, sources: [], error: "No results found" });
              }
            } catch (e) {
              if (req.signal.aborted) throw e;
              send({
                type: "search",
                query: decision.query,
                sources: [],
                error: e instanceof Error ? e.message : String(e),
              });
            }
          }
        }

        // ---- 2. Answer ----
        const system = buildSystemPrompt({
          base: settings.systemPrompt,
          now,
          search: searchCtx,
          docs,
        });
        const options: Record<string, number> = {};
        if (typeof settings.temperature === "number") options.temperature = settings.temperature;
        if (settings.numCtx > 0) options.num_ctx = settings.numCtx;

        const chatMessages = withThinkOffPrefill(
          [{ role: "system" as const, content: system }, ...messages],
          { canThink, think, renderer: metadata.renderer }
        );
        const s = await client.chat({
          model,
          stream: true,
          messages: chatMessages,
          // Only send `think` to models that support it, otherwise Ollama rejects the request.
          ...(canThink ? { think } : {}),
          keep_alive: parseKeepAlive(settings.keepAlive),
          options,
        });
        active = s;

        let last: { eval_count?: number; eval_duration?: number } | undefined;
        for await (const part of s) {
          // Never surface reasoning when thinking is off, even if a model ignores the flag.
          if (think && part.message?.thinking) send({ type: "thinking", text: part.message.thinking });
          if (part.message?.content) send({ type: "content", text: part.message.content });
          last = part;
        }

        const tokens = last?.eval_count;
        const tokensPerSec =
          tokens && last?.eval_duration ? tokens / (last.eval_duration / 1e9) : undefined;
        send({ type: "done", stats: { tokens, tokensPerSec } });
      } catch (e) {
        if (!req.signal.aborted) {
          send({ type: "error", message: e instanceof Error ? e.message : String(e) });
        }
      } finally {
        req.signal.removeEventListener("abort", onAbort);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
    cancel() {
      /* client disconnected; req.signal handles cleanup */
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
