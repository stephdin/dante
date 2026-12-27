import { createMCPClient, type MCPClient } from "@ai-sdk/mcp"
import type { ToolSet } from "ai"

const MCP_TIMEOUT = 5_000

/**
 * Connects to every MCP server for one run. Local HTTP connections are cheap,
 * and a fresh one per run doesn't care whether a server restarted meanwhile.
 * A server that is down is skipped, so the chat still works without its tools.
 */
export async function connectMcp(urls: string[], abortSignal: AbortSignal) {
  const clients = (
    await Promise.all(urls.map((url) => connect(url, abortSignal)))
  ).filter((client) => client !== undefined)
  const toolSets = await Promise.all(
    clients.map(async (client) => {
      try {
        return await withTimeout(client.tools(), abortSignal, MCP_TIMEOUT)
      } catch (error) {
        if (abortSignal.aborted) throw error
        console.warn("MCP server tools unavailable:", error)
        await client.close().catch(() => {})
        return {}
      }
    })
  )
  return {
    tools: Object.assign({}, ...toolSets) as ToolSet,
    async close() {
      await Promise.allSettled(clients.map((client) => client.close()))
    },
  }
}

async function connect(
  url: string,
  abortSignal: AbortSignal
): Promise<MCPClient | undefined> {
  try {
    return await createMCPClient({
      transport: { type: "http", url },
      clientName: "dante",
      initializationOptions: { signal: abortSignal, timeout: MCP_TIMEOUT },
    })
  } catch (error) {
    if (abortSignal.aborted) throw error
    console.warn(`MCP server ${url} unavailable:`, error)
    return undefined
  }
}

function withTimeout<T>(
  promise: Promise<T>,
  signal: AbortSignal,
  milliseconds: number
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const fail = (error: unknown) => {
      cleanup()
      reject(error)
    }
    const onAbort = () => fail(signal.reason ?? new Error("aborted"))
    const timer = setTimeout(
      () => fail(new Error("MCP server timed out")),
      milliseconds
    )
    const cleanup = () => {
      clearTimeout(timer)
      signal.removeEventListener("abort", onAbort)
    }
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener("abort", onAbort, { once: true })
    promise.then(
      (value) => {
        cleanup()
        resolve(value)
      },
      (error: unknown) => fail(error)
    )
  })
}
