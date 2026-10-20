"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icons";
import { formatBytes, cx } from "@/lib/utils";
import { useSettings } from "@/store/settings";
import { useUI } from "@/store/ui";
import { Field } from "./fields";

export default function ModelsTab() {
  const { settings, update } = useSettings();
  const { models, embeddingModels, modelsError, modelsLoading, loadModels } = useUI();
  const [host, setHost] = useState(settings.host);

  useEffect(() => setHost(settings.host), [settings.host]);

  const apply = () => {
    update({ host: host.trim() });
    // loadModels reads the store, so give zustand a tick
    setTimeout(loadModels, 0);
  };

  return (
    <>
      <Field label="Ollama address" hint="Leave empty to use OLLAMA_HOST or http://127.0.0.1:11434">
        <div className="row">
          <input
            value={host}
            placeholder="http://127.0.0.1:11434"
            onChange={(e) => setHost(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && apply()}
          />
          <button className="btn" onClick={apply} disabled={modelsLoading}>
            <Icon.Refresh width={14} height={14} /> {modelsLoading ? "Checking…" : "Connect"}
          </button>
        </div>
        {modelsError && <p className="form-error">{modelsError}</p>}
      </Field>

      <Field label="Installed models" hint="Pick the one used for new messages">
        {models.length === 0 && !modelsError && (
          <p className="muted small">
            No models found. Run <code>ollama pull qwen3:4b</code> in a terminal, then press Connect.
          </p>
        )}
        <div className="model-list">
          {models.map((m) => (
            <button
              key={m.name}
              className={cx("model-row", settings.model === m.name && "on")}
              onClick={() => update({ model: m.name })}
            >
              <span className="model-name">{m.name}</span>
              <span className="model-meta">
                {[m.parameterSize, formatBytes(m.size)].filter(Boolean).join(" · ")}
              </span>
              <span className="badges">
                {m.capabilities.includes("thinking") && <b>thinking</b>}
                {m.capabilities.includes("tools") && <b>tools</b>}
                {m.capabilities.includes("vision") && <b>vision</b>}
              </span>
              {settings.model === m.name && <Icon.Check width={15} height={15} />}
            </button>
          ))}
        </div>
      </Field>

      <Field
        label="Embedding model"
        hint="Indexes attached PDFs and text files so the model can find the relevant passages"
      >
        {embeddingModels.length ? (
          <select
            value={settings.embeddingModel}
            onChange={(e) => update({ embeddingModel: e.target.value })}
          >
            <option value="">
              Auto — {embeddingModels[0].name}
            </option>
            {embeddingModels.map((m) => (
              <option key={m.name} value={m.name}>
                {m.name}
              </option>
            ))}
          </select>
        ) : (
          <p className="muted small">
            No embedding model installed. Attachments still work with keyword search. For better
            results run <code>ollama pull nomic-embed-text</code>, then press Connect.
          </p>
        )}
      </Field>
    </>
  );
}
