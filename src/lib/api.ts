import type { UIMessage } from "ai"

// These types mirror the server's responses and events (see server/src).

export type ConversationSummary = {
  id: string
  title: string
  updatedAt: string
  running: boolean
}

export type Conversation = ConversationSummary & { messages: UIMessage[] }

export type ServerEvent =
  | { type: "conversations-changed" }
  | { type: "run-started"; conversationId: string }
  | { type: "run-finished"; conversationId: string }

// Throws on errors, except for a 404, which callers handle as "not found".
async function request(path: string, init?: RequestInit) {
  const response = await fetch(`/api${path}`, init)
  if (!response.ok && response.status !== 404) {
    throw new Error(`${init?.method ?? "GET"} ${path}: ${response.status}`)
  }
  return response
}

const conversationPath = (id: string) =>
  `/conversations/${encodeURIComponent(id)}`

export async function listConversations(): Promise<ConversationSummary[]> {
  return (await request("/conversations")).json()
}

export async function getConversation(
  id: string
): Promise<Conversation | undefined> {
  const response = await request(conversationPath(id))
  return response.status === 404 ? undefined : response.json()
}

export async function renameConversation(id: string, title: string) {
  await request(conversationPath(id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title }),
  })
}

export async function deleteConversation(id: string) {
  await request(conversationPath(id), { method: "DELETE" })
}

export async function stopRun(id: string) {
  await request(`/chat/${encodeURIComponent(id)}/stop`, { method: "POST" })
}

export type BuiltinTool = {
  id: string
  label: string
  description: string
  enabled: boolean
}

export async function listTools(): Promise<BuiltinTool[]> {
  return (await request("/tools")).json()
}

export async function setToolEnabled(id: string, enabled: boolean) {
  await request(`/tools/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled }),
  })
}

export type SystemPrompt = {
  prompt: string
  /** True while the user never changed it, so it follows the default. */
  isDefault: boolean
  defaultPrompt: string
}

const systemPromptPath = "/settings/system-prompt"

export async function getSystemPrompt(): Promise<SystemPrompt> {
  return (await request(systemPromptPath)).json()
}

export async function saveSystemPrompt(prompt: string): Promise<SystemPrompt> {
  const response = await request(systemPromptPath, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt }),
  })
  return response.json()
}

export async function resetSystemPrompt(): Promise<SystemPrompt> {
  return (await request(systemPromptPath, { method: "DELETE" })).json()
}

export type ModelInfo = {
  id: string
  /** Friendly name, e.g. llama.cpp sends aliases. Empty when there is none. */
  name: string
  /** Configured context window in tokens, null when the endpoint does not say. */
  contextLength: number | null
  /** Whether the model accepts images. */
  vision: boolean
}

export async function listModels(): Promise<ModelInfo[]> {
  return (await request("/models")).json()
}

export type ModelSetting = {
  id: string
  /** The default from DANTE_MODEL_ID, so the UI can offer a reset. */
  defaultId: string
  /** True while the user never changed it, so it follows the default. */
  isDefault: boolean
}

const modelPath = "/settings/model"

export async function getModel(): Promise<ModelSetting> {
  return (await request(modelPath)).json()
}

export async function saveModel(id: string): Promise<ModelSetting> {
  const response = await request(modelPath, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  })
  return response.json()
}

export async function resetModel(): Promise<ModelSetting> {
  return (await request(modelPath, { method: "DELETE" })).json()
}
