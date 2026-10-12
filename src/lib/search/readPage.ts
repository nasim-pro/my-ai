import { htmlToText } from "./text";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

/** Only fetch public http(s) pages — result URLs come from the open web. */
function isPublicHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol)) return false;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return false;
    if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) return false;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
    if (h === "[::1]") return false;
    return true;
  } catch {
    return false;
  }
}

export async function readPage(
  url: string,
  opts: { signal?: AbortSignal; timeoutMs?: number; maxChars?: number } = {}
): Promise<string | null> {
  if (!isPublicHttpUrl(url)) return null;
  const { signal, timeoutMs = 5000, maxChars = 2000 } = opts;
  try {
    const timeout = AbortSignal.timeout(timeoutMs);
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      redirect: "follow",
    });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "";
    if (!/html|text\/plain/i.test(type)) return null;
    const html = (await res.text()).slice(0, 600_000);
    const text = htmlToText(html).slice(0, maxChars);
    return text || null;
  } catch {
    return null;
  }
}
