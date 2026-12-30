"use client";

import { useEffect, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icons";
import { cx } from "@/lib/utils";
import { useSettings } from "@/store/settings";
import { useUI, type SettingsTab } from "@/store/ui";
import type { ThemeMode } from "@/lib/types";
import ChatTab from "./ChatTab";
import DataTab from "./DataTab";
import ModelsTab from "./ModelsTab";
import ResearchTab from "./ResearchTab";
import SearchTab from "./SearchTab";
import { Field, Segmented } from "./fields";

function AppearanceTab() {
  const { settings, update } = useSettings();
  return (
    <Field label="Theme">
      <Segmented<ThemeMode>
        value={settings.theme}
        onChange={(v) => update({ theme: v })}
        options={[
          { value: "system", label: "System" },
          { value: "light", label: "Light" },
          { value: "dark", label: "Dark" },
        ]}
      />
    </Field>
  );
}

/** Add a new settings page: write a component, then add a row here. */
const TABS: { id: SettingsTab; label: string; render: () => ReactNode }[] = [
  { id: "models", label: "Models", render: () => <ModelsTab /> },
  { id: "chat", label: "Chat", render: () => <ChatTab /> },
  { id: "search", label: "Web search", render: () => <SearchTab /> },
  { id: "research", label: "Deep research", render: () => <ResearchTab /> },
  { id: "appearance", label: "Appearance", render: () => <AppearanceTab /> },
  { id: "data", label: "Data", render: () => <DataTab /> },
];

export default function SettingsModal() {
  const open = useUI((s) => s.settingsOpen);
  const tab = useUI((s) => s.settingsTab);
  const setTab = useUI((s) => s.setSettingsTab);
  const close = useUI((s) => s.closeSettings);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  if (!open) return null;
  const active = TABS.find((t) => t.id === tab) ?? TABS[0];

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Settings">
        <div className="modal-head">
          <h2>Settings</h2>
          <button className="icon-btn" onClick={close} title="Close">
            <Icon.X />
          </button>
        </div>
        <div className="modal-body">
          <div className="tabs" role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={t.id === active.id}
                className={cx("tab", t.id === active.id && "on")}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="tab-panel">{active.render()}</div>
        </div>
      </div>
    </div>
  );
}
