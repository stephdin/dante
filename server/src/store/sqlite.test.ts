import assert from "node:assert/strict"
import { test } from "node:test"
import type { UIMessage } from "ai"
import { createSqliteStore } from "./sqlite.ts"

const message = (text: string): UIMessage => ({
  id: "m1",
  role: "user",
  parts: [{ type: "text", text }],
})

test("store creates, reads, updates and deletes chats", async () => {
  const store = createSqliteStore(":memory:")

  assert.deepEqual(store.list(), [])
  assert.equal(store.get("missing"), undefined)

  store.save({ id: "a", title: "First", messages: [message("hello")] })
  const created = store.get("a")
  assert.equal(created?.title, "First")
  assert.equal(created?.messages.length, 1)
  assert.match(created?.updatedAt ?? "", /^\d{4}-\d{2}-\d{2}T/)

  store.save({ id: "a", title: "Ignored", messages: [message("again")] })
  assert.equal(store.get("a")?.title, "First")
  assert.equal(store.get("a")?.messages[0]?.id, "m1")

  await new Promise((resolve) => setTimeout(resolve, 2))
  store.save({ id: "b", title: "Second", messages: [] })
  assert.deepEqual(
    store.list().map((chat) => chat.id),
    ["b", "a"]
  )

  assert.equal(store.rename("a", "Renamed"), true)
  assert.equal(store.rename("missing", "Nope"), false)
  assert.equal(store.get("a")?.title, "Renamed")

  assert.equal(store.replaceTitle("a", "Wrong", "Nope"), false)
  assert.equal(store.replaceTitle("a", "Renamed", "Generated"), true)
  assert.equal(store.get("a")?.title, "Generated")

  assert.equal(store.delete("a"), true)
  assert.equal(store.delete("a"), false)
  assert.equal(store.get("a"), undefined)

  store.close()
})

test("store keeps tool settings and text settings", () => {
  const store = createSqliteStore(":memory:")

  assert.deepEqual(store.toolStates(), new Map())
  store.setToolEnabled("weather", true)
  store.setToolEnabled("weather", false)
  store.setToolEnabled("wiki", true)
  assert.deepEqual(
    store.toolStates(),
    new Map([
      ["weather", false],
      ["wiki", true],
    ])
  )

  assert.equal(store.setting("model"), undefined)
  store.setSetting("model", "qwen")
  assert.equal(store.setting("model"), "qwen")
  store.deleteSetting("model")
  assert.equal(store.setting("model"), undefined)

  store.close()
})
