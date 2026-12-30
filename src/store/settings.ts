import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { appStorage } from "@/lib/storage";
import type { Settings } from "@/lib/types";

export const DEFAULT_SETTINGS: Settings = {
  host: "",
  model: "",
  think: false,
  searchMode: "auto",
  searchProvider: "duckduckgo",
  maxResults: 5,
  readPages: true,
  systemPrompt: "",
  temperature: 0.7,
  numCtx: 8192,
  keepAlive: "5m",
  theme: "system",
  embeddingModel: "",
  researchDepth: "standard",
  researchSources: 4,
  researchFollowups: true,
};

interface SettingsState {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      settings: DEFAULT_SETTINGS,
      update: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
      reset: () => set({ settings: DEFAULT_SETTINGS }),
    }),
    {
      name: "myai-settings",
      version: 1,
      storage: createJSONStorage(() => appStorage),
      skipHydration: true,
      // merge so newly added settings get defaults for existing users
      merge: (persisted, current) => {
        const p = persisted as Partial<SettingsState> | undefined;
        return { ...current, settings: { ...DEFAULT_SETTINGS, ...(p?.settings ?? {}) } };
      },
    }
  )
);
