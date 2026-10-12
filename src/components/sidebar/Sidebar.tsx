"use client";

import { memo, useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { stopGeneration } from "@/lib/chatRunner";
import { cx, groupChats } from "@/lib/utils";
import { useChats } from "@/store/chats";
import { useUI } from "@/store/ui";
import type { Chat } from "@/lib/types";

const closeOnMobile = () => {
  if (window.innerWidth < 860) useUI.getState().setSidebar(false);
};

const ChatItem = memo(function ChatItem({ chat, active, busy }: { chat: Chat; active: boolean; busy: boolean }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(chat.title);

  const commit = () => {
    useChats.getState().renameChat(chat.id, title);
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="chat-item active">
        <input
          className="rename"
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setEditing(false);
          }}
        />
      </div>
    );
  }

  return (
    <div
      className={cx("chat-item", active && "active")}
      role="button"
      tabIndex={0}
      onClick={() => {
        useChats.getState().selectChat(chat.id);
        closeOnMobile();
      }}
      onKeyDown={(e) => e.key === "Enter" && useChats.getState().selectChat(chat.id)}
    >
      {chat.pinned && <Icon.Pin width={12} height={12} className="pin" />}
      <span className="chat-title">{chat.title}</span>
      {busy && <span className="spinner small" />}
      <span className="chat-actions" onClick={(e) => e.stopPropagation()}>
        <button className="icon-btn sm" title={chat.pinned ? "Unpin" : "Pin"} onClick={() => useChats.getState().togglePin(chat.id)}>
          <Icon.Pin width={13} height={13} />
        </button>
        <button
          className="icon-btn sm"
          title="Rename"
          onClick={() => {
            setTitle(chat.title);
            setEditing(true);
          }}
        >
          <Icon.Pencil width={13} height={13} />
        </button>
        <button
          className="icon-btn sm danger"
          title="Delete"
          onClick={() => {
            if (!window.confirm(`Delete “${chat.title}”?`)) return;
            if (useUI.getState().generating?.chatId === chat.id) stopGeneration();
            useChats.getState().deleteChat(chat.id);
          }}
        >
          <Icon.Trash width={13} height={13} />
        </button>
      </span>
    </div>
  );
});

export default function Sidebar() {
  const chats = useChats((s) => s.chats);
  const activeId = useChats((s) => s.activeId);
  const startNew = useChats((s) => s.startNew);
  const open = useUI((s) => s.sidebarOpen);
  const toggle = useUI((s) => s.toggleSidebar);
  const generating = useUI((s) => s.generating);
  const openSettings = useUI((s) => s.openSettings);
  const [q, setQ] = useState("");

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = needle
      ? chats.filter(
          (c) =>
            c.title.toLowerCase().includes(needle) ||
            c.messages.some((m) => m.content.toLowerCase().includes(needle))
        )
      : chats;
    return groupChats(list);
  }, [chats, q]);

  return (
    <aside className={cx("sidebar", !open && "closed")}>
      <div className="sidebar-top">
        <span className="brand">My AI</span>
        <button className="icon-btn" title="Close sidebar" onClick={toggle}>
          <Icon.Panel />
        </button>
      </div>

      <button
        className="new-chat"
        onClick={() => {
          startNew();
          closeOnMobile();
        }}
      >
        <Icon.Plus /> New chat
      </button>

      <div className="search-box">
        <Icon.Search width={14} height={14} />
        <input placeholder="Search chats" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <nav className="chat-list">
        {groups.length === 0 && (
          <p className="muted small pad">{q ? "No chats match your search." : "Your chats will show up here."}</p>
        )}
        {groups.map((g) => (
          <div key={g.label} className="group">
            <div className="group-label">{g.label}</div>
            {g.chats.map((c) => (
              <ChatItem key={c.id} chat={c} active={c.id === activeId} busy={generating?.chatId === c.id} />
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <button className="side-btn" onClick={() => openSettings()}>
          <Icon.Sliders /> Settings
        </button>
      </div>
    </aside>
  );
}
