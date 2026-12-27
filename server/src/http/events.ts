import { Hono } from "hono"
import { streamSSE } from "hono/streaming"
import type { EventBus } from "../events.ts"

export function createEventRoutes({ events }: { events: EventBus }) {
  const app = new Hono()

  app.get("/events", (c) =>
    streamSSE(c, async (stream) => {
      const unsubscribe = events.subscribe((event) => {
        void stream.writeSSE({ data: JSON.stringify(event) })
      })
      stream.onAbort(unsubscribe)
      // Send something right away: proxies (like Vite's dev proxy) hold the
      // response until the first byte, so the client's "open" never fires.
      await stream.write(": connected\n\n")
      // Keep idle connections from being closed by proxies.
      while (!stream.aborted) {
        await stream.sleep(25_000)
        await stream.write(": ping\n\n")
      }
    })
  )

  return app
}
