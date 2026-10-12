"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { sendMessage, stopGeneration } from "@/lib/chatRunner";
import { cx } from "@/lib/utils";
import { useSettings } from "@/store/settings";
import { useUI } from "@/store/ui";
import type { SearchMode } from "@/lib/types";

const NEXT_MODE: Record<SearchMode, SearchMode> = { auto: "always", always: "off", off: "auto" };
const MODE_LABEL: Record<SearchMode, string> = { auto: "Web: auto", always: "Web: always", off: "Web: off" };
const MODE_TITLE: Record<SearchMode, string> = {
  auto: "The model decides when it needs the web (click to change)",
  always: "Search the web on every message (click to change)",
  off: "Never search the web (click to change)",
};

export default function Composer({ chatId }: { chatId: string | null }) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  const generating = useUI((s) => !!s.generating);
  const settings = useSettings((s) => s.settings);
  const update = useSettings((s) => s.update);
  const modelInfo = useUI((s) => s.models.find((m) => m.name === settings.model));
  const thinkSupported = !!modelInfo?.capabilities.includes("thinking");
  const thinkOn = thinkSupported && settings.think;

  useEffect(() => {
    ref.current?.focus();
  }, [chatId]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 220) + "px";
  }, [text]);

  const submit = () => {
    if (!text.trim() || generating) return;
    const t = text;
    setText("");
    void sendMessage(t);
  };

  return (
    <div className="composer-wrap">
      <div className="composer">
        <textarea
          ref={ref}
          value={text}
          rows={1}
          placeholder="Message your model…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />
        <div className="composer-bar">
          <button
            className={cx("chip", thinkOn && "on")}
            disabled={!thinkSupported}
            title={thinkSupported ? "Let the model reason before answering" : "This model doesn't support thinking"}
            onClick={() => update({ think: !settings.think })}
          >
            <Icon.Sparkle width={14} height={14} /> Think
          </button>
          <button
            className={cx("chip", settings.searchMode !== "off" && "on")}
            title={MODE_TITLE[settings.searchMode]}
            onClick={() => update({ searchMode: NEXT_MODE[settings.searchMode] })}
          >
            <Icon.Globe width={14} height={14} /> {MODE_LABEL[settings.searchMode].replace("Web: ", "Web ")}
          </button>
          <span className="grow" />
          {generating ? (
            <button className="send stop" onClick={stopGeneration} title="Stop">
              <Icon.Stop width={14} height={14} />
            </button>
          ) : (
            <button className="send" onClick={submit} disabled={!text.trim()} title="Send">
              <Icon.Send width={16} height={16} />
            </button>
          )}
        </div>
      </div>
      <p className="composer-note">Enter to send · Shift+Enter for a new line · runs locally on Ollama</p>
    </div>
  );
}
