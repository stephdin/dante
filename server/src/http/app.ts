import { Hono } from "hono"
import { bearerAuth } from "hono/bearer-auth"
import { HTTPException } from "hono/http-exception"
import { logger } from "hono/logger"
import type { Config } from "../config.ts"
import type { EventBus } from "../events.ts"
import type { Runs } from "../runs.ts"
import type { Store } from "../store.ts"
import { createChatRoutes } from "./chats.ts"
import { createEventRoutes } from "./events.ts"
import { createSettingsRoutes } from "./settings.ts"

export function createApp({
  config,
  store,
  events,
  runs,
}: {
  config: Config
  store: Store
  events: EventBus
  runs: Runs
}) {
  const app = new Hono().basePath("/api")

  app.use(logger())

  app.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse()
    console.error(err)
    return c.json({ error: "internal server error" }, 500)
  })

  app.get("/health", (c) => c.text("ok"))

  if (config.apiToken) app.use("/*", bearerAuth({ token: config.apiToken }))

  app.route("/", createChatRoutes({ store, runs, events }))
  app.route("/", createSettingsRoutes({ store, config }))
  app.route("/", createEventRoutes({ events }))

  return app
}
