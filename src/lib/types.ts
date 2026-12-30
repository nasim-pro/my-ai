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

export type ResearchDepth = "quick" | "standard" | "deep";
export type ResearchStatus = "planning" | "researching" | "writing" | "done" | "stopped" | "error";

export interface ResearchQuestion {
  id: string;
  text: string;
  status: "pending" | "searching" | "reading" | "done" | "error";
  queries?: string[];
  sourceIds?: string[];
  sourceCount?: number;
  noteCount?: number;
  error?: string;
  round?: number;
  followup?: boolean;
}

export interface ResearchSource extends Source {
  id: string;
  /** 1-based citation number in the report */
  n: number;
  questionIds: string[];
  query?: string;
  addedAt: number;
  /** True when the full page text was fetched (not just the search snippet) */
  read?: boolean;
}

export interface ResearchNote {
  id: string;
  questionId: string;
  sourceId: string;
  text: string;
  quote?: string;
  createdAt: number;
}

/** Full research run, persisted in IndexedDB (not in the chat JSON). */
export interface ResearchSession {
  id: string;
  chatId: string;
  messageId: string;
  topic: string;
  depth: ResearchDepth;
  status: ResearchStatus;
  questions: ResearchQuestion[];
  sources: ResearchSource[];
  notes: ResearchNote[];
  report: string;
  error?: string;
  model?: string;
  createdAt: number;
  updatedAt: number;
  stats?: MessageStats;
}

/** Lightweight live snapshot kept on the chat message for the progress card. */
export interface MessageResearch {
  id: string;
  topic: string;
  depth: ResearchDepth;
  status: ResearchStatus;
  questions: {
    id: string;
    text: string;
    status: ResearchQuestion["status"];
    queries?: string[];
    sourceCount?: number;
    noteCount?: number;
    error?: string;
    followup?: boolean;
  }[];
  sourceCount: number;
  noteCount: number;
  error?: string;
}

export interface ResearchRequestSettings {
  think: boolean;
  searchProvider: SearchProviderId;
  searchMode: SearchMode;
  maxResults: number;
  readPages: boolean;
  systemPrompt: string;
  temperature: number;
  numCtx: number;
  keepAlive: string;
  researchDepth: ResearchDepth;
  researchSources: number;
  researchFollowups: boolean;
}

export interface ResearchRequest {
  topic: string;
  model: string;
  host?: string;
  settings: ResearchRequestSettings;
  /** Retrieved excerpts from files attached to this chat */
  docs?: { name: string; text: string }[];
  /** Recent conversation turns, for context on follow-up research */
  history?: { role: Role; content: string }[];
}

/** NDJSON events streamed from /api/research */
export type ResearchEvent =
  | { type: "status"; text: string }
  | { type: "phase"; status: ResearchStatus }
  | { type: "plan"; questions: ResearchQuestion[] }
  | { type: "question"; id: string; patch: Partial<ResearchQuestion> }
  | { type: "source"; source: ResearchSource }
  | { type: "notes"; questionId: string; notes: ResearchNote[] }
  | { type: "thinking"; text: string }
  | { type: "content"; text: string }
  | { type: "done"; report: string; stats: MessageStats }
  | { type: "error"; message: string };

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
  research?: MessageResearch;
  researchId?: string;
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
  /** User messages: ask for a multi-step deep research run instead of a chat answer */
  mode?: "research";
  researchDepth?: ResearchDepth;
  /** Assistant messages: live research progress; full notes are in IndexedDB */
  research?: MessageResearch;
  researchId?: string;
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
  /** Deep research defaults */
  researchDepth: ResearchDepth;
  researchSources: number;
  researchFollowups: boolean;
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
