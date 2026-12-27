import { DatabaseSync } from "node:sqlite"
import type { UIMessage } from "ai"

export type Conversation = {
  id: string
  title: string
  messages: UIMessage[]
  updatedAt: string
}

export type ConversationSummary = Omit<Conversation, "messages">

type Row = { id: string; title: string; messages: string; updated_at: string }

const migrations: ((db: DatabaseSync) => void)[] = [
  (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS conversations (
        id         TEXT PRIMARY KEY,
        title      TEXT NOT NULL,
        messages   TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS tool_settings (
        id      TEXT PRIMARY KEY,
        enabled INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `)
  },
]

/** SQLite persistence: the only place that knows the table names. */
export function createStore(path: string) {
  const db = new DatabaseSync(path)
  db.exec("PRAGMA journal_mode = WAL;")
  migrate(db)

  const listQuery = db.prepare(
    "SELECT id, title, updated_at FROM conversations ORDER BY updated_at DESC"
  )
  const getQuery = db.prepare("SELECT * FROM conversations WHERE id = ?")
  // The title is only set on insert, so a rename isn't undone by a run that
  // is still saving its steps.
  const createQuery = db.prepare(`
    INSERT INTO conversations (id, title, messages, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (id) DO UPDATE SET
      messages = excluded.messages, updated_at = excluded.updated_at
  `)
  const saveMessagesQuery = db.prepare(
    "UPDATE conversations SET messages = ?, updated_at = ? WHERE id = ?"
  )
  const renameQuery = db.prepare(
    "UPDATE conversations SET title = ? WHERE id = ?"
  )
  const replaceTitleQuery = db.prepare(
    "UPDATE conversations SET title = ? WHERE id = ? AND title = ?"
  )
  const deleteQuery = db.prepare("DELETE FROM conversations WHERE id = ?")
  const toolStatesQuery = db.prepare("SELECT id, enabled FROM tool_settings")
  const setToolQuery = db.prepare(`
    INSERT INTO tool_settings (id, enabled) VALUES (?, ?)
    ON CONFLICT (id) DO UPDATE SET enabled = excluded.enabled
  `)
  const settingQuery = db.prepare("SELECT value FROM settings WHERE key = ?")
  const setSettingQuery = db.prepare(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value
  `)
  const deleteSettingQuery = db.prepare("DELETE FROM settings WHERE key = ?")

  return {
    list: (): ConversationSummary[] =>
      (
        listQuery.all() as {
          id: string
          title: string
          updated_at: string
        }[]
      ).map((row) => ({
        id: row.id,
        title: row.title,
        updatedAt: row.updated_at,
      })),
    get: (id: string): Conversation | undefined => {
      const row = getQuery.get(id) as Row | undefined
      if (!row) return undefined
      return {
        id: row.id,
        title: row.title,
        messages: JSON.parse(row.messages) as UIMessage[],
        updatedAt: row.updated_at,
      }
    },
    /** Inserts a new chat, or updates its messages if it already exists. */
    create: ({
      id,
      title,
      messages,
    }: {
      id: string
      title: string
      messages: UIMessage[]
    }) => {
      createQuery.run(
        id,
        title,
        JSON.stringify(messages),
        new Date().toISOString()
      )
    },
    /** Only updates an existing chat, so a deleted chat never comes back. */
    saveMessages: (id: string, messages: UIMessage[]) =>
      saveMessagesQuery.run(
        JSON.stringify(messages),
        new Date().toISOString(),
        id
      ).changes > 0,
    rename: (id: string, title: string) =>
      renameQuery.run(title, id).changes > 0,
    /** Renames only if the title is still `from`, so user renames win. */
    replaceTitle: (id: string, from: string, to: string) =>
      replaceTitleQuery.run(to, id, from).changes > 0,
    delete: (id: string) => deleteQuery.run(id).changes > 0,
    /** Which built-in tools are switched on. Unknown ids use the tool's default. */
    toolStates: () =>
      new Map(
        (toolStatesQuery.all() as { id: string; enabled: number }[]).map(
          (row) => [row.id, row.enabled === 1]
        )
      ),
    setToolEnabled: (id: string, enabled: boolean) => {
      setToolQuery.run(id, enabled ? 1 : 0)
    },
    /** Simple settings as text. A key that was never set is undefined. */
    setting: (key: string) =>
      (settingQuery.get(key) as { value: string } | undefined)?.value,
    setSetting: (key: string, value: string) => {
      setSettingQuery.run(key, value)
    },
    /** Back to the default the caller defines. */
    deleteSetting: (key: string) => {
      deleteSettingQuery.run(key)
    },
    close: () => db.close(),
  }
}

export type Store = ReturnType<typeof createStore>

function migrate(db: DatabaseSync) {
  const row = db.prepare("PRAGMA user_version").get() as
    { user_version: number } | undefined
  const version = row?.user_version ?? 0
  for (let index = version; index < migrations.length; index++) {
    migrations[index]?.(db)
    db.exec(`PRAGMA user_version = ${index + 1}`)
  }
}
