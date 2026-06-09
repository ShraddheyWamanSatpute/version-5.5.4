import { getESSPath } from "./mobileRouteUtils"

/** Map main-app notification deep links to mobile routes where possible. */
export function resolveMobileNotificationTarget(path: string | null | undefined): string | null {
  if (!path) return null
  const normalized = String(path).trim().replace(/^\/+/, "")
  if (!normalized) return null

  const segments = normalized.split("/").filter(Boolean)
  const root = (segments[0] || "").toLowerCase()

  if (root === "messenger") return getESSPath("Messenger")
  if (root === "notifications") return getESSPath("Notifications")
  if (root === "mobile" || root === "ess") {
    const inner = segments[1]
    if (inner) return getESSPath(inner)
    return getESSPath("Dashboard")
  }

  if (root === "hr") {
    const sub = (segments[1] || "").toLowerCase()
    if (sub.includes("schedule")) return getESSPath("Schedule")
    if (sub.includes("performance")) return getESSPath("Performance")
    if (sub.includes("timeoff") || sub.includes("time-off")) return getESSPath("TimeOff")
    return getESSPath("Dashboard")
  }

  if (root === "company" || root === "checklist") {
    if (segments.some((s) => s.toLowerCase().includes("checklist"))) return getESSPath("MyChecklist")
  }

  return null
}
