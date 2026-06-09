export type RoleKey = "front_of_house" | "back_of_house" | "manager"
export type DayPartKey = "lunch" | "dinner"

export type SolverSettings = {
  periodBudget: number
  lunchServiceRatio: number
  dinnerServiceRatio: number
  minRestHours: number
  maxConsecutiveDaysDefault: number
  roleModels: Record<RoleKey, { base: number; coversPerExtraHead: number; label: string }>
  weights: {
    preferenceMiss: number
    weekendFairness: number
    closeFairness: number
    overtime: number
    hoursCapPressure: number
  }
}

export const DAYPARTS: Array<{ key: DayPartKey; startTime: string; endTime: string; durationHours: number }> = [
  {
    key: "lunch",
    startTime: "10:30",
    endTime: "16:00",
    durationHours: 5.5,
  },
  {
    key: "dinner",
    startTime: "16:30",
    endTime: "23:00",
    durationHours: 6.5,
  },
]

export const ROLE_MODELS: Record<RoleKey, { base: number; coversPerExtraHead: number; label: string }> = {
  front_of_house: { base: 1, coversPerExtraHead: 30, label: "Front of House" },
  back_of_house: { base: 1, coversPerExtraHead: 35, label: "Back of House" },
  manager: { base: 1, coversPerExtraHead: 120, label: "Manager" },
}

export const DEFAULT_SETTINGS: SolverSettings = {
  periodBudget: 5000,
  lunchServiceRatio: 0.42,
  dinnerServiceRatio: 0.58,
  minRestHours: 11,
  maxConsecutiveDaysDefault: 5,
  roleModels: ROLE_MODELS,
  weights: {
    preferenceMiss: 8,
    weekendFairness: 4,
    closeFairness: 3,
    overtime: 5,
    hoursCapPressure: 1,
  },
}
