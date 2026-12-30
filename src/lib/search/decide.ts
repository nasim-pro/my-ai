import type { Ollama } from "ollama";
import { withThinkOffPrefill } from "@/lib/ollama";

export interface SearchDecision {
  search: boolean;
  query: string;
}

type Turn = { role: string; content: string };

/** Things that almost always need fresh data. Used as a safety net under the model's own judgement. */
const STRONG_SIGNAL =
  /\b(weather|forecast|news|headlines|score|scores|who won|standings|stock price|share price|exchange rate|price of|latest|breaking|trending|today|tonight|this (week|month)|right now|currently|release date|20(2[5-9]|3\d))\b/i;
const EXPLICIT = /\b(search( the)? (web|internet|online)|google|look ?up|browse|find online|on the internet|search for)\b/i;

const routerPrompt = (now: string) => `You decide whether a chat assistant must search the web before answering. Today is ${now}.
The latest user message is the last USER line of the conversation.

search = true when answering needs information that is newer than the model's training data or changes over time: news, weather, sports, prices, stocks, crypto, software versions and releases, who currently holds a role, recent events, product availability, specific people/companies/products you may not know, or when the user asks to search or look something up.
search = false for: greetings, chit-chat, coding help, math, writing or editing, translation, explanations of stable concepts, and questions about the conversation itself.

If search is true, write a short self-contained web search query (3-8 keywords). Resolve pronouns using the conversation. Add the year if the question is about "latest" or "current" things.
Reply with JSON only: {"search": true or false, "query": "..."}`;

export async function decideSearch(
  client: Ollama,
  model: string,
  opts: { messages: Turn[]; now: string; canThink: boolean; renderer?: string; force?: boolean }
): Promise<SearchDecision> {
  const lastUser = [...opts.messages].reverse().find((m) => m.role === "user")?.content ?? "";
  const fallbackQuery = lastUser.replace(/\s+/g, " ").trim().slice(0, 200);

  let llmSearch = false;
  let llmQuery = "";
  try {
    const convo = opts.messages
      .slice(-6)
      .map((m) => `${m.role.toUpperCase()}: ${m.content.slice(0, 500)}`)
      .join("\n");
    const routerMessages = withThinkOffPrefill(
      [
        { role: "system" as const, content: routerPrompt(opts.now) },
        { role: "user" as const, content: convo },
      ],
      { canThink: opts.canThink, think: false, renderer: opts.renderer, json: true }
    );
    const res = await client.chat({
      model,
      stream: false,
      format: "json",
      ...(opts.canThink ? { think: false } : {}),
      options: { temperature: 0, num_predict: 120 },
      messages: routerMessages,
    });
    const raw = /\{[\s\S]*\}/.exec(res.message.content)?.[0] ?? "{}";
    const parsed = JSON.parse(raw) as { search?: unknown; query?: unknown };
    llmSearch = parsed.search === true || parsed.search === "true";
    llmQuery = typeof parsed.query === "string" ? parsed.query.trim() : "";
  } catch {
    // Router failed (model hiccup / bad JSON): fall through to heuristics.
  }

  const search = opts.force || llmSearch || EXPLICIT.test(lastUser) || STRONG_SIGNAL.test(lastUser);
  return { search, query: llmQuery || fallbackQuery };
}
