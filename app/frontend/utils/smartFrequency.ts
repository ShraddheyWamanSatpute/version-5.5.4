export type FrequencyKey = "hourly" | "daily" | "weekly" | "monthly" | "quarterly" | "yearly"

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

export function getRangeDaysInclusive(startDate: Date, endDate: Date): number {
  const start = new Date(startDate)
  const end = new Date(endDate)
  // Normalize to noon to avoid DST edges
  start.setHours(12, 0, 0, 0)
  end.setHours(12, 0, 0, 0)
  const ms = end.getTime() - start.getTime()
  const days = Math.floor(ms / (1000 * 60 * 60 * 24)) + 1
  return clamp(Number.isFinite(days) ? days : 1, 1, 100000)
}

/**
 * Smart frequency options based on selected date range.
 *
 * Rule requested: for a 7 day range, the highest frequency shown should be weekly.
 * We interpret "highest" as the most aggregated option offered.
 *
 * Options are ordered most granular → most aggregated.
 */
export function getSmartFrequencyOptions(startDate: Date, endDate: Date): FrequencyKey[] {
  const days = getRangeDaysInclusive(startDate, endDate)

  if (days <= 7) return ["hourly", "daily", "weekly"]
  if (days <= 31) return ["daily", "weekly", "monthly"]
  if (days <= 92) return ["weekly", "monthly", "quarterly"]
  if (days <= 366) return ["monthly", "quarterly", "yearly"]
  return ["quarterly", "yearly"]
}

export function frequencyLabel(freq: FrequencyKey): string {
  return freq.charAt(0).toUpperCase() + freq.slice(1)
}

export function coerceFrequency(current: string, allowed: FrequencyKey[]): FrequencyKey {
  const normalized = String(current || "").toLowerCase() as FrequencyKey
  if (allowed.includes(normalized)) return normalized
  return allowed[0] || "daily"
}

