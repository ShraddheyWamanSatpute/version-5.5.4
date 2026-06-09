type RouteKey =
  | "dashboard"
  | "hr"
  | "bookings"
  | "stock"
  | "finance"
  | "pos"
  | "messenger"
  | "analytics"
  | "company"
  | "settings"
  | "supply"

const preloaders: Record<RouteKey, () => Promise<unknown>> = {
  dashboard: () => import("../pages/Dashboard"),
  hr: () => import("../pages/HR"),
  bookings: () => import("../pages/Bookings"),
  stock: () => Promise.all([import("../pages/StockDashboard"), import("../pages/StockDashboardFull")]),
  finance: () => import("../pages/Finance"),
  pos: () => import("../pages/POS"),
  messenger: () => import("../pages/Messenger"),
  analytics: () => import("../pages/Analytics"),
  company: () => import("../pages/Company"),
  settings: () => import("../pages/Settings"),
  supply: () => import("../pages/Supply"),
}

// Module-scope context providers. Preloading these in parallel with the page
// chunk means the React.lazy() suspense boundary in MainLayout resolves
// instantly when the user clicks a sidebar entry.
const providerPreloaders: Partial<Record<RouteKey, () => Promise<unknown>>> = {
  dashboard: () => import("../../backend/context/DashboardContext"),
  hr: () => import("../../backend/context/HRContext"),
  bookings: () => import("../../backend/context/BookingsContext"),
  stock: () => import("../../backend/context/StockContext"),
  finance: () => import("../../backend/context/FinanceContext"),
  pos: () => import("../../backend/context/POSContext"),
  messenger: () => import("../../backend/context/MessengerContext"),
  analytics: () => import("../../backend/context/AnalyticsContext"),
  supply: () => import("../../backend/context/SupplyContext"),
}

const preloadStockSectionForPath = (pathname: string) => {
  const p = String(pathname || "")
  if (p.startsWith("/Stock/Items")) return import("../pages/stock/StockItemsPage")
  if (p.startsWith("/Stock/PurchaseOrders")) return import("../pages/stock/StockPurchaseOrdersPage")
  if (p.startsWith("/Stock/StockCounts")) return import("../pages/stock/StockCountsPage")
  if (p.startsWith("/Stock/Transfers")) return import("../pages/stock/StockTransfersPage")
  if (p.startsWith("/Stock/ParLevels")) return import("../pages/stock/StockParLevelsPage")
  if (p.startsWith("/Stock/Management")) return import("../pages/stock/StockManagementPage")
  if (p.startsWith("/Stock/Reports")) return import("../pages/stock/StockReportsPage")
  if (p.startsWith("/Stock/Order")) return import("../pages/stock/StockOrderPage")
  if (p.startsWith("/Stock/Settings")) return import("../pages/stock/StockSettingsPage")
  return Promise.resolve(undefined)
}

const preloaded = new Set<RouteKey>()
const preloading = new Set<RouteKey>()

function shouldConserveNetwork(): boolean {
  if (typeof navigator === "undefined") return false
  const connection = (navigator as any).connection
  if (!connection) return false
  if (connection.saveData) return true
  const effectiveType = String(connection.effectiveType || "")
  return effectiveType === "slow-2g" || effectiveType === "2g"
}

export function preloadRouteChunk(key: RouteKey): void {
  if (preloaded.has(key)) return
  if (preloading.has(key)) return
  preloading.add(key)
  // Fire and forget. If it fails, we can try again on demand.
  // Warm the route's context provider alongside the page chunk so the React
  // lazy() boundaries inside `LazyProviders` resolve without an extra network
  // round trip when the user actually navigates.
  const providerLoader = providerPreloaders[key]
  if (providerLoader) {
    void providerLoader().catch(() => {})
  }
  preloaders[key]()
    .then(() => {
      preloaded.add(key)
    })
    .catch(() => {})
    .finally(() => {
      preloading.delete(key)
    })
}

