import type { Ollama } from "ollama";
import { parseKeepAlive, withThinkOffPrefill } from "@/lib/ollama";
import { webSearch } from "@/lib/search";
import type { SearchResult } from "@/lib/search/types";
import type {
  MessageStats,
  ResearchEvent,
  ResearchNote,
  ResearchQuestion,
  ResearchRequest,
  ResearchSource,
} from "@/lib/types";
import { RESEARCH_PROFILES } from "./config";
import {
  fallbackNotesFromExcerpt,
  parseNotes,
  parseQuestionList,
  type ParsedNote,
} from "./json";

const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** Loose URL identity: ignore www, trailing slash, fragments and tracking params. */
function urlKey(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = "";
    for (const p of [...u.searchParams.keys()]) {
      if (/^(utm_|fbclid|gclid|mc_|igshid|ref_?$)/i.test(p)) u.searchParams.delete(p);
    }
    let s = u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/+$/, "");
    if (u.search) s += u.search;
    return s.toLowerCase();
  } catch {
    return raw.replace(/\/+$/, "").toLowerCase();
  }
}

const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

const questionKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function fallbackQuestions(topic: string, count: number): string[] {
  const t = clip(topic.replace(/\s+/g, " ").trim(), 110);
  const year = new Date().getFullYear();
  const angles = [
    `${t} overview and key facts`,
    `${t} statistics, data and recent evidence`,
    `${t} problems, pain points and unmet needs`,
    `${t} existing solutions, competitors and alternatives`,
    `${t} costs, pricing and business model`,
    `${t} risks, challenges and regulations`,
    `${t} latest news and developments ${year}`,
    `${t} real-world examples and case studies`,
  ];
  return angles.slice(0, Math.max(1, count));
}

const PLAN_SYSTEM = (count: number, now: string) => `You are a senior research planner. Today is ${now}.
Break the user's research request into ${count} focused web-research questions that together allow a thorough, balanced report.
Rules:
- Each question must be self-contained, specific, and short enough to work as a web search query (4-14 words).
- Cover different angles and avoid overlap.
- For a business idea, cover: customer pain points and demand, market size and trends, existing competitors and solutions, pricing and business model, risks and regulation, recent developments.
- For other topics, cover: background and key facts, data and evidence, stakeholders and views, pros and cons, alternatives, recent developments, risks and open questions.
- Write questions in the same language as the user's request.
- Do not answer the questions.
Return JSON only: {"questions":["...","..."]}`;

const EXTRACT_SYSTEM = `You are a meticulous research assistant taking notes from one web page.
Read the SOURCE EXCERPT and extract 1-4 key findings that directly help answer the research question.
Rules:
- Use ONLY facts stated in the excerpt. Never add outside knowledge and never invent numbers, names or dates.
- Each note must be a standalone sentence with specifics (numbers, names, dates, concrete facts) when the excerpt has them.
- Write notes in the same language as the research question.
- Skip navigation, ads, boilerplate and repetition.
- If the excerpt has nothing useful for the question, return {"notes": []}.
Return JSON only: {"notes":[{"text":"...","quote":"a short exact excerpt supporting it"}]}`;

const FOLLOWUP_SYSTEM = (count: number) => `You are reviewing the progress of a web-research project.
Given the topic, the questions already asked and the notes gathered so far, identify up to ${count} important gaps or unanswered angles that need additional web searches.
Rules:
- Do not repeat questions that were already asked.
- Only ask questions that can be answered by searching the web.
- Keep each question self-contained and searchable (4-14 words), in the same language as the topic.
- If coverage is already sufficient, return {"questions": []}.
Return JSON only: {"questions":["..."]}`;

function reportSystemPrompt(words: number): string {
  return `You are a senior research analyst writing the final report from web-research notes.
Rules:
- Use ONLY the information in the research notes and sources below. Do not add facts from your own memory.
- If something important is not covered, say it is unknown or needs further research instead of guessing.
- Cite factual claims inline with the matching source number in square brackets, e.g. [1], [2][3]. Only cite numbers that appear in the notes. Never invent URLs or sources.
- Write in Markdown. Start with one "# " title, then an executive summary, key findings organized by theme or question, details (lists/tables where useful), implications/recommendations, risks and limitations, and open questions.
- Be specific and practical: keep numbers, names, dates and concrete examples from the notes.
- Write in the same language as the user's request.
- Do not write a "Sources" or "References" section; it will be appended automatically.
Target length: roughly ${words} words.`;
}

