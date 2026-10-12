"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { stopGeneration } from "@/lib/chatRunner";
import { useChats } from "@/store/chats";
import { useSettings } from "@/store/settings";
import { Field } from "./fields";

export default function DataTab() {
  const chats = useChats((s) => s.chats);
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const exportChats = () => {
    const blob = new Blob([JSON.stringify({ version: 1, chats }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `my-ai-chats-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importChats = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as { chats?: unknown };
      const list = Array.isArray(data.chats) ? data.chats : Array.isArray(data) ? data : [];
      const n = useChats.getState().importChats(list as never[]);
      setMsg(n ? `Imported ${n} chat${n === 1 ? "" : "s"}.` : "Nothing new to import.");
    } catch {
      setMsg("That file isn't a valid chat export.");
    }
  };

  return (
    <>
      <Field label="Chat history" hint={`${chats.length} chat${chats.length === 1 ? "" : "s"} stored in this browser`}>
        <div className="row wrap">
          <button className="btn" onClick={exportChats} disabled={!chats.length}>
            <Icon.Download width={14} height={14} /> Export
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            <Icon.Upload width={14} height={14} /> Import
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importChats(f);
              e.target.value = "";
            }}
          />
        </div>
        {msg && <p className="muted small">{msg}</p>}
      </Field>

      <Field label="Delete everything" hint="Removes all chats from this browser. This can't be undone.">
        <button
          className="btn danger"
          disabled={!chats.length}
          onClick={() => {
            if (window.confirm("Delete all chats?")) {
              stopGeneration();
              useChats.getState().clearAll();
            }
          }}
        >
          <Icon.Trash width={14} height={14} /> Delete all chats
        </button>
      </Field>

      <Field label="Reset settings" hint="Restore every setting to its default">
        <button className="btn" onClick={() => useSettings.getState().reset()}>
          Reset settings
        </button>
      </Field>
    </>
  );
}
