"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icons";
import {
  isDocFile,
  isImageFile,
  MAX_FILES,
  MAX_FILE_BYTES,
  prepareFile,
} from "@/lib/attachments";
import { sendMessage, stopGeneration } from "@/lib/chatRunner";
import { contextBudget, formatTokens, trimHistory } from "@/lib/context";
import { resolveEmbeddingModel } from "@/lib/rag/embed";
import { RESEARCH_DEPTHS, RESEARCH_PROFILES } from "@/lib/research/config";
import { sendResearch } from "@/lib/researchRunner";
import { cx, uid } from "@/lib/utils";
import { useChats } from "@/store/chats";
import { useSettings } from "@/store/settings";
import { useUI } from "@/store/ui";
import type { Attachment, SearchMode } from "@/lib/types";

const NEXT_MODE: Record<SearchMode, SearchMode> = { auto: "always", always: "off", off: "auto" };
const MODE_LABEL: Record<SearchMode, string> = { auto: "Web: auto", always: "Web: always", off: "Web: off" };
const MODE_TITLE: Record<SearchMode, string> = {
  auto: "The model decides when it needs the web (click to change)",
  always: "Search the web on every message (click to change)",
  off: "Never search the web (click to change)",
};

const FILE_ACCEPT =
  "image/png,image/jpeg,image/webp,image/gif,application/pdf,text/*,.md,.markdown,.mdx,.json,.csv,.tsv,.yaml,.yml,.toml,.ts,.tsx,.js,.jsx,.py,.rb,.go,.rs,.java,.sql,.html,.css,.xml,.ini,.log,.env,.ipynb,.sh";

type PendingStatus = "reading" | "ready" | "error";

interface Pending {
  key: string;
  name: string;
  kind: Attachment["kind"];
  status: PendingStatus;
  detail?: string;
  error?: string;
  attachment?: Attachment;
  preview?: string;
}

