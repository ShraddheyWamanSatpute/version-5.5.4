import { createClient } from "@supabase/supabase-js"

import { APP_KEYS } from "../../config/keys"
import { requestLooksLikeAdminDemo } from "./adminDemoCompanyMeta"
import { auth } from "../../services/Firebase"
import { onAuthStateChanged } from "firebase/auth"

// The seeded admin demo dataset is ~140KB minified. We only need it when the
// active company actually IS the admin demo tenant, so we load it on demand and
// cache the import promise. For production users this code path is never hit
// and the demo bundle is never downloaded.
type DemoModule = typeof import("./adminDemoCompany")
let demoModulePromise: Promise<DemoModule> | null = null
const loadAdminDemoModule = (): Promise<DemoModule> => {
  if (!demoModulePromise) {
    demoModulePromise = import("./adminDemoCompany")
  }
  return demoModulePromise
}

/**
 * Eagerly warm the admin demo data chunk AND its in-memory aggregate cache.
 * Called from the demo-route preloader once we know the active company is
 * `admin-demo-company`, so the first cross-section navigation pays neither a
 * chunk download nor the ~50ms cost of seeding all four venues.
 */
export const preloadAdminDemoData = (): void => {
  void loadAdminDemoModule()
    .then((mod) => {
      // Force the module-scope `getAllRows()` cache to populate now so that
      // the first `authedDataFetch` from any context provider sees a cache
      // hit. Calling `warmAdminDemoCache` is a no-op if it has already run.
      try {
        ;(mod as any).warmAdminDemoCache?.()
      } catch {
        // ignore — best-effort warmup
      }
    })
    .catch(() => {
      demoModulePromise = null
    })
}

// Stock, POS, Finance, and most module CRUD from the SPA run through `authedDataFetch` →
// Supabase Edge `ops-router` (Postgres). Legacy path strings like `.../data/stock` are only
// scope keys (company/site/subsite), not Firebase RTDB paths. Firebase Cloud Functions still
// expose `/data/stock` and `/data/pos` for older callers; this file does not use them.
//
// Use a unique storageKey so this instance does not clash with other Supabase clients
// created elsewhere (e.g. services/Supabase.ts, callableProxy.ts).
function errorFieldToString(value: unknown): string | null {
  if (typeof value === "string" && value.trim() && value !== "[object Object]") return value.trim()
  if (value && typeof value === "object") {
    try {
      const serialized = JSON.stringify(value)
      return serialized && serialized !== "{}" ? serialized : null
    } catch {
      return null
    }
  }
  return null
}

const OPS_SUPABASE_CLIENT_KEY = "__1stop_ops_supabase_client__"

const getOpsSupabaseClient = () => {
  const g = globalThis as typeof globalThis & { [OPS_SUPABASE_CLIENT_KEY]?: ReturnType<typeof createClient> }
  if (!g[OPS_SUPABASE_CLIENT_KEY]) {
    g[OPS_SUPABASE_CLIENT_KEY] = createClient(APP_KEYS.supabase.url, APP_KEYS.supabase.anonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        storageKey: "sb-ops-auth-token",
      },
    })
  }
  return g[OPS_SUPABASE_CLIENT_KEY]
}

const supabase = getOpsSupabaseClient()

/**
 * Map legacy opsRouter <module>/<resource> paths to Supabase tables.
 * Values of `null` mean the resource is known but not backed by a table yet —
 * we'll return empty rows instead of logging a warning.
 */
