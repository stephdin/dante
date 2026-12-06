import { dynamicTool, type ToolSet } from "ai"
import { z } from "zod"

// Wikipedia's REST API is free and needs no key. Each language edition
// lives on its own host, so the tools take a language parameter; adding
// another edition is just another entry in LANGUAGES.
const LANGUAGES = ["de", "en"] as const
type Language = (typeof LANGUAGES)[number]
const DEFAULT_LANGUAGE: Language = "de"

const MAX_REQUESTS_PER_HOUR = 30
const SEARCH_TTL = 5 * 60 * 1000
const SUMMARY_TTL = 60 * 60 * 1000
const ARTICLE_TTL = 60 * 60 * 1000
const MAX_RESULTS = 8
const MAX_EXTRACT_LENGTH = 6000
// Full articles run to 100k+ characters, so they come in chunks and the
// model reads on via the offset parameter.
const ARTICLE_CHUNK_SIZE = 20000

// Shared by all three tools.
const languageParam = z
  .enum(LANGUAGES)
  .optional()
  .describe(`Wikipedia edition, defaults to "${DEFAULT_LANGUAGE}"`)

const resolveLanguage = (language?: Language): Language =>
  language ?? DEFAULT_LANGUAGE

/** Tools report errors as `{ error }` so the model can react instead of
 * the tool call failing outright. */
