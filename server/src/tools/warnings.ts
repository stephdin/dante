import { z } from "zod"
import { createCachedFetch } from "./helpers/cached-fetch.ts"
import { defineTool, type BuiltinTool } from "./helpers/define-tool.ts"
import { districts, states, type State } from "./helpers/germany.ts"
import { findPlaces } from "./helpers/place.ts"
import { plainText } from "./helpers/plain-text.ts"

// The API behind the NINA warning app of the BBK: free, no key.
const NINA_API = "https://warnung.bund.de/api31"
const MAX_REQUESTS_PER_HOUR = 120
const LIST_TTL = 5 * 60 * 1000
const GEOJSON_TTL = 5 * 60 * 1000
const WARNING_TTL = 10 * 60 * 1000
const SMALL_STATE_DISTRICTS = 10
const MAX_DESCRIPTION_LENGTH = 1200
const MAX_INSTRUCTION_LENGTH = 800
const MAX_AREA_LENGTH = 500

const SOURCES = ["mowas", "dwd", "lhp", "katwarn", "biwapp", "police"] as const
type Source = (typeof SOURCES)[number]

const PROVIDERS: Record<Source, string> = {
  mowas: "MOWAS",
  dwd: "DWD",
  lhp: "LHP",
  katwarn: "KATWARN",
  biwapp: "BIWAPP",
  police: "Polizei",
}

const EXTRA_STATE_NAMES: Record<string, string[]> = {
  "01": ["SH"],
  "02": ["HH"],
  "03": ["Lower Saxony", "NI"],
  "04": ["HB"],
  "05": ["North Rhine-Westphalia", "NRW"],
  "06": ["Hesse", "HE"],
  "07": ["Rhineland-Palatinate", "RLP", "RP"],
  "08": ["BW"],
  "09": ["Bavaria", "BY"],
  "10": ["SL"],
  "11": ["BE"],
  "12": ["BB"],
  "13": ["Mecklenburg-Western Pomerania", "MV"],
  "14": ["Saxony", "SN"],
  "15": ["Saxony-Anhalt", "ST"],
  "16": ["Thuringia", "TH"],
}

const ninaApi = createCachedFetch({
  service: "warnung.bund.de",
  requestsPerHour: MAX_REQUESTS_PER_HOUR,
})

export const warnings: BuiltinTool = {
  id: "warnings",
  label: "Warnungen",
  description:
    "Das Modell kann amtliche Warnungen für deutsche Bundesländer und " +
    "Landkreise oder Städte abrufen (BBK NINA: Unwetter, Hochwasser, " +
    "Katastrophenschutz).",
  // Off until chosen, since it sends requests to an outside service.
  enabledByDefault: false,
  create: () => ({
    warnings: defineTool({
      title: "Warnungen",
      description:
        "Current official warnings in Germany from NINA, the warning " +
        "portal of the BBK (warnung.bund.de): civil protection warnings, " +
        "severe weather (DWD), floods (LHP), Katwarn, Biwapp and police. " +
        "Pass a German state for all warnings anywhere in that state, a " +
        "district/city for warnings in that district, or no area for all " +
        "warnings in Germany. Use it for any question about current " +
        "warnings, storms, floods, hazardous substances or evacuations " +
        "in Germany, including questions about warnings anywhere in the " +
        "country. If the user asks about a place and none is named or " +
        "known from the chat, ask for one; if they ask about Germany as " +
        "a whole, omit the area. Only report what the warnings say; for " +
        "acute danger, tell the user to call 112 or follow the local " +
        "authorities.",
      input: z.object({
        area: z
          .string()
          .optional()
          .describe(
            "German state (Bundesland) or district/city, e.g. " +
              '"Bayern", "München" or "Landkreis Freising"; leave out ' +
              "for all of Germany"
          ),
      }),
      run: ({ area }, signal) => getWarnings(area, signal),
    }),
  }),
}

// ── Area lookup ──────────────────────────────────────────────────────────

