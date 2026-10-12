# My AI

A small, fast chat UI for local [Ollama](https://ollama.com) models, built with Next.js. No Docker, no database, no accounts. Chats live in your browser.

## Run it

```bash
npm install
cp .env.example .env.local   # optional
npm run dev                  # http://localhost:3000
```

Needs Node 20+ and Ollama running (`ollama serve`) with at least one model (`ollama pull qwen3:4b`).
For production: `npm run build && npm start`.

## What it does

- **Automatic web search.** On every message the model is asked (a quick, tiny JSON call) whether the question needs fresh information. If so, it writes a search query, the app searches, reads the top pages, and the answer streams with `[1]` citations linking to the sources. Works with *any* model, even ones without tool support, because the decision doesn't rely on native tool calling. Modes: **Auto / Always / Off** (also one click in the composer).
- **Chat sidebar** with grouped history (Today, Yesterday…), pinning, renaming, deleting, and full-text search.
- **Settings** for Ollama address, active model (with capability badges), thinking on/off, temperature, context size, keep-alive, system prompt, search engine, theme, and chat export/import.
- **Thinking mode** is only offered for models that support it, and collapses once the answer starts.
- Streaming, stop button, regenerate, copy, code highlighting with copy buttons, tokens/sec.

## Search engines

DuckDuckGo works out of the box (it scrapes the HTML endpoint, so it can occasionally rate-limit; the UI tells you when that happens). For something sturdier set one of these in `.env.local` and pick it in Settings → Web search:

| Provider | Env var |
| --- | --- |
| SearXNG (self-hosted, free) | `SEARXNG_URL` (JSON format must be enabled) |
| Brave Search | `BRAVE_API_KEY` |
| Tavily | `TAVILY_API_KEY` |

## Project layout

```
src/
  app/
    page.tsx, layout.tsx, globals.css
    api/chat/route.ts              streaming chat + search orchestration (NDJSON)
    api/models/route.ts            installed models + capabilities
    api/search/providers/route.ts  which search engines are configured
  components/
    AppShell.tsx                   loads saved state, theme, layout
    sidebar/Sidebar.tsx            chat list
    chat/                          ChatView, MessageList, MessageItem, Composer, Markdown, ...
    settings/                      SettingsModal + one file per tab
  lib/
    chatRunner.ts                  client: send / regenerate / stop, applies stream events
    prompts.ts                     default system prompt + search-context builder
    ollama.ts                      client factory
    search/                        providers, page reader, decide.ts (the auto-search brain)
  store/                           zustand: chats, settings, ui
```

## Extending it

- **New search engine:** add a file in `src/lib/search/` exporting a `SearchFn`, add its id to `SearchProviderId` in `lib/types.ts`, register it in `lib/search/index.ts`. It appears in Settings.
- **New setting:** add the field to `Settings` (`lib/types.ts`) and `DEFAULT_SETTINGS` (`store/settings.ts`), put a control in a settings tab, and read it in `chatRunner.ts` / `api/chat/route.ts`. Old saved settings pick up the default automatically.
- **New settings page:** write a tab component and add one line to `TABS` in `SettingsModal.tsx`.
- **New stream event** (e.g. image output, tool results): add it to `StreamEvent`, emit it in `api/chat/route.ts`, handle it in `chatRunner.ts`.
- **Other storage** (IndexedDB, SQLite): replace `lib/storage.ts`; the stores don't care.

## Notes

- Only one reply streams at a time; you can browse other chats while it runs.
- Chats are stored in this browser's localStorage (about 5 MB). Use Settings → Data to export a backup.
- If the Next server and Ollama are on different machines, set the address in Settings → Models.
