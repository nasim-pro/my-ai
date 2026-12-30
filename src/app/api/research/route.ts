import { NextRequest } from "next/server";
import { getClient, getModelMetadata } from "@/lib/ollama";
import { runResearch } from "@/lib/research/engine";
import type { ResearchEvent, ResearchRequest, ResearchRequestSettings } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const clamp = (n: unknown, min: number, max: number, fallback: number) => {
  const v = typeof n === "number" && Number.isFinite(n) ? n : fallback;
  return Math.min(max, Math.max(min, Math.round(v)));
};

export async function POST(req: NextRequest) {
  let body: Partial<Omit<ResearchRequest, "settings">> & {
    settings?: Partial<ResearchRequestSettings>;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const topic = typeof body.topic === "string" ? body.topic.trim() : "";
  const model = typeof body.model === "string" ? body.model : "";
  if (!topic || !model) {
    return Response.json({ error: "topic and model are required" }, { status: 400 });
  }

  const s = body.settings ?? {};
  const settings: ResearchRequestSettings = {
    think: !!s.think,
    searchProvider: s.searchProvider ?? "duckduckgo",
    searchMode: s.searchMode ?? "auto",
    maxResults: clamp(s.maxResults, 1, 10, 5),
    readPages: s.readPages !== false,
    systemPrompt: typeof s.systemPrompt === "string" ? s.systemPrompt : "",
    temperature:
      typeof s.temperature === "number" && Number.isFinite(s.temperature)
        ? Math.min(1.5, Math.max(0, s.temperature))
        : 0.7,
    numCtx: clamp(s.numCtx, 1024, 131072, 8192),
    keepAlive: typeof s.keepAlive === "string" ? s.keepAlive : "5m",
    researchDepth:
      s.researchDepth === "quick" || s.researchDepth === "deep" ? s.researchDepth : "standard",
    researchSources: clamp(s.researchSources, 2, 8, 4),
    researchFollowups: s.researchFollowups !== false,
  };

  const docs = (Array.isArray(body.docs) ? body.docs : [])
    .filter((d) => d && typeof d.name === "string" && typeof d.text === "string" && !!d.text.trim())
    .slice(0, 8)
    .map((d) => ({ name: d.name, text: d.text }));

  const history = (Array.isArray(body.history) ? body.history : [])
    .filter(
      (m) =>
        m &&
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        !!m.content.trim()
    )
    .slice(-8)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));

  const encoder = new TextEncoder();
  const client = getClient(body.host);

  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: ResearchEvent) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          /* client went away */
        }
      };

      let active: { abort(): void } | null = null;
      const onAbort = () => {
        try {
          active?.abort();
        } catch {
          /* ignore */
        }
      };
      req.signal.addEventListener("abort", onAbort);

      try {
        const metadata = await getModelMetadata(client, model);
        await runResearch({
          body: {
            topic,
            model,
            host: body.host,
            settings,
            docs: docs.length ? docs : undefined,
            history: history.length ? history : undefined,
          },
          client,
          canThink: metadata.capabilities.includes("thinking"),
          renderer: metadata.renderer,
          signal: req.signal,
          send,
          setActive: (a) => {
            active = a;
          },
        });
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
