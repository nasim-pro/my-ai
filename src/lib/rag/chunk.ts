/** Rough character budget per chunk. ~4 chars/token, so this is ~300 tokens. */
const CHUNK_SIZE = 1200;
const OVERLAP = 200;

export function cleanText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u0000/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Split on paragraph boundaries where possible, with a small overlap so an
 * answer split across two chunks can still be retrieved.
 */
export function chunkText(input: string, size = CHUNK_SIZE, overlap = OVERLAP): string[] {
  const text = cleanText(input);
  if (!text) return [];
  if (text.length <= size) return [text];

  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + size, text.length);
    if (end < text.length) {
      const para = text.lastIndexOf("\n\n", end);
      const line = text.lastIndexOf("\n", end);
      const cut = para > start + size * 0.55 ? para : line > start + size * 0.7 ? line : -1;
      if (cut > start) end = cut;
    }
    const piece = text.slice(start, end).trim();
    if (piece) chunks.push(piece);
    if (end >= text.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

/** Words used for the keyword fallback when no embedding model is installed. */
export function searchTerms(query: string): string[] {
  const words = query.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return [...new Set(words)].slice(0, 40);
}

export function lexicalScore(text: string, terms: string[]): number {
  if (!terms.length) return 0;
  const hay = text.toLowerCase();
  let hits = 0;
  for (const term of terms) {
    const count = hay.split(term).length - 1;
    if (count) hits += Math.min(count, 4);
  }
  return hits / Math.sqrt(hay.length / 200 + 1);
}

export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length || !a.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}
