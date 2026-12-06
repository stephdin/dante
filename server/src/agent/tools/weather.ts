import { dynamicTool, type ToolSet } from "ai"
import { z } from "zod"

// Two free services, neither needs a key:
// - Open-Meteo (open-meteo.com) for place lookup and the forecast. Its
//   default model mix uses the DWD's ICON models for Germany and Central
//   Europe and works worldwide. Free for non-commercial use, up to 10,000
//   requests a day.
// - Bright Sky (brightsky.dev) for the official DWD weather warnings. It
//   serves the DWD's open data as JSON, but only covers Germany.
const GEOCODING = "https://geocoding-api.open-meteo.com/v1/search"
const FORECAST = "https://api.open-meteo.com/v1/forecast"
const ALERTS = "https://api.brightsky.dev/alerts"

const MAX_REQUESTS_PER_HOUR = 60
const GEOCODING_TTL = 24 * 60 * 60 * 1000
const FORECAST_TTL = 15 * 60 * 1000
const ALERTS_TTL = 10 * 60 * 1000
const MAX_DAYS = 7
const DEFAULT_DAYS = 3
const HOURS_AHEAD = 12

export const weatherTools = (): ToolSet => ({
  weather: dynamicTool({
    title: "Wetter",
    description:
      "Current weather, the next 12 hours and a daily forecast for a " +
      "place, worldwide. For places in Germany it also returns the " +
      "official weather warnings of the Deutscher Wetterdienst (DWD). " +
      "Use it for any question about weather, temperature, rain, snow, " +
      "wind or warnings. If the user names no place and none is known " +
      "from the conversation, ask for one instead of guessing. Times are " +
      "local to the place. Only report what the data says.",
    inputSchema: z.object({
      location: z
        .string()
        .describe(
          "Place name or postal code, optionally with region or country " +
            'to tell places apart, e.g. "Freiburg, Baden-Württemberg" ' +
            'or "Paris, Frankreich"'
        ),
      days: z
        .number()
        .int()
        .min(1)
        .max(MAX_DAYS)
        .optional()
        .describe(
          `Days of daily forecast including today, defaults to ${DEFAULT_DAYS}`
        ),
    }),
    execute: async (input) => {
      const { location, days } = input as { location: string; days?: number }
      try {
        return await weather(location, days ?? DEFAULT_DAYS)
      } catch (error) {
        return { error: (error as Error).message }
      }
    },
  }),
})

// ── Place lookup ─────────────────────────────────────────────────────────

type Place = {
  name: string
  latitude: number
  longitude: number
  timezone?: string
  country?: string
  country_code?: string
  admin1?: string
  admin2?: string
  admin3?: string
}

/**
 * Open-Meteo only searches by name, so "Freiburg, Baden-Württemberg"
 * finds nothing. We search for the part before the comma and use the rest
 * to pick among the hits, which come sorted by population.
 */
async function findPlace(location: string): Promise<Place> {
  const [name, ...hints] = location
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
  if (!name) throw new Error("empty location, pass a place name")

  const params = new URLSearchParams({
    name,
    count: "10",
    language: "de",
    format: "json",
  })
  const data = await get<{ results?: Place[] }>(
    `${GEOCODING}?${params}`,
    GEOCODING_TTL
  )
  const places = data.results ?? []
  if (places.length === 0) throw new Error(`no place found for "${name}"`)

  const wanted = hints.map((hint) => hint.toLowerCase())
  const matches = (place: Place) =>
    wanted.every((hint) =>
      [
        place.country,
        place.country_code,
        place.admin1,
        place.admin2,
        place.admin3,
      ].some((field) => field?.toLowerCase().includes(hint))
    )
  return places.find(matches) ?? places[0]
}

// ── Forecast ─────────────────────────────────────────────────────────────

type Forecast = {
  timezone: string
  current: {
    time: string
    temperature_2m: number
    apparent_temperature: number
    relative_humidity_2m: number
    precipitation: number
    weather_code: number
    cloud_cover: number
    wind_speed_10m: number
    wind_gusts_10m: number
    wind_direction_10m: number
    is_day: number
  }
  hourly: {
    time: string[]
    temperature_2m: number[]
    precipitation_probability: number[]
    precipitation: number[]
    weather_code: number[]
  }
  daily: {
    time: string[]
    weather_code: number[]
    temperature_2m_max: number[]
    temperature_2m_min: number[]
    precipitation_sum: number[]
    precipitation_probability_max: number[]
    wind_speed_10m_max: number[]
    wind_gusts_10m_max: number[]
    sunrise: string[]
    sunset: string[]
    sunshine_duration: number[]
  }
}

