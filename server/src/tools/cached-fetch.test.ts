import assert from "node:assert/strict"
import { test } from "node:test"
import { createCachedFetch } from "./cached-fetch.ts"

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

test("caches responses until their TTL expires", async () => {
  let time = 0
  let calls = 0
  const api = createCachedFetch({
    service: "test service",
    requestsPerHour: 10,
    now: () => time,
    fetch: async () => {
      calls++
      return jsonResponse({ calls })
    },
  })

  const first = await api.getJson<{ calls: number }>(
    "https://example.test/a",
    1000
  )
  const cached = await api.getJson<{ calls: number }>(
    "https://example.test/a",
    1000
  )
  assert.equal(first.calls, 1)
  assert.deepEqual(cached, first)
  assert.equal(calls, 1)

  time = 1001
  const fresh = await api.getJson<{ calls: number }>(
    "https://example.test/a",
    1000
  )
  assert.equal(fresh.calls, 2)
  assert.equal(calls, 2)

  await api.getJson("https://example.test/b", 1000)
  assert.equal(calls, 3)
})

test("enforces the hourly request limit and resets after an hour", async () => {
  let time = 0
  let calls = 0
  const api = createCachedFetch({
    service: "limited",
    requestsPerHour: 2,
    now: () => time,
    fetch: async () => {
      calls++
      return jsonResponse({ calls })
    },
  })

  await api.getJson("https://example.test/1", 1000)
  await api.getJson("https://example.test/2", 1000)
  await assert.rejects(
    api.getJson("https://example.test/3", 1000),
    /hourly request limit for limited reached/
  )
  assert.equal(calls, 2)

  time = 60 * 60 * 1000 + 1
  await api.getJson("https://example.test/3", 1000)
  assert.equal(calls, 3)
})

test("forwards the abort signal to fetch", async () => {
  let signals: AbortSignal[] = []
  const api = createCachedFetch({
    service: "signal",
    requestsPerHour: 2,
    fetch: async (_url, init) => {
      signals = [init?.signal as AbortSignal]
      return jsonResponse({ ok: true })
    },
  })
  const controller = new AbortController()
  await api.getJson("https://example.test/1", 1000, {
    signal: controller.signal,
  })
  assert.equal(signals.length, 1)
  assert.equal(signals[0]?.aborted, false)
  controller.abort()
  assert.equal(signals[0]?.aborted, true)
})

test("keeps calls unchanged and reports HTTP failures", async () => {
  const api = createCachedFetch({
    service: "broken.test",
    requestsPerHour: 2,
    fetch: async () => jsonResponse({}, 503),
  })
  await assert.rejects(
    api.getJson("https://broken.test/x", 1000),
    /broken\.test: 503/
  )
})
