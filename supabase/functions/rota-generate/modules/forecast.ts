import { addDays, weekdayIndex, dateKeyFromValue, weatherMultiplier, isUkBankHolidayApprox, schoolHolidayApprox, asNumber, asString, isWeekend } from "./helpers.ts"

export type DayForecast = {
  date: string
  totalForecastCovers: number
  baselineCovers: number
  bookingsCovers: number
  weatherMultiplier: number
  bankHoliday: boolean
  schoolHoliday: boolean
  factors: string[]
}

const DEFAULT_BASELINE = [85, 70, 65, 80, 110, 160, 140]

function normalizeBookings(rows: Record<string, unknown>[]) {
  const map = new Map<string, Record<string, unknown>[]>()
  for (const row of rows) {
    const key = dateKeyFromValue(
      row.booking_date || row.date || row.startDate || row.arrivalTime,
    )
    if (!key) continue
    const arr = map.get(key) || []
    arr.push(row)
    map.set(key, arr)
  }
  return map
}

function normalizeWeather(rows: Record<string, unknown>[]) {
  const map = new Map<string, Record<string, unknown>>()
  for (const row of rows) {
    const key = dateKeyFromValue(row.forecast_date || row.date)
    if (!key) continue
    map.set(key, row)
  }
  return map
}

function normalizeBaseline(rows: Record<string, unknown>[]) {
  const map = new Map<number, number>()
  for (const row of rows) {
    const dow = asNumber(row.day_of_week, -1)
    const avg = asNumber(row.avg_covers, NaN)
    if (dow >= 0 && Number.isFinite(avg)) map.set(dow, avg)
  }
  return map
}

function totalBookingsCovers(rows: Record<string, unknown>[]) {
  return rows.reduce(
    (sum, row) =>
      sum +
      asNumber(row.party_size || row.guests || row.covers || row.guestCount, 0),
    0,
  )
}

export function forecastDays(
  startDate: string,
  numDays: number,
  bookingsRows: Record<string, unknown>[],
  baselineRows: Record<string, unknown>[],
  weatherRows: Record<string, unknown>[],
): DayForecast[] {
  const bookingByDay = normalizeBookings(bookingsRows)
  const weatherByDay = normalizeWeather(weatherRows)
  const baselineByDow = normalizeBaseline(baselineRows)

  return Array.from({ length: numDays }, (_, index) => {
    const date = addDays(startDate, index)
    const weekday = weekdayIndex(date)
    const baselineCovers =
      baselineByDow.get(weekday) ?? DEFAULT_BASELINE[weekday] ?? 80

    const rows = bookingByDay.get(date) || []
    const bookingsCovers = totalBookingsCovers(rows)

    const weather = weatherByDay.get(date)
    const condition = asString(
      weather?.condition,
      rows.length > 0 ? "clear" : isWeekend(date) ? "sunny" : "cloudy",
    )
    const wMult = weatherMultiplier(condition)
    const bankHoliday = isUkBankHolidayApprox(date)
    const schoolHoliday = schoolHolidayApprox(date)

    const raw =
      baselineCovers *
      wMult *
      (bankHoliday ? 1.18 : 1) *
      (schoolHoliday ? 1.08 : 1)
    const totalForecastCovers = Math.max(Math.round(raw), bookingsCovers)

    const factors = [
      `weekday baseline ${Math.round(baselineCovers)}`,
      `weather x${wMult.toFixed(2)}`,
      bankHoliday ? "bank holiday uplift" : "no bank holiday uplift",
      schoolHoliday ? "school holiday uplift" : "term time",
      bookingsCovers > 0
        ? `confirmed bookings floor ${bookingsCovers}`
        : "no confirmed bookings floor",
    ]

    return {
      date,
      totalForecastCovers,
      baselineCovers,
      bookingsCovers,
      weatherMultiplier: wMult,
      bankHoliday,
      schoolHoliday,
      factors,
    }
  })
}