async function weather(location: string, days: number) {
  const place = await findPlace(location)
  const params = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    timezone: "auto",
    forecast_days: String(days),
    forecast_hours: String(HOURS_AHEAD),
    current: [
      "temperature_2m",
      "apparent_temperature",
      "relative_humidity_2m",
      "precipitation",
      "weather_code",
      "cloud_cover",
      "wind_speed_10m",
      "wind_gusts_10m",
      "wind_direction_10m",
      "is_day",
    ].join(","),
    hourly: [
      "temperature_2m",
      "precipitation_probability",
      "precipitation",
      "weather_code",
    ].join(","),
    daily: [
      "weather_code",
      "temperature_2m_max",
      "temperature_2m_min",
      "precipitation_sum",
      "precipitation_probability_max",
      "wind_speed_10m_max",
      "wind_gusts_10m_max",
      "sunrise",
      "sunset",
      "sunshine_duration",
    ].join(","),
  })

  // The warnings are an extra: when Bright Sky is down, the forecast
  // still comes back.
  const [forecast, warnings] = await Promise.all([
    get<Forecast>(`${FORECAST}?${params}`, FORECAST_TTL),
    place.country_code === "DE"
      ? dwdWarnings(place).catch(() => undefined)
      : Promise.resolve(undefined),
  ])
  const { current, hourly, daily } = forecast

  return {
    place: {
      name: place.name,
      region: place.admin1,
      country: place.country,
      latitude: place.latitude,
      longitude: place.longitude,
    },
    units: {
      temperature: "°C",
      precipitation: "mm",
      wind: "km/h",
      probability: "%",
    },
    current: {
      time: current.time.replace("T", " "),
      condition: condition(current.weather_code),
      temperature: current.temperature_2m,
      feelsLike: current.apparent_temperature,
      humidity: current.relative_humidity_2m,
      precipitation: current.precipitation,
      cloudCover: current.cloud_cover,
      wind: current.wind_speed_10m,
      gusts: current.wind_gusts_10m,
      windFrom: compass(current.wind_direction_10m),
      daylight: current.is_day === 1,
    },
    nextHours: hourly.time.map((time, i) => ({
      time: time.slice(11),
      condition: condition(hourly.weather_code[i]),
      temperature: hourly.temperature_2m[i],
      precipitationProbability: hourly.precipitation_probability[i],
      precipitation: hourly.precipitation[i],
    })),
    days: daily.time.map((date, i) => ({
      date,
      weekday: weekday(date),
      condition: condition(daily.weather_code[i]),
      min: daily.temperature_2m_min[i],
      max: daily.temperature_2m_max[i],
      precipitation: daily.precipitation_sum[i],
      precipitationProbability: daily.precipitation_probability_max[i],
      maxWind: daily.wind_speed_10m_max[i],
      maxGusts: daily.wind_gusts_10m_max[i],
      sunshineHours: Math.round(daily.sunshine_duration[i] / 360) / 10,
      sunrise: daily.sunrise[i].slice(11),
      sunset: daily.sunset[i].slice(11),
    })),
    ...(warnings && { dwdWarnings: warnings }),
  }
}

// ── DWD warnings via Bright Sky ──────────────────────────────────────────

type Alert = {
  headline_de?: string
  event_de?: string
  severity?: string
  onset?: string
  expires?: string | null
  description_de?: string
  instruction_de?: string | null
}

async function dwdWarnings(place: Place) {
  const params = new URLSearchParams({
    lat: String(place.latitude),
    lon: String(place.longitude),
  })
  const data = await get<{ alerts?: Alert[] }>(
    `${ALERTS}?${params}`,
    ALERTS_TTL
  )
  const timeZone = place.timezone ?? "Europe/Berlin"
  const local = (iso?: string | null) =>
    iso
      ? new Date(iso).toLocaleString("sv-SE", { timeZone }).slice(0, 16)
      : undefined
  // An empty list is an answer too: it tells the model there is no warning.
  return (data.alerts ?? []).map((alert) => ({
    headline: alert.headline_de,
    event: alert.event_de,
    severity: alert.severity,
    from: local(alert.onset),
    until: local(alert.expires),
    description: alert.description_de,
    instruction: alert.instruction_de ?? undefined,
  }))
}

// ── Formatting ───────────────────────────────────────────────────────────

// WMO weather codes as Open-Meteo uses them.
const CONDITIONS: Record<number, string> = {
  0: "klar",
  1: "überwiegend klar",
  2: "teilweise bewölkt",
  3: "bedeckt",
  45: "Nebel",
  48: "Nebel mit Reifansatz",
  51: "leichter Nieselregen",
  53: "Nieselregen",
  55: "starker Nieselregen",
  56: "leichter gefrierender Nieselregen",
  57: "gefrierender Nieselregen",
  61: "leichter Regen",
  63: "Regen",
  65: "starker Regen",
  66: "leichter gefrierender Regen",
  67: "gefrierender Regen",
  71: "leichter Schneefall",
  73: "Schneefall",
  75: "starker Schneefall",
  77: "Schneegriesel",
  80: "leichte Regenschauer",
  81: "Regenschauer",
  82: "heftige Regenschauer",
  85: "leichte Schneeschauer",
  86: "Schneeschauer",
  95: "Gewitter",
  96: "Gewitter mit Hagel",
  99: "Gewitter mit starkem Hagel",
}

function condition(code: number) {
  return CONDITIONS[code] ?? `unbekannt (Code ${code})`
}

function compass(degrees: number) {
  const directions = ["N", "NO", "O", "SO", "S", "SW", "W", "NW"]
  return directions[Math.round(degrees / 45) % 8]
}

/** "2026-12-07" → "Montag". The date is already local, so no time zone. */
function weekday(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("de-DE", {
    weekday: "long",
    timeZone: "UTC",
  })
}

// ── Cache and rate limit, shared by all runs ─────────────────────────────

const cache = new Map<string, { expires: number; data: unknown }>()
const requestTimes: number[] = []

async function get<T>(url: string, ttl: number): Promise<T> {
  const now = Date.now()
  const cached = cache.get(url)
  if (cached && cached.expires > now) return cached.data as T

  while (requestTimes.length > 0 && requestTimes[0] < now - 60 * 60 * 1000) {
    requestTimes.shift()
  }
  if (requestTimes.length >= MAX_REQUESTS_PER_HOUR) {
    throw new Error("hourly request limit for weather requests reached")
  }
  requestTimes.push(now)

  const response = await fetch(url, {
    headers: { "User-Agent": "Dante (private chat assistant)" },
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) {
    throw new Error(`${new URL(url).host}: ${response.status}`)
  }
  const data = (await response.json()) as T

  for (const [key, entry] of cache) {
    if (entry.expires <= now) cache.delete(key)
  }
  cache.set(url, { expires: now + ttl, data })
  return data
}
