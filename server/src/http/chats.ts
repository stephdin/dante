import { Hono } from "hono"
import {
  createUIMessageStreamResponse,
  validateUIMessages,
  type UIMessage,
} from "ai"
import { z } from "zod"
import { titleFrom } from "../agent/title.ts"
import { MAX_TITLE_LENGTH } from "../contract.ts"
import type { EventBus } from "../events.ts"
import type { Runs } from "../runs.ts"
import type { Store } from "../store.ts"

const chatIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/)

const renameSchema = z.object({
  title: z.string().trim().min(1).max(MAX_TITLE_LENGTH),
})

const chatRequestSchema = z.object({
  id: chatIdSchema,
  trigger: z.enum(["submit-message", "regenerate-message"]),
  messageId: z.string().optional(),
  message: z.unknown().optional(),
})

export function createChatRoutes({
  store,
  runs,
  events,
}: {
  store: Store
  runs: Runs
  events: EventBus
}) {
  const app = new Hono()

  app.get("/conversations", (c) =>
    c.json(
      store.list().map((conversation) => ({
        ...conversation,
        running: runs.isRunning(conversation.id),
      }))
    )
  )

  app.get("/conversations/:id", (c) => {
    const id = c.req.param("id")
    if (!validChatId(id)) return c.json({ error: "invalid chat id" }, 400)
    const conversation = store.get(id)
    if (!conversation) return c.json({ error: "not found" }, 404)
    return c.json({ ...conversation, running: runs.isRunning(id) })
  })

  app.patch("/conversations/:id", async (c) => {
    const id = c.req.param("id")
    if (!validChatId(id)) return c.json({ error: "invalid chat id" }, 400)
    const parsed = renameSchema.safeParse(
      await c.req.json().catch(() => undefined)
    )
    if (!parsed.success) return c.json({ error: "invalid request body" }, 400)
    if (!store.rename(id, parsed.data.title)) {
      return c.json({ error: "not found" }, 404)
    }
    events.publish({ type: "chats-changed" })
    return c.body(null, 204)
  })

  app.delete("/conversations/:id", (c) => {
    const id = c.req.param("id")
    if (!validChatId(id)) return c.json({ error: "invalid chat id" }, 400)
    runs.stop(id)
    if (!store.delete(id)) return c.json({ error: "not found" }, 404)
    events.publish({ type: "chats-changed" })
    return c.body(null, 204)
  })

  // ── Chat (AI SDK transport protocol) ──────────────────────────────────────

  app.post("/chat", async (c) => {
    const parsed = chatRequestSchema.safeParse(
      await c.req.json().catch(() => undefined)
    )
    if (!parsed.success) return c.json({ error: "invalid request body" }, 400)
    const { id, trigger, messageId, message } = parsed.data
    if (runs.isRunning(id)) {
      return c.json({ error: "a run is already active" }, 409)
    }

    const existing = store.get(id)
    const history = existing?.messages ?? []
    let messages: UIMessage[]
    if (trigger === "regenerate-message") {
      if (history.length === 0) {
        return c.json({ error: "nothing to regenerate" }, 400)
      }
      messages = truncateForRegenerate(history, messageId)
      if (messages.length === 0) {
        return c.json({ error: "nothing to regenerate" }, 400)
      }
    } else {
      if (message === undefined) {
        return c.json({ error: "message required" }, 400)
      }
      let incoming: UIMessage
      try {
        incoming = await parseMessage(message)
      } catch {
        return c.json({ error: "invalid message" }, 400)
      }
      messages = [...history, incoming]
    }

    runs.start({ id, title: existing?.title ?? titleFrom(messages), messages })
    return createUIMessageStreamResponse({ stream: runs.subscribe(id)! })
  })

  app.get("/chat/:id/stream", (c) => {
    const id = c.req.param("id")
    if (!validChatId(id)) return c.json({ error: "invalid chat id" }, 400)
    const stream = runs.subscribe(id)
    if (!stream) return c.body(null, 204)
    return createUIMessageStreamResponse({ stream })
  })

  app.post("/chat/:id/stop", (c) => {
    const id = c.req.param("id")
    if (!validChatId(id)) return c.json({ error: "invalid chat id" }, 400)
    runs.stop(id)
    return c.body(null, 204)
  })

  return app
}

function validChatId(id: string) {
  return chatIdSchema.safeParse(id).success
}

async function parseMessage(message: unknown) {
  const [parsed] = await validateUIMessages<UIMessage>({ messages: [message] })
  return parsed
}

/** Same truncation as the client: drops the answer that gets regenerated. */
function truncateForRegenerate(messages: UIMessage[], messageId?: string) {
  const index = messageId
    ? messages.findIndex((m) => m.id === messageId)
    : messages.findLastIndex((m) => m.role === "assistant")
  if (index === -1) return messages
  const end = messages[index].role === "assistant" ? index : index + 1
  return messages.slice(0, end)
}
