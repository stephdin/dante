import { createOpenAICompatible } from "@ai-sdk/openai-compatible"
import type { LanguageModel } from "ai"
import type { Config } from "../config.ts"
import type { Store } from "../store.ts"
import { loggingFetch } from "./request-log.ts"

const MODEL_KEY = "model"

export type ModelSetting = {
  id: string
}

export function modelSetting(store: Store): ModelSetting {
  return { id: store.setting(MODEL_KEY) ?? "" }
}

export function setModelSetting(store: Store, id: string) {
  store.setSetting(MODEL_KEY, id)
}

// The model id is picked in the settings; the llama.cpp endpoint stays in
// env vars and is read once by config.ts.
export function createModel(config: Config, modelId: string): LanguageModel {
  if (!modelId) {
    throw new Error("no model selected; pick one in the settings")
  }
  return createOpenAICompatible({
    name: "dante",
    baseURL: config.modelUrl,
    apiKey: config.modelApiKey,
    fetch: config.logPrompts ? loggingFetch : undefined,
  })(modelId)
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

/**
 * Fetches the model list from the configured endpoint. This runs on the
 * server so the browser needs no CORS grant and never sees the API key.
 */
export async function listModels(config: Config): Promise<ModelInfo[]> {
  const { modelUrl: baseUrl, modelApiKey: apiKey } = config
  const response = await fetch(`${baseUrl}/models`, {
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : undefined,
    signal: AbortSignal.timeout(5_000),
  })
  if (!response.ok) {
    throw new Error(`model endpoint answered ${response.status}`)
  }
  const body = (await response.json()) as { data?: unknown }
  if (!Array.isArray(body.data)) {
    throw new Error("unexpected response from the model endpoint")
  }
  return body.data
    .map(toModelInfo)
    .filter((model): model is ModelInfo => model !== undefined)
}

/** Tolerant: not every llama.cpp response adds the same fields. */
function toModelInfo(entry: unknown): ModelInfo | undefined {
  if (typeof entry !== "object" || entry === null) return undefined
  const { id, aliases, status, architecture } = entry as {
    id?: unknown
    aliases?: unknown
    status?: { args?: unknown }
    architecture?: { input_modalities?: unknown }
  }
  if (typeof id !== "string" || !id) return undefined
  const modalities = architecture?.input_modalities
  return {
    id,
    // llama.cpp sends friendly names in aliases.
    name:
      Array.isArray(aliases) && typeof aliases[0] === "string"
        ? aliases[0]
        : "",
    contextLength: configuredContext(status),
    vision: Array.isArray(modalities) && modalities.includes("image"),
  }
}

/**
 * llama.cpp reports the launch arguments per model, and the context window
 * it runs with is the `--ctx-size` value there. Null when the endpoint does
 * not say, which is also the case for its `0` (= automatic) placeholder.
 */
function configuredContext(
  status: { args?: unknown } | undefined
): number | null {
  const args = status?.args
  if (!Array.isArray(args)) return null
  const index = args.indexOf("--ctx-size")
  const tokens = Number(index === -1 ? undefined : args[index + 1])
  return Number.isFinite(tokens) && tokens > 0 ? tokens : null
}
