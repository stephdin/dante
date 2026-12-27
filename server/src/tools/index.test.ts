import assert from "node:assert/strict"
import { test } from "node:test"
import { createStore } from "../store.ts"
import { builtinToolStates, builtinTools, createBuiltinTools } from "./index.ts"

test("builtin tools have a default state and can be switched off", () => {
  const states = new Map<string, boolean>([["weather", true]])
  const list = builtinToolStates(states)
  assert.equal(list.find((tool) => tool.id === "datetime")?.enabled, true)
  assert.equal(list.find((tool) => tool.id === "weather")?.enabled, true)
  assert.equal(list.find((tool) => tool.id === "wikipedia")?.enabled, false)
  assert.equal(list.find((tool) => tool.id === "air_quality")?.enabled, false)
  assert.equal(list.find((tool) => tool.id === "warnings")?.enabled, false)
})

test("createBuiltinTools only creates enabled tools", async () => {
  const store = createStore(":memory:")
  const states = new Map(
    builtinTools.map((tool) => [tool.id, tool.id === "datetime"])
  )
  const tools = createBuiltinTools(states, { store, chatId: "c1" })
  assert.ok("datetime" in tools)
  assert.ok("code_mode" in tools === false)

  const execute = tools.datetime?.execute
  assert.ok(execute)
  const result = (await execute(
    {} as never,
    {
      toolCallId: "call-1",
      messages: [],
    } as never
  )) as { localDateTime: string; timeZone: string }
  assert.match(result.localDateTime, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
  assert.equal(typeof result.timeZone, "string")
  store.close()
})
