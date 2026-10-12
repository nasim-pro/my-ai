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

export interface Message {
  id: string;
  role: Role;
  content: string;
  thinking?: string;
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
  messages: { role: Role; content: string }[];
  model: string;
  host?: string;
  settings: ChatRequestSettings;
}

/** NDJSON events streamed from /api/chat */
export type StreamEvent =
  | { type: "status"; text: string }
  | { type: "search"; query: string; sources: Source[]; error?: string }
  | { type: "thinking"; text: string }
  | { type: "content"; text: string }
  | { type: "done"; stats: MessageStats }
  | { type: "error"; message: string };