async function guarded<T>(
  fn: () => Promise<T>
): Promise<T | { error: string }> {
  try {
    return await fn()
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

export const wikiTools = (): ToolSet => ({
  wiki_search: dynamicTool({
    title: "Wikipedia-Suche",
    description:
      "Search Wikipedia for a topic. Returns the titles and short " +
      "descriptions of matching articles, so you can pick the right one. " +
      "Use wiki_summary to read the full summary of an article. German " +
      "edition by default; pass language 'en' when the topic or the user " +
      "is English. Good for grounding factual questions instead of " +
      "guessing.",
    inputSchema: z.object({
      query: z.string().describe("Search term, e.g. Bundestag"),
      language: languageParam,
    }),
    execute: (input) => {
      const { query, language } = input as {
        query: string
        language?: Language
      }
      return guarded(async () => ({
        results: await search(resolveLanguage(language), query),
      }))
    },
  }),

  wiki_summary: dynamicTool({
    title: "Wikipedia-Zusammenfassung",
    description:
      "The intro summary of a Wikipedia article, for grounding facts. " +
      "Pass the title and language from wiki_search. Use wiki_article " +
      "when you need more than the intro. Only report what the text " +
      "says and don't make up facts.",
    inputSchema: z.object({
      title: z.string().describe("Article title, e.g. Deutscher Bundestag"),
      language: languageParam,
    }),
    execute: (input) => {
      const { title, language } = input as {
        title: string
        language?: Language
      }
      return guarded(() => summary(resolveLanguage(language), title))
    },
  }),

  wiki_article: dynamicTool({
    title: "Wikipedia-Artikel",
    description:
      "The full text of a Wikipedia article, for facts that go beyond " +
      "the intro. Pass the title and language from wiki_search or " +
      "wiki_summary. The text comes in chunks of up to 20000 characters: " +
      "when the result has a nextOffset, call wiki_article again with the " +
      "same title, language, and offset to read the next chunk. Only " +
      "report what the text says and don't make up facts.",
    inputSchema: z.object({
      title: z.string().describe("Article title, e.g. Deutscher Bundestag"),
      language: languageParam,
      offset: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe(
          "Where this chunk starts; pass the nextOffset of the last call"
        ),
    }),
    execute: (input) => {
      const { title, language, offset } = input as {
        title: string
        language?: Language
        offset?: number
      }
      return guarded(() => article(resolveLanguage(language), title, offset))
    },
  }),
})

type SearchPage = {
  key?: string
  title?: string
  description?: string
  excerpt?: string
}

async function search(lang: Language, query: string) {
  const trimmed = query.trim()
  if (!trimmed) throw new Error("empty query, pass a search term")
  const params = new URLSearchParams({ q: trimmed, limit: String(MAX_RESULTS) })
  const data = await get<{ pages?: SearchPage[] }>(
    lang,
    `w/rest.php/v1/search/page?${params}`,
    SEARCH_TTL
  )
  return (data.pages ?? []).map((page) => ({
    title: page.title,
    description: page.description,
    // The excerpt wraps the match in span tags; plain text reads better.
    snippet: plainText(page.excerpt ?? ""),
    url: articleUrl(lang, page.key ?? page.title ?? ""),
  }))
}

async function summary(lang: Language, title: string) {
  const trimmed = validTitle(title)
  const data = await get<{
    title?: string
    extract?: string
    content_urls?: { desktop?: { page?: string } }
  }>(
    lang,
    `api/rest_v1/page/summary/${encodeURIComponent(trimmed)}`,
    SUMMARY_TTL
  )

  const text = data.extract ?? ""
  return {
    title: data.title,
    url: data.content_urls?.desktop?.page,
    text:
      text.length > MAX_EXTRACT_LENGTH
        ? `${text.slice(0, MAX_EXTRACT_LENGTH)}…`
        : text,
  }
}

async function article(lang: Language, title: string, offset = 0) {
  const trimmed = validTitle(title)
  if (!Number.isInteger(offset) || offset < 0) {
    throw new Error("invalid offset, use the nextOffset from the last call")
  }
  const params = new URLSearchParams({
    action: "query",
    prop: "extracts",
    explaintext: "1",
    format: "json",
    formatversion: "2",
    exlimit: "1",
    redirects: "1",
    titles: trimmed,
  })
  const data = await get<{
    query?: {
      pages?: { title?: string; extract?: string; missing?: boolean }[]
    }
  }>(lang, `w/api.php?${params}`, ARTICLE_TTL)

  const page = data.query?.pages?.[0]
  // The API answers 200 with a `missing` flag instead of a 404.
  if (!page || page.missing || !page.extract) {
    throw new Error(`no Wikipedia article titled "${trimmed}"`)
  }
  // The API always returns the whole extract, so chunks after the first
  // are served from the cache without another request.
  const text = page.extract
  const end = Math.min(offset + ARTICLE_CHUNK_SIZE, text.length)
  return {
    title: page.title ?? trimmed,
    url: articleUrl(lang, page.title ?? trimmed),
    offset,
    text: text.slice(offset, end),
    totalLength: text.length,
    // null once this chunk reaches the end of the article.
    nextOffset: end < text.length ? end : null,
  }
}

/** No path separators or control characters, so the model can't make us
 * fetch anything but article pages. */
function validTitle(title: string) {
  const trimmed = title.trim()
  if (!trimmed || /[/\\?#\u0000-\u001f]/.test(trimmed)) {
    throw new Error("invalid title, use one from wiki_search")
  }
  return trimmed
}

/** Only editions from the allowlist can reach here: the language parameter
 * is validated against LANGUAGES by zod. */
function base(lang: Language) {
  return `https://${lang}.wikipedia.org/`
}

/** ("de", "Deutscher Bundestag") → "https://de.wikipedia.org/wiki/Deutscher_Bundestag" */
function articleUrl(lang: Language, title: string) {
  return base(lang) + "wiki/" + encodeURIComponent(title.replace(/ /g, "_"))
}

function plainText(html: string) {
  return (
    html
      // Keep list items and line breaks apart before the tags go.
      .replace(/<li[^>]*>/g, "\n- ")
      .replace(/<br\s*\/?>/g, "\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&quot;/g, '"')
      .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
      .replace(/&amp;/g, "&")
      .trim()
  )
}

// ── Cache and rate limit, shared by all runs ─────────────────────────────

const cache = new Map<string, { expires: number; data: unknown }>()
const requestTimes: number[] = []

async function get<T>(lang: Language, path: string, ttl: number): Promise<T> {
  const now = Date.now()
  // The language is part of the key: the same path means different things
  // on different editions.
  const key = `${lang}|${path}`
  const cached = cache.get(key)
  if (cached && cached.expires > now) return cached.data as T

  while (requestTimes.length > 0 && requestTimes[0] < now - 60 * 60 * 1000) {
    requestTimes.shift()
  }
  if (requestTimes.length >= MAX_REQUESTS_PER_HOUR) {
    throw new Error("hourly request limit for Wikipedia reached")
  }
  requestTimes.push(now)

  const response = await fetch(base(lang) + path, {
    // Wikipedia asks clients to identify themselves.
    headers: { "User-Agent": "Dante (private chat assistant)" },
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) {
    throw new Error(`wikipedia request failed: ${response.status}`)
  }
  const data = (await response.json()) as T

  for (const [cachedKey, entry] of cache) {
    if (entry.expires <= now) cache.delete(cachedKey)
  }
  cache.set(key, { expires: now + ttl, data })
  return data
}
