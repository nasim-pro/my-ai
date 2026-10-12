import type { SearchFn } from "./types";

interface TavilyResult { title?: string; url?: string; content?: string }

export const tavily: SearchFn = async (query, { maxResults, signal }) => {
  const key = process.env.TAVILY_API_KEY;
  if (!key) throw new Error("TAVILY_API_KEY is not set");
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ query, max_results: maxResults, search_depth: "basic" }),
  });
  if (!res.ok) throw new Error(`Tavily returned HTTP ${res.status}`);
  const data = (await res.json()) as { results?: TavilyResult[] };
  return (data.results ?? [])
    .filter((r) => r.url)
    .slice(0, maxResults)
    .map((r) => ({
      title: r.title ?? r.url!,
      url: r.url!,
      snippet: (r.content ?? "").slice(0, 300),
      content: r.content, // Tavily already returns rich extracts, no need to fetch the page
    }));
};
