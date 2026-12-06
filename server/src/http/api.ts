import { Hono } from "hono"
import { bearerAuth } from "hono/bearer-auth"
import { HTTPException } from "hono/http-exception"
import { logger } from "hono/logger"
import { streamSSE } from "hono/streaming"
import {
  createUIMessageStreamResponse,
  validateUIMessages,
  type UIMessage,
} from "ai"
import {
  builtinToolStates,
  builtinTools,
} from "../agent/tools/builtin-tools.ts"
import { messageText } from "../agent/message-text.ts"
import {
  DEFAULT_SYSTEM_PROMPT,
  MAX_SYSTEM_PROMPT_LENGTH,
  resetSystemPrompt,
  setSystemPrompt,
  systemPrompt,
} from "../agent/system-prompt.ts"
import {
  listModels,
  modelSetting,
  resetModelSetting,
  setModelSetting,
} from "../agent/model.ts"
import type { EventBus } from "../events/bus.ts"
import type { Runs } from "../runs/runs.ts"
import type {
  ConversationStore,
  SettingsStore,
  ToolSettingsStore,
} from "../store/store.ts"

type ChatRequest = {
  id: string
  trigger: "submit-message" | "regenerate-message"
  messageId?: string
  message?: unknown
}

export function createApi(deps: {
  store: ConversationStore & ToolSettingsStore & SettingsStore
  runs: Runs
  events: EventBus
  token?: string
}) {
  const { store, runs, events, token } = deps
  const app = new Hono().basePath("/api")

  app.use(logger())

  app.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse()
    console.error(err)
    return c.json({ error: "internal server error" }, 500)
  })

  app.get("/health", (c) => c.text("ok"))

  if (token) app.use("/*", bearerAuth({ token }))

  // ── Conversations ──────────────────────────────────────────────────────────

  app.get("/conversations", (c) =>
    c.json(
      store.list().map((conversation) => ({
        ...conversation,
        running: runs.isRunning(conversation.id),
      }))
    )
  )

  app.get("/conversations/:id", (c) => {
    const conversation = store.get(c.req.param("id"))
    if (!conversation) return c.json({ error: "not found" }, 404)
    return c.json({ ...conversation, running: runs.isRunning(conversation.id) })
  })

  app.patch("/conversations/:id", async (c) => {
    const { title } = await c.req.json<{ title?: unknown }>()
    if (typeof title !== "string" || !title.trim()) {
      return c.json({ error: "title required" }, 400)
    }
    if (!store.rename(c.req.param("id"), title.trim())) {
      return c.json({ error: "not found" }, 404)
    }
    events.publish({ type: "conversations-changed" })
    return c.body(null, 204)
  })

  app.delete("/conversations/:id", (c) => {
    const id = c.req.param("id")
    runs.stop(id)
    if (!store.delete(id)) return c.json({ error: "not found" }, 404)
    events.publish({ type: "conversations-changed" })
    return c.body(null, 204)
  })

  // ── Built-in tools ────────────────────────────────────────────────────────

  app.get("/tools", (c) => c.json(builtinToolStates(store.toolStates())))

  app.patch("/tools/:id", async (c) => {
    const id = c.req.param("id")
    if (!builtinTools.some((tool) => tool.id === id)) {
      return c.json({ error: "not found" }, 404)
    }
    const { enabled } = await c.req.json<{ enabled?: unknown }>()
    if (typeof enabled !== "boolean") {
      return c.json({ error: "enabled required" }, 400)
    }
    store.setToolEnabled(id, enabled)
    return c.body(null, 204)
  })

  // ── System prompt ─────────────────────────────────────────────────────────

  // The default comes along so the UI can show what a reset brings back.
  const systemPromptResponse = () => ({
    ...systemPrompt(store),
    defaultPrompt: DEFAULT_SYSTEM_PROMPT,
  })

  app.get("/settings/system-prompt", (c) => c.json(systemPromptResponse()))

  app.put("/settings/system-prompt", async (c) => {
    const { prompt } = await c.req.json<{ prompt?: unknown }>()
    if (typeof prompt !== "string") {
      return c.json({ error: "prompt required" }, 400)
    }
    if (prompt.length > MAX_SYSTEM_PROMPT_LENGTH) {
      return c.json({ error: "prompt too long" }, 400)
    }
    setSystemPrompt(store, prompt)
    return c.json(systemPromptResponse())
  })

  app.delete("/settings/system-prompt", (c) => {
    resetSystemPrompt(store)
    return c.json(systemPromptResponse())
  })

  // ── Model ──────────────────────────────────────────────────────────────

  // The list is proxied from the configured endpoint: the browser would hit
  // CORS walls, and the API key stays on the server.
  app.get("/models", async (c) => {
    // Anthropic authenticates differently; listing stays openai-compatible only.
    if (process.env.DANTE_MODEL_TYPE === "anthropic") {
      return c.json(
        { error: "listing models needs an openai-compatible endpoint" },
        501
      )
    }
    try {
      return c.json(await listModels())
    } catch (error) {
      console.error("listing models failed:", error)
      return c.json({ error: "the model endpoint did not answer" }, 502)
    }
  })

  app.get("/settings/model", (c) => c.json(modelSetting(store)))

  app.put("/settings/model", async (c) => {
    const { id } = await c.req.json<{ id?: unknown }>()
    if (typeof id !== "string" || !id.trim()) {
      return c.json({ error: "id required" }, 400)
    }
    setModelSetting(store, id.trim())
    return c.json(modelSetting(store))
  })

  app.delete("/settings/model", (c) => {
    resetModelSetting(store)
    return c.json(modelSetting(store))
  })

  // ── Chat (AI SDK transport protocol) ──────────────────────────────────────

  app.post("/chat", async (c) => {
    const { id, trigger, messageId, message } = await c.req.json<ChatRequest>()
    if (runs.isRunning(id)) {
      return c.json({ error: "a run is already active" }, 409)
    }

    const existing = store.get(id)
    const history = existing?.messages ?? []
    const messages =
      trigger === "regenerate-message"
        ? truncateForRegenerate(history, messageId)
        : [...history, await parseMessage(message)]

    runs.start({ id, title: existing?.title ?? titleFrom(messages), messages })
    return createUIMessageStreamResponse({ stream: runs.subscribe(id)! })
  })

  app.get("/chat/:id/stream", (c) => {
    const stream = runs.subscribe(c.req.param("id"))
    if (!stream) return c.body(null, 204)
    return createUIMessageStreamResponse({ stream })
  })

  app.post("/chat/:id/stop", (c) => {
    runs.stop(c.req.param("id"))
    return c.body(null, 204)
  })

  // ── Server events ─────────────────────────────────────────────────────────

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

function titleFrom(messages: UIMessage[]) {
  const first = messages.find((m) => m.role === "user")
  const text = first && messageText(first).trim()
  if (!text) return "Neue Unterhaltung"
  return text.length > 60 ? `${text.slice(0, 60)}…` : text
}
