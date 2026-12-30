import { create } from "zustand";
import { useSettings } from "./settings";
import type { ModelInfo } from "@/lib/types";

export type SettingsTab = "models" | "chat" | "search" | "research" | "appearance" | "data";

interface UIState {
  sidebarOpen: boolean;
  settingsOpen: boolean;
  settingsTab: SettingsTab;
  generating: { chatId: string; messageId: string } | null;
  status: string | null;
  models: ModelInfo[];
  embeddingModels: ModelInfo[];
  modelsLoading: boolean;
  modelsError: string | null;

  setSidebar: (open: boolean) => void;
  toggleSidebar: () => void;
  openSettings: (tab?: SettingsTab) => void;
  closeSettings: () => void;
  setSettingsTab: (tab: SettingsTab) => void;
  setGenerating: (g: UIState["generating"]) => void;
  setStatus: (s: string | null) => void;
  loadModels: () => Promise<void>;
}

export const useUI = create<UIState>()((set, get) => ({
  sidebarOpen: true,
  settingsOpen: false,
  settingsTab: "models",
  generating: null,
  status: null,
  models: [],
  embeddingModels: [],
  modelsLoading: false,
  modelsError: null,

  setSidebar: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set({ sidebarOpen: !get().sidebarOpen }),
  openSettings: (tab) => set({ settingsOpen: true, settingsTab: tab ?? get().settingsTab }),
  closeSettings: () => set({ settingsOpen: false }),
  setSettingsTab: (tab) => set({ settingsTab: tab }),
  setGenerating: (generating) => set({ generating }),
  setStatus: (status) => set({ status }),

  loadModels: async () => {
    set({ modelsLoading: true, modelsError: null });
    const { host, model } = useSettings.getState().settings;
    try {
      const res = await fetch(`/api/models?host=${encodeURIComponent(host)}`);
      const data = (await res.json()) as {
        models: ModelInfo[];
        embeddingModels?: ModelInfo[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      set({
        models: data.models,
        embeddingModels: data.embeddingModels ?? [],
        modelsLoading: false,
      });
      if (!data.models.some((m) => m.name === model)) {
        useSettings.getState().update({ model: data.models[0]?.name ?? "" });
      }
    } catch (e) {
      set({
        models: [],
        embeddingModels: [],
        modelsLoading: false,
        modelsError: e instanceof Error ? e.message : String(e),
      });
    }
  },
}));
