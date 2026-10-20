# My AI

A small, fast chat UI for local [Ollama](https://ollama.com) models, built with Next.js. No Docker, no database server, no accounts. Chats, files and settings live in your browser.

## Run it

```bash
npm install
cp .env.example .env.local   # optional
npm run dev                  # http://localhost:3000
```

Needs Node 20+ and Ollama running (`ollama serve`) with at least one model (`ollama pull qwen3:4b`).
For production: `npm run build && npm start`.

For the best file search, also pull an embedding model once:

```bash
ollama pull nomic-embed-text
```

## What it does

- **File attachments and local RAG.** Attach PDFs, text, Markdown, CSV, JSON or code with the paperclip (or drag and drop / paste). The app extracts the text, chunks it, and indexes it with an Ollama embedding model. On every message it retrieves the most relevant passages and puts them in the prompt. No embeddings installed? It falls back to keyword search. Everything stays on your machine.
- **Images for vision models.** Drop in a PNG/JPEG/WebP and it is resized, then sent with the message — only if the selected model advertises `vision`. The attach button explains which models work otherwise.
- **Automatic web search.** On every message the model is asked (a quick, tiny JSON call) whether the question needs fresh information. If so, it writes a search query, the app searches, reads the top pages, and the answer streams with `[1]` citations linking to the sources. Works with *any* model, even ones without tool support, because the decision doesn't rely on native tool calling. Modes: **Auto / Always / Off** (also one click in the composer).
- **Chat sidebar** with grouped history (Today, Yesterday…), pinning, renaming, deleting, and full-text search.
- **Settings** for Ollama address, active model (with capability badges), embedding model, thinking on/off, temperature, context size, keep-alive, system prompt, search engine, theme, and chat export/import.
- **Thinking mode** is only offered for models that support it, and collapses once the answer starts.
- Streaming, stop button, regenerate, copy, code highlighting with copy buttons, tokens/sec.

## Storage

Everything is stored in **IndexedDB** in this browser:

| Store | Contents |
| --- | --- |
| `kv` | chats and settings (zustand persist) |
| `attachments` | uploaded files, extracted text, chunks and embeddings, indexed by chat |

That replaces the old 5 MB `localStorage` limit, so long chats and files fit comfortably. Older `localStorage` data is migrated automatically on first load. Deleting a chat removes its files; orphans are pruned on startup.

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
    api/chat/route.ts              streaming chat + search + document context (NDJSON)
    api/extract/route.ts           PDF/text → plain text
    api/embed/route.ts             chunk embeddings via Ollama
    api/models/route.ts            chat + embedding models and capabilities
    api/search/providers/route.ts  which search engines are configured
  components/
    AppShell.tsx                   hydrates stores from IndexedDB, theme, layout
    sidebar/Sidebar.tsx            chat list
    chat/                          ChatView, MessageList, MessageItem, Composer,
                                   MessageAttachments, Markdown, ...
    settings/                      SettingsModal + one file per tab
  lib/
    chatRunner.ts                  client: send / regenerate / stop, applies stream events
    attachments.ts                 file preparation, resizing, import/export helpers
    db.ts                          IndexedDB: key/value + attachments stores
    storage.ts                     zustand adapter (debounced IndexedDB, migration)
    rag/                           chunking, embeddings, retrieval
    prompts.ts                     default system prompt + search/document context
    ollama.ts                      client factory
    search/                        providers, page reader, decide.ts (the auto-search brain)
  store/                           zustand: chats, settings, ui
```

## Extending it

- **New search engine:** add a file in `src/lib/search/` exporting a `SearchFn`, add its id to `SearchProviderId` in `lib/types.ts`, register it in `lib/search/index.ts`. It appears in Settings.
- **New setting:** add the field to `Settings` (`lib/types.ts`) and `DEFAULT_SETTINGS` (`store/settings.ts`), put a control in a settings tab, and read it in `chatRunner.ts` / `api/chat/route.ts`. Old saved settings pick up the default automatically.
- **New settings page:** write a tab component and add one line to `TABS` in `SettingsModal.tsx`.
- **New stream event** (e.g. audio output, tool results): add it to `StreamEvent`, emit it in `api/chat/route.ts`, handle it in `chatRunner.ts`.
- **New attachment type:** teach `prepareFile` in `lib/attachments.ts` to produce the record, and add a branch to `/api/extract` for the text format.
- **Other storage server:** the browser layer is isolated in `lib/db.ts`; swap it for IndexedDB wrappers, SQLite via an API, etc.

## Notes

- Only one reply streams at a time; you can browse other chats while it runs.
- Attachments are stored in this browser, not uploaded anywhere. Use Settings → Data to export a backup (files included).
- Images require a vision model (e.g. `llava`, `gemma3`, `qwen2.5vl`). Scanned PDFs need OCR first. `.docx` isn't supported — save as PDF or text.
- If the Next server and Ollama are on different machines, set the address in Settings → Models.
