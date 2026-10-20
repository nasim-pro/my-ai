import type { Chat } from "./types";

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const cx = (...p: (string | false | null | undefined)[]) => p.filter(Boolean).join(" ");

export function formatBytes(n: number): string {
  if (!n) return "";
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} MB`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} KB`;
  return `${n} B`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // clipboard API needs https/localhost; fall back for LAN access
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      /* ignore */
    }
    ta.remove();
    return ok;
  }
}

export function groupChats(chats: Chat[]): { label: string; chats: Chat[] }[] {
  const DAY = 864e5;
  const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const today = startOfDay(Date.now());
  const groups: Record<string, Chat[]> = {
    Pinned: [], Today: [], Yesterday: [], "Previous 7 days": [], Older: [],
  };
  for (const c of [...chats].sort((a, b) => b.updatedAt - a.updatedAt)) {
    if (c.pinned) { groups.Pinned.push(c); continue; }
    const d = startOfDay(c.updatedAt);
    if (d >= today) groups.Today.push(c);
    else if (d >= today - DAY) groups.Yesterday.push(c);
    else if (d >= today - 7 * DAY) groups["Previous 7 days"].push(c);
    else groups.Older.push(c);
  }
  return Object.entries(groups)
    .filter(([, v]) => v.length)
    .map(([label, chats]) => ({ label, chats }));
}

/** Turn "[1]" into a link to the matching source, leaving code untouched. */
export function linkCitations(content: string, urls: string[]): string {
  if (!urls.length) return content;
  return content
    .split(/(```[\s\S]*?```|`[^`\n]*`)/g)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : part.replace(/\[(\d{1,2})\](?!\()/g, (m, n: string) => {
            const url = urls[Number(n) - 1];
            return url ? `[[${n}]](${url.replace(/\(/g, "%28").replace(/\)/g, "%29")})` : m;
          })
    )
    .join("");
}
