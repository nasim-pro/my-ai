import { useChats } from "@/store/chats";
import { useSettings } from "@/store/settings";
import { useUI } from "@/store/ui";
import { blobToBase64, saveChatAttachments, toMessageAttachments } from "./attachments";
import { abortRun, beginRun, endRun } from "./cancel";
import { contextBudget, trimHistory } from "./context";
import { getAttachment } from "./db";
import { resolveEmbeddingModel } from "./rag/embed";
import { hasChatDocs, retrieveDocs } from "./rag/retrieve";
import { runResearch } from "./researchRunner";
import { readNdjson } from "./stream";
import { uid } from "./utils";
import type { Attachment, ChatRequest, Message, StreamEvent } from "./types";

const makeMessage = (role: Message["role"], content: string, extra: Partial<Message> = {}): Message => ({
  id: uid(),
  role,
  content,
  createdAt: Date.now(),
  ...extra,
});

export function stopGeneration() {
  abortRun();
}

export async function sendMessage(text: string, attachments: Attachment[] = []) {
  const ui = useUI.getState();
  const trimmed = text.trim();
  if ((!trimmed && !attachments.length) || ui.generating) return;

  const { model } = useSettings.getState().settings;
  if (!model) {
    ui.openSettings("models");
    return;
  }

  const chats = useChats.getState();
  const chatId = chats.activeId ?? chats.createChat();

  // Files live in IndexedDB, not in the chat JSON. Save before the message
  // exists so the runner can retrieve from them straight away.
  if (attachments.length) {
    try {
      await saveChatAttachments(chatId, attachments);
    } catch (e) {
      console.warn("[chat] could not save attachments", e);
    }
  }

  const meta = toMessageAttachments(attachments);
  const bot = makeMessage("assistant", "", { model });
  useChats.getState().addMessages(chatId, [
    makeMessage("user", trimmed, meta.length ? { attachments: meta } : {}),
    bot,
  ]);
  await run(chatId, bot.id);
}

/** Re-answer: keep the old answer as a version and generate a new one. */
export async function regenerate(chatId: string, assistantId: string) {
  if (useUI.getState().generating) return;
  const { model } = useSettings.getState().settings;
  if (!model) return useUI.getState().openSettings("models");

  const chat = useChats.getState().chats.find((c) => c.id === chatId);
  const index = chat?.messages.findIndex((m) => m.id === assistantId) ?? -1;
  const target = index >= 0 ? chat?.messages[index] : undefined;
  const lastUser =
    index > 0 ? [...(chat?.messages.slice(0, index) ?? [])].reverse().find((m) => m.role === "user") : undefined;
  const isResearch = !!target?.research || !!target?.researchId || lastUser?.mode === "research";

  useChats.getState().addVariant(chatId, assistantId);
  if (isResearch) await runResearch(chatId, assistantId);
  else await run(chatId, assistantId);
}

/** Edit a previous user message, drop the turns after it, and ask again. */
export async function editAndResend(chatId: string, userMessageId: string, text: string) {
  if (useUI.getState().generating) return;
  const { model } = useSettings.getState().settings;
  if (!model) return useUI.getState().openSettings("models");

  const chat = useChats.getState().chats.find((c) => c.id === chatId);
  const message = chat?.messages.find((m) => m.id === userMessageId);
  if (!message || message.role !== "user") return;
  if (!text.trim() && !message.attachments?.length) return;

  useChats.getState().editMessage(chatId, userMessageId, text);
  const bot = makeMessage("assistant", "", { model });
  useChats.getState().addMessages(chatId, [bot]);
  if (message.mode === "research") await runResearch(chatId, bot.id);
  else await run(chatId, bot.id);
}

