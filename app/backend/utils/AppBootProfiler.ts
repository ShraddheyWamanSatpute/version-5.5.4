type BootDetails = Record<string, unknown> | undefined

interface BootEvent {
  name: string
  at: number
  relativeAt: number
  details?: BootDetails
}

declare global {
  interface Window {
    __APP_BOOT_EVENTS__?: BootEvent[]
    __APP_BOOT_LOGS__?: boolean
    __APP_BOOT_BASE__?: number
    __APP_BOOT_LAST_EVENT_KEY__?: string
    __APP_BOOT_LAST_EVENT_AT__?: number
    __APP_BOOT_SUMMARY__?: () => BootEvent[]
    __APP_BOOT_RESOURCES__?: () => Array<Record<string, unknown>>
    __APP_BOOT_REPORT__?: () => string
  }
}

const isBrowser = () => typeof window !== "undefined" && typeof performance !== "undefined"

const logsEnabled = () => {
  if (!isBrowser()) return false
  return window.__APP_BOOT_LOGS__ !== false
}

const sanitizeDetails = (details: BootDetails): BootDetails => {
  if (!details) return undefined
  const out: Record<string, unknown> = {}
  Object.entries(details).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      out[key] = { count: value.length }
      return
    }
    if (value && typeof value === "object") {
      out[key] = value
      return
    }
    out[key] = value
  })
  return out
}

export const appBootMark = (name: string, details?: BootDetails) => {
  if (!isBrowser()) return

  const at = performance.now()
  if (name === "bundle:evaluated" || typeof window.__APP_BOOT_BASE__ !== "number") {
    window.__APP_BOOT_BASE__ = at
  }
  const relativeAt = at - (window.__APP_BOOT_BASE__ || at)
  const safeDetails = sanitizeDetails(details)
  const eventKey = `${name}:${JSON.stringify(safeDetails || {})}`
  if (
    window.__APP_BOOT_LAST_EVENT_KEY__ === eventKey &&
    typeof window.__APP_BOOT_LAST_EVENT_AT__ === "number" &&
    at - window.__APP_BOOT_LAST_EVENT_AT__ < 50
  ) {
    return
  }
  window.__APP_BOOT_LAST_EVENT_KEY__ = eventKey
  window.__APP_BOOT_LAST_EVENT_AT__ = at

  const events = (window.__APP_BOOT_EVENTS__ ||= [])
  events.push({ name, at, relativeAt, details: safeDetails })

  if (logsEnabled()) {
    const label = `[AppBoot +${relativeAt.toFixed(1)}ms | nav +${at.toFixed(1)}ms] ${name}`
    if (safeDetails && Object.keys(safeDetails).length > 0) {
      console.info(label, safeDetails)
    } else {
      console.info(label)
    }
  }
}

export const appBootResources = () => {
  if (!isBrowser()) return []
  const resources = performance
    .getEntriesByType("resource")
    .filter((entry) => {
      const name = String(entry.name || "")
      return /\.(js|css)(\?|$)/i.test(name) || name.includes("/assets/") || name.includes("@vite")
    })
    .map((entry) => {
      const resource = entry as PerformanceResourceTiming
      return {
        name: String(resource.name || "").split("/").slice(-1)[0],
        type: resource.initiatorType,
        startMs: Number(resource.startTime.toFixed(1)),
        durationMs: Number(resource.duration.toFixed(1)),
        transferKb: Number(((resource.transferSize || 0) / 1024).toFixed(1)),
        decodedKb: Number(((resource.decodedBodySize || 0) / 1024).toFixed(1)),
      }
    })
    .sort((a, b) => Number(b.durationMs) - Number(a.durationMs))
    .slice(0, 25)

  if (logsEnabled()) {
    console.groupCollapsed(`[AppBoot] slow resources (${resources.length})`)
    console.table(resources)
    console.groupEnd()
  }

  return resources
}

export const appBootNavigation = () => {
  if (!isBrowser()) return null
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined
  if (!nav) return null
  return {
    type: nav.type,
    requestStartMs: Number(nav.requestStart.toFixed(1)),
    responseEndMs: Number(nav.responseEnd.toFixed(1)),
    domInteractiveMs: Number(nav.domInteractive.toFixed(1)),
    domContentLoadedMs: Number(nav.domContentLoadedEventEnd.toFixed(1)),
    loadEventMs: Number(nav.loadEventEnd.toFixed(1)),
    transferKb: Number(((nav.transferSize || 0) / 1024).toFixed(1)),
    decodedKb: Number(((nav.decodedBodySize || 0) / 1024).toFixed(1)),
  }
}

export const appBootStart = (name: string, details?: BootDetails) => {
  const start = isBrowser() ? performance.now() : 0
  appBootMark(`${name}:start`, details)

  return (endDetails?: BootDetails) => {
    if (!isBrowser()) return
    appBootMark(`${name}:end`, {
      ...endDetails,
      durationMs: Number((performance.now() - start).toFixed(1)),
    })
  }
}

export const appBootSummary = () => {
  if (!isBrowser()) return []
  const events = window.__APP_BOOT_EVENTS__ || []
  if (logsEnabled()) {
    console.groupCollapsed(`[AppBoot] summary (${events.length} events)`)
    const navigation = appBootNavigation()
    if (navigation) {
      console.info("Navigation timing:", navigation)
    }
    console.table(
      events.map((event, index) => ({
        index,
        bootMs: Number(event.relativeAt.toFixed(1)),
        navMs: Number(event.at.toFixed(1)),
        deltaMs: index === 0 ? 0 : Number((event.relativeAt - events[index - 1].relativeAt).toFixed(1)),
        name: event.name,
        details: event.details ? JSON.stringify(event.details) : "",
      })),
    )
    console.info("Copy this in the console to share timings:", "window.__APP_BOOT_SUMMARY__()")
    console.info("Copy this for slow script/CSS resources:", "window.__APP_BOOT_RESOURCES__()")
    console.groupEnd()
  }
  return events
}

export const appBootReport = () => {
  if (!isBrowser()) return "{}"
  return JSON.stringify(
    {
      navigation: appBootNavigation(),
      events: window.__APP_BOOT_EVENTS__ || [],
      resources: appBootResources(),
    },
    null,
    2,
  )
}

if (isBrowser()) {
  window.__APP_BOOT_EVENTS__ ||= []
  window.__APP_BOOT_SUMMARY__ = appBootSummary
  window.__APP_BOOT_RESOURCES__ = appBootResources
  window.__APP_BOOT_REPORT__ = appBootReport
}
