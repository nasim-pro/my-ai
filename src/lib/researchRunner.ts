import { useChats } from "@/store/chats";
import { useSettings } from "@/store/settings";
import { useUI } from "@/store/ui";
import { saveChatAttachments, toMessageAttachments } from "./attachments";
import { beginRun, endRun } from "./cancel";
import { putResearch } from "./db";
import { resolveEmbeddingModel } from "./rag/embed";
import { hasChatDocs, retrieveDocs } from "./rag/retrieve";
import { readNdjson } from "./stream";
import { uid } from "./utils";
import type {
  Attachment,
  Message,
  MessageResearch,
  ResearchEvent,
  ResearchRequest,
  ResearchSession,
} from "./types";

const makeMessage = (role: Message["role"], content: string, extra: Partial<Message> = {}): Message => ({
  id: uid(),
  role,
  content,
  createdAt: Date.now(),
  ...extra,
});

/** Deep-copy the bits IndexedDB needs so later mutations don't change an in-flight save. */
const snapshotSession = (s: ResearchSession): ResearchSession => ({
  ...s,
  questions: s.questions.map((q) => ({
    ...q,
    queries: q.queries ? [...q.queries] : undefined,
    sourceIds: q.sourceIds ? [...q.sourceIds] : undefined,
  })),
  sources: s.sources.map((src) => ({ ...src, questionIds: [...src.questionIds] })),
  notes: s.notes.map((n) => ({ ...n })),
  stats: s.stats ? { ...s.stats } : undefined,
});

export async function sendResearch(text: string, attachments: Attachment[] = []) {
  const ui = useUI.getState();
  const trimmed = text.trim();
  if (!trimmed || ui.generating) return;

  const { model, researchDepth } = useSettings.getState().settings;
  if (!model) {
    ui.openSettings("models");
    return;
  }

  const chats = useChats.getState();
  const chatId = chats.activeId ?? chats.createChat();

  if (attachments.length) {
    try {
      await saveChatAttachments(chatId, attachments);
    } catch (e) {
      console.warn("[research] could not save attachments", e);
    }
  }

  const meta = toMessageAttachments(attachments);
  const researchId = uid();
  const user = makeMessage("user", trimmed, {
    mode: "research",
    researchDepth,
    ...(meta.length ? { attachments: meta } : {}),
  });
  const bot = makeMessage("assistant", "", {
    model,
    researchId,
    research: {
      id: researchId,
      topic: trimmed,
      depth: researchDepth,
      status: "planning",
      questions: [],
      sourceCount: 0,
      noteCount: 0,
    },
  });
  useChats.getState().addMessages(chatId, [user, bot]);
  await runResearch(chatId, bot.id);
}

