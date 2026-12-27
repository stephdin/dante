import { z } from "zod"
import { createCachedFetch } from "./helpers/cached-fetch.ts"
import { defineTool, type BuiltinTool } from "./helpers/define-tool.ts"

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

const openMeteoApi = createCachedFetch({
  service: "open-meteo.com",
  requestsPerHour: MAX_REQUESTS_PER_HOUR,
})

const brightSkyApi = createCachedFetch({
  service: "Bright Sky",
  requestsPerHour: MAX_REQUESTS_PER_HOUR,
})

export const weather: BuiltinTool = {
  id: "weather",
  label: "Wetter",
  description:
    "Das Modell kann aktuelles Wetter und Vorhersagen für jeden Ort " +
    "abrufen (Open-Meteo), in Deutschland auch die amtlichen " +
    "Unwetterwarnungen des DWD (Bright Sky).",
  // Off until chosen, since it sends requests to an outside service.
  enabledByDefault: false,
  create: () => ({
    weather: defineTool({
      title: "Wetter",
      description:
        "Current weather, the next 12 hours and a daily forecast for a " +
        "place, worldwide. For places in Germany it also returns the " +
        "official weather warnings of the Deutscher Wetterdienst (DWD). " +
        "Use it for any question about weather, temperature, rain, snow, " +
        "wind or warnings. If the user names no place and none is known " +
        "from the chat, ask for one instead of guessing. Times are " +
        "local to the place. Only report what the data says.",
      input: z.object({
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
      run: ({ location, days }, signal) =>
        getWeather(location, days ?? DEFAULT_DAYS, signal),
    }),
  }),
}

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
async function findPlace(
  location: string,
  signal?: AbortSignal
): Promise<Place> {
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
  const data = await openMeteoApi.getJson<{ results?: Place[] }>(
    `${GEOCODING}?${params}`,
    GEOCODING_TTL,
    { signal }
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

async function getWeather(
  location: string,
  days: number,
  signal?: AbortSignal
) {
  const place = await findPlace(location, signal)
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
    openMeteoApi.getJson<Forecast>(`${FORECAST}?${params}`, FORECAST_TTL, {
      signal,
    }),
    place.country_code === "DE"
      ? dwdWarnings(place, signal).catch(() => undefined)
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

async function dwdWarnings(place: Place, signal?: AbortSignal) {
  const params = new URLSearchParams({
    lat: String(place.latitude),
    lon: String(place.longitude),
  })
  const data = await brightSkyApi.getJson<{ alerts?: Alert[] }>(
    `${ALERTS}?${params}`,
    ALERTS_TTL,
    { signal }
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

// WMO weather codes as Open-Meteo uses them. English for the model.
const CONDITIONS: Record<number, string> = {
  0: "clear",
  1: "mainly clear",
  2: "partly cloudy",
  3: "overcast",
  45: "fog",
  48: "depositing rime fog",
  51: "light drizzle",
  53: "moderate drizzle",
  55: "dense drizzle",
  56: "light freezing drizzle",
  57: "dense freezing drizzle",
  61: "slight rain",
  63: "moderate rain",
  65: "heavy rain",
  66: "light freezing rain",
  67: "heavy freezing rain",
  71: "light snow fall",
  73: "moderate snow fall",
  75: "heavy snow fall",
  77: "snow grains",
  80: "slight rain showers",
  81: "moderate rain showers",
  82: "violent rain showers",
  85: "slight snow showers",
  86: "moderate snow showers",
  95: "thunderstorm",
  96: "thunderstorm with slight hail",
  99: "thunderstorm with heavy hail",
}

function condition(code: number) {
  return CONDITIONS[code] ?? `unknown (code ${code})`
}

function compass(degrees: number) {
  const directions = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
  return directions[Math.round(degrees / 45) % 8]
}

/** "2026-12-07" → "Monday". The date is already local, so no time zone. */
function weekday(date: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  })
}
