"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { RESEARCH_PROFILES } from "@/lib/research/config";
import { downloadMarkdown } from "@/lib/researchExport";
import { cx } from "@/lib/utils";
import type { Message, MessageResearch } from "@/lib/types";
import ResearchDetails from "./ResearchDetails";

interface Props {
  message: Message;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function phaseText(r: MessageResearch): string {
  switch (r.status) {
    case "planning":
      return "Planning research questions…";
    case "researching": {
      const finished = r.questions.filter((q) => q.status === "done" || q.status === "error").length;
      return `Researching ${finished}/${r.questions.length || "?"} questions · ${plural(r.sourceCount, "source")} · ${plural(r.noteCount, "note")}`;
    }
    case "writing":
      return `Writing report · ${plural(r.sourceCount, "source")} · ${plural(r.noteCount, "note")}`;
    case "done":
      return `${plural(r.questions.length, "question")} · ${plural(r.sourceCount, "source")} · ${plural(r.noteCount, "note")}`;
    case "stopped":
      return "Stopped — partial results saved";
    case "error":
      return r.error || "Research failed";
  }
}

function QuestionList({ questions }: { questions: MessageResearch["questions"] }) {
  return (
    <ol className="research-questions">
      {questions.map((q, i) => {
        const active = q.status === "searching" || q.status === "reading";
        const meta =
          q.status === "error"
            ? q.error || "Search failed"
            : q.status === "searching"
              ? "Searching the web…"
              : q.status === "reading"
                ? `Reading sources…${q.noteCount ? ` · ${plural(q.noteCount, "note")}` : ""}`
                : q.status === "pending"
                  ? q.followup
                    ? "Follow-up question"
                    : "Queued"
                  : [
                      q.sourceCount != null ? plural(q.sourceCount, "source") : null,
                      q.noteCount != null ? plural(q.noteCount, "note") : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Done";
        return (
          <li
            key={q.id}
            className={cx(
              "research-q",
              q.status === "done" && "done",
              q.status === "error" && "error",
              active && "active"
            )}
          >
            <span className="research-q-icon">
              {q.status === "done" ? (
                <Icon.Check width={11} height={11} />
              ) : q.status === "error" ? (
                <Icon.Alert width={11} height={11} />
              ) : active ? (
                <span className="spinner small" />
              ) : (
                i + 1
              )}
            </span>
            <span className="research-q-body">
              <span className="research-q-text">
                {q.text}
                {q.followup && <span className="research-q-tag">follow-up</span>}
              </span>
              <span className="research-q-meta">{meta}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function ResearchCard({ message }: Props) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const r = message.research;
  if (!r) return null;

  const active = r.status === "planning" || r.status === "researching" || r.status === "writing";
  const finished = r.questions.filter((q) => q.status === "done" || q.status === "error").length;
  const pct =
    r.status === "writing" || r.status === "done"
      ? 100
      : r.questions.length
        ? Math.round((finished / r.questions.length) * 100)
        : 4;
  const canInspect = r.sourceCount > 0 || r.noteCount > 0 || r.questions.length > 0;
  const refreshKey = `${r.status}:${r.sourceCount}:${r.noteCount}:${r.questions
    .map((q) => `${q.id}${q.status}${q.noteCount ?? 0}`)
    .join(",")}`;
  const hasReport = !!message.content.trim() && r.status !== "planning" && r.status !== "researching";

  return (
    <div className="research-card">
      <div className="research-head">
        <span className="research-badge">
          <Icon.BookOpen width={14} height={14} /> Deep research
        </span>
        <span className="research-depth">{RESEARCH_PROFILES[r.depth]?.label ?? r.depth}</span>
        <span className="grow" />
        {canInspect && (
          <button
            className="btn subtle"
            title="View the stored plan, notes and sources"
            onClick={() => setDetailsOpen(true)}
          >
            <Icon.FileText width={13} height={13} /> Notes &amp; sources
          </button>
        )}
        {hasReport && (
          <button
            className="btn subtle"
            title="Download the report as a Markdown document"
            onClick={() => downloadMarkdown(r.topic, message.content)}
          >
            <Icon.Download width={13} height={13} /> Markdown
          </button>
        )}
      </div>

      <div className={cx("research-phase", r.status === "error" && "error")}>{phaseText(r)}</div>

      {active && (
        <div className="research-progress" aria-hidden="true">
          <i style={{ width: `${pct}%` }} />
        </div>
      )}

      {active ? (
        <QuestionList questions={r.questions} />
      ) : r.questions.length ? (
        <details className="research-trail">
          <summary>
            <Icon.Chevron className="chev" width={13} height={13} />
            Research trail — {plural(r.questions.length, "question")} · {plural(r.noteCount, "note")}
          </summary>
          <QuestionList questions={r.questions} />
        </details>
      ) : null}

      {detailsOpen && (
        <ResearchDetails
          researchId={r.id}
          refreshKey={refreshKey}
          onClose={() => setDetailsOpen(false)}
        />
      )}
    </div>
  );
}
