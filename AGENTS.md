# Agent guide

Dante is meant to be small enough to hold in your head and consistent enough
that reading one file teaches you how to read the others. Keep these rules
when changing it.

## The rules

1. **One word per concept.** The UI, the code and the URLs use the same one.
2. **One home per fact.** A type, limit or default is defined once and
   imported. Shared shapes, constants and pure helpers live in
   `server/src/contract.ts`.
3. **A folder is a topic, a file is an idea.** No `runs/runs.ts`, no `lib/`
   drawer for everything else.
4. **Read top to bottom.** The export comes first, its helpers follow in the
   order they are used.
5. **Arrows point one way.** Imports follow the diagram in `docs/architecture.md`, never
   up.
6. **Comments say why.** If a file needs `── section ──` banners, it wants to
   be several files.
7. **Delete before you abstract.** Extract on the second real copy, not before.

## Working in the repo

- **Languages by audience:** German for the user, English for the model, the
  code and the logs.
- **Errors tell the user what happened and what to do**, as full sentences
  ("Die Chats konnten nicht geladen werden. Lade die Seite neu."). Logs stay
  English.
- **Leave `web/src/ui/` to shadcn.** Only translate its visible strings.
- **One `<h1>` per page.**
- **Tools:** one file per built-in tool in `server/src/tools/` plus one line
  in `tools/index.ts`; shared tool helpers live in `tools/helpers/`. Use
  `defineTool` for every tool and `createCachedFetch` for network access; pass
  the run's abort signal through.
- **Settings:** a new section is one file in `web/src/settings/`, its route in
  `server/src/http/settings.ts` and its shared shape in `contract.ts`.
- **Tests and checks:** colocate `*.test.ts` files and run `task check` before
  committing. Tests use `node:test`; no new dependencies.
- **Moves and edits never share a commit.**
- **The factories stay factories:** one composition root (`server/src/index.ts`),
  no classes and no framework.