export function preloadForPathname(pathname: string): void {
  const p = String(pathname || "")
  if (p.startsWith("/Dashboard")) return preloadRouteChunk("dashboard")
  if (p.startsWith("/HR")) return preloadRouteChunk("hr")
  if (p.startsWith("/Bookings")) return preloadRouteChunk("bookings")
  if (p === "/Stock" || p.startsWith("/Stock/Dashboard")) return preloadRouteChunk("stock")
  if (p.startsWith("/Stock/")) {
    void preloadStockSectionForPath(p).catch(() => {})
    return
  }
  if (p.startsWith("/Finance")) return preloadRouteChunk("finance")
  if (p.startsWith("/POS")) return preloadRouteChunk("pos")
  if (p.startsWith("/Messenger")) return preloadRouteChunk("messenger")
  if (p.startsWith("/Analytics")) return preloadRouteChunk("analytics")
  if (p.startsWith("/Company")) return preloadRouteChunk("company")
  if (p.startsWith("/Settings")) return preloadRouteChunk("settings")
  if (p.startsWith("/Supply")) return preloadRouteChunk("supply")
}

function idle(cb: () => void, timeoutMs: number): { cancel: () => void } {
  if (typeof window === "undefined") return { cancel: () => {} }

  // Prefer requestIdleCallback when available
  const w = window as any
  if (typeof w.requestIdleCallback === "function") {
    const id = w.requestIdleCallback(cb, { timeout: timeoutMs })
    return { cancel: () => w.cancelIdleCallback?.(id) }
  }

  const t = window.setTimeout(cb, Math.min(timeoutMs, 500))
  return { cancel: () => window.clearTimeout(t) }
}

/**
 * Preload likely next route chunks in the background so swapping sections is instant.
 * This does not block UI; it runs on idle / delayed timers.
 */
export function startBackgroundRoutePreloading(currentPathname?: string): () => void {
  // Only warm the route the user is actually on. Broad speculative preloading
  // made cold starts slower overall by competing with the current navigation.
  if (currentPathname && !shouldConserveNetwork()) {
    const cancel = idle(() => preloadForPathname(currentPathname), 1200)
    return () => cancel.cancel()
  }

  return () => {}
}

export function startDemoRoutePreloading(currentPathname?: string): () => void {
  if (shouldConserveNetwork()) return () => {}

  // Demo sessions know up-front which sections the presenter will walk
  // through. Warm everything in parallel the moment we know we're in demo
  // mode — there's no point waiting on `requestIdleCallback` because (a) the
  // demo dataset short-circuits before any network hop (it's pure JS data),
  // and (b) HTTP/2 multiplexes the chunk requests, so staggering by 150ms
  // each just delays the last route by 1+ second for no gain.

  // 1. Warm the seeded demo dataset (~140KB minified, includes Stock / HR /
  //    Bookings / POS / Finance / Messenger rows). The import is cached, so
  //    calling repeatedly is cheap. Kick it off immediately — every section
  //    needs it for its first `authedDataFetch`.
  void import("../../backend/providers/supabase/http")
    .then((m) => m.preloadAdminDemoData?.())
    .catch(() => {})

  // 2. Warm every section's page chunk + its context provider in parallel.
  //    `preloadRouteChunk` is idempotent and dedupes across calls.
  const allRoutes: RouteKey[] = [
    "dashboard",
    "hr",
    "bookings",
    "stock",
    "finance",
    "pos",
    "messenger",
    "company",
    "supply",
  ]

  const p = String(currentPathname || "")
  // The current path goes first so the user-visible Suspense boundary resolves
  // with the highest priority; the rest tag along on the same idle slot.
  const currentKey = allRoutes.find((key) => p.toLowerCase().startsWith(`/${key}`))
  const orderedRoutes = currentKey
    ? [currentKey, ...allRoutes.filter((key) => key !== currentKey)]
    : allRoutes

  // Fire everything in a single idle callback so we don't block the first
  // paint, but don't stagger — the browser is fine handling parallel chunk
  // requests and the user might click any sidebar entry at any moment.
  const cancel = idle(() => {
    orderedRoutes.forEach((key) => preloadRouteChunk(key))
  }, 100)

  return () => cancel.cancel()
}
