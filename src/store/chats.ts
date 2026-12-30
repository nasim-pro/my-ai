import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { appStorage } from "@/lib/storage";
import { dropChatAttachments } from "@/lib/attachments";
import { clearAttachments, clearResearch, deleteResearchForChat } from "@/lib/db";
import { uid } from "@/lib/utils";
import type { Chat, Message, MessageVariant } from "@/lib/types";

const titleFrom = (text: string) => {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > 48 ? t.slice(0, 48).trimEnd() + "…" : t || "New chat";
};

const titleFor = (msg: Message) =>
  titleFrom(msg.content || msg.attachments?.[0]?.name || "");

interface ChatsState {
  chats: Chat[];
  activeId: string | null;
  createChat: () => string;
  /** Show the empty "new chat" screen; the chat is only created on first message */
  startNew: () => void;
  selectChat: (id: string) => void;
  deleteChat: (id: string) => void;
  renameChat: (id: string, title: string) => void;
  togglePin: (id: string) => void;
  addMessages: (chatId: string, msgs: Message[]) => void;
  updateMessage: (chatId: string, msgId: string, patch: Partial<Message>) => void;
  /** Archive the current answer and start a new empty version of it */
  addVariant: (chatId: string, msgId: string) => void;
  selectVariant: (chatId: string, msgId: string, index: number) => void;
  /** Replace a user message and drop everything that came after it */
  editMessage: (chatId: string, msgId: string, content: string) => void;
  /** Remove a message and everything after it */
  truncateFrom: (chatId: string, msgId: string) => void;
  importChats: (chats: Chat[]) => number;
  clearAll: () => void;
}

const mapChat = (chats: Chat[], id: string, fn: (c: Chat) => Chat) =>
  chats.map((c) => (c.id === id ? fn(c) : c));

const emptyAnswer: Partial<Message> = {
  content: "",
  thinking: undefined,
  stats: undefined,
  searchQuery: undefined,
  sources: undefined,
  searchError: undefined,
  error: undefined,
  trimmed: undefined,
  research: undefined,
  researchId: undefined,
};

const snapshot = (m: Message): MessageVariant => ({
  content: m.content,
  thinking: m.thinking,
  stats: m.stats,
  model: m.model,
  searchQuery: m.searchQuery,
  sources: m.sources,
  searchError: m.searchError,
  error: m.error,
  research: m.research,
  researchId: m.researchId,
  createdAt: m.createdAt,
});

