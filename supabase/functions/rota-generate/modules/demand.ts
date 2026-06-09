import { DayForecast } from "./forecast.ts"
import { SolverSettings, ROLE_MODELS, DayPartKey, RoleKey } from "./config.ts"

export type DayPartDemand = {
  forecast: DayForecast
  dayPart: DayPartKey
  role: RoleKey
  covers: number
  minStaff: number
  idealStaff: number
}

function requiredHeads(covers: number, role: RoleKey, settings: SolverSettings) {
  const model = settings.roleModels[role]
  const extra = Math.max(0, Math.ceil((covers - 40) / model.coversPerExtraHead))
  const ideal = model.base + extra
  const min = Math.max(1, ideal - (role === "manager" ? 0 : 1))
  return { min, ideal }
}

export function buildDemandPlan(
  forecasts: DayForecast[],
  settings: SolverSettings,
): DayPartDemand[] {
  return forecasts.flatMap((forecast) => {
    const lunchCovers = Math.max(
      0,
      Math.round(forecast.totalForecastCovers * settings.lunchServiceRatio),
    )
    const dinnerCovers = Math.max(0, forecast.totalForecastCovers - lunchCovers)
    const parts: Array<{ key: DayPartKey; covers: number }> = [
      { key: "lunch", covers: lunchCovers },
      { key: "dinner", covers: dinnerCovers },
    ]

    return parts.flatMap((part) =>
      (Object.keys(settings.roleModels) as RoleKey[]).map((role) => {
        const { min, ideal } = requiredHeads(part.covers, role, settings)
        return {
          forecast,
          dayPart: part.key,
          role,
          covers: part.covers,
          minStaff: min,
          idealStaff: ideal,
        }
      }),
    )
  })
}
