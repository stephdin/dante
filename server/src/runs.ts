import {
  generateId,
  toUIMessageStream,
  type UIMessage,
  type UIMessageChunk,
} from "ai"
import type { Agent } from "./agent/agent.ts"
import { messageText, type ChatDraft } from "./contract.ts"
import { errorMessage } from "./error-message.ts"
import type { EventBus } from "./events.ts"
import type { Store } from "./store.ts"

type Run = {
  abort: AbortController
  // Every chunk so far, so late subscribers get a full replay.
  chunks: UIMessageChunk[]
  subscribers: Set<ReadableStreamDefaultController<UIMessageChunk>>
  done: Promise<void>
}

export type Runs = ReturnType<typeof createRuns>

/**
 * Agent runs live here, not in the HTTP request: closing the browser only
 * drops a subscriber, the run keeps going and saves after every step.
 */
export function createRuns(deps: {
  store: Store
  events: EventBus
  agent: Agent
}) {
  const { store, events, agent } = deps
  const active = new Map<string, Run>()

  function broadcast(run: Run, chunk: UIMessageChunk) {
    run.chunks.push(chunk)
    for (const subscriber of run.subscribers) subscriber.enqueue(chunk)
  }

  async function execute(run: Run, chat: ChatDraft) {
    const save = ({ messages }: { messages: UIMessage[] }) => {
      store.saveMessages(chat.id, messages)
    }

    let turn: Awaited<ReturnType<Agent["answer"]>> | undefined
    try {
      turn = await agent.answer(chat, run.abort.signal)
      const stream = toUIMessageStream({
        stream: turn.result.stream,
        tools: turn.tools,
        originalMessages: chat.messages,
        generateMessageId: generateId,
        sendReasoning: true,
        onStepEnd: save,
        onEnd: save,
        onError: errorMessage,
      })
      for await (const chunk of stream) broadcast(run, chunk)
    } catch (error) {
      console.error(`run ${chat.id} failed:`, error)
      broadcast(run, { type: "error", errorText: errorMessage(error) })
    } finally {
      await turn?.close()
      for (const subscriber of run.subscribers) subscriber.close()
      active.delete(chat.id)
      events.publish({ type: "run-finished", chatId: chat.id })
      events.publish({ type: "chats-changed" })
    }
  }

  /** Replaces the placeholder title with a summary of the first prompt. */
  async function retitle({ id, title: placeholder, messages }: ChatDraft) {
    try {
      const title = await agent.title(messageText(messages[0]))
      if (title && store.replaceTitle(id, placeholder, title)) {
        events.publish({ type: "chats-changed" })
      }
    } catch (error) {
      // Also lands here if the store was closed on shutdown in the meantime.
      console.error(`titling ${id} failed:`, error)
    }
  }

  return {
    isRunning: (id: string) => active.has(id),

    /** Saves the chat and starts a run in the background. */
    start(chat: ChatDraft) {
      if (active.has(chat.id)) throw new Error("a run is already active")
      store.create(chat)
      const run: Run = {
        abort: new AbortController(),
        chunks: [],
        subscribers: new Set(),
        done: Promise.resolve(),
      }
      active.set(chat.id, run)
      run.done = execute(run, chat)
      // Runs alongside the answer, so the title shows up early.
      if (chat.messages.length === 1) void retitle(chat)
      events.publish({ type: "run-started", chatId: chat.id })
      events.publish({ type: "chats-changed" })
    },

    /** Replays the active run from the start, then follows it live. */
    subscribe(id: string): ReadableStream<UIMessageChunk> | undefined {
      const run = active.get(id)
      if (!run) return undefined
      let subscriber: ReadableStreamDefaultController<UIMessageChunk>
      return new ReadableStream({
        start(controller) {
          subscriber = controller
          for (const chunk of run.chunks) controller.enqueue(chunk)
          run.subscribers.add(controller)
        },
        cancel() {
          run.subscribers.delete(subscriber)
        },
      })
    },

    stop(id: string) {
      active.get(id)?.abort.abort()
    },

    async stopAll() {
      const runs = [...active.values()]
      for (const run of runs) run.abort.abort()
      await Promise.all(runs.map((run) => run.done))
    },
  }
}
