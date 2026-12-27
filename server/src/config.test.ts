import assert from "node:assert/strict"
import { test } from "node:test"
import { readConfig } from "./config.ts"

test("readConfig applies defaults and trims values", () => {
  const config = readConfig({
    DANTE_MODEL_URL: "http://localhost:9931/v1/",
    DANTE_MCP_URLS: " http://a.test/mcp , ,http://b.test/mcp ",
    DANTE_LOG_PROMPTS: "1",
  })
  assert.deepEqual(config, {
    port: 3000,
    databasePath: "dante.db",
    modelUrl: "http://localhost:9931/v1",
    modelApiKey: undefined,
    mcpUrls: ["http://a.test/mcp", "http://b.test/mcp"],
    apiToken: undefined,
    logPrompts: true,
    staticDir: undefined,
  })
})

test("readConfig rejects a missing model URL", () => {
  assert.throws(
    () => readConfig({}),
    /DANTE_MODEL_URL must be set to the model server URL/
  )
})

test("readConfig rejects invalid URLs and ports", () => {
  assert.throws(
    () => readConfig({ DANTE_MODEL_URL: "not a url" }),
    /DANTE_MODEL_URL must be a valid URL/
  )
  assert.throws(
    () => readConfig({ DANTE_MODEL_URL: "ftp://example.test" }),
    /DANTE_MODEL_URL must use http or https/
  )
  assert.throws(
    () =>
      readConfig({ DANTE_MODEL_URL: "http://localhost:9931/v1", PORT: "x" }),
    /PORT must be a port number/
  )
  assert.throws(
    () =>
      readConfig({
        DANTE_MODEL_URL: "http://localhost:9931/v1",
        DANTE_MCP_URLS: "not a url",
      }),
    /DANTE_MCP_URLS contains an invalid URL/
  )
})

test("readConfig keeps all provided values", () => {
  const config = readConfig({
    PORT: "8080",
    DANTE_DB_PATH: "/data/dante.db",
    DANTE_MODEL_URL: "https://models.example.test/v1",
    DANTE_MODEL_API_KEY: "secret",
    DANTE_API_TOKEN: "token",
    DANTE_STATIC_DIR: "/app/dist",
  })
  assert.equal(config.port, 8080)
  assert.equal(config.databasePath, "/data/dante.db")
  assert.equal(config.modelApiKey, "secret")
  assert.equal(config.apiToken, "token")
  assert.equal(config.staticDir, "/app/dist")
  assert.equal(config.logPrompts, false)
})
