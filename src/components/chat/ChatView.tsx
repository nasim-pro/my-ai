"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { useChats } from "@/store/chats";
import { useUI } from "@/store/ui";
import ChatFiles from "./ChatFiles";
import Composer from "./Composer";
import EmptyState from "./EmptyState";
import MessageList from "./MessageList";
import ModelSelect from "./ModelSelect";

export default function ChatView() {
  const chat = useChats((s) => s.chats.find((c) => c.id === s.activeId) ?? null);
  const sidebarOpen = useUI((s) => s.sidebarOpen);
  const toggleSidebar = useUI((s) => s.toggleSidebar);
  const openSettings = useUI((s) => s.openSettings);
  const startNew = useChats((s) => s.startNew);
  const [filesOpen, setFilesOpen] = useState(false);

  return (
    <section className="chat">
      <header className="topbar">
        {!sidebarOpen && (
          <>
            <button className="icon-btn" title="Open sidebar" onClick={toggleSidebar}>
              <Icon.Panel />
            </button>
            <button className="icon-btn" title="New chat" onClick={startNew}>
              <Icon.Plus />
            </button>
          </>
        )}
        <ModelSelect />
        <span className="grow" />
        {chat && (
          <button
            className="icon-btn"
            title="Attached files"
            onClick={() => setFilesOpen(true)}
          >
            <Icon.FileText />
          </button>
        )}
        <button className="icon-btn" title="Settings" onClick={() => openSettings()}>
          <Icon.Sliders />
        </button>
      </header>

      {chat && chat.messages.length ? <MessageList chat={chat} /> : <EmptyState />}
      <Composer chatId={chat?.id ?? null} />
      {chat && <ChatFiles chat={chat} open={filesOpen} onClose={() => setFilesOpen(false)} />}
    </section>
  );
}
