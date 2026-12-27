import assert from "node:assert/strict"
import { test } from "node:test"
import type { UIMessage } from "ai"
import { titleFrom } from "./title.ts"

const message = (role: UIMessage["role"], text: string): UIMessage => ({
  id: role,
  role,
  parts: [{ type: "text", text }],
})

test("titleFrom uses the first user message and bounds the length", () => {
  assert.equal(
    titleFrom([message("assistant", "Hi"), message("user", "  Hallo Welt  ")]),
    "Hallo Welt"
  )
  assert.equal(
    titleFrom([message("user", "x".repeat(100))]),
    `${"x".repeat(60)}…`
  )
  assert.equal(titleFrom([]), "Neuer Chat")
})
