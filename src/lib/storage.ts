import type { StateStorage } from "zustand/middleware";
import { kvGet, kvRemove, kvSet } from "./db";

/**
 * zustand storage backed by IndexedDB, with debounced writes so streaming
 * tokens don't hammer the disk. Chats, settings and attachments all live in
 * IndexedDB now; localStorage is only read once to migrate older installs.
 */
function createIdbStorage(delay = 400): StateStorage {
  const pending = new Map<string, string>();
  const removed = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const isBrowser = typeof window !== "undefined";
  // If IndexedDB is blocked (private mode, odd browser), keep working on localStorage.
  let idbBroken = false;

  const flush = () => {
    timer = null;
    for (const key of removed) {
      if (idbBroken) localStorage.removeItem(key);
      else kvRemove(key).catch((e) => console.warn("[storage] delete failed", e));
    }
    removed.clear();
    for (const [key, value] of pending) {
      if (idbBroken) {
        try {
          localStorage.setItem(key, value);
        } catch (e) {
          console.warn("[storage] localStorage write failed", e);
        }
      } else {
        kvSet(key, value).catch((e) => console.warn("[storage] write failed", e));
      }
    }
    pending.clear();
  };

  if (isBrowser) {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
  }

  return {
    getItem: async (key) => {
      if (!idbBroken) {
        try {
          const queued = pending.get(key);
          if (queued != null) return queued;
          const value = await kvGet(key);
          if (value != null) return value;
        } catch (e) {
          idbBroken = true;
          console.warn("[storage] IndexedDB unavailable, falling back to localStorage", e);
        }
      }
      // One-time migration from the old localStorage store (or fallback storage).
      if (!isBrowser) return null;
      try {
        const legacy = localStorage.getItem(key);
        if (legacy != null) {
          if (!idbBroken) {
            await kvSet(key, legacy);
            localStorage.removeItem(key);
          }
          return legacy;
        }
      } catch {
        /* ignore unreadable legacy data */
      }
      return null;
    },
    setItem: (key, value) => {
      removed.delete(key);
      pending.set(key, value);
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, delay);
    },
    removeItem: (key) => {
      pending.delete(key);
      removed.add(key);
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, delay);
    },
  };
}

export const appStorage = createIdbStorage();
