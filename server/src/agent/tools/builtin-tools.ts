import type { ToolSet } from "ai"
import type { ConversationStore } from "../../store/store.ts"
import { codeModeTool } from "./code-mode.ts"
import { datetimeTool } from "./datetime.ts"
import { searchChatsTool } from "./search-chats.ts"
import { tagesschauTools } from "./tagesschau.ts"
import { weatherTools } from "./weather.ts"
import { wikiTools } from "./wiki.ts"

/** Tool name of code mode, which runs model-written code that calls the other tools. */
export const CODE_MODE = "code_mode"

/** What a tool may need from the run it is created for. */
export type ToolContext = {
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
 * Tools that ship with Dante. The settings decide which of them every run
 * gets; MCP tools come on top.
 */
export const builtinTools: BuiltinTool[] = [
  {
    // IDEA: accept an optional `timezone` param ("what time is it in Tokyo")
    // so the model doesn't need code mode for it; catch the RangeError that
    // Intl throws for invalid zone names.
    id: "datetime",
    label: "Datum & Uhrzeit",
    description: "Das Modell kann das aktuelle Datum und die Uhrzeit abfragen.",
    enabledByDefault: true,
    create: () => ({ datetime: datetimeTool() }),
  },
  {
    id: "search_chats",
    label: "Chats durchsuchen",
    description:
      "Das Modell kann in deinen früheren Chats nach Stichworten suchen.",
    enabledByDefault: true,
    create: (context) => ({ search_chats: searchChatsTool(context) }),
  },
  {
    id: "tagesschau",
    label: "Tagesschau",
    description:
      "Das Modell kann aktuelle Nachrichten und Artikel von tagesschau.de abrufen.",
    // Off until chosen, since it sends requests to an outside service.
    enabledByDefault: false,
    create: tagesschauTools,
  },
  {
    id: "wiki",
    label: "Wikipedia",
    description:
      "Das Modell kann in der deutschen oder englischen Wikipedia suchen " +
      "und Artikel lesen (Zusammenfassung oder Volltext), um Fakten zu " +
      "belegen.",
    // Off until chosen, since it sends requests to an outside service.
    enabledByDefault: false,
    create: wikiTools,
  },
  {
    id: "weather",
    label: "Wetter",
    description:
      "Das Modell kann aktuelles Wetter und Vorhersagen für jeden Ort " +
      "abrufen (Open-Meteo), in Deutschland auch die amtlichen " +
      "Unwetterwarnungen des DWD (Bright Sky).",
    // Off until chosen, since it sends requests to an outside service.
    enabledByDefault: false,
    create: weatherTools,
  },
  {
    id: CODE_MODE,
    label: "Code-Modus",
    description:
      "Das Modell schreibt kleine Programme, um genau zu rechnen und die anderen Tools aufzurufen und ihre Ergebnisse zu verarbeiten. Sie laufen in einer abgeschotteten Sandbox.",
    // On by default, since there is no separate calculator.
    enabledByDefault: true,
    // agent.ts lets it call every other tool of the run.
    create: () => ({ [CODE_MODE]: codeModeTool() }),
  },

  // ── Ideas ─────────────────────────────────────────────────────────────
  // Not implemented yet; uncomment and build out when picked up.

  // IDEA: Persistent notes about the user, saved in the SettingsStore and
  // injected into the system prompt on every run. Complements search_chats:
  // search finds what was said, notes keep what matters ("user is
  // vegetarian", "project is called X"). Local only, so on by default.
  // Input: { text: string }, with list and delete as actions. Would live in
  // tools/remember.ts.
  // {
  //   id: "remember",
  //   label: "Notizen (IDEA)",
  //   description:
  //     "Das Modell kann sich Notizen über den User merken, zum Beispiel " +
  //     "Vorlieben oder laufende Projekte, und sie in künftigen Chats " +
  //     "wieder abrufen.",
  //   enabledByDefault: true,
  //   create: (context) => ({ remember: rememberTool(context) }),
  // },

  // IDEA: Read a link the user pastes. Fetch the URL (http/https only),
  // strip HTML to plain text — the plainText helper in tagesschau.ts is the
  // starting point — and truncate to a few thousand characters. Sends
  // requests to an outside service, so off by default like tagesschau.
  // Input: { url: string }. Would live in tools/read-url.ts.
  // {
  //   id: "read_url",
  //   label: "Link lesen (IDEA)",
  //   description:
  //     "Das Modell kann eine Webseite abrufen und ihren Text lesen, wenn " +
  //     "der User einen Link schickt.",
  //   enabledByDefault: false,
  //   create: () => ({ read_url: readUrlTool() }),
  // },
]

/** Every built-in tool with its setting; `states` holds the saved ones. */
export function builtinToolStates(states: Map<string, boolean>) {
  return builtinTools.map(({ id, label, description, enabledByDefault }) => ({
    id,
    label,
    description,
    enabled: states.get(id) ?? enabledByDefault,
  }))
}

export function createBuiltinTools(
  states: Map<string, boolean>,
  context: ToolContext
): ToolSet {
  return Object.assign(
    {},
    ...builtinTools
      .filter((tool) => states.get(tool.id) ?? tool.enabledByDefault)
      .map((tool) => tool.create(context))
  )
}
