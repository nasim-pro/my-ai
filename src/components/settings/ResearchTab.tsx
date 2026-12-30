"use client";

import { RESEARCH_DEPTHS, RESEARCH_PROFILES } from "@/lib/research/config";
import { useSettings } from "@/store/settings";
import type { ResearchDepth } from "@/lib/types";
import { Field, Segmented, Toggle } from "./fields";

export default function ResearchTab() {
  const { settings, update } = useSettings();
  const profile = RESEARCH_PROFILES[settings.researchDepth];

  return (
    <>
      <Field
        label="Default research depth"
        hint={`${profile.hint} You can also switch depth from the composer chip.`}
      >
        <Segmented<ResearchDepth>
          value={settings.researchDepth}
          onChange={(v) => update({ researchDepth: v })}
          options={RESEARCH_DEPTHS.map((d) => ({ value: d, label: RESEARCH_PROFILES[d].label }))}
        />
      </Field>

      <Field
        label={`Sources per question: ${settings.researchSources}`}
        hint="How many search results to collect for each research question. Pages with the most text are read and turned into notes first."
      >
        <input
          type="range"
          min={2}
          max={8}
          value={settings.researchSources}
          onChange={(e) => update({ researchSources: Number(e.target.value) })}
        />
      </Field>

      <Field
        label="Adaptive follow-up questions"
        hint="After the first pass, the model reviews the notes and researches remaining gaps. Turn off for faster, fixed runs."
      >
        <Toggle
          checked={settings.researchFollowups}
          onChange={(v) => update({ researchFollowups: v })}
        />
      </Field>

      <Field
        label="How it works"
        hint="Deep research plans sub-questions, searches multiple websites, extracts concise notes with citations, stores them in this browser (IndexedDB) so the model context never overflows, then writes a grounded Markdown report. Search engine and page reading come from Settings → Web search; model and context window from Chat/Models."
      >
        <span className="muted small">
          Every run keeps its plan, sources, notes and report under the chat, so reloading the page or
          stopping halfway does not lose the collected data.
        </span>
      </Field>
    </>
  );
}
