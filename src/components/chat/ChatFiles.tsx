"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { reindexAttachment, setAttachmentEnabled } from "@/lib/attachments";
import { deleteAttachments, getAttachmentsByChat, type StoredAttachment } from "@/lib/db";
import { resolveEmbeddingModel } from "@/lib/rag/embed";
import { cx, formatBytes } from "@/lib/utils";
import { useSettings } from "@/store/settings";
import { useUI } from "@/store/ui";
import type { Chat } from "@/lib/types";

interface Props {
  chat: Chat;
  open: boolean;
  onClose: () => void;
}

/**
 * Per-chat document list: turn retrieval on/off, rebuild the index, or remove
 * a file. Images are not listed here — they belong to the message that sent them.
 */
export default function ChatFiles({ chat, open, onClose }: Props) {
  const host = useSettings((s) => s.settings.host);
  const settingModel = useSettings((s) => s.settings.embeddingModel);
  const available = useUI((s) => s.embeddingModels);
  const embeddingModel = resolveEmbeddingModel(
    settingModel,
    available.map((m) => m.name)
  );

  const [items, setItems] = useState<StoredAttachment[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const all = await getAttachmentsByChat(chat.id);
    setItems(all.filter((a) => a.kind === "document"));
  }, [chat.id]);

  useEffect(() => {
    if (!open) return;
    setNote(null);
    setItems(null);
    void reload().catch((e) => setNote(e instanceof Error ? e.message : String(e)));
  }, [open, reload]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggle = async (item: StoredAttachment) => {
    setBusy(item.id);
    setNote(null);
    try {
      await setAttachmentEnabled(item.id, item.enabled === false);
      await reload();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const remove = async (item: StoredAttachment) => {
    if (!window.confirm(`Remove “${item.name}” from this chat?`)) return;
    setBusy(item.id);
    setNote(null);
    try {
      await deleteAttachments([item.id]);
      await reload();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const reindex = async (item: StoredAttachment) => {
    if (!embeddingModel) {
      setNote(
        "No embedding model installed. Run “ollama pull nomic-embed-text”, then pick it in Settings → Models."
      );
      return;
    }
    setBusy(item.id);
    setNote(null);
    try {
      const n = await reindexAttachment(item.id, {
        model: embeddingModel,
        host: host || undefined,
      });
      await reload();
      setNote(`Re-indexed ${item.name}: ${n} passage${n === 1 ? "" : "s"}.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const total = (items ?? []).reduce((n, a) => n + a.size, 0);

  return (
    <div
      className="modal-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal file-modal" role="dialog" aria-label="Attached files">
        <div className="modal-head">
          <div>
            <h2>Attached files</h2>
            {items?.length ? (
              <p className="modal-sub">
                {items.length} document{items.length === 1 ? "" : "s"} · {formatBytes(total)}
              </p>
            ) : null}
          </div>
          <button className="icon-btn" title="Close" onClick={onClose}>
            <Icon.X />
          </button>
        </div>

        <div className="file-body">
          {items === null ? (
            <p className="muted small">Loading…</p>
          ) : !items.length ? (
            <p className="muted small">
              No documents in this chat yet. Use the paperclip in the composer to attach a PDF,
              text or code file. Images stay with the message that sent them.
            </p>
          ) : (
            <ul className="file-list">
              {items.map((item) => {
                const enabled = item.enabled !== false;
                return (
                  <li key={item.id} className={cx("file-row", !enabled && "off")}>
                    <Icon.FileText className="file-icon" />
                    <div className="file-meta">
                      <span className="file-name" title={item.name}>
                        {item.name}
                      </span>
                      <span className="muted small">
                        {formatBytes(item.size)} · {item.chunks?.length ?? 0} passage
                        {(item.chunks?.length ?? 0) === 1 ? "" : "s"} ·{" "}
                        {item.embedModel ? "semantic" : "keyword"} search
                        {!enabled ? " · not used" : ""}
                      </span>
                    </div>
                    <button
                      className={cx("chip", enabled && "on")}
                      disabled={busy === item.id}
                      title={enabled ? "Exclude this file from answers" : "Use this file in answers"}
                      onClick={() => void toggle(item)}
                    >
                      {enabled ? "Using" : "Off"}
                    </button>
                    <button
                      className="btn subtle"
                      disabled={busy === item.id}
                      title={
                        embeddingModel
                          ? "Rebuild this file's search index"
                          : "Install an embedding model to enable semantic search"
                      }
                      onClick={() => void reindex(item)}
                    >
                      {busy === item.id ? "Working…" : "Re-index"}
                    </button>
                    <button
                      className="icon-btn danger"
                      disabled={busy === item.id}
                      title="Remove file"
                      onClick={() => void remove(item)}
                    >
                      <Icon.Trash />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {note && <p className="file-note">{note}</p>}
        </div>
      </div>
    </div>
  );
}
