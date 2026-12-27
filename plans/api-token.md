# API token

Dante can require a bearer token on `/api/*` via `DANTE_API_TOKEN`, but the
web app neither sends nor asks for one. Setting the variable today locks the
UI out, and `EventSource` retries the 401 forever. This is the small prompt
for entering the token, kept separate from the cleanup.

The cleanup only moves the token into `config.ts` and documents the
reverse-proxy limitation; this plan adds the web side.

## Behavior

- **No token configured:** nothing changes.
- **Token required, none saved:** a centered card on first load asks for it:
  one password-style input ("API-Token"), a short explanation and "Speichern".
- **Valid token:** the normal app.
- **Wrong token:** the same card says "Der Token ist ungültig. Prüfe den
  Token und versuche es erneut." The stored token is cleared. Any later 401
  brings the card back.
- **Settings:** a small "Verbindung" section offers "Token ändern" and
  "Token entfernen" whenever the server requires a token.

The card is German like the rest of the UI; logs and API errors stay English.

## Server

- Keep `GET /api/health` public for the Docker healthcheck.
- Add a public `GET /api/session` returning `{ tokenRequired: boolean }`
  before the auth middleware, so the app knows whether to prompt before
  firing its normal queries. It exposes no secret.
- The rest keeps `bearerAuth`; ensure a 401 carries `WWW-Authenticate:
  Bearer` so the client can tell auth from other failures.

## Web

- One place owns the token: `lib/api.ts` reads `localStorage` key
  `dante.token`, sends `Authorization: Bearer …` and treats a 401 as "clear
  the token, show the prompt".
- `EventSource` cannot send headers. The event stream becomes a `fetch` +
  `ReadableStream` SSE reader in `lib/server-events.ts`: same events, header
  included, reconnect with backoff, stop on 401, reconnect when a token is
  saved.
- A small auth state (context or store) gates the app: load session → prompt
  → routes. Queries do not run until the gate is past.
- The token never appears in a URL, query string or log line.

## Notes

- `localStorage` is readable by any script on the origin. That is acceptable
  for a single-user local Dante, but say so in the README.
- A bearer header avoids CSRF; no cookie work is needed.
- Tests: `GET /api/session` with and without a configured token; 401/200 on a
  protected route; the web token helper (read, attach, clear on 401). The SSE
  reader can be tested against a small local HTTP stream.

## Steps

1. Server: token in config, `GET /api/session`, tests.
2. Web: token helper, header on requests, 401 handling, fetch-based SSE.
3. UI: gate card, "Verbindung" settings section, strings.
4. README and docs; verify with a configured token and without.
