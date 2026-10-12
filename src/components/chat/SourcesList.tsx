"use client";

import { Icon } from "@/components/ui/Icons";
import type { Source } from "@/lib/types";

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export function SourcesList({ query, sources, error }: { query: string; sources: Source[]; error?: string }) {
  if (error) {
    return (
      <div className="search-warn">
        <Icon.Alert width={14} height={14} />
        <span>
          Web search for “{query}” didn’t work: {error}. Answered from the model’s own knowledge.
        </span>
      </div>
    );
  }
  return (
    <details className="fold sources">
      <summary>
        <Icon.Globe width={14} height={14} />
        <span>
          Searched the web for “{query}” — {sources.length} {sources.length === 1 ? "source" : "sources"}
        </span>
        <Icon.Chevron className="chev" width={14} height={14} />
      </summary>
      <ol className="fold-body source-list">
        {sources.map((s, i) => (
          <li key={s.url}>
            <span className="src-n">{i + 1}</span>
            <a href={s.url} target="_blank" rel="noopener noreferrer">
              <span className="src-title">{s.title}</span>
              <span className="src-host">{host(s.url)}</span>
            </a>
          </li>
        ))}
      </ol>
    </details>
  );
}
