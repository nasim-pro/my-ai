const BATCH = 16;

/** Explicit setting wins; otherwise use the first installed embedding model. */
export function resolveEmbeddingModel(setting: string, available: string[]): string | undefined {
  if (setting.trim()) return setting.trim();
  return available[0];
}

export async function embedTexts(
  input: string[],
  opts: { model: string; host?: string; onProgress?: (done: number, total: number) => void }
): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < input.length; i += BATCH) {
    const res = await fetch("/api/embed", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: opts.model,
        host: opts.host || undefined,
        input: input.slice(i, i + BATCH),
      }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(data?.error || `Embedding failed (${res.status})`);
    }
    const data = (await res.json()) as { embeddings?: number[][] };
    if (!data.embeddings || data.embeddings.length !== Math.min(BATCH, input.length - i)) {
      throw new Error("The embedding model returned an unexpected response");
    }
    out.push(...data.embeddings);
    opts.onProgress?.(out.length, input.length);
  }
  return out;
}

/** Add vectors to an existing attachment, used after importing a backup. */
export async function reindexChunks(
  chunks: { text: string }[],
  opts: { model: string; host?: string }
): Promise<number[][]> {
  return embedTexts(chunks.map((c) => c.text), opts);
}
