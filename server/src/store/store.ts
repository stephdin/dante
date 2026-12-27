import type { UIMessage } from "ai"

export type Conversation = {
  id: string
  title: string
  messages: UIMessage[]
  updatedAt: string
}

export type ConversationSummary = Omit<Conversation, "messages">

/** Persistence port. The run logic only talks to this interface. */
export interface ConversationStore {
  list(): ConversationSummary[]
  get(id: string): Conversation | undefined
  /** Inserts a new chat, or updates its messages if it already exists. */
  create(conversation: Omit<Conversation, "updatedAt">): void
  /** Only updates an existing chat, so a deleted chat never comes back. */
  saveMessages(id: string, messages: UIMessage[]): boolean
  rename(id: string, title: string): boolean
  /** Renames only if the title is still `from`, so user renames win. */
  replaceTitle(id: string, from: string, to: string): boolean
  delete(id: string): boolean
}

/** Which built-in tools are switched on. Unknown ids use the tool's default. */
export interface ToolSettingsStore {
  toolStates(): Map<string, boolean>
  setToolEnabled(id: string, enabled: boolean): void
}

/** Simple settings as text. A key that was never set is undefined. */
export interface SettingsStore {
  setting(key: string): string | undefined
  setSetting(key: string, value: string): void
  /** Back to the default the caller defines. */
  deleteSetting(key: string): void
}
