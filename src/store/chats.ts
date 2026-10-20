import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { appStorage } from "@/lib/storage";
import { dropChatAttachments } from "@/lib/attachments";
import { clearAttachments } from "@/lib/db";
import { uid } from "@/lib/utils";
import type { Chat, Message } from "@/lib/types";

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
  /** Remove a message and everything after it */
  truncateFrom: (chatId: string, msgId: string) => void;
  importChats: (chats: Chat[]) => number;
  clearAll: () => void;
}

const mapChat = (chats: Chat[], id: string, fn: (c: Chat) => Chat) =>
  chats.map((c) => (c.id === id ? fn(c) : c));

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
            messages: c.messages.map((m) => (m.id === msgId ? { ...m, ...patch } : m)),
          })),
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
