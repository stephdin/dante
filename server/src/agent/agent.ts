import { DIRECT_TOOL_CALL } from "@ai-sdk/code-mode"
import {
  convertToModelMessages,
  isStepCount,
  streamText,
  type Experimental_ToolCallers,
  type ToolSet,
  type UIMessage,
} from "ai"
import type { Config } from "../config.ts"
import type { Store } from "../store.ts"
import { CODE_MODE } from "../tools/code-mode.ts"
import { createBuiltinTools } from "../tools/index.ts"
import { connectMcp } from "./mcp.ts"
import { createModel, modelSetting } from "./model.ts"
import { systemPrompt } from "./system-prompt.ts"
import { generateTitle } from "./title.ts"

/**
 * The agent reads the settings per run, so a change applies to the next
 * answer: `answer` runs one turn, `title` names a new chat.
 */
export function createAgent({
  config,
  store,
}: {
  config: Config
  store: Store
}) {
  return {
    answer(
      conversation: { id: string; messages: UIMessage[] },
      abortSignal: AbortSignal
    ) {
      return streamAgent({
        config,
        messages: conversation.messages,
        abortSignal,
        modelId: modelSetting(store).id,
        builtinTools: createBuiltinTools(store.toolStates(), {
          store,
          conversationId: conversation.id,
        }),
        systemPrompt: systemPrompt(store).prompt,
      })
    },
    title: (prompt: string) =>
      generateTitle(prompt, modelSetting(store).id, config),
  }
}

export type Agent = ReturnType<typeof createAgent>

/**
 * One agent turn: the AI SDK runs the tool loop until the model is done.
 * The caller must call `close` once the stream has ended.
 */
async function streamAgent({
  config,
  messages,
  abortSignal,
  modelId,
  builtinTools,
  systemPrompt,
}: {
  config: Config
  messages: UIMessage[]
  abortSignal: AbortSignal
  modelId: string
  builtinTools: ToolSet
  systemPrompt: string
}) {
  const mcp = await connectMcp(config.mcpUrls, abortSignal)
  try {
    // Built-in tools win if an MCP server uses the same name.
    const tools = { ...mcp.tools, ...builtinTools }
    const result = streamText({
      model: createModel(config, modelId),
      // An empty prompt means none at all, not an empty system message.
      instructions: systemPrompt.trim() || undefined,
      messages: await convertToModelMessages(messages),
      tools,
      experimental_toolCallers: toolCallers(tools),
      stopWhen: isStepCount(20),
      abortSignal,
    })
    return { result, tools, close: mcp.close }
  } catch (error) {
    await mcp.close()
    throw error
  }
}

/**
 * With code mode on, the model may call every other tool from code or, since
 * small models often skip the code, directly. Without it, all tools keep the
 * default of direct calls only.
 */
function toolCallers(tools: ToolSet) {
  if (!(CODE_MODE in tools)) return undefined
  // The type only allows callers it can see in TOOLS, and a plain ToolSet
  // doesn't say that code_mode is one.
  return Object.fromEntries(
    Object.keys(tools)
      .filter((name) => name !== CODE_MODE)
      .map((name) => [name, [CODE_MODE, DIRECT_TOOL_CALL]])
  ) as Experimental_ToolCallers<ToolSet>
}
