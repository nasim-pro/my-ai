import {
  deleteAttachmentsForChat,
  getAllAttachments,
  getAttachment,
  putAttachments,
  type StoredAttachment,
} from "./db";
import { embedTexts, reindexChunks } from "./rag/embed";
import { chunkText } from "./rag/chunk";
import { uid } from "./utils";
import type { Attachment, Chat, MessageAttachment } from "./types";

export const MAX_FILES = 8;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** Cap the work for very large PDFs; the first ~250 chunks are plenty for chat. */
const MAX_CHUNKS = 250;
const IMAGE_MAX_DIM = 1568;
const IMAGE_MAX_BYTES = 1.5 * 1024 * 1024;

const DOC_EXT =
  /\.(txt|md|markdown|mdx|csv|tsv|json|jsonl|ya?ml|toml|ini|cfg|conf|log|tex|rtf?|xml|html?|css|scss|less|js|jsx|mjs|cjs|ts|tsx|py|ipynb|rb|go|rs|java|kt|swift|c|h|cc|cpp|hpp|cs|php|sql|sh|bash|zsh|ps1|env|dockerfile|gitignore)$/i;

export const isImageFile = (file: File) => file.type.startsWith("image/");

export function isDocFile(file: File): boolean {
  if (file.type === "application/pdf" || file.type.startsWith("text/")) return true;
  if (/^(application|text)\/(json|xml|yaml|x-yaml|csv|toml|x-sh)/.test(file.type)) return true;
  return DOC_EXT.test(file.name);
}

/* ---------- images ---------- */

async function shrinkImage(file: File): Promise<{ blob: Blob; mime: string; width?: number; height?: number }> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, IMAGE_MAX_DIM / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= IMAGE_MAX_BYTES) {
      return { blob: file, mime: file.type, width: bitmap.width, height: bitmap.height };
    }
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { blob: file, mime: file.type };
    // Vision models want opaque images; flatten transparency onto white.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.88)
    );
    if (!blob) return { blob: file, mime: file.type };
    return { blob, mime: "image/jpeg", width, height };
  } catch {
    // HEIC, SVG edge cases, or a browser without createImageBitmap
    return { blob: file, mime: file.type };
  }
}

/* ---------- files ---------- */

export async function prepareFile(
  file: File,
  opts: {
    host?: string;
    embeddingModel?: string;
    onStatus?: (status: string) => void;
  } = {}
): Promise<Attachment> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error(`${file.name} is larger than ${Math.round(MAX_FILE_BYTES / 1e6)} MB`);
  }

  if (isImageFile(file)) {
    const { blob, mime, width, height } = await shrinkImage(file);
    return {
      id: uid(),
      kind: "image",
      name: file.name || "pasted image",
      mime,
      size: blob.size,
      createdAt: Date.now(),
      width,
      height,
      blob,
    };
  }

  opts.onStatus?.("Reading file…");
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/extract", { method: "POST", body: form });
  const data = (await res.json().catch(() => null)) as { text?: string; pages?: number; error?: string } | null;
  if (!res.ok) throw new Error(data?.error || `Could not read ${file.name} (${res.status})`);
  if (!data?.text?.trim()) throw new Error(`No readable text found in ${file.name}`);

  let chunks = chunkText(data.text).slice(0, MAX_CHUNKS).map((text) => ({ text }));
  let embedModel: string | undefined;

  if (opts.embeddingModel && chunks.length) {
    opts.onStatus?.(`Indexing ${chunks.length} passage${chunks.length === 1 ? "" : "s"}…`);
    try {
      const vectors = await embedTexts(
        chunks.map((c) => c.text),
        {
          model: opts.embeddingModel,
          host: opts.host,
          onProgress: (done, total) =>
            opts.onStatus?.(`Indexing ${Math.round((done / total) * 100)}%…`),
        }
      );
      chunks = chunks.map((c, i) => ({ ...c, embedding: vectors[i] }));
      embedModel = opts.embeddingModel;
    } catch {
      // No embedding model / Ollama refused: keyword retrieval still works.
      embedModel = undefined;
    }
  }

  return {
    id: uid(),
    kind: "document",
    name: file.name,
    mime: file.type || "text/plain",
    size: file.size,
    createdAt: Date.now(),
    text: data.text,
    chunks,
    embedModel,
  };
}

