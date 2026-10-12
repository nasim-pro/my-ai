"use client";

import { Icon } from "@/components/ui/Icons";

export function ThinkingBlock({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <details className="fold thinking" open={streaming}>
      <summary>
        <Icon.Sparkle width={14} height={14} />
        <span>{streaming ? "Thinking…" : "Thought process"}</span>
        <Icon.Chevron className="chev" width={14} height={14} />
      </summary>
      <div className="fold-body">{text}</div>
    </details>
  );
}
