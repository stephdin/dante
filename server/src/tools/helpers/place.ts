import { z } from "zod"
import { createCachedFetch } from "./cached-fetch.ts"

// Open-Meteo's APIs are free and need no key, up to 10,000 requests a day.
// The forecast, air quality and geocoding endpoints share one budget.
const GEOCODING = "https://geocoding-api.open-meteo.com/v1/search"
const MAX_REQUESTS_PER_HOUR = 60
const GEOCODING_TTL = 24 * 60 * 60 * 1000

export const openMeteoApi = createCachedFetch({
  service: "open-meteo.com",
  requestsPerHour: MAX_REQUESTS_PER_HOUR,
})

/** Shared input of tools that take a place, e.g. weather and air quality. */
export const locationParam = z
  .string()
  .describe(
    "Place name or postal code, optionally with region or country " +
      'to tell places apart, e.g. "Freiburg, Baden-Württemberg" ' +
      'or "Paris, Frankreich"'
  )

export type Place = {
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
export async function findPlace(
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