async function run(chatId: string, botId: string) {
  const { settings } = useSettings.getState();
  const chat = useChats.getState().chats.find((c) => c.id === chatId);
  if (!chat) return;

  const botIndex = chat.messages.findIndex((m) => m.id === botId);
  const source = chat.messages
    .slice(0, botIndex)
    // a message can be image-only: keep it if it has attachments
    .filter((m) => !m.error && (m.content.trim() || m.attachments?.length));

  const lastUser = [...source].reverse().find((m) => m.role === "user");

  const ui = useUI.getState();
  ui.setGenerating({ chatId, messageId: botId });
  ui.setStatus(null);
  const controller = beginRun();

  const patch = (p: Partial<Message>) => useChats.getState().updateMessage(chatId, botId, p);

  // Fit the conversation into the model's window. Old turns are dropped and
  // counted so the UI can say so, rather than silently squeezing out the
  // system prompt or the newest question.
  const hasDocs = await hasChatDocs(chatId).catch(() => false);
  const budget = contextBudget(settings.numCtx, {
    search: settings.searchMode !== "off",
    docs: hasDocs,
  });
  const fitting = trimHistory(source, budget);
  if (fitting.dropped) patch({ trimmed: fitting.dropped });
  const history = fitting.messages.map((m) => ({ role: m.role, content: m.content }));

  // Batch token updates so we re-render ~20x/second instead of per token
  let content = "";
  let thinking = "";
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    timer = null;
    patch({ content, thinking: thinking || undefined });
  };
  const schedule = () => {
    if (!timer) timer = setTimeout(flush, 50);
  };

  // ---- attached files: retrieve document excerpts, encode images ----
  let docs: { name: string; text: string }[] = [];
  const images: string[] = [];

  if (lastUser) {
    try {
      if (hasDocs) {
        ui.setStatus("Reading your attached files…");
        const embedding = resolveEmbeddingModel(
          settings.embeddingModel,
          useUI.getState().embeddingModels.map((m) => m.name)
        );
        docs = await retrieveDocs(chatId, lastUser.content || "summarize the attached files", {
          embeddingModel: embedding,
          host: settings.host || undefined,
        });
        if (docs.length) {
          ui.setStatus(`Using ${docs.length} attached file${docs.length === 1 ? "" : "s"}…`);
        } else {
          ui.setStatus(null);
        }
      }
    } catch (e) {
      console.warn("[chat] document retrieval failed", e);
      ui.setStatus(null);
    }

    const imageIds = (lastUser.attachments ?? [])
      .filter((a) => a.kind === "image")
      .map((a) => a.id);
    for (const id of imageIds) {
      try {
        const att = await getAttachment(id);
        if (att?.blob) images.push(await blobToBase64(att.blob));
      } catch (e) {
        console.warn("[chat] could not load image attachment", e);
      }
    }
  }

  // Images travel with the most recent user turn (also on regenerate).
  const requestMessages: ChatRequest["messages"] = history.map((m) => ({ ...m }));
  if (images.length) {
    const lastIndex = requestMessages.map((m) => m.role).lastIndexOf("user");
    if (lastIndex >= 0) requestMessages[lastIndex] = { ...requestMessages[lastIndex], images };
  }

  const req: ChatRequest = {
    messages: requestMessages,
    model: settings.model,
    host: settings.host || undefined,
    docs: docs.length ? docs : undefined,
    settings: {
      think: settings.think,
      searchMode: settings.searchMode,
      searchProvider: settings.searchProvider,
      maxResults: settings.maxResults,
      readPages: settings.readPages,
      systemPrompt: settings.systemPrompt,
      temperature: settings.temperature,
      numCtx: settings.numCtx,
      keepAlive: settings.keepAlive,
    },
  };

  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
      signal: controller.signal,
    });
    if (!res.ok || !res.body) {
      const msg = await res.text().catch(() => "");
      throw new Error(msg || `Request failed (${res.status})`);
    }

    await readNdjson<StreamEvent>(res.body, (ev) => {
      switch (ev.type) {
        case "status":
          useUI.getState().setStatus(ev.text);
          break;
        case "search":
          patch({
            searchQuery: ev.query,
            sources: ev.sources,
            searchError: ev.error,
          });
          useUI.getState().setStatus(null);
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
          patch({ stats: ev.stats });
          break;
        case "error":
          patch({ error: ev.message });
          break;
      }
    });
  } catch (e) {
    const aborted = e instanceof DOMException && e.name === "AbortError";
    if (!aborted) patch({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    if (timer) clearTimeout(timer);
    flush();
    endRun(controller);
    useUI.getState().setGenerating(null);
    useUI.getState().setStatus(null);
  }
}
