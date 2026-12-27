# Architecture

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
│       ├── tools/         index, one file per tool, helpers/ (cached-fetch, define-tool, plain-text)
│       └── http/          app, chats, settings, events
├── plans/
├── docs/
├── AGENTS.md
└── README.md
```

`web` and `server` are pnpm workspace packages; the root `package.json` keeps only shared tooling. Tests are colocated next to their topics and run with `node:test`.