export const useChats = create<ChatsState>()(
  persist(
    (set, get) => ({
      chats: [],
      activeId: null,

      createChat: () => {
        const now = Date.now();
        const chat: Chat = { id: uid(), title: "New chat", messages: [], createdAt: now, updatedAt: now };
        set((s) => ({ chats: [chat, ...s.chats], activeId: chat.id }));
        return chat.id;
      },
      startNew: () => set({ activeId: null }),
      selectChat: (id) => set({ activeId: id }),
      deleteChat: (id) => {
        set((s) => ({
          chats: s.chats.filter((c) => c.id !== id),
          activeId: s.activeId === id ? null : s.activeId,
        }));
        void dropChatAttachments(id).catch((e) => console.warn("[chats] attachment cleanup failed", e));
        void deleteResearchForChat(id).catch((e) => console.warn("[chats] research cleanup failed", e));
      },
      renameChat: (id, title) =>
        set((s) => ({ chats: mapChat(s.chats, id, (c) => ({ ...c, title: title.trim() || c.title })) })),
      togglePin: (id) =>
        set((s) => ({ chats: mapChat(s.chats, id, (c) => ({ ...c, pinned: !c.pinned })) })),

      addMessages: (chatId, msgs) =>
        set((s) => ({
          chats: mapChat(s.chats, chatId, (c) => {
            const firstUser = msgs.find((m) => m.role === "user");
            return {
              ...c,
              messages: [...c.messages, ...msgs],
              title: c.title === "New chat" && firstUser ? titleFor(firstUser) : c.title,
              updatedAt: Date.now(),
            };
          }),
        })),

      updateMessage: (chatId, msgId, patch) =>
        set((s) => ({
          chats: mapChat(s.chats, chatId, (c) => ({
            ...c,
            messages: c.messages.map((m) => {
              if (m.id !== msgId) return m;
              const next = { ...m, ...patch };
              if (m.variants?.length) {
                const active = Math.min(m.activeVariant ?? m.variants.length - 1, m.variants.length - 1);
                next.variants = m.variants.map((v, i) =>
                  i === active
                    ? {
                        ...v,
                        content: next.content,
                        thinking: next.thinking,
                        stats: next.stats,
                        model: next.model,
                        searchQuery: next.searchQuery,
                        sources: next.sources,
                        searchError: next.searchError,
                        error: next.error,
                        research: next.research,
                        researchId: next.researchId,
                      }
                    : v
                );
              }
              return next;
            }),
          })),
        })),

      addVariant: (chatId, msgId) =>
        set((s) => ({
          chats: mapChat(s.chats, chatId, (c) => ({
            ...c,
            updatedAt: Date.now(),
            messages: c.messages.map((m) => {
              if (m.id !== msgId) return m;
              const variants = (m.variants ?? []).map((v) => ({ ...v }));
              const active = m.activeVariant ?? Math.max(0, variants.length - 1);
              const hasContent = !!(m.content || m.thinking || m.error);

              if (hasContent) {
                if (variants.length) variants[Math.min(active, variants.length - 1)] = snapshot(m);
                else variants.push(snapshot(m));
                variants.push({ content: "", createdAt: Date.now() });
                return { ...m, ...emptyAnswer, variants, activeVariant: variants.length - 1 };
              }

              // Nothing to archive (stopped or errored with no output): retry in place.
              if (!variants.length) variants.push({ content: "", createdAt: Date.now() });
              return { ...m, ...emptyAnswer, variants, activeVariant: Math.min(active, variants.length - 1) };
            }),
          })),
        })),

      selectVariant: (chatId, msgId, index) =>
        set((s) => ({
          chats: mapChat(s.chats, chatId, (c) => ({
            ...c,
            messages: c.messages.map((m) => {
              const v = m.variants?.[index];
              if (m.id !== msgId || !v) return m;
              return {
                ...m,
                activeVariant: index,
                content: v.content,
                thinking: v.thinking,
                stats: v.stats,
                model: v.model,
                searchQuery: v.searchQuery,
                sources: v.sources,
                searchError: v.searchError,
                error: v.error,
                research: v.research,
                researchId: v.researchId,
                createdAt: v.createdAt,
              };
            }),
          })),
        })),

      editMessage: (chatId, msgId, content) =>
        set((s) => ({
          chats: mapChat(s.chats, chatId, (c) => {
            const i = c.messages.findIndex((m) => m.id === msgId);
            if (i < 0) return c;
            const previous = c.messages[i];
            const messages = c.messages.slice(0, i + 1);
            messages[i] = { ...previous, content: content.trim(), createdAt: Date.now() };
            // Keep an auto-generated title in sync with the first question.
            const retitle = i === 0 && c.title === titleFrom(previous.content);
            return {
              ...c,
              title: retitle ? titleFrom(content) || c.title : c.title,
              messages,
              updatedAt: Date.now(),
            };
          }),
        })),

      truncateFrom: (chatId, msgId) =>
        set((s) => ({
          chats: mapChat(s.chats, chatId, (c) => {
            const i = c.messages.findIndex((m) => m.id === msgId);
            return i < 0 ? c : { ...c, messages: c.messages.slice(0, i) };
          }),
        })),

      importChats: (incoming) => {
        const have = new Set(get().chats.map((c) => c.id));
        const fresh = incoming.filter((c) => c && c.id && Array.isArray(c.messages) && !have.has(c.id));
        if (fresh.length) set((s) => ({ chats: [...fresh, ...s.chats] }));
        return fresh.length;
      },
      clearAll: () => {
        set({ chats: [], activeId: null });
        void clearAttachments().catch((e) => console.warn("[chats] attachment cleanup failed", e));
        void clearResearch().catch((e) => console.warn("[chats] research cleanup failed", e));
      },
    }),
    {
      name: "myai-chats",
      version: 1,
      storage: createJSONStorage(() => appStorage),
      skipHydration: true,
      partialize: (s) => ({ chats: s.chats, activeId: s.activeId }),
    }
  )
);
