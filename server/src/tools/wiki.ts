import { z } from "zod"
import { createCachedFetch } from "./helpers/cached-fetch.ts"
import { defineTool, type BuiltinTool } from "./helpers/define-tool.ts"
import { plainText } from "./helpers/plain-text.ts"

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

const wikipediaApi = createCachedFetch({
  service: "Wikipedia",
  requestsPerHour: MAX_REQUESTS_PER_HOUR,
})

// Shared by all three tools.
const languageParam = z
  .enum(LANGUAGES)
  .optional()
  .describe(`Wikipedia edition, defaults to "${DEFAULT_LANGUAGE}"`)

const resolveLanguage = (language?: Language): Language =>
  language ?? DEFAULT_LANGUAGE

export const wikipedia: BuiltinTool = {
  id: "wikipedia",
  label: "Wikipedia",
  description:
    "Das Modell kann in der deutschen oder englischen Wikipedia suchen " +
    "und Artikel lesen (Zusammenfassung oder Volltext), um Fakten zu " +
    "belegen.",
  // Off until chosen, since it sends requests to an outside service.
  enabledByDefault: false,
  create: () => ({
    wiki_search: defineTool({
      title: "Wikipedia-Suche",
      description:
        "Search Wikipedia for a topic. Returns the titles and short " +
        "descriptions of matching articles, so you can pick the right one. " +
        "Use wiki_summary to read the full summary of an article. German " +
        "edition by default; pass language 'en' when the topic or the user " +
        "is English. Good for grounding factual questions instead of " +
        "guessing.",
      input: z.object({
        query: z.string().describe("Search term, e.g. Bundestag"),
        language: languageParam,
      }),
      run: async ({ query, language }, signal) => ({
        results: await search(resolveLanguage(language), query, signal),
      }),
    }),

    wiki_summary: defineTool({
      title: "Wikipedia-Zusammenfassung",
      description:
        "The intro summary of a Wikipedia article, for grounding facts. " +
        "Pass the title and language from wiki_search. Use wiki_article " +
        "when you need more than the intro. Only report what the text " +
        "says and don't make up facts.",
      input: z.object({
        title: z.string().describe("Article title, e.g. Deutscher Bundestag"),
        language: languageParam,
      }),
      run: ({ title, language }, signal) =>
        summary(resolveLanguage(language), title, signal),
    }),

    wiki_article: defineTool({
      title: "Wikipedia-Artikel",
      description:
        "The full text of a Wikipedia article, for facts that go beyond " +
        "the intro. Pass the title and language from wiki_search or " +
        "wiki_summary. The text comes in chunks of up to 20000 characters: " +
        "when the result has a nextOffset, call wiki_article again with the " +
        "same title, language, and offset to read the next chunk. Only " +
        "report what the text says and don't make up facts.",
      input: z.object({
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
      run: ({ title, language, offset }, signal) =>
        article(resolveLanguage(language), title, offset, signal),
    }),
  }),
}

type SearchPage = {
  key?: string
  title?: string
  description?: string
  excerpt?: string
}

async function search(lang: Language, query: string, signal?: AbortSignal) {
  const trimmed = query.trim()
  if (!trimmed) throw new Error("empty query, pass a search term")
  const params = new URLSearchParams({ q: trimmed, limit: String(MAX_RESULTS) })
  const data = await get<{ pages?: SearchPage[] }>(
    lang,
    `w/rest.php/v1/search/page?${params}`,
    SEARCH_TTL,
    signal
  )
  return (data.pages ?? []).map((page) => ({
    title: page.title,
    description: page.description,
    // The excerpt wraps the match in span tags; plain text reads better.
    snippet: plainText(page.excerpt ?? ""),
    url: articleUrl(lang, page.key ?? page.title ?? ""),
  }))
}

async function summary(lang: Language, title: string, signal?: AbortSignal) {
  const trimmed = validTitle(title)
  const data = await get<{
    title?: string
    extract?: string
    content_urls?: { desktop?: { page?: string } }
  }>(
    lang,
    `api/rest_v1/page/summary/${encodeURIComponent(trimmed)}`,
    SUMMARY_TTL,
    signal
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

async function article(
  lang: Language,
  title: string,
  offset = 0,
  signal?: AbortSignal
) {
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
  }>(lang, `w/api.php?${params}`, ARTICLE_TTL, signal)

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
  if (!trimmed || /[/\\?#\p{Cc}]/u.test(trimmed)) {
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

function get<T>(
  lang: Language,
  path: string,
  ttl: number,
  signal?: AbortSignal
) {
  return wikipediaApi.getJson<T>(base(lang) + path, ttl, { signal })
}
