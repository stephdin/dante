# Cleanup

Make Dante so simple that you can hold all of it in your head, and so
consistent that reading one file teaches you how to read the others.

The foundation is good: small factories, one composition root, few
dependencies, comments that explain _why_. What is missing is mostly
**one of everything**: one word per concept, one definition per type, one
implementation per idea, one shape per kind of file.

## The rules

1. **One word per concept.** The UI, the code and the URLs use the same one.
2. **One home per fact.** A type, limit or default is defined once and imported.
3. **A folder is a topic, a file is an idea.** No `runs/runs.ts`, no `lib/` drawer
   for everything else.
4. **Read top to bottom.** The export comes first, its helpers follow in the
   order they are used.
5. **Arrows point one way.** Every import goes down the diagram, never up.
6. **Comments say why.** If a file needs `── section ──` banners, it wants to
   be several files.
7. **Delete before you abstract.** Extract on the second real copy, not before.

## The picture

If the code is right, this is the whole diagram:

```mermaid
flowchart TD
  web[web] -->|HTTP + SSE| http
  web -.->|types| contract
  http -.->|types| contract

  subgraph server
    http --> runs
    http --> store
    runs --> agent
    runs --> store
    runs --> events
    http --> events
    agent --> tools
    tools --> store
  end

  agent --> llama[llama.cpp]
  agent --> mcp[MCP servers]
  tools --> apis[public APIs]
```

- **store** remembers, **events** announces, **agent** answers, **runs** keeps
  answers going, **http** translates.
- `index.ts` is the only file that knows all of them.

## The structure

Today the web app lives in the root and the server in a subfolder. As
siblings, the root explains the project at a glance.

```
dante/
├── web/
│   ├── index.html
│   └── src/
│       ├── main.tsx
│       ├── routes.tsx
│       ├── index.css
│       ├── layout/        app-layout, sidebar, sidebar-resize-handle, theme
│       ├── chat/          one chat: page, messages, trace, markdown, prompt-input
│       ├── chats/         all chats: page, chat-menu, queries, dates
│       ├── settings/      page, and one file per section with its queries
│       ├── lib/           api, chat, query-client, server-events, utils
│       └── ui/            shadcn components
├── server/
│   └── src/
│       ├── index.ts       wires everything together
│       ├── config.ts      every environment variable, read once
│       ├── contract.ts    everything web and server agree on
│       ├── store.ts
│       ├── events.ts
│       ├── runs.ts
│       ├── error-message.ts
│       ├── agent/         agent, model, title, system-prompt, mcp, request-log
│       ├── tools/         index, one file per tool, cached-fetch, define-tool,
│       │                  plain-text
│       └── http/          app, chats, settings, events
├── llama.cpp/
├── plans/
└── README.md
```

`web` and `server` are both pnpm workspace packages. The root
`package.json` keeps only shared tooling. The project is called `dante`, no
longer `dante-new`.

## What to change

### 1. One word: chat

The code says _conversation_ (209 times) and _chat_ (170 times) for the same
thing. So does the UI: the header menu offers "Unterhaltung umbenennen" right
above "Chat löschen".

| Concept                | Name                           | Today                             |
| ---------------------- | ------------------------------ | --------------------------------- |
| A saved chat           | `Chat`                         | `Conversation`                    |
| Its entry in a list    | `ChatSummary`                  | `ConversationSummary`, `chat`     |
| The live AI SDK object | `ChatSession`                  | `Chat<UIMessage>` (6 times)       |
| One answer being made  | `Run`                          | `Run`                             |
| Page                   | `/chats/:id`                   | `/conversation/:id`               |
| API                    | `/api/chats`, `/api/chats/:id` | `/api/conversations`, `/api/chat` |
| Events                 | `chatId`                       | `conversationId`                  |
| In the UI              | Chat                           | Chat, Unterhaltung                |

`/chats` stays the overview page and `/chats/:id` opens one chat; `/new`
stays. A redirect keeps old `/conversation/:id` links working.

