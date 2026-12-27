// Messages can be whole articles; the start is enough to follow the run.
const LOGGED_MESSAGE_LENGTH = 300

/**
 * Prints each request to the model the way the model gets it: system
 * prompt, tools with their full descriptions, then the messages. Turned
 * on with DANTE_LOG_PROMPTS, for checking what the prompt costs.
 */
export const loggingFetch: typeof fetch = async (input, init) => {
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