export default function Composer({ chatId }: { chatId: string | null }) {
  const [text, setText] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [researchMode, setResearchMode] = useState(false);

  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const pendingRef = useRef<Pending[]>(pending);
  pendingRef.current = pending;

  const generating = useUI((s) => !!s.generating);
  const settings = useSettings((s) => s.settings);
  const update = useSettings((s) => s.update);
  const modelInfo = useUI((s) => s.models.find((m) => m.name === settings.model));
  const embeddingModels = useUI((s) => s.embeddingModels);
  const thinkSupported = !!modelInfo?.capabilities.includes("thinking");
  const thinkOn = thinkSupported && settings.think;
  const canSeeImages = !!modelInfo?.capabilities.includes("vision");
  const embeddingModel = resolveEmbeddingModel(
    settings.embeddingModel,
    embeddingModels.map((m) => m.name)
  );

  const chat = useChats((s) => s.chats.find((c) => c.id === s.activeId) ?? null);
  const hasDocs = !!chat?.messages.some((m) =>
    m.attachments?.some((a) => a.kind === "document")
  );
  const contextLimit = contextBudget(settings.numCtx, {
    search: settings.searchMode !== "off",
    docs: hasDocs,
  });
  // Show what would actually be sent after trimming, not the raw transcript.
  const fitting = chat ? trimHistory(chat.messages, contextLimit) : null;
  const usedTokens = fitting?.used ?? 0;
  const dropped = fitting?.dropped ?? 0;

  useEffect(() => {
    ref.current?.focus();
  }, [chatId]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 220) + "px";
  }, [text]);

  // Revoke preview URLs when the composer goes away.
  useEffect(
    () => () => {
      for (const p of pendingRef.current) if (p.preview) URL.revokeObjectURL(p.preview);
    },
    []
  );

  const updateItem = useCallback((key: string, patch: Partial<Pending>) => {
    setPending((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  }, []);

  const removeItem = (key: string) => {
    setPending((prev) => {
      const hit = prev.find((p) => p.key === key);
      if (hit?.preview) URL.revokeObjectURL(hit.preview);
      return prev.filter((p) => p.key !== key);
    });
  };

  const addFiles = useCallback(
    (files: File[]) => {
      if (!files.length) return;
      setNotice(null);

      const room = Math.max(0, MAX_FILES - pendingRef.current.length);
      if (room === 0) {
        setNotice(`You can attach up to ${MAX_FILES} files per message.`);
        return;
      }
      const chosen = files.slice(0, room);
      if (files.length > room) setNotice(`Only the first ${room} file${room === 1 ? "" : "s"} were added.`);

      const batch = chosen.map((file) => {
        const kind: Attachment["kind"] = isImageFile(file) ? "image" : "document";
        const item: Pending = {
          key: uid(),
          name: file.name || (kind === "image" ? "Image" : "File"),
          kind,
          status: "reading",
          detail: "Reading…",
        };

        if (file.size > MAX_FILE_BYTES) {
          item.status = "error";
          item.error = `${item.name} is larger than ${Math.round(MAX_FILE_BYTES / 1e6)} MB.`;
        } else if (kind === "image" && !canSeeImages) {
          item.status = "error";
          item.error = `${settings.model || "This model"} can't read images. Switch to a vision model such as llava, gemma3 or qwen2.5vl.`;
        } else if (kind === "document" && !isDocFile(file)) {
          item.status = "error";
          item.error = `${item.name}: unsupported type. Try PDF, text, Markdown, CSV, JSON or code.`;
        }
        return { item, file };
      });

      setPending((prev) => [...prev, ...batch.map((b) => b.item)]);

      for (const { item, file } of batch) {
        if (item.status === "error") continue;
        void prepareFile(file, {
          host: settings.host || undefined,
          embeddingModel,
          onStatus: (detail) => updateItem(item.key, { detail }),
        })
          .then((attachment) => {
            if (!pendingRef.current.some((p) => p.key === item.key)) return;
            const preview =
              attachment.kind === "image" && attachment.blob
                ? URL.createObjectURL(attachment.blob)
                : undefined;
            updateItem(item.key, {
              status: "ready",
              attachment,
              preview,
              detail:
                attachment.kind === "document"
                  ? `${attachment.chunks?.length ?? 0} passage${
                      (attachment.chunks?.length ?? 0) === 1 ? "" : "s"
                    }${attachment.embedModel ? "" : " · keyword search"}`
                  : undefined,
            });
            if (attachment.kind === "document" && !attachment.embedModel && !embeddingModel) {
              setNotice(
                "No embedding model installed — files are searched by keywords. For better results: ollama pull nomic-embed-text, then pick it in Settings → Models."
              );
            }
          })
          .catch((e) => {
            updateItem(item.key, {
              status: "error",
              error: e instanceof Error ? e.message : String(e),
            });
          });
      }
    },
    [canSeeImages, embeddingModel, settings.host, settings.model, updateItem]
  );

  const submit = () => {
    if (generating) return;
    if (pending.some((p) => p.status === "reading")) {
      setNotice("Still reading your files — one moment.");
      return;
    }
    const ready = pending
      .filter((p) => p.status === "ready" && p.attachment)
      .map((p) => p.attachment as Attachment);
    if (researchMode && !text.trim()) {
      setNotice("Describe what you want to research.");
      return;
    }
    if (!text.trim() && !ready.length) return;
    // The model may have been switched after the file was attached.
    if (!canSeeImages && ready.some((a) => a.kind === "image")) {
      setNotice("The selected model can't read images. Remove the image or switch to a vision model.");
      return;
    }
    if (researchMode && ready.some((a) => a.kind === "image")) {
      setNotice("Deep research can use attached documents, but not images. Remove images or turn off Deep research.");
      return;
    }

    const value = text;
    setText("");
    setPending([]);
    setNotice(null);
    for (const p of pending) if (p.preview) URL.revokeObjectURL(p.preview);
    if (researchMode) void sendResearch(value, ready);
    else void sendMessage(value, ready);
  };

  const cycleDepth = () => {
    const i = RESEARCH_DEPTHS.indexOf(settings.researchDepth);
    update({ researchDepth: RESEARCH_DEPTHS[(i + 1) % RESEARCH_DEPTHS.length] });
  };
  const researchProfile = RESEARCH_PROFILES[settings.researchDepth];

  const firstError = pending.find((p) => p.status === "error");

  return (
    <div
      className={cx("composer-wrap", dragging && "dragging")}
      onDragEnter={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        dragDepth.current++;
        setDragging(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        addFiles(Array.from(e.dataTransfer.files));
      }}
    >
      {dragging && <div className="drop-hint">Drop files to attach</div>}

      <div className="composer">
        {pending.length > 0 && (
          <div className="attach-list">
            {pending.map((p) => (
              <div
                key={p.key}
                className={cx("attach-chip", p.status === "error" && "error")}
                title={p.error || p.detail || p.name}
              >
                {p.kind === "image" && p.preview ? (
                  <img className="attach-thumb" src={p.preview} alt="" />
                ) : (
                  <Icon.FileText width={15} height={15} />
                )}
                <span className="attach-name">{p.name}</span>
                {p.status === "reading" && <span className="spinner small" />}
                {p.status === "error" && <Icon.Alert width={14} height={14} />}
                <button className="attach-x" title="Remove" onClick={() => removeItem(p.key)}>
                  <Icon.X width={12} height={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {(notice || firstError) && (
          <p className="composer-error">{notice || firstError?.error}</p>
        )}

        <textarea
          ref={ref}
          value={text}
          rows={1}
          placeholder={
            researchMode
              ? "What should I research? e.g. a business idea, market or question…"
              : canSeeImages
                ? "Message your model, or drop in a file or image…"
                : "Message your model, or drop in a document…"
          }
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files);
            if (files.length) {
              e.preventDefault();
              addFiles(files);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            }
          }}
        />

        <input
          ref={fileRef}
          type="file"
          hidden
          multiple
          accept={FILE_ACCEPT}
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />

        <div className="composer-bar">
          <button
            className="chip attach-btn"
            disabled={generating}
            title={
              canSeeImages
                ? "Attach documents or images"
                : "Attach documents — this model can't read images"
            }
            onClick={() => fileRef.current?.click()}
          >
            <Icon.Paperclip width={14} height={14} /> Attach
          </button>
          <button
            className={cx("chip", thinkOn && "on")}
            disabled={!thinkSupported}
            title={thinkSupported ? "Let the model reason before answering" : "This model doesn't support thinking"}
            onClick={() => update({ think: !settings.think })}
          >
            <Icon.Sparkle width={14} height={14} /> Think
          </button>
          <button
            className={cx("chip", researchMode && "on")}
            disabled={generating}
            title="Deep research: plans sub-questions, searches several websites, stores notes and writes a cited report"
            onClick={() => setResearchMode((v) => !v)}
          >
            <Icon.BookOpen width={14} height={14} /> Deep research
          </button>
          {researchMode ? (
            <button
              className="chip on"
              disabled={generating}
              title={`${researchProfile.hint} (click to change depth)`}
              onClick={cycleDepth}
            >
              {researchProfile.label}
            </button>
          ) : (
            <button
              className={cx("chip", settings.searchMode !== "off" && "on")}
              title={MODE_TITLE[settings.searchMode]}
              onClick={() => update({ searchMode: NEXT_MODE[settings.searchMode] })}
            >
              <Icon.Globe width={14} height={14} /> {MODE_LABEL[settings.searchMode].replace("Web: ", "Web ")}
            </button>
          )}
          {chat?.messages.length && !researchMode ? (
            <span
              className={cx("ctx", usedTokens > contextLimit && "over")}
              title={
                `The next request will use about ${usedTokens.toLocaleString()} tokens; ~${contextLimit.toLocaleString()} fit ` +
                `alongside the system prompt, web results and your files. ` +
                (dropped
                  ? `${dropped} older message${dropped === 1 ? " is" : "s are"} already over the limit and will be left out.`
                  : "Older turns are left out automatically when needed.")
              }
            >
              ctx {formatTokens(usedTokens)}/{formatTokens(contextLimit)}
            </span>
          ) : null}
          <span className="grow" />
          {generating ? (
            <button className="send stop" onClick={stopGeneration} title="Stop">
              <Icon.Stop width={14} height={14} />
            </button>
          ) : (
            <button className="send" onClick={submit} disabled={!text.trim() && !pending.some((p) => p.status === "ready")} title="Send">
              <Icon.Send width={16} height={16} />
            </button>
          )}
        </div>
      </div>
      <p className="composer-note">
        {researchMode
          ? `Deep research (${researchProfile.label.toLowerCase()}) runs several searches and local model calls — it can take a while`
          : `${canSeeImages ? "Attach documents or images" : "Attach PDFs, text or code files"} · Enter to send · Shift+Enter for a new line · runs locally on Ollama`}
      </p>
    </div>
  );
}
