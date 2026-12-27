import type {
  ChatResponse,
  ChatSummaryResponse,
  ModelInfo,
  ModelSetting,
  SystemPrompt,
  ToolState,
} from "dante-server/contract"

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

export async function listConversations(): Promise<ChatSummaryResponse[]> {
  return (await request("/conversations")).json()
}

export async function getConversation(
  id: string
): Promise<ChatResponse | undefined> {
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

export async function listTools(): Promise<ToolState[]> {
  return (await request("/tools")).json()
}

export async function setToolEnabled(id: string, enabled: boolean) {
  await request(`/tools/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled }),
  })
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

export async function listModels(): Promise<ModelInfo[]> {
  return (await request("/models")).json()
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
