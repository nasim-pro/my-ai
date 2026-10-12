import type { SearchFn } from "./types";

interface BraveResult { title?: string; url?: string; description?: string }

export const brave: SearchFn = async (query, { maxResults, signal }) => {
  const key = process.env.BRAVE_API_KEY;
  if (!key) throw new Error("BRAVE_API_KEY is not set");
  const res = await fetch(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${maxResults}`,
    { signal, headers: { Accept: "application/json", "X-Subscription-Token": key } }
  );
  if (!res.ok) throw new Error(`Brave Search returned HTTP ${res.status}`);
  const data = (await res.json()) as { web?: { results?: BraveResult[] } };
  return (data.web?.results ?? [])
    .filter((r) => r.url)
    .slice(0, maxResults)
    .map((r) => ({
      title: r.title ?? r.url!,
      url: r.url!,
      snippet: (r.description ?? "").replace(/<[^>]+>/g, ""),
    }));
};