// IMPORTANT: Table names must match the ACTUAL Supabase schema, not the
// naming used in migration files. Schema was inspected via:
//   supabase db query --linked "SELECT table_name FROM information_schema.tables WHERE table_schema='public'"
const TABLE_MAP: Record<string, Record<string, string | null>> = {
  company: {
    companies: "companies",
    configs: "company_configs",
    permissions: "company_permissions",
    setups: "company_setups",
    memberships: "company_user_memberships",
    dataConfiguration: "company_data_configuration",
    siteDataConfiguration: "company_site_data_configuration",
    sectionSettings: "company_section_settings",
    reports: "company_reports",
    siteInvites: "site_invites",
    employeeJoinCodes: "employee_join_codes",
    checklistCompletions: "checklist_completions",
    sites: "company_sites",
    subsites: "company_subsites",
    companySites: null,
  },
  hr: {
    employees: "employees",
    schedules: "schedules",
    attendances: "attendances",
    timeOffs: "time_off_requests",
    time_offs: "time_off_requests",
    timeOffRequests: "time_off_requests",
    payrolls: "payroll_runs",
    departments: "departments",
    roles: "roles",
    contracts: "hr_contracts",
    serviceChargeRules: "hr_service_charge_rules",
    serviceChargeAllocations: "hr_service_charge_allocations",
    serviceChargeEmployeeAllocations: "hr_service_charge_employee_allocations",
    trainings: null,
    benefits: null,
    performanceReviews: null,
    expenses: null,
    warnings: null,
    recruitment: null,
    onboarding: null,
    checklists: null,
  },
  supply: {
    clients: "supply_clients",
    orders: "supply_orders",
    deliveries: "supply_deliveries",
    clientInvites: "supply_client_invites",
    globalInvites: "supply_client_invites",
    supplierConnection: "supply_supplier_connections",
    supplierConnections: "supply_supplier_connections",
    settings: "supply_settings",
  },
  finance: {
    accounts: "finance_accounts",
    transactions: "finance_transactions",
    bills: "finance_bills",
    invoices: "finance_invoices",
    contacts: "finance_contacts",
    budgets: "finance_budgets",
    payments: "finance_payments",
    bankAccounts: null,
    exchangeRates: null,
    journals: null,
    expenses: null,
    purchases: null,
    sales: null,
    banking: null,
    forecasts: null,
    periodLocks: null,
    dimensions: null,
    openingBalances: null,
  },
  stock: {
    products: "stock_products",
    items: "stock_items",
    // Legacy stock analytics still request stock/sales even though migrated sales
    // data now lives in the shared POS sales table.
    sales: "pos_sales",
    counts: "stock_counts",
    stockCounts: "stock_counts",
    locations: "stock_locations",
    transfers: "stock_transfers",
    stockTransfers: "stock_transfers",
    suppliers: "stock_suppliers",
    purchases: "stock_purchases",
    purchaseOrders: "purchase_orders",
    parLevels: "par_level_profiles",
    parLevelProfiles: "par_level_profiles",
    categories: "product_categories",
    subcategories: "product_categories",
    salesDivisions: "product_categories",
    courses: "stock_courses",
    measures: "stock_measures",
    settings: null,
    favoriteProducts: "stock_favorite_products",
    targets: null,
    integrations: null,
  },
  bookings: {
    bookings: "bookings",
    tables: "booking_tables",
    statuses: "booking_statuses",
    types: null,
    bookingTypes: null,
    settings: null,
    stats: null,
    preorderProfiles: null,
    tags: null,
    waitlist: null,
    customers: null,
    floorPlans: null,
  },
  pos: {
    bills: "pos_bills",
    billItems: "pos_bill_items",
    sales: "pos_sales",
    paymentTypes: "pos_payment_types",
    devices: "pos_devices",
    tables: "pos_tables",
    floorPlans: null,
    discounts: null,
    promotions: null,
    tillScreens: null,
    corrections: null,
  },
  notifications: {
    notifications: "notifications",
    reads: "notification_reads",
    settings: "notification_settings",
    unreadCount: null,
  },
  messenger: {
    conversations: "conversations",
    chats: null,
    messages: "messages",
    members: "conversation_members",
    contacts: null,
    categories: null,
    reactions: null,
    drafts: null,
  },
  settings: {
    profiles: "user_profiles",
    personal: "personal_settings",
    preferences: "preferences",
    business: "business_settings",
    permissions: null,
    generic: "settings_kv",
    integrations: null,
  },
  location: {
    locations: "locations",
    products: "location_products",
  },
  analytics: {
    analytics: "analytics",
  },
  content: {
    content: "content",
  },
  admin: {
    profiles: "admin_profiles",
    users: null,
    audits: null,
    tenants: null,
  },
}

type MappingResult =
  | { kind: "table"; table: string }
  | { kind: "stub" }
  | { kind: "unknown" }

const resolveTable = (moduleName: string, resource: string): MappingResult => {
  const mod = TABLE_MAP[moduleName]
  if (!mod) return { kind: "unknown" }
  if (!(resource in mod)) return { kind: "unknown" }
  const table = mod[resource]
  return table ? { kind: "table", table } : { kind: "stub" }
}

