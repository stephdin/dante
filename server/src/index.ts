import { serve } from "@hono/node-server"
import { serveStatic } from "@hono/node-server/serve-static"
import { Hono } from "hono"
import { createAgent } from "./agent/agent.ts"
import { readConfig } from "./config.ts"
import { createEventBus } from "./events.ts"
import { createApp } from "./http/app.ts"
import { createRuns } from "./runs.ts"
import { createStore } from "./store.ts"

const config = readConfig(process.env)
const store = createStore(config.databasePath)
const events = createEventBus()
const agent = createAgent({ config, store })
const runs = createRuns({ store, events, agent })
const app = new Hono()

// In production (Docker) the server also serves the built web app. Unknown
// non-API paths get index.html so client-side routes survive a reload.
const staticDir = config.staticDir
if (staticDir) {
  app.use("*", serveStatic({ root: staticDir }))
  app.get("*", (c, next) =>
    c.req.path.startsWith("/api/")
      ? next()
      : serveStatic({ root: staticDir, path: "index.html" })(c, next)
  )
}

app.route("/api", createApp({ config, store, events, runs }))

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  console.log(`Dante server listening on http://localhost:${info.port}`)
})

// Stop runs first so their partial answers get saved, then close the DB.
let shuttingDown = false
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (shuttingDown) return
    shuttingDown = true
    void (async () => {
      await runs.stopAll()
      store.close()
      const force = setTimeout(() => {
        if ("closeAllConnections" in server) server.closeAllConnections()
      }, 5_000)
      force.unref()
      server.close(() => {
        clearTimeout(force)
        process.exit(0)
      })
    })()
  })
}
