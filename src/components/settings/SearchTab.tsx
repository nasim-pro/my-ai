"use client";

import { useEffect, useState } from "react";
import { useSettings } from "@/store/settings";
import type { SearchMode, SearchProviderId } from "@/lib/types";
import { Field, Segmented, Toggle } from "./fields";

interface ProviderStatus {
  id: SearchProviderId;
  name: string;
  configured: boolean;
  hint: string;
}

export default function SearchTab() {
  const { settings, update } = useSettings();
  const [providers, setProviders] = useState<ProviderStatus[]>([]);

  useEffect(() => {
    fetch("/api/search/providers")
      .then((r) => r.json())
      .then((d: { providers: ProviderStatus[] }) => setProviders(d.providers))
      .catch(() => setProviders([]));
  }, []);

  const current = providers.find((p) => p.id === settings.searchProvider);

  return (
    <>
      <Field
        label="When to search"
        hint="Auto lets the model decide on each message. Search only runs when it needs fresh information."
      >
        <Segmented<SearchMode>
          value={settings.searchMode}
          onChange={(v) => update({ searchMode: v })}
          options={[
            { value: "auto", label: "Auto" },
            { value: "always", label: "Always" },
            { value: "off", label: "Off" },
          ]}
        />
      </Field>

      <Field label="Search engine">
        <select
          value={settings.searchProvider}
          onChange={(e) => update({ searchProvider: e.target.value as SearchProviderId })}
        >
          {(providers.length ? providers : [{ id: "duckduckgo", name: "DuckDuckGo", configured: true, hint: "" }]).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.configured ? "" : " (not set up)"}
            </option>
          ))}
        </select>
        {current && !current.configured && (
          <p className="form-error">
            {current.hint}, then restart the app. Until then DuckDuckGo is used.
          </p>
        )}
      </Field>

      <Field label={`Results per search: ${settings.maxResults}`}>
        <input
          type="range"
          min={1}
          max={10}
          value={settings.maxResults}
          onChange={(e) => update({ maxResults: Number(e.target.value) })}
        />
      </Field>

      <Field label="Read the pages" hint="Fetch the top results and give the model the page text, not just snippets. Better answers, slightly slower.">
        <Toggle checked={settings.readPages} onChange={(v) => update({ readPages: v })} />
      </Field>
    </>
  );
}
