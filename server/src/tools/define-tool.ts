import { dynamicTool, type ToolSet } from "ai"
import type { z } from "zod"
import { errorMessage } from "../error-message.ts"
import type { ConversationStore } from "../store/store.ts"

type ToolContext = {
  store: ConversationStore
  conversationId: string
}

export type BuiltinTool = {
  id: string
  label: string
  description: string
  /** Whether the tool is on before the user has touched its checkbox. */
  enabledByDefault: boolean
  /** One checkbox can stand for several tools, keyed by the name the model sees. */
  create: (context: ToolContext) => ToolSet
}

/**
 * A built-in tool in the shape every tool file shares: the input type comes
 * from the schema, the run gets the abort signal, and a thrown error becomes
 * `{ error }` so the model can react instead of the tool call failing.
 */
export function defineTool<TSchema extends z.ZodType>({
  title,
  description,
  input,
  run,
}: {
  title: string
  description: string
  input: TSchema
  run: (
    input: z.infer<TSchema>,
    abortSignal: AbortSignal | undefined
  ) => unknown
}) {
  return dynamicTool({
    title,
    description,
    inputSchema: input,
    execute: async (rawInput, options) => {
      try {
        return await run(input.parse(rawInput), options.abortSignal)
      } catch (error) {
        return { error: errorMessage(error) }
      }
    },
  })
}
