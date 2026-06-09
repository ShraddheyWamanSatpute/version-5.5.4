/**
 * Lightweight metadata + guard helpers for the admin demo tenant.
 *
 * The full demo data set lives in `./adminDemoCompany.ts`, which is ~280KB of
 * seeded venues, employees, bookings, stock, finance and POS rows. That file is
 * only useful inside the admin "Demo" tenant, yet historically it was statically
 * imported on hot paths (e.g. `http.ts`) so EVERY page load shipped the demo
 * payload to the browser, even for production users who never touch it.
 *
 * Keep this file free of heavy imports — anything beyond constants/string
 * comparisons would re-pull the demo bundle into the main chunk and defeat the
 * lazy-load optimisation.
 */

export const ADMIN_DEMO_COMPANY_ID = "admin-demo-company"
export const ADMIN_DEMO_COMPANY_NAME = "1Stop Admin Demo Group"

// localStorage key holding the editable demo tenant's same-day overlay (the
// create/edit/delete changes layered on top of the seed). Kept here in the
// lightweight meta module so the UI can clear it for a manual reset WITHOUT
// pulling in the heavy ~320KB demo dataset.
export const ADMIN_DEMO_OVERLAY_STORAGE_KEY = "admin-demo-overlay-v1"
// Window event dispatched after a programmatic reset so listeners can refresh.
export const ADMIN_DEMO_RESET_EVENT = "admin-demo-data-reset"

export const isAdminDemoCompanyId = (companyId?: string | null): boolean =>
  String(companyId || "").trim() === ADMIN_DEMO_COMPANY_ID

export const isAdminDemoBasePath = (path?: string | null): boolean => {
  // basePaths flow through the app in two shapes:
  //   - "companies/admin-demo-company/sites/.." (no leading slash, used by
  //     CompanyContext.getBasePath and the analytics layer)
  //   - "/companies/admin-demo-company/.." (with leading slash, used by HTTP
  //     paths and a few legacy callers)
  // Both must match — historically only the leading-slash form did, which
  // meant the rota generator's demo short-circuit was bypassed and the Edge
  // function ran instead, returning "0/1 Front of House available" because
  // it sees no demo employees in Postgres.
  const text = String(path || "")
  if (!text) return false
  return (
    text.startsWith(`companies/${ADMIN_DEMO_COMPANY_ID}`) ||
    text.includes(`/companies/${ADMIN_DEMO_COMPANY_ID}`)
  )
}

export const getAdminDemoViewerOption = () => ({
  id: ADMIN_DEMO_COMPANY_ID,
  name: `${ADMIN_DEMO_COMPANY_NAME} (Admin Demo)`,
})

/**
 * Cheap heuristic for `http.ts` to decide whether to even bother dynamically
 * importing the full demo module. Mirrors the inputs of `getAdminDemoScope`
 * without pulling the seeded dataset into the main bundle.
 */
export const requestLooksLikeAdminDemo = (
  path: string,
  body: any,
  params: URLSearchParams,
  segments: string[],
): boolean => {
  const basePath = params.get("basePath") || params.get("path") || body?.basePath || body?.path
  if (isAdminDemoBasePath(basePath)) return true
  const supplyPath = params.get("supplyPath") || body?.supplyPath
  if (isAdminDemoBasePath(supplyPath)) return true
  const companyId =
    body?.companyId ||
    params.get("companyId") ||
    (basePath ? parseCompanyFromPath(basePath) : null) ||
    (supplyPath ? parseCompanyFromPath(supplyPath) : null)
  if (isAdminDemoCompanyId(companyId)) return true
  // Direct company GET: /company/companies/<id>
  if (segments[0] === "company" && segments[1] === "companies" && isAdminDemoCompanyId(segments[2])) {
    return true
  }
  // Fallback: any explicit reference to the demo id in the path string
  return path.includes(ADMIN_DEMO_COMPANY_ID)
}

const parseCompanyFromPath = (path: string): string | null => {
  const parts = String(path || "").split("/").filter(Boolean)
  for (let i = 0; i < parts.length - 1; i++) {
    if (parts[i] === "companies") return parts[i + 1] || null
  }
  return null
}
