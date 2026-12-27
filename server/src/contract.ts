import type { UIMessage } from "ai"

export type Chat = {
  id: string
  title: string
  messages: UIMessage[]
  updatedAt: string
}

export type ChatSummary = Omit<Chat, "messages">

export type ChatResponse = Chat & { running: boolean }

export type ChatSummaryResponse = ChatSummary & { running: boolean }

export type ChatDraft = Omit<Chat, "updatedAt">

export type ServerEvent =
  | { type: "chats-changed" }
  | { type: "run-started"; chatId: string }
  | { type: "run-finished"; chatId: string }

export type ModelInfo = {
  id: string
  /** Friendly name, e.g. llama.cpp sends aliases. Empty when there is none. */
  name: string
  /** Configured context window in tokens, null when the endpoint does not say. */
  contextLength: number | null
  /** Whether the model accepts images. */
  vision: boolean
}

export type ModelSetting = {
  id: string
}

export type SystemPrompt = {
  prompt: string
  /** True while the user never changed it, so it follows the default. */
  isDefault: boolean
  defaultPrompt: string
}

export type ChatRequest = {
  id: string
  trigger: "submit-message" | "regenerate-message"
  messageId?: string
  message?: unknown
}

export type ToolState = {
  id: string
  label: string
  description: string
  enabled: boolean
}

/** Longer prompts crowd the context window of small local models. */
export const MAX_SYSTEM_PROMPT_LENGTH = 20_000

/** Longest title accepted from the user; generated titles stay well below. */
export const MAX_TITLE_LENGTH = 200

/** Tool name of code mode, which runs model-written code that calls the other tools. */
export const CODE_MODE = "code_mode"

/** The plain text of a message, without reasoning and tool calls. */
export function messageText(message: UIMessage) {
  return message.parts
    .flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("")
}
