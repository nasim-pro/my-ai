"use client";

import { memo, useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { Markdown } from "./Markdown";
import MessageAttachments from "./MessageAttachments";
import { ThinkingBlock } from "./ThinkingBlock";
import { SourcesList } from "./SourcesList";
import { regenerate } from "@/lib/chatRunner";
import { copyText, linkCitations } from "@/lib/utils";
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
  const [copied, setCopied] = useState(false);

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

  if (message.role === "user") {
    return (
      <div className="msg user">
        <MessageAttachments attachments={message.attachments} />
        {message.content && <div className="bubble">{message.content}</div>}
        <div className="msg-actions">{copyBtn}</div>
      </div>
    );
  }

  const hasText = !!message.content;
  const text = message.sources?.length
    ? linkCitations(message.content, message.sources.map((s) => s.url))
    : message.content;

  return (
    <div className="msg assistant">
      <MessageAttachments attachments={message.attachments} />
      {message.thinking && <ThinkingBlock text={message.thinking} streaming={busy && !hasText} />}

      {message.searchQuery && (
        <SourcesList query={message.searchQuery} sources={message.sources ?? []} error={message.searchError} />
      )}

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

      {!busy && (hasText || message.error) && (
        <div className="msg-actions">
          {hasText && copyBtn}
          {isLast && !anyBusy && (
            <button className="icon-btn" title="Regenerate" onClick={() => regenerate(chatId, message.id)}>
              <Icon.Refresh />
            </button>
          )}
          {message.stats?.tokensPerSec ? (
            <span className="stats">
              {message.model} · {message.stats.tokensPerSec.toFixed(1)} tok/s
            </span>
          ) : message.model ? (
            <span className="stats">{message.model}</span>
          ) : null}
        </div>
      )}
    </div>
  );
}

export const MessageItem = memo(MessageItemImpl);