The API routes in full: `GET/POST /api/chats`, `GET/PATCH/DELETE
/api/chats/:id`, `GET /api/chats/:id/stream` and `POST
/api/chats/:id/stop`. The AI SDK transport keeps posting to one endpoint,
`POST /api/chats`; its body carries the chat id as today. `ServerEvent`
replaces `conversationId` with `chatId` in the same commit.

The SQLite table keeps its name `conversations`; renaming it would mean a
migration for no visible gain. The SQL in `store.ts` is the only place that
knows.

### 2. One contract

`src/lib/api.ts` says its types "mirror the server's", by hand. The copies
are more than they look: `Conversation`, `ConversationSummary`, `ServerEvent`,
`ModelInfo`, `ModelSetting`, `BuiltinTool`, `SystemPrompt` and the chat
request body. The prompt limit `20_000` and the name `"code_mode"` are
copied too. Two names already mean different things on each side: the web
`BuiltinTool` is a tool state, while the server `BuiltinTool` is a registry
entry, and only the web `ConversationSummary` has `running`.

All of it moves to `server/src/contract.ts`:

- `Chat` (a saved chat) and `ChatSummary` (its list entry); the API responses
  `ChatResponse` and `ChatSummaryResponse` add `running`;
- `ChatDraft` (`Omit<Chat, "updatedAt">`), replacing the
  `Omit<Conversation, "updatedAt">` written four times;
- `ServerEvent` (with `chatId`), `ModelInfo`, `ModelSetting`, `SystemPrompt`,
  `ChatRequest` and `ToolState` (the tool state the web calls `BuiltinTool`);
- `MAX_SYSTEM_PROMPT_LENGTH`, `MAX_TITLE_LENGTH` and `CODE_MODE`;
- `messageText(message)`, the pure helper both sides already copy
  (`server/src/agent/message-text.ts` and `getMessageText` in the web app).

The location is deliberate: `dante-server` gets an `exports` entry
`"./contract": "./src/contract.ts"`, and the web package depends on
`dante-server: "workspace:*"` only for it. The contract imports only types
from `ai`, so the web bundle pulls no server runtime code. The Docker builder
stage must copy `server/src/contract.ts` before `pnpm build`. A change on one
side then fails the typecheck on the other.

### 3. One way to write a tool

This is the largest gain. The three tools that use the network each carry
their own copy of the cache, rate limit and fetch code. `plainText` exists
twice, character for character. Inputs are cast by hand 7 times although zod
already knows their type, and errors are caught in two different styles.

Three small helpers replace all of it:

- **`cached-fetch.ts`**: `createCachedFetch({ service, requestsPerHour })`
  returns `getJson(url, ttl, { signal })`. Create one instance per service at
  module scope, not inside a tool's `create`, so the cache and hourly limit
  survive every run. It takes `fetch` and `now` as options so tests control
  time and network, and forwards the abort signal to the fetch.
- **`define-tool.ts`**: wraps `dynamicTool`, infers the input from the schema,
  forwards `abortSignal` to `run`, and turns a thrown error into
  `{ error: errorMessage(error) }`. It stays on `dynamicTool`, so saved chats
  and the trace UI see the same parts as before.
- **`plain-text.ts`**: one `plainText` for `tagesschau.ts` and `wiki.ts`.

Every tool file then has the same shape: what the user sees, what the model
sees, how it works.

```ts
export const datetime: BuiltinTool = {
  id: "datetime",
  label: "Datum & Uhrzeit",
  description: "Das Modell kann das aktuelle Datum und die Uhrzeit abfragen.",
  enabledByDefault: true,
  create: () => ({
    datetime: defineTool({
      title: "Datum & Uhrzeit",
      description: "Returns the current date, time, weekday and time zone. …",
      input: z.object({}),
      run: currentDateTime,
    }),
  }),
}
```

The registry becomes a table of contents:

