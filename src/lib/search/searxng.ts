import type { SearchFn } from "./types";

interface SearxResult { title?: string; url?: string; content?: string }

export const searxng: SearchFn = async (query, { maxResults, signal }) => {
  const base = process.env.SEARXNG_URL?.replace(/\/+$/, "");
  if (!base) throw new Error("SEARXNG_URL is not set");
  const url = `${base}/search?q=${encodeURIComponent(query)}&format=json`;
  const res = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`SearXNG returned HTTP ${res.status} (is the json format enabled?)`);
  const data = (await res.json()) as { results?: SearxResult[] };
  return (data.results ?? [])
    .filter((r) => r.url)
    .slice(0, maxResults)
    .map((r) => ({ title: r.title ?? r.url!, url: r.url!, snippet: r.content ?? "" }));
};
