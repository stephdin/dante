# Dante

Dante is a calm chat interface for local and remote LLMs, with runs that keep going on the server and stay in sync across every open tab.

![Dante](docs/screenshot.png)

## Quick start

Dante needs Node.js 26 or newer and pnpm 12.

```sh
# Install dependencies and copy server/.env.example to server/.env
task setup
```

Set `DANTE_MODEL_URL` in `server/.env` to a running llama.cpp server, then start the web app (Vite on :5173) and the server (Hono on :3000) with live reload:

```sh
task dev
```

Open http://localhost:5173 and send a message.

## Docs

- [Architecture](docs/architecture.md)
- [Configuration](docs/configuration.md)
- [Development](docs/development.md)
- [Coding rules](AGENTS.md)