// Tables that actually have a `base_path` column in the Supabase schema.
// All other tables must be filtered by company_id/site_id (parsed from basePath).
const TABLES_WITH_BASE_PATH = new Set([
  "finance_accounts",
  "finance_bills",
  "finance_budgets",
  "finance_contacts",
  "finance_invoices",
  "finance_payments",
  "finance_transactions",
  "payroll_runs",
])

// Tables that have a `supply_path` column.
const TABLES_WITH_SUPPLY_PATH = new Set([
  "supply_clients",
  "supply_orders",
  "supply_deliveries",
  "supply_client_invites",
])

// Parse a legacy path like:
//   companies/{cid}/sites/{sid}/subsites/{ssid}/data/{module}
//   companies/{cid}/sites/{sid}/data/{module}
//   companies/{cid}/data/{module}
// into { companyId, siteId?, subsiteId? }.
const parseLegacyPath = (
  p: string,
): { companyId?: string; siteId?: string | null; subsiteId?: string | null } => {
  if (!p) return {}
  const parts = p.split("/").filter(Boolean)
  const out: { companyId?: string; siteId?: string | null; subsiteId?: string | null } = {}
  for (let i = 0; i < parts.length - 1; i++) {
    const seg = parts[i]
    const next = parts[i + 1]
    if (seg === "companies") out.companyId = next
    else if (seg === "sites") out.siteId = next
    else if (seg === "subsites") out.subsiteId = next
  }
  return out
}

// Pick the first defined value from several possible body keys
const pickScope = (
  body: any,
  tableName?: string,
): { basePath?: string; scope: Record<string, any> } => {
  if (!body || typeof body !== "object") return { scope: {} }
  const basePath =
    body.basePath || body.supplyPath || body.path || body.companyPath || undefined
  const scope: Record<string, any> = {}
  // Only include base_path / supply_path if the target table actually has that column
  if (basePath && tableName && TABLES_WITH_BASE_PATH.has(tableName)) {
    scope.base_path = basePath
  }
  if (basePath && tableName && TABLES_WITH_SUPPLY_PATH.has(tableName)) {
    scope.supply_path = basePath
  }
  // Derive company_id / site_id from the path if the body didn't provide them
  const parsed = basePath ? parseLegacyPath(basePath) : {}
  const companyId = body.companyId || parsed.companyId
  const siteId = body.siteId !== undefined ? body.siteId : parsed.siteId
  if (companyId) scope.company_id = companyId
  if (siteId) scope.site_id = siteId
  if (parsed.subsiteId) scope.subsite_id = parsed.subsiteId
  return { basePath, scope }
}