function cleanReport(raw: string): string {
  // Remove a Sources/References section if the model ignored the instruction.
  return raw
    .replace(/\n#{1,3}\s*(sources|references|bibliography)\s*\n[\s\S]*$/i, "")
    .trim();
}

function sourcesSection(sources: ResearchSource[]): string {
  if (!sources.length) return "";
  const sorted = [...sources].sort((a, b) => a.n - b.n);
  const lines = sorted.map(
    (s) =>
      `${s.n}. [${s.title.replace(/[[\]]/g, "")}](${s.url.replace(/\(/g, "%28").replace(/\)/g, "%29")}) — ${hostOf(s.url)}`
  );
  return `## Sources\n\n${lines.join("\n")}`;
}

interface PickedNotes {
  text: string;
  sourceIds: Set<string>;
}

/** Fairly select notes across all questions within a character budget. */
function pickNotesForReport(
  questions: ResearchQuestion[],
  notes: ResearchNote[],
  sources: ResearchSource[],
  budgetChars: number
): PickedNotes {
  const sourceById = new Map(sources.map((s) => [s.id, s]));
  const byQ = new Map<string, ResearchNote[]>();
  for (const n of notes) {
    const list = byQ.get(n.questionId) ?? [];
    list.push(n);
    byQ.set(n.questionId, list);
  }
  const activeQ = questions.filter((q) => (byQ.get(q.id)?.length ?? 0) > 0);

  const picked = new Map<string, ResearchNote[]>();
  const sourcesByQ = new Map<string, Set<string>>();
  const index = new Map<string, number>();
  let used = 0;
  let progress = true;

  while (progress && used < budgetChars) {
    progress = false;
    for (const q of activeQ) {
      const list = byQ.get(q.id)!;
      const i = index.get(q.id) ?? 0;
      if (i >= list.length) continue;
      const note = list[i];
      const src = sourceById.get(note.sourceId);
      const qSources = sourcesByQ.get(q.id) ?? new Set<string>();
      let cost = note.text.length + 16;
      if (!qSources.has(note.sourceId) && src) {
        cost += src.url.length + src.title.length + 16;
      }
      if (used + cost > budgetChars) {
        index.set(q.id, list.length);
        continue;
      }
      used += cost;
      index.set(q.id, i + 1);
      if (src) qSources.add(note.sourceId);
      sourcesByQ.set(q.id, qSources);
      const arr = picked.get(q.id) ?? [];
      arr.push(note);
      picked.set(q.id, arr);
      progress = true;
    }
  }

  const blocks: string[] = [];
  const includedSourceIds = new Set<string>();
  for (const q of activeQ) {
    const qNotes = picked.get(q.id) ?? [];
    if (!qNotes.length) continue;
    const srcIds = [...new Set(qNotes.map((n) => n.sourceId))];
    const srcLines = srcIds
      .map((id) => sourceById.get(id))
      .filter((s): s is ResearchSource => !!s)
      .sort((a, b) => a.n - b.n)
      .map((s) => `[${s.n}] ${s.title} — ${s.url}`);
    const noteLines = qNotes.map((n) => {
      const src = sourceById.get(n.sourceId);
      if (src) includedSourceIds.add(src.id);
      return `- ${n.text}${src ? ` [${src.n}]` : ""}`;
    });
    blocks.push(
      `### Research question: ${q.text}\nSources:\n${srcLines.join("\n")}\nNotes:\n${noteLines.join("\n")}`
    );
  }
  return { text: blocks.join("\n\n"), sourceIds: includedSourceIds };
}

function condenseForFollowup(
  questions: ResearchQuestion[],
  notes: ResearchNote[],
  maxChars: number
): string {
  let out = "";
  for (const q of questions) {
    const qNotes = notes.filter((n) => n.questionId === q.id).slice(0, 5);
    if (!qNotes.length) continue;
    const block = `Q: ${q.text}\n${qNotes.map((n) => `- ${clip(n.text, 220)}`).join("\n")}\n\n`;
    if (out.length + block.length > maxChars) {
      out += block.slice(0, Math.max(0, maxChars - out.length));
      break;
    }
    out += block;
  }
  return out.trim() || "(no notes gathered yet)";
}

function fallbackReport(
  topic: string,
  questions: ResearchQuestion[],
  notes: ResearchNote[],
  sources: ResearchSource[],
  reason?: string
): string {
  const lines: string[] = [`# Research report: ${topic}`, ""];
  if (reason) lines.push(`> ${reason}`, "");
  if (!sources.length) {
    lines.push(
      "> No web sources could be retrieved. Check your internet connection or the search provider in Settings → Web search, then run the research again."
    );
  } else if (!notes.length) {
    lines.push(
      "> Web pages were found, but no notes could be extracted from them. The sources below are listed for reference."
    );
  } else {
    lines.push(
      "> The model did not return a written report, so this summary was assembled directly from the collected notes."
    );
  }
  if (questions.length) {
    lines.push("", "## Research questions", "");
    questions.forEach((q, i) => {
      lines.push(`${i + 1}. ${q.text}${q.error ? ` (failed: ${q.error})` : ""}`);
    });
  }
  if (notes.length) {
    lines.push("", "## Collected notes", "");
    const sourceById = new Map(sources.map((s) => [s.id, s]));
    for (const q of questions) {
      const qNotes = notes.filter((n) => n.questionId === q.id);
      if (!qNotes.length) continue;
      lines.push(`### ${q.text}`, "");
      for (const n of qNotes) {
        const src = sourceById.get(n.sourceId);
        lines.push(`- ${n.text}${src ? ` [${src.n}]` : ""}`);
      }
      lines.push("");
    }
  }
  return lines.join("\n").trim();
}

export interface RunResearchOptions {
  body: ResearchRequest;
  client: Ollama;
  canThink: boolean;
  renderer?: string;
  signal: AbortSignal;
  send: (e: ResearchEvent) => void;
  /** Lets the route abort an in-flight streaming Ollama response on disconnect */
  setActive: (s: { abort(): void } | null) => void;
}

export async function runResearch(opts: RunResearchOptions): Promise<void> {
  const { body, client, canThink, renderer, signal, send, setActive } = opts;
  const settings = body.settings;
  const topic = body.topic.trim();
  const profile = RESEARCH_PROFILES[settings.researchDepth] ?? RESEARCH_PROFILES.standard;
  const now = new Date().toLocaleString("en-US", { dateStyle: "full", timeStyle: "short" });
  const numCtx = settings.numCtx > 0 ? settings.numCtx : 8192;
  const maxPerQuestion = Math.max(2, Math.min(8, settings.researchSources || 4));
  const extractPerQuestion = Math.max(1, Math.min(profile.extractPerQuestion, maxPerQuestion));
  const excerptChars = Math.max(1800, Math.min(5500, Math.round(numCtx * 1.6)));

  const docsText = (body.docs ?? [])
    .map((d) => `### File: ${d.name}\n${clip(d.text, 2500)}`)
    .join("\n\n");
  const historyText = (body.history ?? [])
    .slice(-6)
    .map((m) => `${m.role.toUpperCase()}: ${clip(m.content, 500)}`)
    .join("\n");

  const questions: ResearchQuestion[] = [];
  const sources: ResearchSource[] = [];
  const sourceByKey = new Map<string, ResearchSource>();
  const pageCache = new Map<string, string>();
  const notes: ResearchNote[] = [];

  const ask = async (
    messages: { role: "system" | "user"; content: string }[],
    o: { json?: boolean; think?: boolean; temperature?: number; numPredict?: number } = {}
  ): Promise<string> => {
    const think = !!o.think;
    const res = await client.chat({
      model: body.model,
      stream: false,
      ...(o.json ? { format: "json" as const } : {}),
      ...(canThink ? { think } : {}),
      options: {
        temperature: o.temperature ?? 0.2,
        ...(o.numPredict ? { num_predict: o.numPredict } : {}),
      },
      messages: withThinkOffPrefill(messages, { canThink, think, renderer, json: !!o.json }),
    });
    return res?.message?.content?.trim() ?? "";
  };

  const patchQuestion = (q: ResearchQuestion, patch: Partial<ResearchQuestion>) => {
    Object.assign(q, patch);
    send({ type: "question", id: q.id, patch });
  };

  const syncPlan = () => {
    send({ type: "plan", questions: questions.map((q) => ({ ...q })) });
  };

  const extractNotes = async (
    q: ResearchQuestion,
    source: ResearchSource,
    excerpt: string
  ): Promise<ParsedNote[]> => {
    const user = [
      `Research topic: ${topic}`,
      `Research question: ${q.text}`,
      `Source [${source.n}]: ${source.title}`,
      `URL: ${source.url}`,
      ``,
      `Page excerpt:`,
      excerpt,
    ].join("\n");
    let parsed: { notes: ParsedNote[]; structured: boolean } = { notes: [], structured: false };
    try {
      const raw = await ask(
        [
          { role: "system", content: EXTRACT_SYSTEM },
          { role: "user", content: user },
        ],
        { json: true, think: false, temperature: 0.2, numPredict: 450 }
      );
      parsed = parseNotes(raw);
    } catch (e) {
      if (signal.aborted) throw e;
      // Extraction failed: fall through to the excerpt fallback below.
    }
    if (parsed.structured) return parsed.notes;
    return fallbackNotesFromExcerpt(excerpt);
  };

  const researchQuestion = async (q: ResearchQuestion, round: number) => {
    if (signal.aborted) return;
    const qNum = questions.filter((x) => x.status === "done" || x.status === "error").length + 1;
    patchQuestion(q, { status: "searching", queries: [q.text], round });
    send({
      type: "status",
      text: `Searching the web ${questions.length > 1 ? `(${qNum}/${questions.length}) ` : ""}for “${clip(q.text, 70)}”…`,
    });

    let results: SearchResult[] = [];
    try {
      results = await webSearch(q.text, {
        provider: settings.searchProvider,
        maxResults: maxPerQuestion,
        readPages: Math.min(3, maxPerQuestion),
        readChars: 6000,
        readTimeoutMs: 8000,
        signal,
      });
    } catch (e) {
      if (signal.aborted) throw e;
      patchQuestion(q, {
        status: "error",
        error: e instanceof Error ? e.message : String(e),
      });
      return;
    }
    if (signal.aborted) return;
    if (!results.length) {
      patchQuestion(q, { status: "error", error: "No search results found" });
      return;
    }

    const targets: { source: ResearchSource; result: SearchResult }[] = [];
    for (const r of results) {
      if (!r.url) continue;
      const key = urlKey(r.url);
      let source = sourceByKey.get(key);
      const isNew = !source;
      if (!source) {
        if (sources.length >= profile.maxTotalSources) continue;
        source = {
          id: rid(),
          n: sources.length + 1,
          title: clip((r.title || hostOf(r.url)).trim(), 200),
          url: r.url,
          snippet: clip((r.snippet || "").trim(), 500),
          questionIds: [q.id],
          query: q.text,
          addedAt: Date.now(),
          read: !!r.content,
        };
        sources.push(source);
        sourceByKey.set(key, source);
      } else if (!source.questionIds.includes(q.id)) {
        source.questionIds.push(q.id);
        source.read = source.read || !!r.content;
      }
      if (r.content) pageCache.set(source.id, r.content);

      if (!targets.some((t) => t.source.id === source!.id)) {
        targets.push({ source, result: r });
        // Emit new sources, plus updates when a known source is reused by a new question.
        if (isNew || source.questionIds.length > 1) {
          send({ type: "source", source: { ...source, questionIds: [...source.questionIds] } });
        }
      }
      if (targets.length >= maxPerQuestion) break;
    }

    const sourceIds = targets.map((t) => t.source.id);
    patchQuestion(q, { sourceIds, sourceCount: sourceIds.length });

    const excerptOf = (t: { source: ResearchSource; result: SearchResult }) =>
      (pageCache.get(t.source.id) || t.result.content || t.result.snippet || "").trim();
    const full = targets.filter((t) => excerptOf(t).length > 250);
    const short = targets.filter((t) => excerptOf(t).length <= 250);
    const chosen = [...full, ...short].slice(0, extractPerQuestion);
    if (!chosen.length) {
      patchQuestion(q, { status: "done" });
      return;
    }

    patchQuestion(q, { status: "reading" });
    let qNoteCount = 0;
    for (let i = 0; i < chosen.length; i++) {
      if (signal.aborted) return;
      const { source, result } = chosen[i];
      const excerpt = clip(excerptOf({ source, result }), excerptChars);
      if (!excerpt) continue;
      send({
        type: "status",
        text: `Reading ${hostOf(source.url)} (${i + 1}/${chosen.length}) for “${clip(q.text, 45)}”…`,
      });
      const extracted = await extractNotes(q, source, excerpt);
      if (signal.aborted) return;
      if (extracted.length) {
        const created: ResearchNote[] = extracted.map((n) => ({
          id: rid(),
          questionId: q.id,
          sourceId: source.id,
          text: n.text,
          quote: n.quote,
          createdAt: Date.now(),
        }));
        notes.push(...created);
        qNoteCount += created.length;
        send({ type: "notes", questionId: q.id, notes: created });
        patchQuestion(q, { noteCount: qNoteCount });
      }
    }
    patchQuestion(q, { status: "done", noteCount: qNoteCount });
  };

  // ---- 1. Plan ----
  send({ type: "phase", status: "planning" });
  send({ type: "status", text: "Planning the research…" });
  const planUser = [
    `Research request: ${topic}`,
    historyText ? `\nRecent conversation:\n${historyText}` : "",
    docsText ? `\nThe user attached these files (use them as background context):\n${docsText}` : "",
    `\nWrite ${profile.questions} research questions.`,
  ]
    .filter(Boolean)
    .join("\n");

  let planned: string[] = [];
  try {
    const raw = await ask(
      [
        { role: "system", content: PLAN_SYSTEM(profile.questions, now) },
        { role: "user", content: planUser },
      ],
      { json: true, think: false, temperature: 0.4, numPredict: 220 + profile.questions * 45 }
    );
    planned = parseQuestionList(raw, profile.questions);
  } catch (e) {
    if (signal.aborted) throw e;
  }
  if (signal.aborted) return;

  if (!planned.length) {
    planned = fallbackQuestions(topic, profile.questions);
  } else if (planned.length < profile.questions) {
    const seen = new Set(planned.map(questionKey));
    for (const f of fallbackQuestions(topic, profile.questions)) {
      if (planned.length >= profile.questions) break;
      const k = questionKey(f);
      if (seen.has(k)) continue;
      seen.add(k);
      planned.push(f);
    }
  }

  for (const text of planned.slice(0, profile.questions)) {
    questions.push({ id: rid(), text, status: "pending", round: 0 });
  }
  syncPlan();

  // ---- 2. Research each question ----
  send({ type: "phase", status: "researching" });
  for (const q of [...questions]) {
    if (signal.aborted) return;
    await researchQuestion(q, 0);
  }

  // ---- 3. Adaptive follow-up rounds ----
  if (settings.researchFollowups && profile.followupRounds > 0) {
    let added = 0;
    for (let round = 1; round <= profile.followupRounds; round++) {
      if (signal.aborted) return;
      if (added >= profile.maxFollowups) break;
      if (sources.length >= profile.maxTotalSources) break;
      const remaining = profile.maxFollowups - added;
      send({ type: "status", text: "Reviewing findings — checking what's still missing…" });
      const summary = condenseForFollowup(questions, notes, 4000);
      let followups: string[] = [];
      try {
        const raw = await ask(
          [
            { role: "system", content: FOLLOWUP_SYSTEM(remaining) },
            {
              role: "user",
              content: [
                `Research topic: ${topic}`,
                "",
                "Questions already asked:",
                questions.map((q, i) => `${i + 1}. ${q.text}`).join("\n"),
                "",
                "Notes gathered so far:",
                summary,
              ].join("\n"),
            },
          ],
          { json: true, think: false, temperature: 0.4, numPredict: 180 + remaining * 40 }
        );
        followups = parseQuestionList(raw, remaining);
      } catch (e) {
        if (signal.aborted) throw e;
        break;
      }
      if (signal.aborted) return;

      const existing = new Set(questions.map((q) => questionKey(q.text)));
      const fresh: string[] = [];
      for (const f of followups) {
        const k = questionKey(f);
        if (!k || existing.has(k)) continue;
        existing.add(k);
        fresh.push(f);
        if (fresh.length >= remaining) break;
      }
      if (!fresh.length) break;

      const newQs: ResearchQuestion[] = fresh.map((text) => ({
        id: rid(),
        text,
        status: "pending" as const,
        round,
        followup: true,
      }));
      questions.push(...newQs);
      added += newQs.length;
      syncPlan();
      for (const q of newQs) {
        if (signal.aborted) return;
        await researchQuestion(q, round);
      }
    }
  }

  // ---- 4. Write the report from stored notes ----
  if (signal.aborted) return;
  send({ type: "phase", status: "writing" });
  send({ type: "status", text: "Writing the research report…" });

  const docsChars = docsText.length;
  const historyChars = historyText.length;
  const reportBudgetChars = Math.max(
    2500,
    Math.min(36000, Math.round(numCtx * 1.9) - docsChars - historyChars - 1200)
  );
  const picked = pickNotesForReport(questions, notes, sources, reportBudgetChars);
  const includedSources = sources.filter((s) => picked.sourceIds.has(s.id));

  let reportBody = "";
  let last: { eval_count?: number; eval_duration?: number } | undefined;
  let reportError: string | null = null;

  if (picked.text.trim()) {
    const reportSystem = [
      reportSystemPrompt(profile.words),
      `Current date: ${now}.`,
    ].join("\n\n");
    const reportUser = [
      `Research topic: ${topic}`,
      historyText ? `\nRecent conversation:\n${historyText}` : "",
      docsText ? `\nUser-provided files (background context; mention by file name if used):\n${docsText}` : "",
      "",
      "Research notes by question (the numbers in brackets are source numbers):",
      picked.text,
      "",
      "Numbered sources used above:",
      includedSources
        .sort((a, b) => a.n - b.n)
        .map((s) => `[${s.n}] ${s.title} — ${s.url}`)
        .join("\n"),
      "",
      "Write the final report now in Markdown. Cite sources inline as [n].",
    ]
      .filter(Boolean)
      .join("\n");

    const options: Record<string, number> = { temperature: settings.temperature };
    if (settings.numCtx > 0) options.num_ctx = settings.numCtx;
    options.num_predict = Math.max(600, Math.min(3200, Math.round(numCtx * 0.35)));

    try {
      const think = canThink && !!settings.think;
      const reportMessages = withThinkOffPrefill(
        [
          { role: "system" as const, content: reportSystem },
          { role: "user" as const, content: reportUser },
        ],
        { canThink, think, renderer }
      );
      const stream = await client.chat({
        model: body.model,
        stream: true,
        ...(canThink ? { think } : {}),
        keep_alive: parseKeepAlive(settings.keepAlive),
        options,
        messages: reportMessages,
      });
      setActive(stream);
      try {
        for await (const part of stream) {
          if (signal.aborted) break;
          // Never surface reasoning when thinking is off, even if a model ignores the flag.
          if (think && part.message?.thinking) send({ type: "thinking", text: part.message.thinking });
          if (part.message?.content) {
            reportBody += part.message.content;
            send({ type: "content", text: part.message.content });
          }
          last = part;
        }
      } finally {
        setActive(null);
      }
    } catch (e) {
      if (signal.aborted) return;
      reportError = e instanceof Error ? e.message : String(e);
    }
  }

  if (signal.aborted) return;

  let cleaned = cleanReport(reportBody);
  if (!cleaned) {
    const reason = reportError
      ? `The model could not write the report (${reportError}); this summary was assembled from the collected notes.`
      : !sources.length
        ? undefined
        : !notes.length
          ? undefined
          : "The model returned an empty report; this summary was assembled from the collected notes.";
    cleaned = fallbackReport(topic, questions, notes, sources, reason);
  }

  const section = sourcesSection(sources);
  const fullReport = section ? `${cleaned}\n\n---\n\n${section}\n` : `${cleaned}\n`;

  const stats: MessageStats = {};
  if (last?.eval_count) {
    stats.tokens = last.eval_count;
    if (last.eval_duration) stats.tokensPerSec = last.eval_count / (last.eval_duration / 1e9);
  }
  send({ type: "done", report: fullReport, stats });
}
