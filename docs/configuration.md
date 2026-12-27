# Configuration

The server reads `server/.env` once at startup; missing or invalid values fail with a clear message.

| Variable              | Description                                                                        |
| --------------------- | ---------------------------------------------------------------------------------- |
| `PORT`                | Server port (default: `3000`)                                                      |
| `DANTE_DB_PATH`       | SQLite database file (default: `dante.db`)                                         |
| `DANTE_MODEL_URL`     | Base URL of a running llama.cpp server, e.g. `http://localhost:9931/v1` (required) |
| `DANTE_MODEL_API_KEY` | API key for the llama.cpp server, if it requires one                               |
| `DANTE_MCP_URLS`      | Comma-separated Streamable HTTP endpoints of MCP servers; empty for none           |
| `DANTE_API_TOKEN`     | Bearer token for `/api/*` routes; leave empty to disable auth                      |
| `DANTE_STATIC_DIR`    | Built web app directory for the server to serve (Docker sets `/app/dist`)          |
| `DANTE_LOG_PROMPTS`   | Set to any value to print every request to the model to the log                    |

> `DANTE_API_TOKEN` currently works only for clients that send the header, such as a reverse proxy; the web app does not send it and `EventSource` cannot. Until the prompt in `plans/api-token.md` lands, keep it empty for browser use or put the app behind a reverse proxy. `GET /api/health` stays public for the Docker healthcheck.
