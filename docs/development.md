# Development

Without Task, run `pnpm install`, copy `server/.env.example` to `server/.env`, and start `pnpm --filter dante-web dev --host` and `pnpm --filter dante-server dev` in two terminals.

```sh
task check   # typecheck, lint, tests and formatting
task test    # node:test suites
task format  # Prettier
task build   # build web/dist
```

Add a shadcn/ui component from `web/` with `pnpm exec shadcn add <component>`; it lands in `web/src/ui`.

The coding rules live in [AGENTS.md](../AGENTS.md).
