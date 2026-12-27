import { Hono } from "hono"
import { z } from "zod"
import { listModels, modelSetting, setModelSetting } from "../agent/model.ts"
import {
  DEFAULT_SYSTEM_PROMPT,
  resetSystemPrompt,
  setSystemPrompt,
  systemPrompt,
} from "../agent/system-prompt.ts"
import type { Config } from "../config.ts"
import { MAX_SYSTEM_PROMPT_LENGTH } from "../contract.ts"
import type { Store } from "../store.ts"
import { builtinToolStates, builtinTools } from "../tools/index.ts"

const toolEnabledSchema = z.object({ enabled: z.boolean() })
const promptSchema = z.object({
  prompt: z.string().max(MAX_SYSTEM_PROMPT_LENGTH),
})
const modelSchema = z.object({ id: z.string().trim().min(1) })

export function createSettingsRoutes({
  store,
  config,
}: {
  store: Store
  config: Config
}) {
  const app = new Hono()

  // ── Built-in tools ────────────────────────────────────────────────────────

  app.get("/tools", (c) => c.json(builtinToolStates(store.toolStates())))

  app.patch("/tools/:id", async (c) => {
    const id = c.req.param("id")
    if (!builtinTools.some((tool) => tool.id === id)) {
      return c.json({ error: "not found" }, 404)
    }
    const parsed = toolEnabledSchema.safeParse(
      await c.req.json().catch(() => undefined)
    )
    if (!parsed.success) return c.json({ error: "invalid request body" }, 400)
    store.setToolEnabled(id, parsed.data.enabled)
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
    const parsed = promptSchema.safeParse(
      await c.req.json().catch(() => undefined)
    )
    if (!parsed.success) return c.json({ error: "invalid request body" }, 400)
    setSystemPrompt(store, parsed.data.prompt)
    return c.json(systemPromptResponse())
  })

  app.delete("/settings/system-prompt", (c) => {
    resetSystemPrompt(store)
    return c.json(systemPromptResponse())
  })

  // ── Model ─────────────────────────────────────────────────────────────────

  // The list is proxied from the configured endpoint: the browser would hit
  // CORS walls, and the API key stays on the server.
  app.get("/models", async (c) => {
    try {
      return c.json(await listModels(config))
    } catch (error) {
      console.error("listing models failed:", error)
      return c.json({ error: "the model endpoint did not answer" }, 502)
    }
  })

  app.get("/settings/model", (c) => c.json(modelSetting(store)))

  app.put("/settings/model", async (c) => {
    const parsed = modelSchema.safeParse(
      await c.req.json().catch(() => undefined)
    )
    if (!parsed.success) return c.json({ error: "invalid request body" }, 400)
    setModelSetting(store, parsed.data.id)
    return c.json(modelSetting(store))
  })

  return app
}
