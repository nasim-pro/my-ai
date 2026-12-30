"use client";

import { sendMessage } from "@/lib/chatRunner";
import { sendResearch } from "@/lib/researchRunner";
import { useUI } from "@/store/ui";

const SUGGESTIONS: { text: string; research?: boolean }[] = [
  { text: "What are the biggest tech news stories today?" },
  { text: "Explain the difference between a process and a thread" },
  { text: "Write a Python script that renames files by date" },
  { text: "What's the latest stable version of Node.js?" },
  {
    text: "Research a business idea: what problems do small businesses want to automate?",
    research: true,
  },
  { text: "Research the pros and cons of local-first AI tools for teams", research: true },
];

export default function EmptyState() {
  const models = useUI((s) => s.models);
  const error = useUI((s) => s.modelsError);
  const loading = useUI((s) => s.modelsLoading);
  const openSettings = useUI((s) => s.openSettings);
  const loadModels = useUI((s) => s.loadModels);

  return (
    <div className="empty">
      <div className="empty-inner">
        <h1>What are we working on?</h1>

        {error ? (
          <div className="notice">
            <p>{error}</p>
            <div className="notice-actions">
              <button className="btn" onClick={loadModels} disabled={loading}>
                Try again
              </button>
              <button className="btn subtle" onClick={() => openSettings("models")}>
                Change Ollama address
              </button>
            </div>
          </div>
        ) : !loading && models.length === 0 ? (
          <div className="notice">
            <p>
              Ollama is running but has no models yet. Pull one in a terminal, for example{" "}
              <code>ollama pull qwen3:4b</code>, then refresh.
            </p>
            <div className="notice-actions">
              <button className="btn" onClick={loadModels}>
                Refresh models
              </button>
            </div>
          </div>
        ) : (
          <div className="suggestions">
            {SUGGESTIONS.map((s) => (
              <button
                key={s.text}
                className="suggestion"
                onClick={() => (s.research ? void sendResearch(s.text) : void sendMessage(s.text))}
              >
                {s.research && <span className="suggestion-tag">Deep research</span>}
                <span>{s.text}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
