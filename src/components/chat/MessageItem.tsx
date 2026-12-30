"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { Markdown } from "./Markdown";
import MessageAttachments from "./MessageAttachments";
import { ThinkingBlock } from "./ThinkingBlock";
import { SourcesList } from "./SourcesList";
import ResearchCard from "./ResearchCard";
import { editAndResend, regenerate } from "@/lib/chatRunner";
import { copyText, linkCitations } from "@/lib/utils";
import { useChats } from "@/store/chats";
import { useUI } from "@/store/ui";
import type { Message } from "@/lib/types";

interface Props {
  chatId: string;
  message: Message;
  isLast: boolean;
}

function MessageItemImpl({ chatId, message, isLast }: Props) {
  const busy = useUI((s) => s.generating?.messageId === message.id);
  const anyBusy = useUI((s) => !!s.generating);
  const status = useUI((s) => (s.generating?.messageId === message.id ? s.status : null));
  const selectVariant = useChats((s) => s.selectVariant);
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const editRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!editing) return;
    const el = editRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 260) + "px";
  }, [editing]);

  const onCopy = async () => {
    if (await copyText(message.content)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const copyBtn = (
    <button className="icon-btn" title="Copy" onClick={onCopy}>
      {copied ? <Icon.Check /> : <Icon.Copy />}
    </button>
  );

  const saveEdit = () => {
    if (anyBusy) return;
    if (!draft.trim() && !message.attachments?.length) return;
    setEditing(false);
    void editAndResend(chatId, message.id, draft);
  };

  if (message.role === "user") {
    return (
      <div className="msg user">
        <MessageAttachments attachments={message.attachments} />
        {editing ? (
          <div className="edit-box">
            <textarea
              ref={editRef}
              value={draft}
              rows={2}
              placeholder="Message"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  setEditing(false);
                }
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  saveEdit();
                }
              }}
            />
            <div className="edit-actions">
              <span className="edit-hint">Later turns will be replaced</span>
              <button className="btn subtle" onClick={() => setEditing(false)}>
                Cancel
              </button>
              <button
                className="btn"
                disabled={!draft.trim() && !message.attachments?.length}
                onClick={saveEdit}
              >
                Save &amp; resend
              </button>
            </div>
          </div>
        ) : (
          <>
            {message.content && <div className="bubble">{message.content}</div>}
            <div className="msg-actions">
              {message.content && copyBtn}
              <button
                className="icon-btn"
                title="Edit and resend"
                disabled={anyBusy}
                onClick={() => {
                  setDraft(message.content);
                  setEditing(true);
                }}
              >
                <Icon.Pencil />
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  const hasText = !!message.content;
  const text = message.sources?.length
    ? linkCitations(message.content, message.sources.map((s) => s.url))
    : message.content;

  const variants = message.variants ?? [];
  const active = Math.min(
    message.activeVariant ?? Math.max(0, variants.length - 1),
    Math.max(0, variants.length - 1)
  );
  const total = variants.length;
  const stats = [
    message.model,
    message.stats?.tokensPerSec
      ? `${message.stats.tokensPerSec.toFixed(1)} tok/s`
      : null,
    message.trimmed
      ? `${message.trimmed} older message${message.trimmed === 1 ? "" : "s"} omitted`
      : null,
  ].filter(Boolean);

  return (
    <div className="msg assistant">
      <MessageAttachments attachments={message.attachments} />
      {message.thinking && <ThinkingBlock text={message.thinking} streaming={busy && !hasText} />}

      {message.searchQuery && !message.research && (
        <SourcesList query={message.searchQuery} sources={message.sources ?? []} error={message.searchError} />
      )}

      {message.research && <ResearchCard message={message} />}

      {busy && status && !hasText && (
        <div className="status">
          <span className="spinner" />
          {status}
        </div>
      )}

      {busy && !hasText && !message.thinking && !status && (
        <div className="typing" aria-label="Generating">
          <i /><i /><i />
        </div>
      )}

      {hasText && <Markdown text={text} />}

      {message.error && (
        <div className="error-box">
          <Icon.Alert width={15} height={15} />
          <span>{message.error}</span>
        </div>
      )}

      {!busy && (hasText || message.error || isLast) && (
        <div className="msg-actions">
          {hasText && copyBtn}
          {isLast && !anyBusy && (
            <button
              className="icon-btn"
              title="Regenerate — keeps this answer as a version"
              onClick={() => regenerate(chatId, message.id)}
            >
              <Icon.Refresh />
            </button>
          )}
          {total > 1 && (
            <div className="variants" title={`Answer ${active + 1} of ${total}`}>
              <button
                className="prev"
                disabled={anyBusy || active <= 0}
                title="Previous version"
                onClick={() => selectVariant(chatId, message.id, active - 1)}
              >
                <Icon.ChevronRight width={14} height={14} />
              </button>
              <span>{active + 1}/{total}</span>
              <button
                disabled={anyBusy || active >= total - 1}
                title="Next version"
                onClick={() => selectVariant(chatId, message.id, active + 1)}
              >
                <Icon.ChevronRight width={14} height={14} />
              </button>
            </div>
          )}
          {stats.length ? <span className="stats">{stats.join(" · ")}</span> : null}
        </div>
      )}
    </div>
  );
}

export const MessageItem = memo(MessageItemImpl);
