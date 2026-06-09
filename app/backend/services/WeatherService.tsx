interface WeatherData {
  temperature: number
  condition: string
  icon: string
  timestamp: number
}

interface CachedWeatherData {
  [date: string]: WeatherData
}

interface WeatherCache {
  [cityKey: string]: {
    data: CachedWeatherData
    lastFetched: number
  }
}

// Cache weather data for 30 minutes
const CACHE_DURATION_MS = 30 * 60 * 1000

/**
 * Fetches weather data for a specific city, using cache when available.
 * Cache is stored in Supabase `admin_kv` (per company/site).
 */
export const fetchWeatherForCity = async (
  city: string,
  country: string = "",
  companyId: string,
  siteId: string,
): Promise<CachedWeatherData | null> => {
  // Weather caching was previously implemented via Firebase RTDB.
  // The app is now Supabase-only; this feature is currently disabled.
  // Keep the API shape stable for callers.
  void city
  void country
  void companyId
  void siteId
  return null
}

