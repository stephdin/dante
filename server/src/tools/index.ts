import type { ToolSet } from "ai"
import { airQuality } from "./air-quality.ts"
import { codeMode } from "./code-mode.ts"
import { datetime } from "./datetime.ts"
import type { BuiltinTool } from "./helpers/define-tool.ts"
import { searchChats } from "./search-chats.ts"
import { tagesschau } from "./tagesschau.ts"
import { warnings } from "./warnings.ts"
import { weather } from "./weather.ts"
import { wikipedia } from "./wiki.ts"

/**
 * Tools that ship with Dante. The settings decide which of them every run
 * gets; MCP tools come on top.
 */
export const builtinTools: BuiltinTool[] = [
  datetime,
  searchChats,
  tagesschau,
  wikipedia,
  weather,
  airQuality,
  warnings,
  codeMode,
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
  context: Parameters<BuiltinTool["create"]>[0]
): ToolSet {
  return Object.assign(
    {},
    ...builtinTools
      .filter((tool) => states.get(tool.id) ?? tool.enabledByDefault)
      .map((tool) => tool.create(context))
  )
}
