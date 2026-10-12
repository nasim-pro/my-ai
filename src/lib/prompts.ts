import type { SearchResult } from "./search/types";

export const DEFAULT_SYSTEM_PROMPT =
  "You are a fast, direct, reliable AI assistant. Give concise, accurate answers and keep explanations simple. " +
  "Prefer correctness over creativity: if you are unsure, say so or ask a clarifying question instead of guessing. " +
  "For coding questions, explain the approach in short steps first, then give the code.";

export function buildSystemPrompt(opts: {
  base?: string;
  now: string;
  search?: { query: string; results: SearchResult[] } | null;
}): string {
  const parts = [
    (opts.base?.trim() || DEFAULT_SYSTEM_PROMPT),
    `Current date and time: ${opts.now}.`,
  ];

  if (opts.search && opts.search.results.length) {
    const blocks = opts.search.results.map((r, i) => {
      const body = (r.content || r.snippet || "").slice(0, 1800);
      return `[${i + 1}] ${r.title}\nURL: ${r.url}\n${body}`;
    });
    parts.push(
      [
        `## Live web search results`,
        `Retrieved just now for the query "${opts.search.query}".`,
        `Use them to answer the user's latest message. Prefer them over your memory when they disagree.`,
        `Cite sources inline as [1], [2] matching the numbers below. If the results don't contain the answer, say so plainly. Never invent URLs.`,
        ``,
        blocks.join("\n\n"),
      ].join("\n")
    );
  }
  return parts.join("\n\n");
}
