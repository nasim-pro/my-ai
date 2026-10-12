import type { StateStorage } from "zustand/middleware";

/**
 * localStorage with debounced writes, so streaming tokens don't hammer the disk.
 * Swap this for IndexedDB (or an API) later without touching the stores.
 */
function createDebouncedStorage(delay = 400): StateStorage {
  const pending = new Map<string, string>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const isBrowser = typeof window !== "undefined";

  const flush = () => {
    timer = null;
    for (const [k, v] of pending) {
      try {
        localStorage.setItem(k, v);
      } catch (e) {
        console.warn("[storage] write failed (quota?)", e);
      }
    }
    pending.clear();
  };

  if (isBrowser) {
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
    });
  }

  return {
    getItem: (k) => (isBrowser ? pending.get(k) ?? localStorage.getItem(k) : null),
    setItem: (k, v) => {
      pending.set(k, v);
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, delay);
    },
    removeItem: (k) => {
      pending.delete(k);
      if (isBrowser) localStorage.removeItem(k);
    },
  };
}

export const appStorage = createDebouncedStorage();
