import type { Attachment, ResearchSession } from "./types";

/**
 * Tiny IndexedDB layer. Three stores:
 *   kv          – the zustand persist blobs (chats, settings)
 *   attachments – files, extracted text and embeddings, indexed by chat
 *   research    – deep research plans, sources, notes and final reports
 *
 * Deliberately dependency-free and browser-only. Everything runs on the
 * user's machine, same as the rest of the app.
 */

const DB_NAME = "my-ai";
const DB_VERSION = 2;
export const KV_STORE = "kv";
export const ATTACHMENT_STORE = "attachments";
export const RESEARCH_STORE = "research";

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is not available in this environment"));
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(KV_STORE)) db.createObjectStore(KV_STORE);
        if (!db.objectStoreNames.contains(ATTACHMENT_STORE)) {
          const store = db.createObjectStore(ATTACHMENT_STORE, { keyPath: "id" });
          store.createIndex("byChat", "chatId");
        }
        if (!db.objectStoreNames.contains(RESEARCH_STORE)) {
          const store = db.createObjectStore(RESEARCH_STORE, { keyPath: "id" });
          store.createIndex("byChat", "chatId");
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("Could not open IndexedDB"));
      req.onblocked = () => reject(new Error("IndexedDB is blocked by another tab"));
    });
  }
  return dbPromise;
}

function req<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const r = run(tx.objectStore(store));
        r.onsuccess = () => resolve(r.result as T);
        r.onerror = () => reject(r.error ?? new Error("IndexedDB request failed"));
      })
  );
}

/* ---------- key/value (zustand persist) ---------- */

export const kvGet = (key: string) => req<string | undefined>(KV_STORE, "readonly", (s) => s.get(key));
export const kvSet = (key: string, value: string) => req<IDBValidKey>(KV_STORE, "readwrite", (s) => s.put(value, key));
export const kvRemove = (key: string) => req<undefined>(KV_STORE, "readwrite", (s) => s.delete(key));

/* ---------- attachments ---------- */

export type StoredAttachment = Attachment & { blob?: Blob };

export async function putAttachments(atts: StoredAttachment[]): Promise<void> {
  if (!atts.length) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ATTACHMENT_STORE, "readwrite");
    const store = tx.objectStore(ATTACHMENT_STORE);
    for (const a of atts) store.put(a);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not save attachments"));
  });
}

export const getAttachment = (id: string) =>
  req<StoredAttachment | undefined>(ATTACHMENT_STORE, "readonly", (s) => s.get(id));

export const getAttachmentsByChat = (chatId: string) =>
  req<StoredAttachment[]>(ATTACHMENT_STORE, "readonly", (s) =>
    s.index("byChat").getAll(chatId)
  );

export const getAllAttachments = () =>
  req<StoredAttachment[]>(ATTACHMENT_STORE, "readonly", (s) => s.getAll());

export async function deleteAttachments(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ATTACHMENT_STORE, "readwrite");
    const store = tx.objectStore(ATTACHMENT_STORE);
    for (const id of ids) store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not delete attachments"));
  });
}

export async function deleteAttachmentsForChat(chatId: string): Promise<void> {
  const items = await getAttachmentsByChat(chatId);
  await deleteAttachments(items.map((a) => a.id));
}

export const clearAttachments = () =>
  req<undefined>(ATTACHMENT_STORE, "readwrite", (s) => s.clear());

/* ---------- deep research sessions ---------- */

export const putResearch = (session: ResearchSession) =>
  req<IDBValidKey>(RESEARCH_STORE, "readwrite", (s) => s.put(session));

export async function putResearchMany(sessions: ResearchSession[]): Promise<void> {
  if (!sessions.length) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(RESEARCH_STORE, "readwrite");
    const store = tx.objectStore(RESEARCH_STORE);
    for (const r of sessions) store.put(r);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not save research sessions"));
  });
}

export const getResearch = (id: string) =>
  req<ResearchSession | undefined>(RESEARCH_STORE, "readonly", (s) => s.get(id));

export const getResearchByChat = (chatId: string) =>
  req<ResearchSession[]>(RESEARCH_STORE, "readonly", (s) => s.index("byChat").getAll(chatId));

export const getAllResearch = () =>
  req<ResearchSession[]>(RESEARCH_STORE, "readonly", (s) => s.getAll());

export async function deleteResearch(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(RESEARCH_STORE, "readwrite");
    const store = tx.objectStore(RESEARCH_STORE);
    for (const id of ids) store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Could not delete research sessions"));
  });
}

export async function deleteResearchForChat(chatId: string): Promise<void> {
  const items = await getResearchByChat(chatId);
  await deleteResearch(items.map((r) => r.id));
}

export const clearResearch = () =>
  req<undefined>(RESEARCH_STORE, "readwrite", (s) => s.clear());

/** Remove research runs that no message (including archived variants) points at. */
export async function pruneResearch(
  chats: { id: string; messages: { researchId?: string; research?: { id?: string }; variants?: { researchId?: string; research?: { id?: string } }[] }[] }[]
): Promise<number> {
  if (!chats.length) return 0;
  const chatIds = new Set(chats.map((c) => c.id));
  const live = new Set<string>();
  for (const c of chats) {
    for (const m of c.messages) {
      if (m.researchId) live.add(m.researchId);
      if (m.research?.id) live.add(m.research.id);
      for (const v of m.variants ?? []) {
        if (v.researchId) live.add(v.researchId);
        if (v.research?.id) live.add(v.research.id);
      }
    }
  }
  const all = await getAllResearch();
  const stale = all.filter((r) => !chatIds.has(r.chatId) || !live.has(r.id)).map((r) => r.id);
  await deleteResearch(stale);
  return stale.length;
}

/**
 * Remove attachment rows that no chat/message points at any more.
 * Documents live for the lifetime of their chat; images are referenced by messages.
 */
export async function pruneAttachments(chats: { id: string; messages: { attachments?: { id: string }[] }[] }[]): Promise<number> {
  // Never wipe files because hydration failed and produced an empty list.
  if (!chats.length) return 0;
  const chatIds = new Set(chats.map((c) => c.id));
  const imageIds = new Set(
    chats.flatMap((c) => c.messages.flatMap((m) => (m.attachments ?? []).map((a) => a.id)))
  );
  const all = await getAllAttachments();
  const stale = all
    .filter((a) => !a.chatId || !chatIds.has(a.chatId) || (a.kind === "image" && !imageIds.has(a.id)))
    .map((a) => a.id);
  await deleteAttachments(stale);
  return stale.length;
}
