import assert from "node:assert/strict"
import { test } from "node:test"
import { z } from "zod"
import { defineTool } from "./define-tool.ts"

test("defineTool infers the input, forwards the signal and catches errors", async () => {
  let receivedSignal: AbortSignal | undefined
  const tool = defineTool({
    title: "Echo",
    description: "Echoes the text",
    input: z.object({ text: z.string() }),
    run: async ({ text }, signal) => {
      receivedSignal = signal
      if (text === "fail") throw new Error("nope")
      return { text }
    },
  })

  const controller = new AbortController()
  const execute = tool.execute as unknown as (
    input: unknown,
    options: {
      toolCallId: string
      messages: never[]
      abortSignal?: AbortSignal
    }
  ) => Promise<unknown>

  assert.deepEqual(
    await execute(
      { text: "hi" },
      {
        toolCallId: "1",
        messages: [],
        abortSignal: controller.signal,
      }
    ),
    { text: "hi" }
  )
  assert.equal(receivedSignal, controller.signal)

  assert.deepEqual(
    await execute({ text: "fail" }, { toolCallId: "2", messages: [] }),
    { error: "nope" }
  )
})
