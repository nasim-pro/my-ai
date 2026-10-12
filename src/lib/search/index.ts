import type { SearchProviderId } from "../types";
import type { SearchFn, SearchResult } from "./types";
import { duckduckgo } from "./duckduckgo";
import { searxng } from "./searxng";
import { brave } from "./brave";
import { tavily } from "./tavily";
import { readPage } from "./readPage";

interface ProviderDef {
  id: SearchProviderId;
  name: string;
  search: SearchFn;
  configured: () => boolean;
  hint: string;
}

/**
 * To add a provider: create a file exporting a SearchFn, add its id to
 * SearchProviderId in lib/types.ts, and register it here. It shows up in Settings automatically.
 */
export const PROVIDERS: Record<SearchProviderId, ProviderDef> = {
  duckduckgo: { id: "duckduckgo", name: "DuckDuckGo", search: duckduckgo, configured: () => true, hint: "No setup needed" },
  searxng: { id: "searxng", name: "SearXNG", search: searxng, configured: () => !!process.env.SEARXNG_URL, hint: "Set SEARXNG_URL in .env.local" },
  brave: { id: "brave", name: "Brave Search", search: brave, configured: () => !!process.env.BRAVE_API_KEY, hint: "Set BRAVE_API_KEY in .env.local" },
  tavily: { id: "tavily", name: "Tavily", search: tavily, configured: () => !!process.env.TAVILY_API_KEY, hint: "Set TAVILY_API_KEY in .env.local" },
};

export async function webSearch(
  query: string,
  opts: { provider: SearchProviderId; maxResults: number; readPages: boolean; signal?: AbortSignal }
): Promise<SearchResult[]> {
  let def = PROVIDERS[opts.provider] ?? PROVIDERS.duckduckgo;
  if (!def.configured()) def = PROVIDERS.duckduckgo;

  const raw = await def.search(query, { maxResults: opts.maxResults, signal: opts.signal });

  // de-duplicate by host + path
  const seen = new Set<string>();
  const results = raw.filter((r) => {
    try {
      const u = new URL(r.url);
      const key = u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/$/, "");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    } catch {
      return false;
    }
  });

  if (opts.readPages) {
    const targets = results.filter((r) => !r.content).slice(0, 3);
    await Promise.all(
      targets.map(async (r) => {
        const text = await readPage(r.url, { signal: opts.signal });
        if (text) r.content = text;
      })
    );
  }
  return results;
}
