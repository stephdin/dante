import { DIRECT_TOOL_CALL } from "@ai-sdk/code-mode"
import { createOpenAICompatible } from "@ai-sdk/openai-compatible"
import {
  convertToModelMessages,
  generateText,
  isStepCount,
  streamText,
  type Experimental_ToolCallers,
  type LanguageModel,
  type ToolSet,
  type UIMessage,
} from "ai"
import { connectMcp } from "./mcp.ts"
import { CODE_MODE } from "./tools/builtin-tools.ts"

// The model id is picked in the settings (see agent/model.ts); the llama.cpp
// endpoint stays in env vars.
function createModel(modelId: string): LanguageModel {
  const { DANTE_MODEL_URL, DANTE_MODEL_API_KEY } = process.env
  if (!DANTE_MODEL_URL) {
    throw new Error("DANTE_MODEL_URL must be set")
  }
  if (!modelId) {
    throw new Error("no model selected; pick one in the settings")
  }
  return createOpenAICompatible({
    name: "dante",
    baseURL: DANTE_MODEL_URL,
    apiKey: DANTE_MODEL_API_KEY,
    fetch: process.env.DANTE_LOG_PROMPTS ? loggingFetch : undefined,
  })(modelId)
}

// Messages can be whole articles; the start is enough to follow the run.
const LOGGED_MESSAGE_LENGTH = 300

/**
 * Prints each request to the model the way the model gets it: system
 * prompt, tools with their full descriptions, then the messages. Turned
 * on with DANTE_LOG_PROMPTS, for checking what the prompt costs.
 */
const loggingFetch: typeof fetch = async (input, init) => {
  try {
    if (typeof init?.body === "string") console.log(formatRequest(init.body))
  } catch (error) {
    console.warn("logging the model request failed:", error)
  }
  return fetch(input, init)
}

type LoggedRequest = {
  model?: string
  messages?: { role: string; content?: unknown; tool_calls?: unknown }[]
  tools?: {
    function: { name: string; description?: string; parameters?: unknown }
  }[]
}

function formatRequest(body: string) {
  const { model, messages = [], tools = [] } = JSON.parse(body) as LoggedRequest
  const text = (content: unknown) =>
    typeof content === "string" ? content : JSON.stringify(content ?? "")
  const shorten = (value: string) =>
    value.length > LOGGED_MESSAGE_LENGTH
      ? `${value.slice(0, LOGGED_MESSAGE_LENGTH)}… (${value.length} chars)`
      : value

  const lines = [`\n════ request to ${model} ════`]
  for (const message of messages.filter((m) => m.role === "system")) {
    lines.push("── system ──", text(message.content))
  }
  for (const { function: tool } of tools) {
    lines.push(
      `── tool ${tool.name} ──`,
      tool.description ?? "",
      `parameters: ${JSON.stringify(tool.parameters)}`
    )
  }
  for (const message of messages.filter((m) => m.role !== "system")) {
    const calls = message.tool_calls
      ? ` [tool calls: ${JSON.stringify(message.tool_calls)}]`
      : ""
    lines.push(`── ${message.role} ──`, shorten(text(message.content) + calls))
  }
  lines.push(
    `════ ${body.length} chars total, ${tools.length} tools, ` +
      `${messages.length} messages ════\n`
  )
  return lines.join("\n")
}

/** Runs a turn for a conversation; index.ts adds the built-in tools. */
export type Agent = (
  conversation: { id: string; messages: UIMessage[] },
  abortSignal: AbortSignal
) => ReturnType<typeof streamAgent>
export type TitleGenerator = (prompt: string) => Promise<string | undefined>

/**
 * One agent turn: the AI SDK runs the tool loop until the model is done.
 * The caller must call `close` once the stream has ended.
 */
export async function streamAgent(
  messages: UIMessage[],
  abortSignal: AbortSignal,
  modelId: string,
  builtinTools: ToolSet = {},
  systemPrompt = ""
) {
  const mcp = await connectMcp()
  try {
    // Built-in tools win if an MCP server uses the same name.
    const tools = { ...mcp.tools, ...builtinTools }
    const result = streamText({
      model: createModel(modelId),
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

const TITLE_SYSTEM =
  "You name chat conversations. Reply with a title of at most six words, " +
  "in the language of the message. No quotes, no punctuation at the end."

// Small models answer a bare question instead of naming it, so the message
// goes into tags with the instruction around it.
const titleRequest = (message: string) =>
  "Write a title for the chat message below. Do not answer or reply to " +
  "the message, only name its topic. Write the title in the same language " +
  "as the message: a German message gets a German title, an English " +
  "message an English title.\n\n" +
  `<message>\n${message}\n</message>`

/** Summarizes the first prompt as a title. Undefined if the model gives nothing. */
export async function generateTitle(prompt: string, modelId: string) {
  const { text } = await generateText({
    model: createModel(modelId),
    instructions: TITLE_SYSTEM,
    prompt: titleRequest(prompt.slice(0, 2000)),
    maxOutputTokens: 40,
    temperature: 0.2,
    // Reasoning models would spend the whole budget thinking; llama.cpp
    // passes this to the chat template.
    providerOptions: {
      dante: { chat_template_kwargs: { enable_thinking: false } },
    },
  })
  // Small models sometimes add reasoning or a second attempt, separated by
  // a line break or a stray <think> tag. The first piece is the title.
  const title = text
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .split(/<\/?think>|\n/)
    .map((piece) => piece.replace(/^["'„“*#\s]+|["'“”*.\s]+$/g, ""))
    .find(Boolean)
  // A title that talks about "the title" is the model thinking out loud;
  // then the placeholder is the better title.
  if (!title || /\btitle\b/i.test(title)) return undefined
  return title.slice(0, 80)
}
