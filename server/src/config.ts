export type Config = {
  port: number
  databasePath: string
  modelUrl: string
  modelApiKey: string | undefined
  mcpUrls: string[]
  apiToken: string | undefined
  logPrompts: boolean
  staticDir: string | undefined
}

/** Reads and validates every environment variable once, at startup. */
export function readConfig(env: NodeJS.ProcessEnv): Config {
  const portValue = env.PORT?.trim()
  const port = portValue ? Number(portValue) : 3000
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(
      `PORT must be a port number between 1 and 65535, got "${portValue}"`
    )
  }

  const modelUrl = env.DANTE_MODEL_URL?.trim()
  if (!modelUrl) {
    throw new Error("DANTE_MODEL_URL must be set to the model server URL")
  }
  let parsedModelUrl: URL
  try {
    parsedModelUrl = new URL(modelUrl)
  } catch {
    throw new Error(`DANTE_MODEL_URL must be a valid URL, got "${modelUrl}"`)
  }
  if (
    parsedModelUrl.protocol !== "http:" &&
    parsedModelUrl.protocol !== "https:"
  ) {
    throw new Error(`DANTE_MODEL_URL must use http or https, got "${modelUrl}"`)
  }

  const mcpUrls = (env.DANTE_MCP_URLS ?? "")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean)
  for (const url of mcpUrls) {
    try {
      new URL(url)
    } catch {
      throw new Error(`DANTE_MCP_URLS contains an invalid URL: "${url}"`)
    }
  }

  return {
    port,
    databasePath: env.DANTE_DB_PATH?.trim() || "dante.db",
    modelUrl: modelUrl.replace(/\/+$/, ""),
    modelApiKey: env.DANTE_MODEL_API_KEY?.trim() || undefined,
    mcpUrls,
    apiToken: env.DANTE_API_TOKEN?.trim() || undefined,
    logPrompts: Boolean(env.DANTE_LOG_PROMPTS),
    staticDir: env.DANTE_STATIC_DIR?.trim() || undefined,
  }
}
