export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  /** Longer page text, when available */
  content?: string;
}

export interface SearchOptions {
  maxResults: number;
  signal?: AbortSignal;
}

export type SearchFn = (query: string, opts: SearchOptions) => Promise<SearchResult[]>;
