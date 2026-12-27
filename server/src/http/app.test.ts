import assert from "node:assert/strict"
import { test } from "node:test"
import { Hono } from "hono"
import type { Agent } from "../agent/agent.ts"
import type { Config } from "../config.ts"
import { createEventBus } from "../events.ts"
import { createRuns } from "../runs.ts"
import { createStore } from "../store.ts"
import { createApp } from "./app.ts"

const config: Config = {
  port: 3000,
  databasePath: ":memory:",
  modelUrl: "http://localhost:9931/v1",
  modelApiKey: undefined,
  mcpUrls: [],
  apiToken: undefined,
  logPrompts: false,
  staticDir: undefined,
}

const unusedAgent: Agent = {
  answer: async () => {
    throw new Error("not used")
  },
  title: async () => undefined,
}

function setup(overrides: Partial<Config> = {}) {
  const store = createStore(":memory:")
  const events = createEventBus()
  const runs = createRuns({ store, events, agent: unusedAgent })
  const app = new Hono().route(
    "/api",
    createApp({
      config: { ...config, ...overrides },
      store,
      events,
      runs,
    })
  )
  return { store, app }
}

test("health stays public, other routes require the token when configured", async () => {
  const { app, store } = setup({ apiToken: "secret" })
  const health = await app.request("/api/health")
  assert.equal(health.status, 200)
  assert.equal(await health.text(), "ok")

  const unauthorized = await app.request("/api/chats")
  assert.equal(unauthorized.status, 401)

  const authorized = await app.request("/api/chats", {
    headers: { Authorization: "Bearer secret" },
  })
  assert.equal(authorized.status, 200)
  store.close()
})

test("chat routes validate ids, bodies and titles", async () => {
  const { app, store } = setup()
  store.create({ id: "c1", title: "First", messages: [] })

  assert.equal((await app.request("/api/chats/not%20valid")).status, 400)
  assert.equal(
    (
      await app.request("/api/chats/c1", {
        method: "PATCH",
        body: "{",
      })
    ).status,
    400
  )
  assert.equal(
    (
      await app.request("/api/chats/c1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "x".repeat(201) }),
      })
    ).status,
    400
  )
  assert.equal(
    (
      await app.request("/api/chats/c1", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Renamed" }),
      })
    ).status,
    204
  )
  assert.equal(store.get("c1")?.title, "Renamed")

  assert.equal(
    (
      await app.request("/api/chats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "c1", trigger: "regenerate-message" }),
      })
    ).status,
    400
  )
  assert.equal(
    (
      await app.request("/api/chats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: "c1", trigger: "submit-message" }),
      })
    ).status,
    400
  )
  assert.equal((await app.request("/api/chats/c1/stream")).status, 204)
  assert.equal(
    (await app.request("/api/chats/c1/stop", { method: "POST" })).status,
    204
  )
  store.close()
})

test("settings routes validate input", async () => {
  const { app, store } = setup()

  assert.equal(
    (
      await app.request("/api/tools/missing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: true }),
      })
    ).status,
    404
  )
  assert.equal(
    (
      await app.request("/api/tools/weather", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: "yes" }),
      })
    ).status,
    400
  )
  assert.equal(
    (
      await app.request("/api/tools/weather", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: true }),
      })
    ).status,
    204
  )
  assert.equal(store.toolStates().get("weather"), true)

  assert.equal(
    (
      await app.request("/api/settings/system-prompt", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: "x".repeat(20_001) }),
      })
    ).status,
    400
  )
  const saved = await app.request("/api/settings/system-prompt", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "Be brief." }),
  })
  assert.equal(saved.status, 200)
  assert.equal(((await saved.json()) as { prompt: string }).prompt, "Be brief.")
  assert.equal(
    (await app.request("/api/settings/system-prompt", { method: "DELETE" }))
      .status,
    200
  )

  assert.equal(
    (
      await app.request("/api/settings/model", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: " " }),
      })
    ).status,
    400
  )
  const model = await app.request("/api/settings/model", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: "qwen" }),
  })
  assert.equal(model.status, 200)
  assert.equal(((await model.json()) as { id: string }).id, "qwen")
  store.close()
})
