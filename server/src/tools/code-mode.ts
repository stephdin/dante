import {
  experimental_createCodeModeTool as createCodeModeTool,
  type CodeModeTool,
} from "@ai-sdk/code-mode"
import { experimental_toolCaller as toolCaller, type ToolSet } from "ai"
import type { BuiltinTool } from "./define-tool.ts"

/** Tool name of code mode, which runs model-written code that calls the other tools. */
export const CODE_MODE = "code_mode"

export const codeMode: BuiltinTool = {
  id: CODE_MODE,
  label: "Code-Modus",
  description:
    "Das Modell schreibt kleine Programme, um genau zu rechnen und die anderen Tools aufzurufen und ihre Ergebnisse zu verarbeiten. Sie laufen in einer abgeschotteten Sandbox.",
  // On by default, since there is no separate calculator.
  enabledByDefault: true,
  // agent.ts lets it call every other tool of the run.
  create: () => ({ [CODE_MODE]: codeModeTool() }),
}

// Small models print their result with console.log, as they would in a
// script. The sandbox drops console output, so the model only sees null and
// starts guessing at escaping problems. Once it works, reasoning models redo
// the whole calculation by hand to check it, and make the mistakes there.
const RETURN_RULE =
  "Console output is discarded and never shown to you. End the program " +
  "with `return <result>`; only the returned value comes back. The " +
  "returned value is computed exactly by a real JavaScript engine. Trust " +
  "it and do not recompute it by hand."

const NOTHING_RETURNED = {
  error:
    "The program returned nothing, so there is no result. console.log " +
    "output is discarded. Run it again and end it with `return <result>`.",
}

const SEE_DIRECT_TOOLS =
  "The tools below are the same as your direct tools; their direct " +
  "definitions say what each one does."

/**
 * Code mode as the AI SDK ships it, with the return rule spelled out and a
 * hint instead of null when a program returns nothing.
 */
function codeModeTool() {
  return toolCaller(withReturnHint(createCodeModeTool({})), {
    type: "local",
    // The AI SDK binds the run's other tools here, see agent.ts.
    bind: (tools: ToolSet) =>
      withReturnHint(
        createCodeModeTool(signaturesOnly(tools)),
        SEE_DIRECT_TOOLS
      ),
  })
}

/**
 * Every tool code mode can call is also a direct tool (see agent.ts), so
 * the model already has their descriptions. Code mode lists each tool with
 * its description, which would send them all twice; without description
 * and title it lists just the signatures and parameter comments. Saves
 * about 1,500 tokens with all built-in tools on.
 */
function signaturesOnly(tools: ToolSet): ToolSet {
  return Object.fromEntries(
    Object.entries(tools).map(([name, tool]) => [
      name,
      { ...tool, description: undefined, title: undefined },
    ])
  ) as ToolSet
}

function withReturnHint(tool: CodeModeTool, note?: string): CodeModeTool {
  const execute = tool.execute
  if (!execute) return tool
  return {
    ...tool,
    description: [tool.description, note, RETURN_RULE]
      .filter(Boolean)
      .join("\n\n"),
    execute: async (input, options) => {
      const result: unknown = await execute(input, options)
      return result ?? NOTHING_RETURNED
    },
  }
}