```ts
export const builtinTools = [
  datetime,
  searchChats,
  tagesschau,
  wikipedia,
  weather,
  codeMode,
]
```

The commented-out ideas in `builtin-tools.ts` move to `plans/tools.md`.

### 4. A calmer server

- **`config.ts`**: `process.env` is read in 4 files, partly on import, partly
  per request. Read it once with `readConfig(process.env)`, validate it and
  pass it down. Missing or invalid values fail at startup with a clear
  message. The selected model stays a per-run setting from the store, not
  config. `DANTE_API_TOKEN` moves here too; until the token UI exists it
  remains usable only through a reverse proxy (see `plans/api-token.md`).
- **`store.ts`**: three interfaces, one implementation, two files. Fold them
  into `createStore` with `type Store = ReturnType<typeof createStore>`, the
  pattern `Runs` and `EventBus` already use. Split `save` into `create` and
  `saveMessages`, the second update-only (bug 1). Add `PRAGMA user_version`
  and a tiny migration list now, so the next schema change has one path.
- **`agent.ts`**: does five jobs. Move the request log and the titles to their
  own files; what remains is one turn. `streamAgent` takes five positional
  arguments; `createAgent(…)` returns `{ answer, title }` instead. Keep the
  “read settings per run” behavior and start titling alongside the answer.
  Give `connectMcp` a timeout and the run's abort signal; a dead server must
  not hang a turn.
- **`http/`**: `api.ts` becomes one router per topic. The hand-written
  `typeof` checks become zod schemas, which is already a dependency. Bad JSON
  or schema failures return 400, a run already in progress returns 409, and
  regenerating with no history is rejected instead of creating an empty chat.
  Validate chat ids and bound title length with `MAX_TITLE_LENGTH`. `titleFrom`
  moves to `title.ts`, next to the other half of that idea.
- **Shutdown**: `server.close` waits for open SSE responses; track or close
  them, call `closeAllConnections` after a grace period, and ignore repeated
  signals. A stopped run must not wait on a tool fetch or MCP connect.
- **`error-message.ts`** has the one `errorMessage` helper, replacing
  `errorText` in `runs.ts`, the casts in `weather.ts`/`tagesschau.ts` and
  `guarded` in `wiki.ts`.

`index.ts` then reads like a sentence:

```ts
const config = readConfig(process.env)
const store = createStore(config.databasePath)
const events = createEventBus()
const agent = createAgent({ config, store })
const runs = createRuns({ store, events, agent })
const app = createApp({ config, store, events, runs })
```

### 5. A calmer web app

- **One chat menu.** The dropdown and the delete dialog exist three times, the
  rename dialog twice, the `rename` function three times (`app-sidebar`,
  `chats-page`, `conversation-menu`). One `ChatMenu` with a `RenameDialog` and
  a `DeleteDialog` serves all of them. The sidebar keeps its inline rename.
  Deleting also evicts the chat from the `Chat` map in `lib/chat.ts`; if the
  request fails, the optimistic rollback and the error state still make sense.
- **A bounded chat cache.** `lib/chat.ts` currently keeps every `Chat` for the
  tab's lifetime and `loadChat` skips syncing an id it already has. Drop a
  chat from the map on delete and on a 404 from `syncChat`, and cap inactive
  chats. `ConversationPage` handles a chat that no longer exists (show not
  found or go to `/new`) instead of showing cached messages.
- **One settings section.** `SettingsSection` takes a title and a description;
  loading and error states look the same everywhere. Each section gets its own
  file together with its queries, so `lib/model.ts`, `lib/tools.ts` and
  `lib/system-prompt.ts` disappear.
- **One optimistic update.** `useListMutation` and `useSetToolEnabled` are the
  same code. Keep one `useOptimisticMutation`.
- **Errors reach the user.** `ChatView` reads `error` from `useChat` and shows
  it below the last message with a retry. Server run errors are mapped to the
  German error form rather than shown as raw English.
