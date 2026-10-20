"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/ui/Icons";
import {
  collectAttachments,
  reindexImported,
  restoreAttachments,
  type PortableAttachment,
} from "@/lib/attachments";
import { stopGeneration } from "@/lib/chatRunner";
import { resolveEmbeddingModel } from "@/lib/rag/embed";
import { useChats } from "@/store/chats";
import { useSettings } from "@/store/settings";
import { useUI } from "@/store/ui";
import { Field } from "./fields";

export default function DataTab() {
  const chats = useChats((s) => s.chats);
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const exportChats = async () => {
    setMsg("Preparing export…");
    try {
      const attachments = await collectAttachments(chats);
      const payload = { version: 2, exportedAt: new Date().toISOString(), chats, attachments };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `my-ai-chats-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      setMsg(
        `Exported ${chats.length} chat${chats.length === 1 ? "" : "s"}` +
          (attachments.length ? ` with ${attachments.length} attachment${attachments.length === 1 ? "" : "s"}.` : ".")
      );
    } catch (e) {
      setMsg(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const importChats = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as {
        chats?: unknown;
        attachments?: PortableAttachment[];
      };
      const list = Array.isArray(data.chats) ? data.chats : Array.isArray(data) ? data : [];
      const n = useChats.getState().importChats(list as never[]);

      let restoredCount = 0;
      if (Array.isArray(data.attachments) && data.attachments.length) {
        setMsg("Restoring attached files…");
        const ids = new Set(useChats.getState().chats.map((c) => c.id));
        const relevant = data.attachments.filter((a) => a?.chatId && ids.has(a.chatId));
        const restored = await restoreAttachments(relevant);
        restoredCount = restored.length;

        const { embeddingModel, host } = useSettings.getState().settings;
        const model = resolveEmbeddingModel(
          embeddingModel,
          useUI.getState().embeddingModels.map((m) => m.name)
        );
        if (model && restored.some((a) => a.kind === "document" && a.chunks?.length)) {
          setMsg(`Imported ${n} chat${n === 1 ? "" : "s"}. Re-indexing files in the background…`);
          void reindexImported(restored, { model, host: host || undefined }).then(() =>
            setMsg(`Imported ${n} chat${n === 1 ? "" : "s"}; files are ready.`)
          );
          return;
        }
      }

      setMsg(
        n || restoredCount
          ? `Imported ${n} chat${n === 1 ? "" : "s"}${restoredCount ? ` and ${restoredCount} file${restoredCount === 1 ? "" : "s"}` : ""}.`
          : "Nothing new to import."
      );
    } catch {
      setMsg("That file isn't a valid chat export.");
    }
  };

  return (
    <>
      <Field
        label="Chat history"
        hint={`${chats.length} chat${chats.length === 1 ? "" : "s"} and their attachments stored in this browser (IndexedDB)`}
      >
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
