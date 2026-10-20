import { NextRequest, NextResponse } from "next/server";
import { getClient, getCapabilities, normalizeHost } from "@/lib/ollama";
import type { ModelInfo } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const host = req.nextUrl.searchParams.get("host") || undefined;
  try {
    const client = getClient(host);
    const { models } = await client.list();
    const infos: ModelInfo[] = await Promise.all(
      models.map(async (m) => ({
        name: m.name,
        size: m.size,
        parameterSize: m.details?.parameter_size,
        family: m.details?.family,
        capabilities: await getCapabilities(client, m.name),
      }))
    );
    // Chat models and embedding models are useful for different things:
    // the picker shows the first, document attachments use the second.
    const chatModels = infos.filter(
      (m) => !(m.capabilities.includes("embedding") && !m.capabilities.includes("completion"))
    );
    const embeddingModels = infos.filter((m) => m.capabilities.includes("embedding"));
    return NextResponse.json({ models: chatModels, embeddingModels, host: normalizeHost(host) });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      { error: `Can't reach Ollama at ${normalizeHost(host)}. Is it running? (${message})`, models: [] },
      { status: 502 }
    );
  }
}