- **No nested ternaries in JSX.** Early returns or a small component, as
  `ChatList` in the sidebar already does.
- **Leave `ui/` alone.** It is half of the web code (2,877 of 5,682 lines) and
  belongs to shadcn. Only its visible strings get translated.

### 6. The words

- **Consistent German.** "Model-Einstellung" becomes "Modell", the menu and the
  dialogs say "Chat". The server's placeholder title "Neue Unterhaltung", the
  export fallbacks "Unterhaltung"/"unterhaltung" and the empty-state copy
  follow too. Still English: "Copy", "Copied", "Close", "Loading",
  "Toggle Sidebar", "Scroll to end" in `ui/`.
- **One form for errors:** what happened, then what to do, as a full sentence.
  "Die Chats konnten nicht geladen werden. Lade die Seite neu." Run errors are
  user-facing: `createModel` throws English text such as "no model selected",
  so map known errors for display (or make the text German) while keeping
  logs English.
- **One `<h1>` per page.** `/chats` has two, "Übersicht" and "Chats"; `/new`
  has an empty header `<h1>` plus the greeting `<h1>`. Either the layout only
  renders its `<h1>` when there is a title, or the page owns the heading.
- **Languages by audience:** German for the user, English for the model, the
  code and the logs. The weather tool sends the model German conditions,
  weekday (`de-DE`) and compass initials (`NO`, `SO`, `O`), all with English
  keys; send English for all three.

### 7. The page

- `/** … */` documents a declaration, `//` explains a line. Today both do both.
- Constants, then exports, then helpers. In `agent.ts` the main types start at
  line 93; in `model.ts` the opening comment describes nothing.
- Prettier formats everything: Markdown, CSS, JSON and YAML too (ignore
  lockfiles, `llama.cpp/` and `.env`). `task check` currently fails on
  `code-mode.ts`, and `README.md` and `index.css` are not covered (the latter
  uses four spaces, unlike every other file). `tailwindStylesheet` in
  `.prettierrc` moves with `index.css` in step 7.
- oxlint reports one warning, the control characters in `wiki.ts`; fix it with
  a character-class check or `\p{Cc}`, then let warnings fail the check. Give
  the server its own node environment instead of browser globals.
- Un-export what nobody imports: `relativeTime`, `ConversationGroup`, `Theme`,
  `ToolContext`.
- Replace Vite's default favicon `vite.svg` with our own.

### 8. The README

It should be the first beautiful file. It is also partly wrong:

- It asks for Node 24; the server requires 26.
- The roadmap lists MCP servers, tool use and model settings, which exist.
- `DANTE_MCP_URLS` and `DANTE_STATIC_DIR` are not documented, and `task dev`
  also starts llama.cpp.

New order: one sentence, one screenshot, quick start, the diagram above, the
folder tree, configuration. Document that `DANTE_API_TOKEN` is reverse-proxy
only until `plans/api-token.md` lands. The rules from this plan go into a
short `AGENTS.md`; a tiny `CLAUDE.md` points to it (or the reverse), so agents
keep the code this way.

### 9. The repository

- **One toolchain:** rename the root package to `dante`, add `packageManager`
  for pnpm 12 and root `engines.node >=26`. The Dockerfile installs that same
  pnpm version (Corepack if the image has it, otherwise `npm install -g`) and
  gets a `HEALTHCHECK` against `/api/health`.
- **Tests and CI:** add a `node:test` task (no new dependency), include it in
  `task check`, and add a small GitHub Actions workflow that runs `task check`.
- **Dependencies:** move the `shadcn` CLI to `devDependencies`; check whether
  `oxc-transform-react` is still needed.
- **Local dev:** `task dev` starts web and server only; `task dev:all` (or
  `task llama` alongside) adds llama.cpp. The llama task is Windows-only today
  (`run.bat` via `cmd`); either add `run.sh` or say so in the README.
  `DANTE_MODEL_URL` may point at a remote server anyway.

## Bugs found on the way

