export type Role = "user" | "assistant";

export interface Source {
  title: string;
  url: string;
  snippet?: string;
}

export interface MessageStats {
  tokens?: number;
  tokensPerSec?: number;
}

/** One stored answer for a message. Regenerate appends a new version. */
export interface MessageVariant {
  content: string;
  thinking?: string;
  stats?: MessageStats;
  model?: string;
  searchQuery?: string;
  sources?: Source[];
  searchError?: string;
  error?: string;
  createdAt: number;
}

export type AttachmentKind = "image" | "document";

export interface DocChunk {
  text: string;
  /** Missing when no embedding model was available; retrieval then falls back to keywords */
  embedding?: number[];
}

/** A file the user attached. Stored in IndexedDB, never in the chat JSON. */
export interface Attachment {
  id: string;
  kind: AttachmentKind;
  name: string;
  mime: string;
  size: number;
  createdAt: number;
  /** Chat this file belongs to (set once the message is sent) */
  chatId?: string;
  /** Documents: extracted plain text */
  text?: string;
  /** Documents: chunks (optionally with embeddings) used for retrieval */
  chunks?: DocChunk[];
  /** Embedding model that produced the chunk vectors */
  embedModel?: string;
  /** Documents: set to false to keep the file but skip it during retrieval */
  enabled?: boolean;
  /** Images: dimensions after resizing */
  width?: number;
  height?: number;
  /** Images: the binary itself (kept in IndexedDB only) */
  blob?: Blob;
}

/** Lightweight reference stored on a message, so chat state stays small. */
export interface MessageAttachment {
  id: string;
  kind: AttachmentKind;
  name: string;
  mime: string;
  size: number;
  width?: number;
  height?: number;
}

export interface Message {
  id: string;
  role: Role;
  content: string;
  thinking?: string;
  attachments?: MessageAttachment[];
  /** All generated answers for this message; `content` mirrors the active one. */
  variants?: MessageVariant[];
  activeVariant?: number;
  /** Older turns dropped to fit the model's context window */
  trimmed?: number;
  /** Web search that was run to produce this answer */
  searchQuery?: string;
  sources?: Source[];
  searchError?: string;
  model?: string;
  stats?: MessageStats;
  error?: string;
  createdAt: number;
}

export interface Chat {
  id: string;
  title: string;
  messages: Message[];
  pinned?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type SearchMode = "auto" | "always" | "off";
export type SearchProviderId = "duckduckgo" | "searxng" | "brave" | "tavily";
export type ThemeMode = "system" | "light" | "dark";

export interface Settings {
  /** Ollama host. Empty = use server default (OLLAMA_HOST env or localhost) */
  host: string;
  model: string;
  think: boolean;
  searchMode: SearchMode;
  searchProvider: SearchProviderId;
  maxResults: number;
  readPages: boolean;
  /** Empty = built-in default prompt */
  systemPrompt: string;
  temperature: number;
  numCtx: number;
  keepAlive: string;
  theme: ThemeMode;
  /** Empty = use the first installed embedding model (auto) */
  embeddingModel: string;
}

export interface ModelInfo {
  name: string;
  size: number;
  parameterSize?: string;
  family?: string;
  capabilities: string[];
}

/** Settings that travel with every /api/chat request */
export type ChatRequestSettings = Pick<
  Settings,
  | "think"
  | "searchMode"
  | "searchProvider"
  | "maxResults"
  | "readPages"
  | "systemPrompt"
  | "temperature"
  | "numCtx"
  | "keepAlive"
>;

export interface ChatRequest {
  messages: { role: Role; content: string; images?: string[] }[];
  model: string;
  host?: string;
  settings: ChatRequestSettings;
  /** Retrieved excerpts from files attached to this chat */
  docs?: { name: string; text: string }[];
}

/** NDJSON events streamed from /api/chat */
export type StreamEvent =
  | { type: "status"; text: string }
  | { type: "search"; query: string; sources: Source[]; error?: string }
  | { type: "thinking"; text: string }
  | { type: "content"; text: string }
  | { type: "done"; stats: MessageStats }
  | { type: "error"; message: string };
