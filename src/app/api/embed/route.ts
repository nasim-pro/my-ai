import { NextRequest, NextResponse } from "next/server";
import { getClient } from "@/lib/ollama";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Embed a batch of chunks with an installed Ollama embedding model. */
export async function POST(req: NextRequest) {
  let body: { host?: string; model?: string; input?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const model = typeof body.model === "string" ? body.model.trim() : "";
  const input = Array.isArray(body.input)
    ? body.input.filter((s): s is string => typeof s === "string" && !!s.trim()).slice(0, 64)
    : [];

  if (!model) return NextResponse.json({ error: "model is required" }, { status: 400 });
  if (!input.length) return NextResponse.json({ error: "input is required" }, { status: 400 });

  try {
    const res = await getClient(body.host).embed({ model, input });
    if (!res.embeddings?.length) {
      return NextResponse.json(
        { error: `${model} didn't return embeddings. Is it an embedding model?` },
        { status: 502 }
      );
    }
    return NextResponse.json({ embeddings: res.embeddings });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      { error: `Embedding with ${model} failed: ${message}. Pull an embedding model with "ollama pull nomic-embed-text".` },
      { status: 502 }
    );
  }
}
