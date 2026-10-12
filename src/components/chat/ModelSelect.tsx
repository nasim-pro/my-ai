"use client";

import { Icon } from "@/components/ui/Icons";
import { useSettings } from "@/store/settings";
import { useUI } from "@/store/ui";

export default function ModelSelect() {
  const model = useSettings((s) => s.settings.model);
  const update = useSettings((s) => s.update);
  const models = useUI((s) => s.models);
  const error = useUI((s) => s.modelsError);
  const loading = useUI((s) => s.modelsLoading);

  const names = models.map((m) => m.name);
  const options = model && !names.includes(model) ? [model, ...names] : names;

  return (
    <label className="model-select" title={error ?? "Choose a model"}>
      <span className={error ? "dot off" : "dot on"} />
      <select
        value={model}
        onChange={(e) => update({ model: e.target.value })}
        disabled={!options.length}
      >
        {!options.length && <option>{loading ? "Loading models…" : error ? "Ollama offline" : "No models"}</option>}
        {options.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      <Icon.Chevron width={14} height={14} />
    </label>
  );
}
