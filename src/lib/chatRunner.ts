import { useChats } from "@/store/chats";
import { useSettings } from "@/store/settings";
import { useUI } from "@/store/ui";
import { readNdjson } from "./stream";
import { uid } from "./utils";
import type { ChatRequest, Message, StreamEvent } from "./types";

let controller: AbortController | null = null;

const makeMessage = (role: Message["role"], content: string, extra: Partial<Message> = {}): Message => ({
  id: uid(),
  role,
  content,
  createdAt: Date.now(),
  ...extra,
});

export function stopGeneration() {
  controller?.abort();
}

export async function sendMessage(text: string) {
  const ui = useUI.getState();
  const trimmed = text.trim();
  if (!trimmed || ui.generating) return;

  const { model } = useSettings.getState().settings;
  if (!model) {
    ui.openSettings("models");
    return;
  }

  const chats = useChats.getState();
  const chatId = chats.activeId ?? chats.createChat();
  const bot = makeMessage("assistant", "", { model });
  useChats.getState().addMessages(chatId, [makeMessage("user", trimmed), bot]);
  await run(chatId, bot.id);
}

/** Re-answer: drop the given assistant message (and anything after) and ask again. */
export async function regenerate(chatId: string, assistantId: string) {
  if (useUI.getState().generating) return;
  const { model } = useSettings.getState().settings;
  if (!model) return useUI.getState().openSettings("models");

  useChats.getState().truncateFrom(chatId, assistantId);
  const bot = makeMessage("assistant", "", { model });
  useChats.getState().addMessages(chatId, [bot]);
  await run(chatId, bot.id);
}

async function run(chatId: string, botId: string) {
  const { settings } = useSettings.getState();
  const chat = useChats.getState().chats.find((c) => c.id === chatId);
  if (!chat) return;

  const botIndex = chat.messages.findIndex((m) => m.id === botId);
  const history = chat.messages
    .slice(0, botIndex)
    .filter((m) => !m.error && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content }));

  const ui = useUI.getState();
  ui.setGenerating({ chatId, messageId: botId });
  ui.setStatus(null);
  controller = new AbortController();

  const patch = (p: Partial<Message>) => useChats.getState().updateMessage(chatId, botId, p);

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

  const req: ChatRequest = {
    messages: history,
    model: settings.model,
    host: settings.host || undefined,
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
    controller = null;
    useUI.getState().setGenerating(null);
    useUI.getState().setStatus(null);
  }
}
