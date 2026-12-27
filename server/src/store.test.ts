import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { test } from "node:test"
import type { UIMessage } from "ai"
import { createStore } from "./store.ts"

const message = (text: string): UIMessage => ({
  id: "m1",
  role: "user",
  parts: [{ type: "text", text }],
})

test("store creates, reads, updates and deletes chats", async () => {
  const store = createStore(":memory:")

  assert.deepEqual(store.list(), [])
  assert.equal(store.get("missing"), undefined)

  store.create({ id: "a", title: "First", messages: [message("hello")] })
  const created = store.get("a")
  assert.equal(created?.title, "First")
  assert.equal(created?.messages.length, 1)
  assert.match(created?.updatedAt ?? "", /^\d{4}-\d{2}-\d{2}T/)

  store.create({ id: "a", title: "Ignored", messages: [message("again")] })
  assert.equal(store.get("a")?.title, "First")
  assert.equal(store.get("a")?.messages[0]?.id, "m1")

  assert.equal(store.saveMessages("a", [message("updated")]), true)
  assert.equal(store.get("a")?.messages[0]?.parts[0]?.type, "text")
  assert.equal(
    store
      .get("a")
      ?.messages[0]?.parts.flatMap((part) =>
        part.type === "text" ? [part.text] : []
      )[0],
    "updated"
  )
  assert.equal(store.saveMessages("missing", []), false)

  await new Promise((resolve) => setTimeout(resolve, 2))
  store.create({ id: "b", title: "Second", messages: [] })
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

test("a deleted chat is not created again by a later message save", () => {
  const store = createStore(":memory:")
  store.create({ id: "a", title: "First", messages: [] })
  assert.equal(store.delete("a"), true)
  assert.equal(store.saveMessages("a", [message("late answer")]), false)
  assert.equal(store.get("a"), undefined)
  store.close()
})

test("store keeps tool settings and text settings", () => {
  const store = createStore(":memory:")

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

test("store records the schema version and reopens it", () => {
  const directory = mkdtempSync(join(tmpdir(), "dante-store-"))
  const path = join(directory, "dante.db")
  try {
    const store = createStore(path)
    store.create({ id: "a", title: "First", messages: [] })
    store.close()

    const db = new DatabaseSync(path)
    const row = db.prepare("PRAGMA user_version").get() as {
      user_version: number
    }
    db.close()
    assert.equal(row.user_version, 1)

    const reopened = createStore(path)
    assert.equal(reopened.get("a")?.title, "First")
    reopened.close()
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
