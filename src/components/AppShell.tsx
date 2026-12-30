"use client";

import { useEffect, useState } from "react";
import ChatView from "./chat/ChatView";
import SettingsModal from "./settings/SettingsModal";
import Sidebar from "./sidebar/Sidebar";
import { pruneAttachments, pruneResearch } from "@/lib/db";
import { useChats } from "@/store/chats";
import { useSettings } from "@/store/settings";
import { useUI } from "@/store/ui";

export default function AppShell() {
  const [ready, setReady] = useState(false);
  const theme = useSettings((s) => s.settings.theme);
  const sidebarOpen = useUI((s) => s.sidebarOpen);
  const setSidebar = useUI((s) => s.setSidebar);

  // Load saved chats + settings from IndexedDB, then fetch the model list
  useEffect(() => {
    (async () => {
      await Promise.all([useSettings.persist.rehydrate(), useChats.persist.rehydrate()]);
      if (window.innerWidth < 860) useUI.getState().setSidebar(false);
      setReady(true);
      void useUI.getState().loadModels();
      // Drop files left behind by deleted chats / removed messages.
      void pruneAttachments(useChats.getState().chats).catch((e) =>
        console.warn("[db] attachment cleanup failed", e)
      );
      // Drop research runs no message points at any more.
      void pruneResearch(useChats.getState().chats).catch((e) =>
        console.warn("[db] research cleanup failed", e)
      );
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme = theme === "system" ? (mq.matches ? "dark" : "light") : theme;
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme, ready]);

  if (!ready) return <div className="app" />;

  return (
    <div className="app">
      <Sidebar />
      {sidebarOpen && <div className="scrim" onClick={() => setSidebar(false)} />}
      <main className="main">
        <ChatView />
      </main>
      <SettingsModal />
    </div>
  );
}
