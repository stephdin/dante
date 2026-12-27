import assert from "node:assert/strict"
import { test } from "node:test"
import { convertToModelMessages, streamText, type UIMessage } from "ai"
import { MockLanguageModelV4, simulateReadableStream } from "ai/test"
import type { Agent } from "./agent/agent.ts"
import { createEventBus, type ServerEvent } from "./events.ts"
import { createRuns } from "./runs.ts"
import { createStore } from "./store.ts"

const usage = () => ({
  inputTokens: {
    total: 1,
    noCache: 1,
    cacheRead: 0,
    cacheWrite: 0,
  },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
})

const userMessage = (text: string): UIMessage => ({
  id: `user-${text}`,
  role: "user",
  parts: [{ type: "text", text }],
})

function streamChunks(text: string) {
  const chunks = []
  for (const delta of text.match(/.{1,4}/gs) ?? []) {
    chunks.push({ type: "text-delta" as const, id: "text-0", delta })
  }
  return chunks
}

function mockAnswer(
  text: string,
  { chunkDelayInMs = 0 }: { chunkDelayInMs?: number } = {}
): Agent["answer"] {
  return async (chat, abortSignal) => {
    const model = new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: "stream-start", warnings: [] },
            { type: "text-start", id: "text-0" },
            ...streamChunks(text),
            { type: "text-end", id: "text-0" },
            {
              type: "finish",
              finishReason: { unified: "stop", raw: "stop" },
              usage: usage(),
            },
          ],
          chunkDelayInMs,
        }),
      }),
    })
    const result = streamText({
      model,
      messages: await convertToModelMessages(chat.messages),
      abortSignal,
    })
    return { result, tools: {}, close: async () => {} }
  }
}

function setup(
  answer: Agent["answer"],
  title: Agent["title"] = async () => undefined
) {
  const store = createStore(":memory:")
  const events = createEventBus()
  const seen: ServerEvent[] = []
  events.subscribe((event) => seen.push(event))
  const runs = createRuns({ store, events, agent: { answer, title } })
  return { store, events, seen, runs }
}

test("runs stream, save the answer and announce the run", async () => {
  const { store, events, seen, runs } = setup(mockAnswer("Hello world"))
  const finished = new Promise<void>((resolve) => {
    // The finished event is published after the final save.
    const unsubscribe = events.subscribe((event) => {
      if (event.type === "run-finished") {
        unsubscribe()
        resolve()
      }
    })
  })

  const draft = {
    id: "c1",
    title: "First",
    messages: [userMessage("Hi")],
  }
  runs.start(draft)
  assert.equal(runs.isRunning("c1"), true)
  assert.deepEqual(
    store.list().map((chat) => chat.title),
    ["First"]
  )

  const stream = runs.subscribe("c1")
  assert.ok(stream)

  await finished
  assert.equal(runs.isRunning("c1"), false)
  assert.deepEqual(
    seen.map((event) => event.type),
    [
      "run-started",
      "conversations-changed",
      "run-finished",
      "conversations-changed",
    ]
  )

  const saved = store.get("c1")
  assert.equal(saved?.messages.length, 2)
  assert.equal(saved?.messages[1]?.role, "assistant")
  assert.equal(
    saved?.messages[1]?.parts
      .flatMap((part) => (part.type === "text" ? [part.text] : []))
      .join(""),
    "Hello world"
  )

  store.close()
})

test("starting a second run for the same chat fails", async () => {
  let release: (() => void) | undefined
  const blockingAnswer = mockAnswer("slow", { chunkDelayInMs: 5 })
  const answer: Agent["answer"] = async (chat, signal) => {
    await new Promise<void>((resolve) => {
      release = resolve
    })
    return blockingAnswer(chat, signal)
  }
  const { store, runs } = setup(answer)
  const draft = {
    id: "c1",
    title: "First",
    messages: [userMessage("Hi")],
  }

  runs.start(draft)
  assert.throws(() => runs.start(draft), /already active/)
  release?.()
  await runs.stopAll()
  store.close()
})

test("stop aborts the running agent", async () => {
  let aborted = false
  let started: (() => void) | undefined
  const ready = new Promise<void>((resolve) => {
    started = resolve
  })
  const answer: Agent["answer"] = async (_chat, abortSignal) => {
    started?.()
    await new Promise<void>((resolve) => {
      abortSignal.addEventListener("abort", () => {
        aborted = true
        resolve()
      })
    })
    throw new Error("aborted")
  }
  const { store, runs } = setup(answer)
  runs.start({
    id: "c1",
    title: "First",
    messages: [userMessage("Hi")],
  })
  await ready
  runs.stop("c1")
  await runs.stopAll()
  assert.equal(aborted, true)
  assert.equal(runs.isRunning("c1"), false)
  store.close()
})

test("a deleted chat stays deleted when the run finishes", async () => {
  let release: (() => void) | undefined
  const streamAnswer = mockAnswer("answer")
  const answer: Agent["answer"] = async (chat, signal) => {
    await new Promise<void>((resolve) => {
      release = resolve
    })
    return streamAnswer(chat, signal)
  }
  const { store, runs } = setup(answer)
  runs.start({
    id: "c1",
    title: "First",
    messages: [userMessage("Hi")],
  })
  assert.equal(store.delete("c1"), true)
  release?.()
  await runs.stopAll()
  assert.equal(store.get("c1"), undefined)
  store.close()
})

test("a deleted chat stays deleted when its generated title arrives", async () => {
  let resolveTitle: ((title: string | undefined) => void) | undefined
  const title = new Promise<string | undefined>((resolve) => {
    resolveTitle = resolve
  })
  const { store, runs } = setup(mockAnswer("answer"), () => title)
  runs.start({
    id: "c1",
    title: "First",
    messages: [userMessage("Hi")],
  })
  assert.equal(store.delete("c1"), true)
  resolveTitle?.("Generated")
  await runs.stopAll()
  await new Promise((resolve) => setTimeout(resolve, 10))
  assert.equal(store.get("c1"), undefined)
  store.close()
})

test("a stopped run saves the partial answer", async () => {
  let release: (() => void) | undefined
  const streamAnswer = mockAnswer("one two three four", {
    chunkDelayInMs: 20,
  })
  const answer: Agent["answer"] = async (chat, abortSignal) => {
    await new Promise<void>((resolve) => {
      release = resolve
    })
    return streamAnswer(chat, abortSignal)
  }
  const { store, runs } = setup(answer)
  runs.start({
    id: "c1",
    title: "First",
    messages: [userMessage("Hi")],
  })
  await new Promise((resolve) => setTimeout(resolve, 0))
  await new Promise((resolve) => setTimeout(resolve, 10))
  release?.()
  await new Promise((resolve) => setTimeout(resolve, 30))
  runs.stop("c1")
  await runs.stopAll()
  const saved = store.get("c1")
  assert.equal(saved?.messages.at(-1)?.role, "assistant")
  store.close()
})