/* ---------- persistence ---------- */

export async function saveChatAttachments(chatId: string, atts: Attachment[]): Promise<void> {
  if (!atts.length) return;
  await putAttachments(atts.map((a) => ({ ...a, chatId })));
}

export function toMessageAttachments(atts: Attachment[]): MessageAttachment[] {
  return atts.map(({ id, kind, name, mime, size, width, height }) => ({
    id,
    kind,
    name,
    mime,
    size,
    width,
    height,
  }));
}

/** Make sure a chat's files are gone when the chat is deleted. */
export async function dropChatAttachments(chatId: string): Promise<void> {
  await deleteAttachmentsForChat(chatId);
}

/** Keep a file but skip it during retrieval (or turn it back on). */
export async function setAttachmentEnabled(id: string, enabled: boolean): Promise<void> {
  const att = await getAttachment(id);
  if (att) await putAttachments([{ ...att, enabled }]);
}

/** Rebuild vectors for one document, e.g. after installing an embedding model. */
export async function reindexAttachment(
  id: string,
  opts: { model?: string; host?: string }
): Promise<number> {
  const att = await getAttachment(id);
  if (!att || att.kind !== "document" || !att.chunks?.length) {
    throw new Error("This file has no text to index");
  }
  if (!opts.model) throw new Error("Install an embedding model first");
  const vectors = await reindexChunks(att.chunks, { model: opts.model, host: opts.host });
  await putAttachments([
    {
      ...att,
      chunks: att.chunks.map((c, i) => ({ ...c, embedding: vectors[i] })),
      embedModel: opts.model,
    },
  ]);
  return vectors.length;
}

/* ---------- base64 helpers (visions + backups) ---------- */

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file"));
    reader.readAsDataURL(blob);
  });
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const url = await blobToDataUrl(blob);
  return url.slice(url.indexOf(",") + 1);
}

function dataUrlToBlob(url: string): Blob {
  const [head, body] = url.split(",");
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? "application/octet-stream";
  if (!/;base64/.test(head)) return new Blob([decodeURIComponent(body)], { type: mime });
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export interface PortableAttachment extends Omit<Attachment, "blob"> {
  /** Base64 data URL for images */
  data?: string;
}

/** Attachments for the export file: embeddings are dropped, images inlined. */
export async function collectAttachments(chats: Chat[]): Promise<PortableAttachment[]> {
  const chatIds = new Set(chats.map((c) => c.id));
  const all = await getAllAttachments();
  const out: PortableAttachment[] = [];
  for (const a of all) {
    if (!a.chatId || !chatIds.has(a.chatId)) continue;
    const { blob, chunks, ...rest } = a;
    out.push({
      ...rest,
      chunks: chunks?.map((c) => ({ text: c.text })),
      // Embeddings are rebuilt on import, so don't claim they're still valid.
      embedModel: undefined,
      data: blob ? await blobToDataUrl(blob) : undefined,
    });
  }
  return out;
}

export async function restoreAttachments(items: PortableAttachment[]): Promise<StoredAttachment[]> {
  const restored: StoredAttachment[] = [];
  for (const item of items) {
    if (!item?.id || !item.chatId) continue;
    const { data, ...rest } = item;
    restored.push({ ...rest, blob: data ? dataUrlToBlob(data) : undefined });
  }
  await putAttachments(restored);
  return restored;
}

/** Rebuild vectors after an import (exports intentionally omit them). */
export async function reindexImported(
  items: StoredAttachment[],
  opts: { model?: string; host?: string }
): Promise<void> {
  if (!opts.model) return;
  for (const item of items) {
    if (item.kind !== "document" || !item.chunks?.length || item.embedModel) continue;
    try {
      const vectors = await reindexChunks(item.chunks, { model: opts.model, host: opts.host });
      await putAttachments([
        {
          ...item,
          chunks: item.chunks.map((c, i) => ({ ...c, embedding: vectors[i] })),
          embedModel: opts.model,
        },
      ]);
    } catch {
      /* keep the keyword index */
    }
  }
}
