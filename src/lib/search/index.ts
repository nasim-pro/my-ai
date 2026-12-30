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
  opts: {
    provider: SearchProviderId;
    maxResults: number;
    /** `true` reads the top 3 pages; a number reads that many; `false` skips reading */
    readPages: boolean | number;
    /** Characters of page text kept (default 2000) */
    readChars?: number;
    /** Timeout for each page fetch (default 5000ms) */
    readTimeoutMs?: number;
    signal?: AbortSignal;
  }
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

  const readCount =
    typeof opts.readPages === "number" ? opts.readPages : opts.readPages ? 3 : 0;
  if (readCount > 0) {
    const targets = results.filter((r) => !r.content).slice(0, Math.max(0, readCount));
    await Promise.all(
      targets.map(async (r) => {
        const text = await readPage(r.url, {
          signal: opts.signal,
          maxChars: opts.readChars ?? 2000,
          timeoutMs: opts.readTimeoutMs ?? 5000,
        });
        if (text) r.content = text;
      })
    );
  }
  return results;
}
