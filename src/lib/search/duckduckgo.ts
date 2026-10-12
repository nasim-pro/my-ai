import type { SearchFn, SearchResult } from "./types";
import { stripTags } from "./text";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

function resolveUrl(href: string): string | null {
  try {
    const u = new URL(href.startsWith("//") ? "https:" + href : href, "https://duckduckgo.com");
    if (u.hostname.endsWith("duckduckgo.com")) {
      if (u.pathname.startsWith("/y.js")) return null; // ad
      const target = u.searchParams.get("uddg");
      if (!target) return null;
      return /^https?:\/\//i.test(target) ? target : null;
    }
    return /^https?:$/.test(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
}

export const duckduckgo: SearchFn = async (query, { maxResults, signal }) => {
  const res = await fetch("https://html.duckduckgo.com/html/", {
    method: "POST",
    headers: {
      "User-Agent": UA,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "text/html",
    },
    body: new URLSearchParams({ q: query }).toString(),
    signal,
  });
  if (!res.ok) throw new Error(`DuckDuckGo returned HTTP ${res.status}`);
  const html = await res.text();

  const anchorRe = /<a\b([^>]*class="[^"]*result__a[^"]*"[^>]*)>([\s\S]*?)<\/a>/g;
  const anchors = [...html.matchAll(anchorRe)];
  const results: SearchResult[] = [];

  anchors.forEach((m, i) => {
    const href = /href="([^"]+)"/.exec(m[1])?.[1];
    if (!href) return;
    const url = resolveUrl(href.replace(/&amp;/g, "&"));
    if (!url) return;
    const start = (m.index ?? 0) + m[0].length;
    const end = anchors[i + 1]?.index ?? html.length;
    const seg = html.slice(start, end);
    const snippet = /<a\b[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/.exec(seg)?.[1] ?? "";
    results.push({ title: stripTags(m[2]), url, snippet: stripTags(snippet) });
  });

  if (!results.length && /anomaly|captcha|unusual traffic/i.test(html)) {
    throw new Error(
      "DuckDuckGo temporarily blocked the request (rate limit). Wait a bit, or switch to SearXNG / Brave / Tavily in Settings."
    );
  }
  return results.slice(0, maxResults);
};