The first two come from the structure, so the cleanup should fix them.

1. **Deleted chats come back.** Deleting a chat while it is answering stops the
   run, but the run's final save inserts the chat again. Reproduced with an
   in-memory database. `store.save` does two jobs: split it into `create` and
   `saveMessages`, and let the second only update. On the client, the `chats`
   map never forgets a deleted chat either: `loadChat` trusts the cached id,
   so Back can show a deleted chat and sending recreates it. Evict on delete
   and on 404 in `syncChat` (see section 5).
2. **Failed answers are silent.** `ChatView` never reads `error` from
   `useChat`, so messages such as "no model selected; pick one in the
   settings" never reach the user. Show them below the last message, with a
   retry, in the German error form. Found by reading the code, not yet
   reproduced.
3. **Stop and shutdown can linger.** Tool fetches ignore the run's abort
   signal, `connectMcp` has no timeout, and `server.close` waits for open SSE
   responses. Found by reading the code, not yet reproduced; fixes are in
   sections 3 and 4.

## The order

Each step is its own commit, leaves the app working and passes `task check`.

| #   | Step                                                                | Behavior      |
| --- | ------------------------------------------------------------------- | ------------- |
| 1   | Make `task check` green, format all files, pin the toolchain        | same          |
| 2   | Tests with `node:test` (`task test`), CI: store, runs, tools, dates | same          |
| 3   | Fix the bugs, including the client chat cache                       | **changes**   |
| 4   | Tools: `cached-fetch`, `define-tool`, `plain-text`, one shape       | same          |
| 5   | Server: `config`, `store`, `agent`, `http`, shutdown                | same          |
| 6   | Contract: all shared shapes, constants and `messageText`            | same          |
| 7   | Move the web app to `web/`, only moves and paths                    | same          |
| 8   | Web: folders by topic, `ChatMenu`, `SettingsSection`, cache cap     | same          |
| 9   | Rename conversation to chat, exact routes, API and `chatId`         | **new URLs**  |
| 10  | Strings, headings, German errors, favicon                           | **new words** |
| 11  | README, `AGENTS.md`, `CLAUDE.md`                                    | same          |

- Step 2 comes early because there are no tests at all today, and everything
  after it moves code around. Tests cover delete-while-running and
  delete-while-titling, stop-saves-partial, concurrent start, cache TTL and
  rate limits, `titleFrom`, `plainText` and the date helpers.
- Step 6 needs the contract in the Docker builder stage. Step 7 also touches
  the `Dockerfile`, `Taskfile.yml`, `components.json`, `vite.config.ts`, the
  tsconfigs, `.prettierrc`, `.prettierignore`, `.oxlintrc.json` and
  `pnpm-workspace.yaml`. Verify it with a Docker build. Keeping it free of
  other changes preserves the git history of every file.
- Step 9 changes the API and the AI SDK transport URL together; an old
  browser tab is expected to reload.
- Moves and edits never share a commit.

## Not in this cleanup

- **API token UI.** `DANTE_API_TOKEN` currently only works for clients that
  send the header, such as a reverse proxy; the web app never sends it and
  `EventSource` cannot. The small prompt for entering a token belongs in its
  own plan, `plans/api-token.md`. This cleanup only moves the token into
  `config.ts` and documents the reverse-proxy limitation.

## What stays

Beauty is also what we leave alone:

- The factories (`createRuns`, `createEventBus`): no classes, no framework.
- Runs that live outside the HTTP request, with replay for late subscribers.
- The comments that explain why. They are the best part of the code; move them
  with it.
- The dependencies. This plan adds none.

## Done when

- Every concept has one name, and a search for it finds everything.
- Every import follows the diagram.
- A new tool is one new file and one line in the registry.
- A new setting is one section file, one route and one entry in the contract.
- A deleted chat stays deleted in every tab and after a reload.
- `task check` runs the tests, and CI runs `task check` on every push.
- Someone new can explain Dante after reading the README and `index.ts`.
