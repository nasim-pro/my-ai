"use client";

import { DEFAULT_SYSTEM_PROMPT } from "@/lib/prompts";
import { useSettings } from "@/store/settings";
import { useUI } from "@/store/ui";
import { Field, Toggle } from "./fields";

export default function ChatTab() {
  const { settings, update } = useSettings();
  const model = useUI((s) => s.models.find((m) => m.name === settings.model));
  const canThink = !!model?.capabilities.includes("thinking");

  return (
    <>
      <Field
        label="Thinking mode"
        hint={canThink ? "Let reasoning models think before they answer. Slower, usually better." : `${settings.model || "This model"} doesn't support thinking.`}
      >
        <Toggle checked={canThink && settings.think} disabled={!canThink} onChange={(v) => update({ think: v })} />
      </Field>

      <Field label={`Temperature: ${settings.temperature.toFixed(1)}`} hint="Lower is more focused, higher is more creative">
        <input
          type="range"
          min={0}
          max={1.5}
          step={0.1}
          value={settings.temperature}
          onChange={(e) => update({ temperature: Number(e.target.value) })}
        />
      </Field>

      <Field label="Context window" hint="Tokens the model can see. Larger uses more RAM; search results need room.">
        <select value={settings.numCtx} onChange={(e) => update({ numCtx: Number(e.target.value) })}>
          {[2048, 4096, 8192, 16384, 32768].map((n) => (
            <option key={n} value={n}>
              {n.toLocaleString()} tokens
            </option>
          ))}
        </select>
      </Field>

      <Field label="Keep model loaded" hint="How long Ollama keeps the model in memory after a reply">
        <select value={settings.keepAlive} onChange={(e) => update({ keepAlive: e.target.value })}>
          <option value="0">Unload right away</option>
          <option value="5m">5 minutes</option>
          <option value="30m">30 minutes</option>
          <option value="2h">2 hours</option>
          <option value="-1">Until Ollama stops</option>
        </select>
      </Field>

      <Field label="System prompt" hint="Instructions sent with every conversation">
        <textarea
          rows={6}
          value={settings.systemPrompt}
          placeholder={DEFAULT_SYSTEM_PROMPT}
          onChange={(e) => update({ systemPrompt: e.target.value })}
        />
        {settings.systemPrompt && (
          <button className="btn subtle" onClick={() => update({ systemPrompt: "" })}>
            Use default prompt
          </button>
        )}
      </Field>
    </>
  );
}