export const authedDataFetch = async (path: string, init?: RequestInit) => {
  // Parse path like: /module/resource[/id]?basePath=...
  const [pathPart, queryPart] = path.startsWith("/")
    ? path.slice(1).split("?")
    : path.split("?")
  const segments = pathPart.split("/").filter(Boolean)
  const params = new URLSearchParams(queryPart || "")
  const method = (init?.method || "GET").toUpperCase()
  const body = init?.body ? JSON.parse(init.body as string) : undefined

  if (segments.length < 2) {
    console.warn(`[supabase/http] Unhandled path: ${path}`)
    return { rows: [], row: null }
  }

  let [moduleName, resource, id, ...extraSegments] = segments

  if (moduleName === "pos" && resource === "entities" && id) {
    resource = decodeURIComponent(id)
    id = extraSegments[0]
    extraSegments = extraSegments.slice(1)
  }

  // Cheap guard: only load the heavy demo bundle when the request actually
  // targets the admin demo tenant. Avoids shipping the seeded data set to
  // production users on every page load.
  if (requestLooksLikeAdminDemo(path, body, params, segments)) {
    const { getAdminDemoRouteResponse } = await loadAdminDemoModule()
    const demoResponse = getAdminDemoRouteResponse({
      method,
      moduleName,
      resource,
      id,
      extraSegments,
      params,
      body,
    })
    if (demoResponse) return demoResponse
  }

  const resolved = resolveTable(moduleName, resource)

  // Stubbed (known but not yet backed by a table) → return empty success
  if (resolved.kind === "stub") {
    if (method === "GET") return id ? { row: null } : { rows: [] }
    return { success: true }
  }

  // Unknown resource → warn once and return empty success
  if (resolved.kind === "unknown") {
    console.warn(`[supabase/http] No table mapping for ${moduleName}/${resource}`)
    if (method === "GET") return id ? { row: null } : { rows: [] }
    return { success: true }
  }

  const tableName = resolved.table

  try {
    // Use Edge Function (service role) so RLS-protected tables work with Firebase Auth.
    const token =
      (await auth.currentUser?.getIdToken().catch(() => null)) ||
      (await new Promise<string | null>((resolve) => {
        // When navigating/refreshing within the SPA, Firebase Auth can take a moment
        // to restore the user. Wait for auth state once, then continue.
        const timeout = window.setTimeout(() => resolve(null), 8000)
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
          window.clearTimeout(timeout)
          unsubscribe()
          if (!user) return resolve(null)
          try {
            const t = await user.getIdToken()
            resolve(t || null)
          } catch {
            resolve(null)
          }
        })
      }))
    if (!token) {
      if (method === "GET") return id ? { row: null } : { rows: [] }
      throw new Error("Not signed in")
    }

    const edgeBase = String(APP_KEYS.supabase.url || "").trim().replace(/\/+$/, "")
    if (!edgeBase) throw new Error("Missing Supabase URL")

    const edgeUrl = new URL(`${edgeBase}/functions/v1/ops-router/data/${segments.map(encodeURIComponent).join("/")}`)
    // Preserve original query parameters (basePath/path/companyId/siteId/etc).
    for (const [k, v] of params.entries()) edgeUrl.searchParams.set(k, v)

    const res = await fetch(edgeUrl.toString(), {
      method,
      headers: {
        "Content-Type": "application/json",
        apikey: String(APP_KEYS.supabase.anonKey || ""),
        // Supabase edge gateway requires a Supabase token in Authorization.
        Authorization: `Bearer ${String(APP_KEYS.supabase.anonKey || "")}`,
        "x-firebase-authorization": `Bearer ${token}`,
      },
      body: init?.body,
    })
    const text = await res.text()
    let payload: Record<string, unknown> | null = null
    try {
      payload = text ? (JSON.parse(text) as Record<string, unknown>) : null
    } catch {
      if (method === "GET") return id ? { row: null } : { rows: [] }
      throw new Error(text?.slice(0, 500) || `Request failed (${res.status})`)
    }
    if (!res.ok || payload?.ok === false) {
      const rawErr = payload?.error ?? payload?.message
      let msg = `Request failed (${res.status})`
      if (typeof rawErr === "string" && rawErr.trim()) {
        if (rawErr.trim() !== "[object Object]") {
          msg = rawErr.trim()
        } else {
          try {
            const fallback = JSON.stringify(payload)
            if (fallback && fallback !== "{}") msg = fallback
          } catch {
            // keep default
          }
        }
      } else if (rawErr && typeof rawErr === "object") {
        const o = rawErr as Record<string, unknown>
        const parts: string[] = []
        const message = errorFieldToString(o.message)
        if (message) parts.push(message)
        const details = errorFieldToString(o.details)
        if (details) parts.push(details)
        const hint = errorFieldToString(o.hint)
        if (hint) parts.push(hint)
        if (parts.length > 0) msg = parts.join(" ")
        else {
          try {
            msg = JSON.stringify(rawErr)
          } catch {
            msg = `Request failed (${res.status})`
          }
        }
      }
      if (method === "GET") return id ? { row: null } : { rows: [] }
      throw new Error(msg)
    }

    if (method === "GET") {
      if (id) return { row: payload?.row ?? null }
      return { rows: payload?.rows ?? [] }
    }
    if (method === "DELETE") return { success: true }
    return { row: payload?.row ?? null, id: payload?.id }
  } catch (error: unknown) {
    let msg =
      error instanceof Error
        ? error.message
        : error && typeof error === "object" && "message" in error
          ? errorFieldToString((error as { message: unknown }).message) ||
            errorFieldToString(error) ||
            "Request failed"
          : String(error)
    if (msg === "[object Object]") {
      msg = errorFieldToString(error) || "Request failed"
    }
    console.error(`[supabase/http] ${method} ${path} failed:`, msg)
    // Don't crash the app — return empty result and let callers handle gracefully
    if (method === "GET") return id ? { row: null } : { rows: [] }
    throw error instanceof Error ? error : new Error(msg)
  }
}

