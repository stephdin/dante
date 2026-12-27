import { z } from "zod"
import { defineTool, type BuiltinTool } from "./helpers/define-tool.ts"
import { findPlace, locationParam, openMeteoApi } from "./helpers/place.ts"

// Open-Meteo's air quality API (air-quality-api.open-meteo.com) is free and
// needs no key. It combines the CAMS European and global forecasts; pollen
// is only available for Europe and only in season.
const AIR_QUALITY = "https://air-quality-api.open-meteo.com/v1/air-quality"

const AIR_QUALITY_TTL = 30 * 60 * 1000
const FORECAST_DAYS = 2
const HOURS_AHEAD = 12

export const airQuality: BuiltinTool = {
  id: "air_quality",
  label: "Luftqualität",
  description:
    "Das Modell kann die Luftqualität, den UV-Index und die " +
    "Pollenbelastung für jeden Ort abrufen (Open-Meteo).",
  // Off until chosen, since it sends requests to an outside service.
  enabledByDefault: false,
  create: () => ({
    air_quality: defineTool({
      title: "Luftqualität",
      description:
        "Current air quality, UV index and pollen counts for a place, " +
        "worldwide, plus the next 12 hours of European AQI, PM2.5 and UV " +
        "index. Returns the European AQI (EAQI) with its level, the US " +
        "AQI, the pollutants PM2.5, PM10, ozone, NO2, SO2 and CO, and " +
        "pollen counts for alder, birch, grass, mugwort, olive and " +
        "ragweed (Europe only, in season). Use it for questions about " +
        "air quality, smog, fine dust, ozone, UV or pollen. If the user " +
        "names no place and none is known from the chat, ask for one " +
        "instead of guessing. Times are local to the place. Only report " +
        "what the data says.",
      input: z.object({ location: locationParam }),
      run: ({ location }, signal) => getAirQuality(location, signal),
    }),
  }),
}

type Reading = {
  time: string
  european_aqi: number | null
  us_aqi: number | null
  pm10: number | null
  pm2_5: number | null
  carbon_monoxide: number | null
  nitrogen_dioxide: number | null
  sulphur_dioxide: number | null
  ozone: number | null
  uv_index: number | null
  alder_pollen: number | null
  birch_pollen: number | null
  grass_pollen: number | null
  mugwort_pollen: number | null
  olive_pollen: number | null
  ragweed_pollen: number | null
}

type AirQuality = {
  current: Reading
  hourly: {
    time: string[]
    european_aqi: (number | null)[]
    pm2_5: (number | null)[]
    uv_index: (number | null)[]
  }
}

async function getAirQuality(location: string, signal?: AbortSignal) {
  const place = await findPlace(location, signal)
  const params = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    timezone: "auto",
    forecast_days: String(FORECAST_DAYS),
    current: [
      "european_aqi",
      "us_aqi",
      "pm10",
      "pm2_5",
      "carbon_monoxide",
      "nitrogen_dioxide",
      "sulphur_dioxide",
      "ozone",
      "uv_index",
      "alder_pollen",
      "birch_pollen",
      "grass_pollen",
      "mugwort_pollen",
      "olive_pollen",
      "ragweed_pollen",
    ].join(","),
    hourly: ["european_aqi", "pm2_5", "uv_index"].join(","),
  })
  const data = await openMeteoApi.getJson<AirQuality>(
    `${AIR_QUALITY}?${params}`,
    AIR_QUALITY_TTL,
    { signal }
  )
  const { current, hourly } = data

  const first = hourly.time.findIndex((time) => time >= current.time)
  const start = first === -1 ? 0 : first
  const nextHours = hourly.time
    .slice(start, start + HOURS_AHEAD)
    .map((time, i) => {
      const index = start + i
      return {
        time: time.slice(11),
        europeanAqi: hourly.european_aqi[index],
        pm2_5: hourly.pm2_5[index],
        uvIndex: hourly.uv_index[index],
      }
    })

  return {
    place: {
      name: place.name,
      region: place.admin1,
      country: place.country,
      latitude: place.latitude,
      longitude: place.longitude,
    },
    units: { pollutants: "µg/m³", pollen: "grains/m³" },
    current: {
      time: current.time.replace("T", " "),
      europeanAqi: current.european_aqi,
      europeanAqiLevel: level(current.european_aqi),
      usAqi: current.us_aqi,
      pm2_5: current.pm2_5,
      pm10: current.pm10,
      ozone: current.ozone,
      nitrogenDioxide: current.nitrogen_dioxide,
      sulphurDioxide: current.sulphur_dioxide,
      carbonMonoxide: current.carbon_monoxide,
      uvIndex: current.uv_index,
      pollen: {
        alder: current.alder_pollen,
        birch: current.birch_pollen,
        grass: current.grass_pollen,
        mugwort: current.mugwort_pollen,
        olive: current.olive_pollen,
        ragweed: current.ragweed_pollen,
      },
    },
    nextHours,
  }
}

/** Bands of the European AQI, as the European Environment Agency defines them. */
function level(aqi: number | null) {
  if (aqi === null) return undefined
  if (aqi <= 20) return "good"
  if (aqi <= 40) return "fair"
  if (aqi <= 60) return "moderate"
  if (aqi <= 80) return "poor"
  if (aqi <= 100) return "very poor"
  return "extremely poor"
}
