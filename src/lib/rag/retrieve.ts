import { getAttachmentsByChat, type StoredAttachment } from "@/lib/db";
import type { DocChunk } from "@/lib/types";
import { cosine, lexicalScore, searchTerms } from "./chunk";
import { embedTexts } from "./embed";

export interface DocExcerpt {
  name: string;
  text: string;
}

const TOP_K = 6;
const MAX_CONTEXT_CHARS = 8000;
const MAX_PER_DOC = 4000;

interface Scored {
  att: StoredAttachment;
  chunk: DocChunk;
  index: number;
  score: number;
}

export async function hasChatDocs(chatId: string): Promise<boolean> {
  try {
    const atts = await getAttachmentsByChat(chatId);
    return atts.some((a) => a.kind === "document" && a.enabled !== false && !!a.chunks?.length);
  } catch {
    return false;
  }
}

/**
 * Pick the most relevant chunks from the files attached to this chat.
 * Uses embeddings when an embedding model is configured, and falls back to
 * keyword scoring (so documents still work on a plain Ollama install).
 */
export async function retrieveDocs(
  chatId: string,
  query: string,
  opts: { embeddingModel?: string; host?: string; topK?: number } = {}
): Promise<DocExcerpt[]> {
  if (!query.trim()) return [];

  let docs: StoredAttachment[] = [];
  try {
    docs = (await getAttachmentsByChat(chatId)).filter(
      (a) => a.kind === "document" && a.enabled !== false && !!a.chunks?.length
    );
  } catch {
    return [];
  }
  if (!docs.length) return [];

  const terms = searchTerms(query);
  const model = opts.embeddingModel?.trim();
  const canEmbed = !!model && docs.some((d) => d.embedModel === model && d.chunks!.some((c) => c.embedding?.length));

  let queryVector: number[] | undefined;
  if (canEmbed && model) {
    try {
      [queryVector] = await embedTexts([query], { model, host: opts.host });
    } catch {
      // Ollama hiccup or wrong model: keyword search still works.
      queryVector = undefined;
    }
  }

  const scored: Scored[] = [];
  for (const att of docs) {
    const chunks = att.chunks ?? [];
    chunks.forEach((chunk, index) => {
      const keyword = lexicalScore(chunk.text, terms);
      let score = keyword * 0.15;
      if (queryVector && att.embedModel === model && chunk.embedding?.length) {
        score += Math.max(0, cosine(queryVector, chunk.embedding));
      }
      // Small handouts are cheap and almost always relevant.
      if (chunks.length <= 2) score += 0.1;
      scored.push({ att, chunk, index, score });
    });
  }

  const top = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, opts.topK ?? TOP_K);

  const grouped = new Map<string, { att: StoredAttachment; picks: Scored[] }>();
  for (const pick of top) {
    const entry = grouped.get(pick.att.id) ?? { att: pick.att, picks: [] };
    entry.picks.push(pick);
    grouped.set(pick.att.id, entry);
  }

  const out: DocExcerpt[] = [];
  let budget = MAX_CONTEXT_CHARS;
  for (const { att, picks } of grouped.values()) {
    if (budget <= 0) break;
    const text = picks
      .sort((a, b) => a.index - b.index)
      .map((p) => p.chunk.text)
      .join("\n\n[…]\n\n")
      .slice(0, Math.min(MAX_PER_DOC, budget));
    if (!text.trim()) continue;
    out.push({ name: att.name, text });
    budget -= text.length;
  }
  return out;
}
