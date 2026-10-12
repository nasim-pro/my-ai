"use client";

import { useEffect, useRef } from "react";
import { MessageItem } from "./MessageItem";
import type { Chat } from "@/lib/types";

export default function MessageList({ chat }: { chat: Chat }) {
  const ref = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const last = chat.messages[chat.messages.length - 1];
  const tail = (last?.content.length ?? 0) + (last?.thinking?.length ?? 0);
  const count = chat.messages.length;

  const toBottom = () => ref.current?.scrollTo({ top: ref.current.scrollHeight });

  // switching chats or sending a message: always jump to the bottom
  useEffect(() => {
    stick.current = true;
    toBottom();
  }, [chat.id, count]);

  // while streaming: follow the text unless the reader scrolled up
  useEffect(() => {
    if (stick.current) toBottom();
  }, [tail]);

  const onScroll = () => {
    const el = ref.current;
    if (el) stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  return (
    <div className="messages" ref={ref} onScroll={onScroll}>
      <div className="messages-inner">
        {chat.messages.map((m, i) => (
          <MessageItem key={m.id} chatId={chat.id} message={m} isLast={i === count - 1} />
        ))}
      </div>
    </div>
  );
}
