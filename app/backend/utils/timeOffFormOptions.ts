/** Shared time off request types — keep Mobile ESS and HR forms in sync. */

export const TIME_OFF_REQUEST_TYPE_OPTIONS = [
  { value: "holiday", label: "Annual Leave" },
  { value: "sick", label: "Sick Leave" },
  { value: "personal", label: "Personal Leave" },
  { value: "maternity", label: "Maternity Leave" },
  { value: "paternity", label: "Paternity Leave" },
  { value: "bereavement", label: "Bereavement Leave" },
  { value: "other", label: "Other" },
] as const

export type TimeOffRequestType = (typeof TIME_OFF_REQUEST_TYPE_OPTIONS)[number]["value"]

export const DEFAULT_TIME_OFF_REQUEST_TYPE: TimeOffRequestType = "holiday"

const LEGACY_TYPE_LABELS: Record<string, string> = {
  vacation: "Annual Leave",
  unpaid_leave: "Unpaid Leave",
  unpaid: "Unpaid Leave",
  jury_duty: "Jury Duty",
}

export function formatTimeOffType(type: string | undefined): string {
  if (!type) return "—"
  const normalized = String(type).toLowerCase()
  const match = TIME_OFF_REQUEST_TYPE_OPTIONS.find((o) => o.value === normalized)
  if (match) return match.label
  if (LEGACY_TYPE_LABELS[normalized]) return LEGACY_TYPE_LABELS[normalized]
  return normalized
    .split(/[-_]/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ")
}

export function isHolidayTimeOffType(type: string | undefined): boolean {
  const t = String(type ?? "").toLowerCase()
  return t === "holiday" || t === "vacation"
}
