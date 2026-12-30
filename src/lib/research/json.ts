/**
 * Lenient JSON / list parsing for small local models. Models sometimes wrap
 * JSON in code fences, add commentary, or return bullet lists instead of JSON.
 * Every helper here degrades gracefully instead of throwing.
 */

export function extractJson(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/i, "")
    .trim();
  if (!cleaned) return null;
  try {
    return JSON.parse(cleaned);
  } catch {
    /* try to find an embedded object/array */
  }
  const start = cleaned.search(/[[{]/);
  if (start < 0) return null;
  const open = cleaned[start];
  const close = open === "{" ? "}" : "]";
  const end = cleaned.lastIndexOf(close);
  if (end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

const cleanText = (s: string) =>
  s
    .replace(/^[\s\-–—*•\d.)]+/, "")
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

const looksLikeIntro = (s: string) =>
  /^(here (are|is)|sure|certainly|json|questions?|sub-?questions?|output)\b/i.test(s) || s.endsWith(":");

/** Parse a list of research questions from model output. */
export function parseQuestionList(raw: string, max: number): string[] {
  const data = extractJson(raw);
  let texts: string[] = [];

  if (data !== null) {
    const arr = Array.isArray(data)
      ? data
      : data && typeof data === "object"
        ? ((data as Record<string, unknown>).questions ??
          (data as Record<string, unknown>).subquestions ??
          (data as Record<string, unknown>).sub_questions ??
          (data as Record<string, unknown>).queries ??
          (data as Record<string, unknown>).items)
        : null;
    if (Array.isArray(arr)) {
      for (const item of arr) {
        if (typeof item === "string") texts.push(item);
        else if (item && typeof item === "object") {
          const o = item as Record<string, unknown>;
          const q = o.question ?? o.text ?? o.query ?? o.title ?? o.q;
          if (typeof q === "string") texts.push(q);
        }
      }
    } else if (typeof data === "string") {
      texts = [data];
    }
  }

  if (!texts.length) {
    texts = raw
      .split(/\r?\n/)
      .map(cleanText)
      .filter((l) => l.length >= 8 && l.length <= 220 && !looksLikeIntro(l) && !/^[[\]{}]/.test(l));
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of texts) {
    const q = cleanText(t).slice(0, 200);
    const key = q.toLowerCase().replace(/[^a-z0-9\p{L}]+/gu, " ").trim();
    if (q.length < 8 || !key || seen.has(key)) continue;
    seen.add(key);
    out.push(q);
    if (out.length >= max) break;
  }
  return out;
}

export interface ParsedNote {
  text: string;
  quote?: string;
}

const NEGATIVE = /\b(no (relevant|useful|specific)|not relevant|nothing useful|no information|no data|insufficient)\b|^\s*none\s*\.?\s*$/i;

/**
 * Parse extracted notes. `structured` is true when the model gave us a valid
 * answer (even an empty one), so callers know whether to apply a fallback.
 */
export function parseNotes(raw: string): { notes: ParsedNote[]; structured: boolean } {
  const trimmed = raw.trim();
  const data = extractJson(trimmed);

  if (data !== null) {
    if (Array.isArray(data)) {
      return { notes: collectNotes(data), structured: true };
    }
    if (typeof data === "string") {
      const t = cleanText(data);
      if (!t || NEGATIVE.test(t)) return { notes: [], structured: true };
      return { notes: [{ text: t.slice(0, 400) }], structured: true };
    }
    if (data && typeof data === "object") {
      const o = data as Record<string, unknown>;
      const arr = o.notes ?? o.findings ?? o.items ?? o.facts;
      if (Array.isArray(arr)) return { notes: collectNotes(arr), structured: true };
      const single = o.text ?? o.note ?? o.finding ?? o.claim;
      if (typeof single === "string") {
        const t = cleanText(single);
        if (!t || NEGATIVE.test(t)) return { notes: [], structured: true };
        const q = o.quote ?? o.evidence ?? o.excerpt;
        return {
          notes: [{ text: t.slice(0, 400), ...(typeof q === "string" && q.trim() ? { quote: q.trim().slice(0, 400) } : {}) }],
          structured: true,
        };
      }
    }
    return { notes: [], structured: false };
  }

  if (trimmed && NEGATIVE.test(trimmed)) return { notes: [], structured: true };

  const lines = trimmed
    .split(/\r?\n/)
    .map(cleanText)
    .filter((l) => l.length >= 20 && l.length <= 600 && !looksLikeIntro(l));
  if (lines.length) {
    return { notes: lines.slice(0, 4).map((t) => ({ text: t.slice(0, 400) })), structured: true };
  }
  return { notes: [], structured: false };
}

function collectNotes(items: unknown[]): ParsedNote[] {
  const out: ParsedNote[] = [];
  for (const item of items) {
    if (typeof item === "string") {
      const t = cleanText(item);
      if (t && !NEGATIVE.test(t)) out.push({ text: t.slice(0, 400) });
    } else if (item && typeof item === "object") {
      const o = item as Record<string, unknown>;
      const t = o.text ?? o.note ?? o.finding ?? o.claim ?? o.summary;
      if (typeof t !== "string") continue;
      const text = cleanText(t);
      if (!text || NEGATIVE.test(text)) continue;
      const q = o.quote ?? o.evidence ?? o.excerpt;
      out.push({
        text: text.slice(0, 400),
        ...(typeof q === "string" && q.trim() ? { quote: q.trim().slice(0, 400) } : {}),
      });
    }
    if (out.length >= 5) break;
  }
  return out;
}

/** Best-effort note when the model returned nothing parseable at all. */
export function fallbackNotesFromExcerpt(excerpt: string): ParsedNote[] {
  const cleaned = excerpt.replace(/\s+/g, " ").trim();
  if (cleaned.length < 80) return [];
  const sentences = cleaned.match(/[^.!?。！？]+[.!?。！？]?/g) ?? [cleaned];
  let text = "";
  for (const s of sentences) {
    const piece = s.trim();
    if (!piece || piece.length < 20) continue;
    if (text.length + piece.length > 340) break;
    text += (text ? " " : "") + piece;
    if (text.length >= 120) break;
  }
  text = text.trim();
  if (text.length < 40) return [];
  return [{ text: text.slice(0, 360), quote: cleaned.slice(0, 260) }];
}