/** Run (or re-run) deep research for the last user message before `botId`. */
export async function runResearch(chatId: string, botId: string) {
  const { settings } = useSettings.getState();
  const chat = useChats.getState().chats.find((c) => c.id === chatId);
  if (!chat) return;
  const botIndex = chat.messages.findIndex((m) => m.id === botId);
  if (botIndex < 0) return;

  const sourceMsgs = chat.messages
    .slice(0, botIndex)
    .filter((m) => !m.error && (m.content.trim() || m.attachments?.length));
  let lastUserIdx = -1;
  for (let i = sourceMsgs.length - 1; i >= 0; i--) {
    if (sourceMsgs[i].role === "user") {
      lastUserIdx = i;
      break;
    }
  }
  const lastUser = lastUserIdx >= 0 ? sourceMsgs[lastUserIdx] : undefined;
  if (!lastUser) return;

  const topic = lastUser.content.trim() || "Research the attached files";
  const depth = lastUser.researchDepth ?? settings.researchDepth;

  const session: ResearchSession = {
    id: uid(),
    chatId,
    messageId: botId,
    topic,
    depth,
    status: "planning",
    questions: [],
    sources: [],
    notes: [],
    report: "",
    model: settings.model,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };

  const ui = useUI.getState();
  ui.setGenerating({ chatId, messageId: botId });
  ui.setStatus(null);
  const controller = beginRun();
  const signal = controller.signal;

  const patch = (p: Partial<Message>) => useChats.getState().updateMessage(chatId, botId, p);

  const summary = (): MessageResearch => ({
    id: session.id,
    topic: session.topic,
    depth: session.depth,
    status: session.status,
    questions: session.questions.map((q) => ({
      id: q.id,
      text: q.text,
      status: q.status,
      queries: q.queries ? [...q.queries] : undefined,
      sourceCount: q.sourceCount,
      noteCount: q.noteCount,
      error: q.error,
      followup: q.followup,
    })),
    sourceCount: session.sources.length,
    noteCount: session.notes.length,
    error: session.error,
  });

  patch({
    content: "",
    thinking: undefined,
    sources: undefined,
    searchQuery: undefined,
    searchError: undefined,
    error: undefined,
    stats: undefined,
    trimmed: undefined,
    model: settings.model,
    researchId: session.id,
    research: summary(),
  });

  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  const saveNow = async () => {
    try {
      session.updatedAt = Date.now();
      await putResearch(snapshotSession(session));
    } catch (e) {
      console.warn("[research] could not save session", e);
    }
  };
  const persist = () => {
    session.updatedAt = Date.now();
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void saveNow();
    }, 400);
  };
  void saveNow();

  let content = "";
  let thinking = "";
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    timer = null;
    session.report = content;
    patch({ content, thinking: thinking || undefined });
    persist();
  };
  const schedule = () => {
    if (!timer) timer = setTimeout(flush, 60);
  };

  let finalized = false;

  try {
    // Files attached to this chat are retrieved for the topic and passed along.
    let docs: { name: string; text: string }[] = [];
    try {
      if (await hasChatDocs(chatId).catch(() => false)) {
        ui.setStatus("Reading your attached files…");
        const embedding = resolveEmbeddingModel(
          settings.embeddingModel,
          useUI.getState().embeddingModels.map((m) => m.name)
        );
        docs = await retrieveDocs(chatId, topic, {
          embeddingModel: embedding,
          host: settings.host || undefined,
        });
        ui.setStatus(null);
      }
    } catch (e) {
      console.warn("[research] document retrieval failed", e);
      ui.setStatus(null);
    }

    const history = sourceMsgs
      .slice(0, Math.max(0, lastUserIdx))
      .filter((m) => m.content.trim())
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 1200) }));

    const reqBody: ResearchRequest = {
      topic,
      model: settings.model,
      host: settings.host || undefined,
      docs: docs.length ? docs : undefined,
      history: history.length ? history : undefined,
      settings: {
        think: settings.think,
        searchProvider: settings.searchProvider,
        searchMode: settings.searchMode,
        maxResults: settings.maxResults,
        readPages: settings.readPages,
        systemPrompt: settings.systemPrompt,
        temperature: settings.temperature,
        numCtx: settings.numCtx,
        keepAlive: settings.keepAlive,
        researchDepth: depth,
        researchSources: settings.researchSources,
        researchFollowups: settings.researchFollowups,
      },
    };

    const res = await fetch("/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(reqBody),
      signal,
    });
    if (!res.ok || !res.body) {
      const msg = await res.text().catch(() => "");
      throw new Error(msg || `Request failed (${res.status})`);
    }

    await readNdjson<ResearchEvent>(res.body, (ev) => {
      switch (ev.type) {
        case "status":
          useUI.getState().setStatus(ev.text);
          break;
        case "phase":
          session.status = ev.status;
          patch({ research: summary() });
          persist();
          break;
        case "plan":
          session.questions = ev.questions.map((q) => ({
            ...q,
            queries: q.queries ? [...q.queries] : undefined,
            sourceIds: q.sourceIds ? [...q.sourceIds] : undefined,
          }));
          patch({ research: summary() });
          persist();
          break;
        case "question": {
          const q = session.questions.find((x) => x.id === ev.id);
          if (!q) break;
          Object.assign(q, ev.patch);
          patch({ research: summary() });
          persist();
          break;
        }
        case "source": {
          const i = session.sources.findIndex((s) => s.id === ev.source.id);
          if (i >= 0) session.sources[i] = ev.source;
          else session.sources.push(ev.source);
          patch({
            sources: [...session.sources]
              .sort((a, b) => a.n - b.n)
              .map(({ title, url, snippet }) => ({ title, url, snippet })),
            research: summary(),
          });
          persist();
          break;
        }
        case "notes":
          session.notes.push(...ev.notes);
          patch({ research: summary() });
          persist();
          break;
        case "thinking":
          thinking += ev.text;
          useUI.getState().setStatus(null);
          schedule();
          break;
        case "content":
          content += ev.text;
          useUI.getState().setStatus(null);
          schedule();
          break;
        case "done":
          content = ev.report || content;
          session.report = content;
          session.status = "done";
          session.stats = ev.stats;
          session.error = undefined;
          finalized = true;
          patch({ content, stats: ev.stats, error: undefined, research: summary() });
          useUI.getState().setStatus(null);
          persist();
          break;
        case "error":
          session.status = "error";
          session.error = ev.message;
          finalized = true;
          patch({ error: ev.message, research: summary() });
          persist();
          break;
      }
    });
  } catch (e) {
    const aborted = signal.aborted || (e instanceof DOMException && e.name === "AbortError");
    if (aborted) {
      session.status = "stopped";
      patch({ research: summary() });
    } else {
      const msg = e instanceof Error ? e.message : String(e);
      session.status = "error";
      session.error = msg;
      patch({ error: msg, research: summary() });
    }
  } finally {
    if (timer) clearTimeout(timer);
    flush();
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (!finalized && session.status !== "error") {
      session.status = "stopped";
      patch({ research: summary() });
    }
    session.updatedAt = Date.now();
    try {
      await putResearch(snapshotSession(session));
    } catch (e) {
      console.warn("[research] could not save session", e);
    }
    endRun(controller);
    useUI.getState().setGenerating(null);
    useUI.getState().setStatus(null);
  }
}
