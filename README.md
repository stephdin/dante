# Dante

Dante is a calm chat interface for local and remote LLMs, with runs that keep going on the server and stay in sync across every open tab.

![Dante](docs/screenshot.png)

## Quick start

Dante needs Node.js 26 or newer and pnpm 12.

```sh
# Install dependencies and copy server/.env.example to server/.env
task setup
```

Set `DANTE_MODEL_URL` in `server/.env`, then start the web app (Vite on :5173) and the server (Hono on :3000) with live reload:

```sh
task dev
```

Open http://localhost:5173 and send a message. `task dev` starts only the web app and the server; `task dev:all` also launches llama.cpp from the sibling `../llama.cpp` folder with the models from `models.ini` (Windows only, via `run.bat`). `DANTE_MODEL_URL` can point at any llama.cpp server, local or remote.

Without Task, run `pnpm install`, copy `server/.env.example` to `server/.env`, and start `pnpm --filter dante-web dev --host` and `pnpm --filter dante-server dev` in two terminals.

## How it works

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

- **store** remembers, **events** announces, **agent** answers, **runs** keeps answers going, **http** translates.
- `server/src/index.ts` is the only file that knows all of them.
- `web` and `server` share `server/src/contract.ts`, so a change on one side fails the typecheck on the other.

## Folder tree

```text
dante/
├── web/
│   ├── index.html
│   ├── public/
│   └── src/
│       ├── main.tsx
│       ├── routes.tsx
│       ├── index.css
│       ├── layout/        app-layout, sidebar, sidebar-resize-handle, theme
│       ├── chat/          one chat: page, new-page, messages, trace, markdown, prompt-input
│       ├── chats/         all chats: page, chat-menu, queries, dates
│       ├── settings/      page, section, and one file per section with its queries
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
│       ├── tools/         index, one file per tool, cached-fetch, define-tool, plain-text
│       └── http/          app, chats, settings, events
├── plans/
├── docs/
├── AGENTS.md
└── README.md
```

`web` and `server` are pnpm workspace packages; the root `package.json` keeps only shared tooling. Tests are colocated next to their topics and run with `node:test`. The local llama.cpp binaries and models live outside this repository in the sibling folder `../llama.cpp`.

## Configuration

The server reads `server/.env` once at startup; missing or invalid values fail with a clear message.

| Variable              | Description                                                                  |
| --------------------- | ---------------------------------------------------------------------------- |
| `PORT`                | Server port (default: `3000`)                                                |
| `DANTE_DB_PATH`       | SQLite database file (default: `dante.db`)                                   |
| `DANTE_MODEL_URL`     | Base URL of the llama.cpp server, e.g. `http://localhost:9931/v1` (required) |
| `DANTE_MODEL_API_KEY` | API key for the llama.cpp server, if it requires one                         |
| `DANTE_MCP_URLS`      | Comma-separated Streamable HTTP endpoints of MCP servers; empty for none     |
| `DANTE_API_TOKEN`     | Bearer token for `/api/*` routes; leave empty to disable auth                |
| `DANTE_STATIC_DIR`    | Built web app directory for the server to serve (Docker sets `/app/dist`)    |
| `DANTE_LOG_PROMPTS`   | Set to any value to print every request to the model to the log              |

> `DANTE_API_TOKEN` currently works only for clients that send the header, such as a reverse proxy; the web app does not send it and `EventSource` cannot. Until the prompt in `plans/api-token.md` lands, keep it empty for browser use or put the app behind a reverse proxy. `GET /api/health` stays public for the Docker healthcheck.

## Development

```sh
task check   # typecheck, lint, tests and formatting
task test    # node:test suites
task format  # Prettier
task build   # build web/dist
```

Add a shadcn/ui component from `web/` with `pnpm exec shadcn add <component>`; it lands in `web/src/ui`.

The coding rules live in [AGENTS.md](AGENTS.md).