/**
 * Variant of {@link authedDataFetch} that exposes the actual HTTP status from
 * the Supabase edge function instead of silently swallowing non-OK GET
 * responses into `{ rows: [] }`.
 *
 * Use this when the caller needs to distinguish "forbidden" (e.g. the edge
 * route's `assertPlatformAdmin` rejected the user) from "empty result". The
 * standard `authedDataFetch` collapses both cases to `{ rows: [] }`, which
 * makes it impossible to reliably probe whether the current user has platform
 * admin access.
 */
export const authedEdgeFetch = async (
  path: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; payload: any; error?: string }> => {
  const [pathPart, queryPart] = path.startsWith("/") ? path.slice(1).split("?") : path.split("?")
  const segments = pathPart.split("/").filter(Boolean)
  const params = new URLSearchParams(queryPart || "")
  const method = (init?.method || "GET").toUpperCase()

  if (segments.length < 2) {
    return { ok: false, status: 0, payload: null, error: `Unhandled path: ${path}` }
  }

  try {
    const token =
      (await auth.currentUser?.getIdToken().catch(() => null)) ||
      (await new Promise<string | null>((resolve) => {
        const timeout = window.setTimeout(() => resolve(null), 8000)
        const unsubscribe = onAuthStateChanged(auth, async (user) => {
          window.clearTimeout(timeout)
          unsubscribe()
          if (!user) return resolve(null)
          try {
            const t = await user.getIdToken()
            resolve(t || null)
          } catch {
            resolve(null)
          }
        })
      }))
    if (!token) {
      return { ok: false, status: 401, payload: null, error: "Not signed in" }
    }

    const edgeBase = String(APP_KEYS.supabase.url || "").trim().replace(/\/+$/, "")
    if (!edgeBase) {
      return { ok: false, status: 0, payload: null, error: "Missing Supabase URL" }
    }

    const edgeUrl = new URL(`${edgeBase}/functions/v1/ops-router/data/${segments.map(encodeURIComponent).join("/")}`)
    for (const [k, v] of params.entries()) edgeUrl.searchParams.set(k, v)

    const res = await fetch(edgeUrl.toString(), {
      method,
      headers: {
        "Content-Type": "application/json",
        apikey: String(APP_KEYS.supabase.anonKey || ""),
        Authorization: `Bearer ${String(APP_KEYS.supabase.anonKey || "")}`,
        "x-firebase-authorization": `Bearer ${token}`,
      },
      body: init?.body,
    })
    const text = await res.text()
    let payload: any = null
    try {
      payload = text ? JSON.parse(text) : null
    } catch {
      return {
        ok: false,
        status: res.status,
        payload: null,
        error: text?.slice(0, 500) || `Request failed (${res.status})`,
      }
    }
    const ok = res.ok && payload?.ok !== false
    return {
      ok,
      status: res.status,
      payload,
      error: ok ? undefined : (typeof payload?.error === "string" ? payload.error : `Request failed (${res.status})`),
    }
  } catch (error: unknown) {
    const msg =
      error instanceof Error
        ? error.message
        : typeof error === "string"
          ? error
          : "Request failed"
    return { ok: false, status: 0, payload: null, error: msg }
  }
}

// Supabase returns 404 or PGRST205 when a table isn't in the schema cache.
// Treat these as "empty result" rather than a hard error during the migration window.
const isMissingTableError = (error: any): boolean => {
  if (!error) return false
  const msg = String(error.message || "").toLowerCase()
  const code = String(error.code || "")
  return (
    msg.includes("could not find the table") ||
    msg.includes("not find the table") ||
    msg.includes("relation") && msg.includes("does not exist") ||
    code === "PGRST205" ||
    code === "42P01"
  )
}

export const createPollingSubscription = <T>(
  fetcher: () => Promise<T>,
  onData: (rows: T) => void,
  onError?: (message: string) => void,
  intervalMs = 15000,
): (() => void) => {
  let active = true

  const run = async () => {
    try {
      const rows = await fetcher()
      if (active) onData(rows)
    } catch (error: any) {
      const message = error?.message || "Failed to load data"
      if (active) onError?.(message)
    }
  }

  void run()
  const intervalId = window.setInterval(() => {
    void run()
  }, intervalMs)

  return () => {
    active = false
    window.clearInterval(intervalId)
  }
}
