const HOUR = 60 * 60 * 1000
const FETCH_TIMEOUT = 15_000

/**
 * One JSON endpoint with an in-memory cache and an hourly request budget.
 * Create one instance per service at module scope, so both survive runs.
 */
export function createCachedFetch({
  service,
  requestsPerHour,
  fetch: fetchImpl = globalThis.fetch,
  now = Date.now,
}: {
  service: string
  requestsPerHour: number
  fetch?: typeof fetch
  now?: () => number
}) {
  const cache = new Map<string, { expires: number; data: unknown }>()
  const requestTimes: number[] = []

  async function getJson<T>(
    url: string,
    ttl: number,
    { signal }: { signal?: AbortSignal } = {}
  ): Promise<T> {
    const time = now()
    const cached = cache.get(url)
    if (cached && cached.expires > time) return cached.data as T

    while (requestTimes.length > 0 && requestTimes[0] < time - HOUR) {
      requestTimes.shift()
    }
    if (requestTimes.length >= requestsPerHour) {
      throw new Error(`hourly request limit for ${service} reached`)
    }
    requestTimes.push(time)

    const response = await fetchImpl(url, {
      headers: { "User-Agent": "Dante (private chat assistant)" },
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(FETCH_TIMEOUT)])
        : AbortSignal.timeout(FETCH_TIMEOUT),
    })
    if (!response.ok) throw new Error(`${service}: ${response.status}`)
    const data = (await response.json()) as T

    for (const [key, entry] of cache) {
      if (entry.expires <= time) cache.delete(key)
    }
    cache.set(url, { expires: time + ttl, data })
    return data
  }

  return { getJson }
}