type District = { key: string; name: string; state: State }

type Target =
  { kind: "state"; state: State } | { kind: "district"; district: District }

const stateByCode = new Map(states.map((state) => [state.code, state]))

const districtsByState = new Map<string, District[]>()
for (const [key, name] of districts) {
  const state = stateByCode.get(key.slice(0, 2))
  if (!state) continue
  const list = districtsByState.get(state.code) ?? []
  list.push({ key, name, state })
  districtsByState.set(state.code, list)
}

// Lowercase and without umlauts or punctuation, so "St. Wendel" and
// "st wendel" find the same entry.
function normalize(text: string) {
  return text
    .toLowerCase()
    .replace(/ä/g, "a")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ß/g, "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

// Exact names win over short forms, city names over their districts.
const lookup = new Map<string, Target>()
for (const state of states) {
  for (const name of [state.name, ...(EXTRA_STATE_NAMES[state.code] ?? [])]) {
    const key = normalize(name)
    if (key && !lookup.has(key)) lookup.set(key, { kind: "state", state })
  }
}
for (const list of districtsByState.values()) {
  for (const district of list) {
    const key = normalize(district.name)
    if (key && !lookup.has(key)) lookup.set(key, { kind: "district", district })
  }
}
for (const list of districtsByState.values()) {
  for (const district of list) {
    const name = normalize(district.name)
    const stripped = name.replace(
      /^(landkreis|stadt|kreis|regionalverband|stadteregion)\s+/,
      ""
    )
    if (stripped !== name && !lookup.has(stripped)) {
      lookup.set(stripped, { kind: "district", district })
    }
  }
}

function targetKey(target: Target) {
  return target.kind === "state"
    ? `state:${target.state.code}`
    : `district:${target.district.key}`
}

function targetName(target: Target) {
  return target.kind === "state" ? target.state.name : target.district.name
}

const COUNTRY_NAMES = new Set([
  "deutschland",
  "germany",
  "bundesrepublik deutschland",
  "brd",
  "de",
  "bundesweit",
])

async function resolveArea(input: string, signal?: AbortSignal) {
  const query = normalize(input)
  if (!query) {
    throw new Error("empty area, pass a German state or district")
  }

  const exact = lookup.get(query)
  if (exact) return exact

  // "Freiburg" matches "Freiburg im Breisgau".
  const matches = new Map<string, Target>()
  for (const [key, target] of lookup) {
    if (key.startsWith(`${query} `)) matches.set(targetKey(target), target)
  }
  if (matches.size === 1) return [...matches.values()][0]
  if (matches.size > 1) {
    const names = [...matches.values()].map(targetName).join(", ")
    throw new Error(`area "${input}" is ambiguous, use one of: ${names}`)
  }

  // Any smaller place: geocode it and use its district. The first hit may
  // be abroad (Waldkirch exists in Germany and Switzerland), so try the
  // German hits, biggest first.
  const places = await findPlaces(input, signal).catch(() => [])
  const german = places
    .filter((place) => place.country_code === "DE")
    .sort((a, b) => (b.population ?? 0) - (a.population ?? 0))
  if (places.length > 0 && german.length === 0) {
    throw new Error(
      `"${input}" is not in Germany, warnings are only available for Germany`
    )
  }
  for (const place of german) {
    for (const candidate of [place.admin3, place.admin2, place.name]) {
      if (!candidate) continue
      const key = normalize(candidate)
      const found = lookup.get(key)
      if (found) return found
      const stripped = key.replace(/^(landkreis|stadt|kreis)\s+/, "")
      const alias = lookup.get(stripped)
      if (alias) return alias
    }
  }
  throw new Error(
    `unknown area "${input}", use a German state or district/city ` +
      'like "Bayern" or "München"'
  )
}

// ── Warnings ─────────────────────────────────────────────────────────────

async function getWarnings(area?: string, signal?: AbortSignal) {
  if (!area?.trim() || COUNTRY_NAMES.has(normalize(area))) {
    return {
      area: { name: "Deutschland", type: "country" },
      warnings: sortWarnings(
        await warningDetails(await activeWarnings(signal), signal)
      ),
    }
  }

  const target = await resolveArea(area, signal)

  if (target.kind === "district") {
    const { district } = target
    return {
      area: {
        name: district.name,
        type: "district",
        state: district.state.name,
      },
      warnings: sortWarnings(await districtWarnings([district], signal)),
    }
  }

  const { state } = target
  const stateDistricts = districtsByState.get(state.code) ?? []
  // Small states are a handful of districts, so their own dashboards are
  // cheaper and exact; large states need the map data filtered by area.
  const list =
    stateDistricts.length <= SMALL_STATE_DISTRICTS
      ? await districtWarnings(stateDistricts, signal)
      : await stateWarnings(state, signal)
  return {
    area: { name: state.name, type: "state" },
    warnings: sortWarnings(list),
  }
}

type DashboardEntry = {
  id: string
  payload?: { data?: { provider?: string } }
}

type WarningRef = { id: string; provider?: string }

async function districtWarnings(
  districtList: District[],
  signal?: AbortSignal
) {
  const lists = await Promise.all(
    districtList.map((district) =>
      ninaGet<DashboardEntry[]>(
        `dashboard/${district.key}0000000.json`,
        LIST_TTL,
        signal
      )
    )
  )
  const refs = new Map<string, WarningRef>()
  for (const entries of lists) {
    for (const entry of entries) {
      if (refs.has(entry.id)) continue
      refs.set(entry.id, {
        id: entry.id,
        provider: entry.payload?.data?.provider,
      })
    }
  }
  return warningDetails([...refs.values()], signal)
}

type MapWarning = { id: string }

async function activeWarnings(signal?: AbortSignal) {
  const lists = await Promise.all(
    SOURCES.map(async (source) => {
      const items = await ninaGet<MapWarning[]>(
        `${source}/mapData.json`,
        LIST_TTL,
        signal
      )
      return items.map((item) => ({ id: item.id, provider: PROVIDERS[source] }))
    })
  )
  const refs = new Map<string, WarningRef>()
  for (const ref of lists.flat()) {
    if (!refs.has(ref.id)) refs.set(ref.id, ref)
  }
  return [...refs.values()]
}

async function stateWarnings(state: State, signal?: AbortSignal) {
  const warnings = await activeWarnings(signal)
  const matches = await Promise.all(
    warnings.map(async (warning) => {
      const geometry = await ninaGet<FeatureCollection>(
        `warnings/${encodeURIComponent(warning.id)}.geojson`,
        GEOJSON_TTL,
        signal
      )
      return touchesState(geometry, state) ? warning : undefined
    })
  )
  const refs = new Map<string, WarningRef>()
  for (const match of matches) {
    if (match) refs.set(match.id, match)
  }
  return warningDetails([...refs.values()], signal)
}

type WarningInfo = {
  language?: string
  event?: string
  headline?: string
  description?: string
  instruction?: string
  web?: string
  senderName?: string
  severity?: string
  onset?: string
  expires?: string
  area?: { areaDesc?: string }[]
}

type WarningDetail = {
  sent?: string
  info?: WarningInfo[]
}

async function warningDetails(refs: WarningRef[], signal?: AbortSignal) {
  return Promise.all(
    refs.map(async ({ id, provider }) => {
      const detail = await ninaGet<WarningDetail>(
        `warnings/${encodeURIComponent(id)}.json`,
        WARNING_TTL,
        signal
      )
      const info =
        detail.info?.find((entry) => entry.language?.startsWith("de")) ??
        detail.info?.[0] ??
        {}
      const description = cut(
        plainText(info.description ?? ""),
        MAX_DESCRIPTION_LENGTH
      )
      const instruction = cut(
        plainText(info.instruction ?? ""),
        MAX_INSTRUCTION_LENGTH
      )
      const area = cut(
        plainText(
          (info.area ?? [])
            .map((entry) => entry.areaDesc)
            .filter(Boolean)
            .join("; ")
        ),
        MAX_AREA_LENGTH
      )
      return {
        id,
        title: info.headline ?? info.event ?? "Warnung",
        provider: provider ?? providerFromId(id),
        severity: info.severity ?? "Unknown",
        sent: localTime(detail.sent),
        starts: localTime(info.onset),
        ends: localTime(info.expires),
        ...(area && { area }),
        ...(description && { description }),
        ...(instruction && { instruction }),
        ...(info.web && { web: info.web }),
        ...(info.senderName && { sender: info.senderName }),
      }
    })
  )
}

type Warning = Awaited<ReturnType<typeof warningDetails>>[number]

function providerFromId(id: string) {
  if (id.startsWith("dwd")) return "DWD"
  if (id.startsWith("mow")) return "MOWAS"
  if (id.startsWith("lhp")) return "LHP"
  if (id.startsWith("kat")) return "KATWARN"
  if (id.startsWith("biwapp")) return "BIWAPP"
  if (id.startsWith("police")) return "Polizei"
  return "NINA"
}

function localTime(iso?: string) {
  return iso ? iso.slice(0, 16).replace("T", " ") : undefined
}

function cut(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max)}...` : text
}

function sortWarnings(list: Warning[]) {
  return list.sort(
    (a, b) => severityRank(a.severity) - severityRank(b.severity)
  )
}

function severityRank(severity: string) {
  switch (severity.toLowerCase()) {
    case "extreme":
      return 0
    case "severe":
      return 1
    case "moderate":
      return 2
    case "minor":
      return 3
    default:
      return 4
  }
}

// ── Area matching ────────────────────────────────────────────────────────

type Geometry = { type?: string; coordinates?: unknown }
type Feature = { geometry?: Geometry }
type FeatureCollection = { features?: Feature[] }

/** True when any point of the warning lies in the state or vice versa. */
function touchesState(collection: FeatureCollection, state: State) {
  const geometries = (collection.features ?? [])
    .map((feature) => feature.geometry)
    .filter((geometry): geometry is Geometry => Boolean(geometry))
  const warningPoints = geometries.flatMap(pointsOf)
  if (warningPoints.some((point) => stateContains(point, state))) return true

  const statePoints = state.polygons.flatMap((polygon) =>
    polygon.flatMap((ring) => ring)
  )
  return geometries.some((geometry) =>
    statePoints.some((point) => geometryContains(point, geometry))
  )
}

function pointsOf(geometry: Geometry): number[][] {
  const points: number[][] = []
  const walk = (value: unknown) => {
    if (!Array.isArray(value)) return
    if (
      value.length >= 2 &&
      typeof value[0] === "number" &&
      typeof value[1] === "number"
    ) {
      points.push([value[0], value[1]])
      return
    }
    for (const item of value) walk(item)
  }
  walk(geometry.coordinates)
  return points
}

function stateContains(point: number[], state: State) {
  return state.polygons.some((polygon) => polygonContains(point, polygon))
}

function geometryContains(point: number[], geometry: Geometry) {
  const polygons =
    geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry.type === "MultiPolygon"
        ? geometry.coordinates
        : []
  if (!Array.isArray(polygons)) return false
  return polygons.some((polygon) => polygonContains(point, polygon))
}

function polygonContains(point: number[], polygon: number[][][]) {
  if (!ringContains(point, polygon[0])) return false
  for (let i = 1; i < polygon.length; i++) {
    if (ringContains(point, polygon[i])) return false
  }
  return true
}

function ringContains([x, y]: number[], ring: number[][]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

function ninaGet<T>(path: string, ttl: number, signal?: AbortSignal) {
  return ninaApi.getJson<T>(`${NINA_API}/${path}`, ttl, { signal })
}
