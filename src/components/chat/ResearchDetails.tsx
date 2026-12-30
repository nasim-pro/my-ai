"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { getResearch } from "@/lib/db";
import { RESEARCH_PROFILES } from "@/lib/research/config";
import { downloadMarkdown } from "@/lib/researchExport";
import { cx } from "@/lib/utils";
import type { ResearchSession, ResearchSource } from "@/lib/types";

interface Props {
  researchId: string;
  refreshKey?: string;
  onClose: () => void;
}

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export default function ResearchDetails({ researchId, refreshKey, onClose }: Props) {
  const [session, setSession] = useState<ResearchSession | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    setSession((prev) => (prev && prev.id === researchId ? prev : undefined));
    getResearch(researchId)
      .then((r) => {
        if (!cancelled) setSession(r ?? null);
      })
      .catch(() => {
        if (!cancelled) setSession(null);
      });
    return () => {
      cancelled = true;
    };
  }, [researchId, refreshKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sourceById = new Map<string, ResearchSource>((session?.sources ?? []).map((s) => [s.id, s]));

  return (
    <div
      className="modal-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal research-modal" role="dialog" aria-label="Research notes and sources">
        <div className="modal-head">
          <div className="research-modal-title">
            <h2>Research notes</h2>
            {session ? (
              <p className="modal-sub">
                {session.topic} · {RESEARCH_PROFILES[session.depth]?.label ?? session.depth} ·{" "}
                {session.status}
              </p>
            ) : null}
          </div>
          <div className="research-modal-actions">
            {session?.report ? (
              <button
                className="btn subtle"
                title="Download the report as a Markdown document"
                onClick={() => downloadMarkdown(session.topic, session.report)}
              >
                <Icon.Download width={13} height={13} /> Markdown
              </button>
            ) : null}
            <button className="icon-btn" title="Close" onClick={onClose}>
              <Icon.X />
            </button>
          </div>
        </div>

        <div className="research-modal-body">
          {session === undefined ? (
            <p className="muted small">Loading saved research…</p>
          ) : session === null ? (
            <p className="muted small">No saved research was found for this message.</p>
          ) : (
            <>
              <p className="research-modal-stats">
                {session.questions.length} question{session.questions.length === 1 ? "" : "s"} ·{" "}
                {session.sources.length} source{session.sources.length === 1 ? "" : "s"} ·{" "}
                {session.notes.length} note{session.notes.length === 1 ? "" : "s"} · everything is stored in
                this browser (IndexedDB)
              </p>

              {session.questions.map((q) => {
                const qNotes = session.notes.filter((n) => n.questionId === q.id);
                return (
                  <section key={q.id} className="research-q-block">
                    <h4>
                      <span
                        className={cx(
                          "research-q-dot",
                          q.status === "done" && "done",
                          q.status === "error" && "error"
                        )}
                      />
                      {q.text}
                      {q.followup ? <span className="research-q-tag">follow-up</span> : null}
                    </h4>
                    {q.error && !qNotes.length ? (
                      <p className="muted small">Search issue: {q.error}</p>
                    ) : !qNotes.length ? (
                      <p className="muted small">
                        {q.status === "done"
                          ? "No relevant notes were extracted for this question."
                          : "Waiting for results…"}
                      </p>
                    ) : (
                      <ul className="research-note-list">
                        {qNotes.map((n) => {
                          const src = sourceById.get(n.sourceId);
                          return (
                            <li key={n.id}>
                              {n.text}
                              {src ? (
                                <a
                                  className="research-note-src"
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title={src.title}
                                >
                                  [{src.n}]
                                </a>
                              ) : null}
                              {n.quote ? <span className="research-note-quote">“{n.quote}”</span> : null}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                );
              })}

              <section className="research-section">
                <h3>Sources ({session.sources.length})</h3>
                {!session.sources.length ? (
                  <p className="muted small">No sources were collected.</p>
                ) : (
                  <ol className="research-src-list">
                    {[...session.sources]
                      .sort((a, b) => a.n - b.n)
                      .map((s) => (
                        <li key={s.id}>
                          <span className="src-n">{s.n}</span>
                          <a href={s.url} target="_blank" rel="noopener noreferrer">
                            <span className="src-title">{s.title}</span>
                            <span className="src-host">{host(s.url)}</span>
                          </a>
                        </li>
                      ))}
                  </ol>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
