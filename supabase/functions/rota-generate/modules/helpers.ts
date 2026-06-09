export function asNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim()) {
    const n = Number(value)
    if (Number.isFinite(n)) return n
  }
  return fallback
}

export function asString(value: unknown, fallback = ""): string {
  if (value === undefined || value === null) return fallback
  return String(value)
}

export function dateKeyFromValue(value: unknown): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10)
  }
  if (typeof value === "number" && Number.isFinite(value)) return new Date(value).toISOString().slice(0, 10)
  return ""
}

export function addDays(date: string, offset: number): string {
  const d = new Date(`${date}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}

export function weekdayIndex(date: string): number {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay()
}

export function isWeekend(date: string): boolean {
  const d = weekdayIndex(date)
  return d === 0 || d === 6
}

export function timeToMinutes(time: string): number {
  const [h, m] = String(time || "0:0")
    .split(":")
    .map((x) => Number(x) || 0)
  return h * 60 + m
}

export function hoursBetween(start: string, end: string): number {
  let s = timeToMinutes(start)
  let e = timeToMinutes(end)
  if (e < s) e += 24 * 60
  return (e - s) / 60
}

export function normalizeRoleKey(value: string): "front_of_house" | "back_of_house" | "manager" {
  const v = value.toLowerCase()
  if (
    v.includes("chef") ||
    v.includes("kitchen") ||
    v.includes("cook") ||
    v.includes("back")
  )
    return "back_of_house"
  if (v.includes("manager") || v.includes("supervisor") || v.includes("lead"))
    return "manager"
  return "front_of_house"
}

export function schoolHolidayApprox(date: string): boolean {
  const d = new Date(`${date}T00:00:00.000Z`)
  const month = d.getUTCMonth() + 1
  const day = d.getUTCDate()
  if (month === 12 && day >= 20) return true
  if (month === 1 && day <= 5) return true
  if (month === 4 && day >= 1 && day <= 14) return true
  if (month === 8) return true
  return false
}

export function isUkBankHolidayApprox(date: string): boolean {
  const d = new Date(`${date}T00:00:00.000Z`)
  const month = d.getUTCMonth() + 1
  const day = d.getUTCDate()
  const weekday = d.getUTCDay()
  if (month === 1 && day === 1) return true
  if (month === 12 && (day === 25 || day === 26)) return true
  if (month === 5 && weekday === 1 && day <= 7) return true
  if (month === 5 && weekday === 1 && day >= 25) return true
  if (month === 8 && weekday === 1 && day >= 25) return true
  return false
}

export function weatherMultiplier(condition: string): number {
  const c = condition.toLowerCase()
  if (c.includes("sun")) return 1.12
  if (c.includes("clear")) return 1.08
  if (c.includes("rain") || c.includes("storm")) return 0.92
  if (c.includes("snow")) return 0.85
  return 1
}
