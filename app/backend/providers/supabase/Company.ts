import type * as firebaseProvider from "../../providerContracts/Company"
import type { Site, Subsite } from "../../interfaces/Company"
import { authedDataFetch } from "./http"
import { createClient } from "@supabase/supabase-js"
import { APP_KEYS } from "../../config/keys"
import {
  getAdminDemoViewerOption,
  isAdminDemoCompanyId,
} from "./adminDemoCompanyMeta"

// Heavy demo dataset is dynamically imported so the ~140KB seeded payload only
// ships to the browser when a platform admin is actually browsing the demo
// tenant. See `adminDemoCompanyMeta.ts` for the cheap guards used above.
type DemoModule = typeof import("./adminDemoCompany")
let demoModulePromise: Promise<DemoModule> | null = null
const loadDemoModule = (): Promise<DemoModule> => {
  if (!demoModulePromise) demoModulePromise = import("./adminDemoCompany")
  return demoModulePromise
}
import {
  fetchUserProfileFromDb as fetchUserProfileFromSettingsDb,
  updateUserProfileInDb as updateUserProfileInSettingsDb,
} from "./Settings"
// IMPORTANT:
// Do not re-export the legacy RTDB module here.
// The generated data layer (`app/backend/data/Company.ts`) imports this provider and expects
// the exported functions to be the Supabase implementations. Re-exporting the legacy module
// creates a circular reference (data -> provider -> rtdatabase -> data) and can cause
// infinite recursion at runtime.

const sitesCache = new Map<string, { data: Site[]; timestamp: number }>()
const SITES_CACHE_TTL = 5 * 60 * 1000

// Single Supabase client for this module to avoid multiple GoTrue instances.
const supabaseClient = createClient(APP_KEYS.supabase.url, APP_KEYS.supabase.anonKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    storageKey: "sb-company-noauth",
  },
})

const sb = () => supabaseClient

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue
    search.set(key, String(value))
  }
  const suffix = search.toString()
  return suffix ? `?${suffix}` : ""
}

/** Mirrors admin demo default enabled modules when no `company_configs` rows exist yet. */
const DEFAULT_COMPANY_MODULE_CONFIG = [
  "dashboard",
  "company",
  "bookings",
  "hr",
  "stock",
  "finance",
  "pos",
  "messenger",
  "supply",
]

const flattenCompanyDbRow = (row: any): any | null => {
  if (!row || typeof row !== "object") return null
  const payload = row.payload && typeof row.payload === "object" ? row.payload : {}
  const companyID = String((payload as any).companyID || (payload as any).companyId || row.id || "")
  return { ...payload, companyID }
}

const resolveCompanyNameFromRow = (row: any): string => {
  const payload = row?.payload && typeof row.payload === "object" ? row.payload : row?.data && typeof row.data === "object" ? row.data : {}
  return String(
    row?.company_name ||
      row?.companyName ||
      payload?.companyName ||
      payload?.company_name ||
      payload?.businessName ||
      payload?.name ||
      row?.businessName ||
      row?.name ||
      "",
  ).trim()
}

const isUsableCompanyName = (companyName: string, companyID?: string): boolean => {
  const name = String(companyName || "").trim()
  const id = String(companyID || "").trim()
  if (!name) return false
  if (id && name === id) return false
  return !/^-[A-Za-z0-9_]{10,}$/.test(name)
}

const normalizeDataManagement = (value: any) => {
  if (!value || typeof value !== "object") return value
  return {
    accessibleModules: value.accessibleModules || {},
    accessibleSites: Array.isArray(value.accessibleSites) ? value.accessibleSites : [],
    accessibleSubsites: Array.isArray(value.accessibleSubsites) ? value.accessibleSubsites : [],
  }
}

const normalizeMembershipAccessLevel = (row: any): "company" | "site" | "subsite" => {
  const raw = String(row?.access_level || row?.accessLevel || "").trim().toLowerCase()
  if (raw === "company" || raw === "site" || raw === "subsite") return raw
  if (row?.subsite_id || row?.subsiteId) return "subsite"
  if (row?.site_id || row?.siteId) return "site"
  return "company"
}

const CHECKLISTS_SECTION = "checklists"
const CONTRACT_TEMPLATES_SECTION = "contractTemplates"
const CONTRACT_REPORT_TYPE = "contract"

const getChecklistStoragePayload = (value: any): Record<string, any> => {
  if (!value || typeof value !== "object") return {}
  const nested = value.checklists
  if (nested && typeof nested === "object" && !Array.isArray(nested)) return nested as Record<string, any>
  return value as Record<string, any>
}

const normalizeChecklistRecord = (
  companyId: string,
  siteId: string | null,
  subsiteId: string | null,
  checklistId: string,
  value: any,
) => {
  const payload = value && typeof value === "object" ? value : {}
  const id = String(payload?.id || checklistId || "")
  return {
    ...payload,
    id,
    companyId: String(payload?.companyId || payload?.companyID || companyId || ""),
    siteId: payload?.siteId ?? payload?.siteID ?? siteId ?? undefined,
    subsiteId: payload?.subsiteId ?? payload?.subsiteID ?? subsiteId ?? undefined,
  }
}

const normalizeChecklistCompletionRecord = (row: any) => {
  const payload =
    row?.payload && typeof row.payload === "object"
      ? row.payload
      : row?.data && typeof row.data === "object"
        ? row.data
        : row && typeof row === "object"
          ? row
          : {}

  const id = String(
    payload?.id ||
      payload?.completionId ||
      payload?.completionID ||
      row?.completion_id ||
      row?.id ||
      "",
  ).trim()

  const checklistId = String(
    payload?.checklistId ||
      payload?.checklistID ||
      row?.checklist_id ||
      "",
  ).trim()

  const completedBy = String(
    payload?.completedBy ||
      payload?.completed_by ||
      payload?.userId ||
      payload?.user_id ||
      row?.completed_by ||
      row?.user_id ||
      "",
  ).trim()

  const completedAt = Number(
    payload?.completedAt ||
      payload?.completed_at ||
      row?.completed_at ||
      row?.updated_at ||
      row?.created_at ||
      0,
  ) || 0

  const responses =
    payload?.responses && typeof payload.responses === "object"
      ? payload.responses
      : payload?.fields && typeof payload.fields === "object"
        ? payload.fields
        : payload?.items && typeof payload.items === "object"
          ? payload.items
          : {}

  const status = String(payload?.status || "").trim()

  return {
    ...payload,
    id,
    completionId: String(payload?.completionId || payload?.completionID || row?.completion_id || id || ""),
    checklistId,
    completedBy,
    completedAt,
    responses,
    status,
    completionScore: Number(payload?.completionScore ?? payload?.score ?? 0) || 0,
    isLate: Boolean(payload?.isLate ?? payload?.late ?? false),
    overallNotes: String(payload?.overallNotes || payload?.notes || ""),
    companyId: String(payload?.companyId || payload?.companyID || row?.company_id || ""),
    siteId: payload?.siteId ?? payload?.siteID ?? row?.site_id ?? undefined,
    subsiteId: payload?.subsiteId ?? payload?.subsiteID ?? row?.subsite_id ?? undefined,
  }
}

const parseStoredChecklistRows = (
  raw: any,
  companyId: string,
  siteId: string | null,
  subsiteId: string | null,
): any[] => {
  const source = getChecklistStoragePayload(raw)
  return Object.entries(source)
    .filter(([, value]) => value && typeof value === "object" && !Array.isArray(value))
    .map(([checklistId, value]) => normalizeChecklistRecord(companyId, siteId, subsiteId, checklistId, value))
}

const toChecklistStorageMap = (rows: any[]): Record<string, any> => {
  const out: Record<string, any> = {}
  for (const row of rows) {
    const id = String(row?.id || "").trim()
    if (!id) continue
    out[id] = { ...(row || {}), id }
  }
  return out
}

const loadScopedChecklists = async (companyId: string, siteId: string | null, subsiteId: string | null): Promise<any[]> => {
  const payload = await fetchCompanySectionSettings(companyId, siteId, subsiteId, CHECKLISTS_SECTION).catch(() => null)
  return parseStoredChecklistRows(payload, companyId, siteId, subsiteId)
}

const saveScopedChecklists = async (companyId: string, siteId: string | null, subsiteId: string | null, rows: any[]) => {
  await saveCompanySectionSettings(companyId, siteId, subsiteId, CHECKLISTS_SECTION, {
    checklists: toChecklistStorageMap(rows),
  })
}

const getCompanyContractTemplates = async (companyId: string): Promise<Record<string, any>> => {
  const payload = await fetchCompanySectionSettings(
    companyId,
    null as any,
    null as any,
    CONTRACT_TEMPLATES_SECTION,
  ).catch(() => null)
  if (payload?.templates && typeof payload.templates === "object" && !Array.isArray(payload.templates)) {
    return payload.templates as Record<string, any>
  }
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    return payload as Record<string, any>
  }
  return {}
}

const saveCompanyContractTemplates = async (companyId: string, templates: Record<string, any>) => {
  await saveCompanySectionSettings(companyId, null, null, CONTRACT_TEMPLATES_SECTION, {
    templates,
  })
}

const normalizeCompanyContractRow = (row: any) => ({
  id: String(row?.id || ""),
  ...(row?.payload || {}),
})

export const invalidateSitesCache: typeof firebaseProvider.invalidateSitesCache = (companyId?: string) => {
  if (!companyId) {
    sitesCache.clear()
    return
  }
  sitesCache.delete(companyId)
}

// ---------------------------------------------------------------------------
// CompanyContext parity helpers
// ---------------------------------------------------------------------------

export const getUserCompaniesRaw: typeof firebaseProvider.getUserCompaniesRaw = async (uid: string) => {
  const result: any = await authedDataFetch(`/company/memberships?userId=${encodeURIComponent(uid)}`, {
    method: "GET",
  })
  return result?.rows ?? []
}

export const fetchDataConfiguration: typeof firebaseProvider.fetchDataConfiguration = async (companyId: string) => {
  const result: any = await authedDataFetch(`/company/dataConfiguration${query({ companyId })}`, { method: "GET" })
  const row = Array.isArray(result?.rows) && result.rows.length ? result.rows[0] : null
  return ((row?.config || {}) as Record<string, boolean>) || {}
}

export const saveDataConfiguration: typeof firebaseProvider.saveDataConfiguration = async (
  companyId: string,
  config: Record<string, boolean>,
) => {
  await authedDataFetch(`/company/dataConfiguration`, {
    method: "POST",
    body: JSON.stringify({ data: { company_id: companyId, config: config || {}, updated_at: Date.now() } }),
  })
}

export const saveSiteDataConfiguration: typeof firebaseProvider.saveSiteDataConfiguration = async (
  companyId: string,
  siteId: string,
  config: Record<string, boolean>,
) => {
  await authedDataFetch(`/company/siteDataConfiguration`, {
    method: "POST",
    body: JSON.stringify({ data: { company_id: companyId, site_id: siteId, config: config || {}, updated_at: Date.now() } }),
  })
}

export const fetchCompanySectionSettings: typeof firebaseProvider.fetchCompanySectionSettings = async (
  companyId: string,
  siteId?: string | null,
  subsiteId?: string | null,
  section?: string,
) => {
  if (isAdminDemoCompanyId(companyId)) {
    const m = await loadDemoModule()
    return m.getAdminDemoCompanySectionSettings(siteId ?? null, subsiteId ?? null, section || "") as any
  }
  // CompanyContext calls: (companyId) — merge all company-scoped rows into one object.
  if ((siteId === undefined && subsiteId === undefined && section === undefined) || !section) {
    const result: any = await authedDataFetch(`/company/sectionSettings${query({ companyId })}`, { method: "GET" })
    const rows = (result?.rows ?? []) as any[]
    const merged: Record<string, any> = {}
    for (const r of rows) {
      if (!siteId && !subsiteId) {
        if (r.site_id != null || r.subsite_id != null) continue
      } else {
        if (String(r.site_id || "") !== String(siteId || "")) continue
        if (String(r.subsite_id || "") !== String(subsiteId || "")) continue
      }
      const p = r.payload && typeof r.payload === "object" ? r.payload : {}
      Object.assign(merged, p)
    }
    if (!Object.keys(merged).length) {
      const fallback: any = await authedDataFetch(
        `/settings/generic/${encodeURIComponent(`companies/${companyId}/settings`)}`,
        { method: "GET" },
      ).catch(() => null)
      const payload = fallback?.row?.payload ?? null
      if (payload && typeof payload === "object") return payload
    }
    return merged
  }
  const result: any = await authedDataFetch(
    `/company/sectionSettings${query({ companyId, siteId: siteId || undefined, section })}`,
    { method: "GET" },
  )
  const rows = result?.rows ?? []
  const match =
    (rows as any[]).find((r) => (subsiteId ? r.subsite_id === subsiteId : r.subsite_id == null)) ||
    null
  return (match?.payload || null) as any
}

export const saveCompanySectionSettings: typeof firebaseProvider.saveCompanySectionSettings = async (
  companyId: string,
  siteId?: any,
  subsiteId?: any,
  section?: any,
  payload?: any,
) => {
  if (isAdminDemoCompanyId(companyId)) return
  // CompanyContext calls: (companyId, settingsObject)
  if (subsiteId === undefined && section === undefined && payload === undefined) {
    const body = siteId ?? {}
    const id = `section:${companyId}:company::company`
    const now = Date.now()
    const row: any = {
      id,
      company_id: companyId,
      site_id: null,
      subsite_id: null,
      section: "company",
      payload: body || {},
      created_at: now,
      updated_at: now,
    }
    await authedDataFetch(`/company/sectionSettings/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ data: row }),
    })
    return
  }
  const sid = (siteId as string | null) ?? null
  const ssid = (subsiteId as string | null) ?? null
  const sec = String(section || "company")
  const data = payload ?? {}
  const id = `section:${companyId}:${sid || "company"}:${ssid || ""}:${sec}`
  const now = Date.now()
  const row: any = {
    id,
    company_id: companyId,
    site_id: sid,
    subsite_id: ssid,
    section: sec,
    payload: data || {},
    created_at: now,
    updated_at: now,
  }
  await authedDataFetch(`/company/sectionSettings/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({ data: row }),
  })
}

export const fetchCompanyReports: typeof firebaseProvider.fetchCompanyReports = async (
  companyId: string,
  siteId?: string | null,
  subsiteId?: string | null,
  reportType?: string,
) => {
  if (isAdminDemoCompanyId(companyId)) {
    const m = await loadDemoModule()
    return m.getAdminDemoCompanyReports(siteId ?? null, subsiteId ?? null, reportType || "") as any
  }
  // CompanyContext calls: (companyId) and expects a Record<reportId, report>
  if (siteId === undefined && subsiteId === undefined && reportType === undefined) {
    const result: any = await authedDataFetch(`/company/reports${query({ companyId })}`, { method: "GET" })
    const rows = (result?.rows ?? []) as any[]
    const out: Record<string, any> = {}
    for (const r of rows) {
      if (!r?.id) continue
      out[String(r.id)] = { id: r.id, ...(r.payload || {}) }
    }
    return out
  }
  const result: any = await authedDataFetch(
    `/company/reports${query({ companyId, siteId: siteId || undefined, reportType: reportType || undefined })}`,
    { method: "GET" },
  )
  const rows = result?.rows ?? []
  const filtered = (rows as any[]).filter((r) => (subsiteId ? r.subsite_id === subsiteId : r.subsite_id == null))
  return filtered.map((r: any) => ({ id: r.id, ...(r.payload || {}) }))
}

export const fetchCompanyReport: typeof firebaseProvider.fetchCompanyReport = async (
  companyId: string,
  reportId: string,
) => {
  if (isAdminDemoCompanyId(companyId)) {
    const m = await loadDemoModule()
    return m.getAdminDemoCompanyReport(reportId) as any
  }
  const result: any = await authedDataFetch(`/company/reports/${encodeURIComponent(reportId)}${query({ companyId })}`, {
    method: "GET",
  })
  const data = result?.row ?? null
  return data ? ({ id: data.id, ...(data.payload || {}) } as any) : null
}

export const saveCompanyReport: typeof firebaseProvider.saveCompanyReport = async (
  companyId: string,
  siteIdOrReportId: any,
  subsiteId?: any,
  reportType?: any,
  report?: any,
) => {
  if (isAdminDemoCompanyId(companyId)) {
    if (reportType === undefined && report === undefined) {
      const body = subsiteId || {}
      return String((body as any)?.id || siteIdOrReportId || `report:${Date.now()}`)
    }
    const r = report ?? subsiteId
    return String((r as any)?.id || `${reportType || "report"}-${siteIdOrReportId || "company"}-custom`)
  }
  // CompanyContext calls: (companyId, reportId, reportPayload)
  if (reportType === undefined && report === undefined) {
    const reportId = String(siteIdOrReportId || "")
    const body = subsiteId || {}
    const id = String(body?.id || reportId || globalThis.crypto?.randomUUID?.() || `report:${Date.now()}`)
    const now = Date.now()
    const row: any = {
      id,
      company_id: companyId,
      site_id: null,
      subsite_id: null,
      report_type: String(body?.category || body?.reportType || "general"),
      payload: { ...(body || {}), id },
      created_at: now,
      updated_at: now,
    }
    await authedDataFetch(`/company/reports/${encodeURIComponent(id)}`, {
      method: "PUT",
      body: JSON.stringify({ data: row }),
    })
    return id
  }
  const siteId = siteIdOrReportId as string | null
  const subsiteIdVal = subsiteId as string | null
  const rt = String(reportType || "general")
  const rep = report || {}
  const id = String(rep?.id || globalThis.crypto?.randomUUID?.() || `report:${Date.now()}`)
  const now = Date.now()
  const row: any = {
    id,
    company_id: companyId,
    site_id: siteId || null,
    subsite_id: subsiteIdVal || null,
    report_type: rt,
    payload: { ...(rep || {}), id },
    created_at: now,
    updated_at: now,
  }
  await authedDataFetch(`/company/reports/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({ data: row }),
  })
  return id
}

export const deleteCompanyReport: typeof firebaseProvider.deleteCompanyReport = async (companyId: string, reportId: string) => {
  if (isAdminDemoCompanyId(companyId)) return
  await authedDataFetch(`/company/reports/${encodeURIComponent(reportId)}${query({ companyId })}`, { method: "DELETE" })
}

export const fetchChecklistsFromDb: typeof firebaseProvider.fetchChecklistsFromDb = async (
  companyId: string,
  siteId: string | null,
  subsiteId: string | null,
) => {
  if (isAdminDemoCompanyId(companyId)) {
    const m = await loadDemoModule()
    return m.getAdminDemoCompanyChecklists(siteId ?? null, subsiteId ?? null) as any[]
  }
  return loadScopedChecklists(companyId, siteId, subsiteId)
}

export const fetchChecklistSettings: typeof firebaseProvider.fetchChecklistSettings = async () => ({} as any)

export const createChecklistInDb: typeof firebaseProvider.createChecklistInDb = async (
  companyId: string,
  siteId: string | null,
  subsiteId: string | null,
  checklist: any,
) => {
  if (isAdminDemoCompanyId(companyId)) return String(checklist?.id || `cl:${Date.now()}`)
  const id = String(checklist?.id || globalThis.crypto?.randomUUID?.() || `cl:${Date.now()}`)
  const current = await loadScopedChecklists(companyId, siteId, subsiteId)
  const nextRow = normalizeChecklistRecord(companyId, siteId, subsiteId, id, { ...(checklist || {}), id })
  const next = current.filter((row) => String(row?.id || "") !== id)
  next.push(nextRow)
  await saveScopedChecklists(companyId, siteId, subsiteId, next)
  return nextRow
}

export const updateChecklistInDb: typeof firebaseProvider.updateChecklistInDb = async (
  companyId: string,
  siteId: string | null,
  subsiteId: string | null,
  checklistId: string,
  updates: any,
) => {
  if (isAdminDemoCompanyId(companyId)) return
  const current = await loadScopedChecklists(companyId, siteId, subsiteId)
  const existing = current.find((row) => String(row?.id || "") === String(checklistId || "")) || {}
  const nextRow = normalizeChecklistRecord(companyId, siteId, subsiteId, checklistId, {
    ...(existing || {}),
    ...(updates || {}),
    id: checklistId,
  })
  const next = current.filter((row) => String(row?.id || "") !== String(checklistId || ""))
  next.push(nextRow)
  await saveScopedChecklists(companyId, siteId, subsiteId, next)
}

export const deleteChecklistFromDb: typeof firebaseProvider.deleteChecklistFromDb = async (
  companyId: string,
  siteId: string | null,
  subsiteId: string | null,
  checklistId: string,
) => {
  if (isAdminDemoCompanyId(companyId)) return
  const current = await loadScopedChecklists(companyId, siteId, subsiteId)
  const next = current.filter((row) => String(row?.id || "") !== String(checklistId || ""))
  await saveScopedChecklists(companyId, siteId, subsiteId, next)
}

const currentPermissionScope = () => {
  if (typeof window === "undefined") return {}
  const siteId = String(window.localStorage.getItem("selectedSiteID") || window.localStorage.getItem("siteId") || "").trim()
  const subsiteId = String(window.localStorage.getItem("selectedSubsiteID") || window.localStorage.getItem("subsiteId") || "").trim()
  return {
    ...(siteId ? { siteId } : {}),
    ...(siteId && subsiteId ? { subsiteId } : {}),
  }
}

const permissionScopeQuery = () => {
  const scope = currentPermissionScope()
  const search = new URLSearchParams()
  if (scope.siteId) search.set("siteId", scope.siteId)
  if (scope.subsiteId) search.set("subsiteId", scope.subsiteId)
  const qs = search.toString()
  return qs ? `?${qs}` : ""
}

const patchPermissions = async (companyId: string, path: string[], value: any) => {
  await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}/permissions${permissionScopeQuery()}`, {
    method: "PATCH",
    body: JSON.stringify({ path, value, ...currentPermissionScope() }),
  })
}

export const createCompanyInDb: typeof firebaseProvider.createCompanyInDb = async (companyData) => {
  const result = await authedDataFetch(`/company/companies`, {
    method: "POST",
    body: JSON.stringify({ data: companyData }),
  })
  return String(result?.id || "")
}

export const updateCompanyInDb: typeof firebaseProvider.updateCompanyInDb = async (companyId: string, updates) => {
  await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}`, {
    method: "PATCH",
    body: JSON.stringify({ updates }),
  })
}

export const getCompanyFromDb: typeof firebaseProvider.getCompanyFromDb = async (companyId: string) => {
  if (isAdminDemoCompanyId(companyId)) {
    const m = await loadDemoModule()
    return m.getAdminDemoCompanyRecord() as Awaited<ReturnType<typeof firebaseProvider.getCompanyFromDb>>
  }
  const result: any = await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}`, { method: "GET" })
  const row = result?.company || result?.row || null
  return flattenCompanyDbRow(row) as Awaited<ReturnType<typeof firebaseProvider.getCompanyFromDb>>
}

export const deleteCompanyFromDb: typeof firebaseProvider.deleteCompanyFromDb = async (companyId: string) => {
  invalidateSitesCache(companyId)
  await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}`, { method: "DELETE" })
}

export const initializePermissionsInDb: typeof firebaseProvider.initializePermissionsInDb = async (companyId: string) => {
  await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}/permissions/initialize${permissionScopeQuery()}`, {
    method: "POST",
    body: JSON.stringify(currentPermissionScope()),
  })
}

export const updateRolePermissionsInDb: typeof firebaseProvider.updateRolePermissionsInDb = async (
  companyId: string,
  role: string,
  permissions,
) => {
  await patchPermissions(companyId, ["roles", role], permissions)
}

export const updateAccountRolePermissionsInDb: typeof firebaseProvider.updateAccountRolePermissionsInDb = async (
  companyId: string,
  accountRole: string,
  permissions,
) => {
  await patchPermissions(companyId, ["accountRoles", accountRole], permissions)
}

export const updateDepartmentPermissionsInDb: typeof firebaseProvider.updateDepartmentPermissionsInDb = async (
  companyId: string,
  department: string,
  permissions,
) => {
  await patchPermissions(companyId, ["departments", department], permissions)
}

export const updateUserPermissionsInDb: typeof firebaseProvider.updateUserPermissionsInDb = async (
  companyId: string,
  userId: string,
  permissions,
) => {
  await patchPermissions(companyId, ["users", userId], permissions)
}

export const updateEmployeePermissionsInDb: typeof firebaseProvider.updateEmployeePermissionsInDb = async (
  companyId: string,
  employeeId: string,
  permissions,
) => {
  await patchPermissions(companyId, ["employees", employeeId], permissions)
}

export const getPermissionsFromDb: typeof firebaseProvider.getPermissionsFromDb = async (companyId: string) => {
  if (isAdminDemoCompanyId(companyId)) {
    const m = await loadDemoModule()
    return m.getAdminDemoPermissions()
  }
  const result: any = await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}/permissions${permissionScopeQuery()}`, { method: "GET" })
  return (result?.permissions as any) ?? (result?.row?.payload as any) ?? null
}

export const updateDefaultRoleInDb: typeof firebaseProvider.updateDefaultRoleInDb = async (
  companyId: string,
  defaultRole: string,
) => {
  await patchPermissions(companyId, ["defaultRole"], defaultRole)
}

export const updateDefaultDepartmentInDb: typeof firebaseProvider.updateDefaultDepartmentInDb = async (
  companyId: string,
  defaultDepartment: string,
) => {
  await patchPermissions(companyId, ["defaultDepartment"], defaultDepartment)
}

export const updateDefaultPermissionsInDb: typeof firebaseProvider.updateDefaultPermissionsInDb = async (
  companyId: string,
  defaultPermissions,
) => {
  await patchPermissions(companyId, ["defaultPermissions"], defaultPermissions || { modules: {} })
}

export const updateDepartmentPermissionsActiveInDb: typeof firebaseProvider.updateDepartmentPermissionsActiveInDb = async (
  companyId: string,
  departmentKey: string,
  active: boolean,
) => {
  await patchPermissions(companyId, ["departmentsMeta", departmentKey, "active"], active)
}

export const updateRolePermissionsActiveInDb: typeof firebaseProvider.updateRolePermissionsActiveInDb = async (
  companyId: string,
  roleKey: string,
  active: boolean,
) => {
  await patchPermissions(companyId, ["rolesMeta", roleKey, "active"], active)
}

export const updateAccountRolePermissionsActiveInDb: typeof firebaseProvider.updateAccountRolePermissionsActiveInDb = async (
  companyId: string,
  accountRoleKey: string,
  active: boolean,
) => {
  await patchPermissions(companyId, ["accountRolesMeta", accountRoleKey, "active"], active)
}

export const updateUserPermissionsActiveInDb: typeof firebaseProvider.updateUserPermissionsActiveInDb = async (
  companyId: string,
  userId: string,
  active: boolean,
) => {
  await patchPermissions(companyId, ["usersMeta", userId, "active"], active)
}

export const updateEmployeePermissionsActiveInDb: typeof firebaseProvider.updateEmployeePermissionsActiveInDb = async (
  companyId: string,
  employeeId: string,
  active: boolean,
) => {
  await patchPermissions(companyId, ["employeesMeta", employeeId, "active"], active)
}

export const initializeConfigInDb: typeof firebaseProvider.initializeConfigInDb = async (companyId: string) => {
  await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}/config/initialize`, {
    method: "POST",
    body: JSON.stringify({}),
  })
}

export const updateCompanyConfigInDb: typeof firebaseProvider.updateCompanyConfigInDb = async (
  companyId: string,
  config: string[],
) => {
  await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}/config`, {
    method: "PATCH",
    body: JSON.stringify({ scopeType: "company", config }),
  })
}

export const updateSiteConfigInDb: typeof firebaseProvider.updateSiteConfigInDb = async (
  companyId: string,
  siteId: string,
  config: string[],
) => {
  await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}/config`, {
    method: "PATCH",
    body: JSON.stringify({ scopeType: "site", siteId, config }),
  })
}

export const updateSubsiteConfigInDb: typeof firebaseProvider.updateSubsiteConfigInDb = async (
  companyId: string,
  siteId: string,
  subsiteId: string,
  config: string[],
) => {
  await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}/config`, {
    method: "PATCH",
    body: JSON.stringify({ scopeType: "subsite", siteId, subsiteId, config }),
  })
}

export const getConfigFromDb: typeof firebaseProvider.getConfigFromDb = async (companyId: string) => {
  if (isAdminDemoCompanyId(companyId)) {
    return ["dashboard", "company", "bookings", "hr", "stock", "finance", "pos", "messenger", "supply"]
  }
  const result: any = await authedDataFetch(`/company/configs${query({ companyId })}`, { method: "GET" })
  const rows = (result?.rows ?? []) as any[]
  if (!rows.length) return DEFAULT_COMPANY_MODULE_CONFIG
  const modules = new Set<string>()
  for (const r of rows) {
    const p = r.payload && typeof r.payload === "object" ? r.payload : {}
    const cfg = (p as any).config ?? (p as any).modules ?? p
    if (Array.isArray(cfg)) cfg.forEach((m: string) => modules.add(String(m)))
  }
  const list = Array.from(modules)
  return list.length ? list : DEFAULT_COMPANY_MODULE_CONFIG
}

export const createSiteInDb: typeof firebaseProvider.createSiteInDb = async (companyId: string, siteData) => {
  invalidateSitesCache(companyId)
  const result: any = await authedDataFetch(`/company/sites`, {
    method: "POST",
    body: JSON.stringify({
      data: {
        id: String(siteData?.id || siteData?.siteID || globalThis.crypto?.randomUUID?.() || `site:${Date.now()}`),
        company_id: companyId,
        payload: siteData || {},
        updated_at: Date.now(),
        created_at: Date.now(),
      },
    }),
  })
  return String(result?.id || (siteData?.id ?? ""))
}

export const updateSiteInDb: typeof firebaseProvider.updateSiteInDb = async (
  companyId: string,
  siteId: string,
  updates,
) => {
  invalidateSitesCache(companyId)
  const payload = updates?.dataManagement
    ? { ...updates, dataManagement: normalizeDataManagement(updates.dataManagement) }
    : updates
  await authedDataFetch(`/company/sites/${encodeURIComponent(siteId)}`, {
    method: "PATCH",
    body: JSON.stringify({
      updates: {
        company_id: companyId,
        payload,
        updated_at: Date.now(),
      },
    }),
  })
}

export const deleteSiteFromDb: typeof firebaseProvider.deleteSiteFromDb = async (companyId: string, siteId: string) => {
  invalidateSitesCache(companyId)
  await authedDataFetch(`/company/sites/${encodeURIComponent(siteId)}${query({ companyId })}`, { method: "DELETE" })
}

export const getSitesFromDb: typeof firebaseProvider.getSitesFromDb = async (
  companyId: string,
  _shallow = true,
  options,
) => {
  // Admin demo tenant: fetch seeded sites via the demo route handler.
  // Note: demo handler lives in `authedDataFetch` and is wired for `/company/companies/:id/sites`.
  if (isAdminDemoCompanyId(companyId)) {
    const result: any = await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}/sites`, { method: "GET" })
    return (result?.rows || []) as Site[]
  }

  const cached = sitesCache.get(companyId)
  const bypassCache = options?.bypassCache === true
  if (!bypassCache && cached && Date.now() - cached.timestamp < SITES_CACHE_TTL) {
    return cached.data
  }

  const result: any = await authedDataFetch(`/company/sites?companyId=${encodeURIComponent(companyId)}`, { method: "GET" })
  const siteRows = (result?.rows || []) as any[]

  // Attach subsites to match legacy shape: site.subsites = Record<subsiteId, SubsiteLike>
  const subResult: any = await authedDataFetch(
    `/company/subsites?companyId=${encodeURIComponent(companyId)}`,
    { method: "GET" },
  )
  const subRows = (subResult?.rows || []) as any[]
  const subsitesBySite = new Map<string, Record<string, any>>()
  for (const r of subRows) {
    const sid = String(r.site_id || "")
    if (!sid) continue
    const map = subsitesBySite.get(sid) || {}
    const subPayload = (r.payload || {}) as any
    const subId = String(r.id)
    const subName =
      String(
        subPayload?.name ||
          subPayload?.subsiteName ||
          subPayload?.subsite_name ||
          subPayload?.title ||
          "",
      ).trim() || `Subsite ${subId}`
    map[subId] = {
      ...subPayload,
      id: subId,
      subsiteID: subId,
      subsiteName: subPayload?.subsiteName || subPayload?.subsite_name || subName,
      name: subPayload?.name || subName,
      location: sid,
    }
    subsitesBySite.set(sid, map)
  }

  const rows = (siteRows || []).map((r) => {
    const siteId = String(r.id)
    const payload = (r.payload || {}) as any
    const siteName =
      String(
        payload?.name ||
          payload?.siteName ||
          payload?.site_name ||
          payload?.locationName ||
          payload?.title ||
          "",
      ).trim() || `Site ${siteId}`
    return {
      id: siteId,
      siteID: siteId,
      companyID: r.company_id,
      companyId: r.company_id,
      ...payload,
      // Ensure both common name keys exist for UI + legacy logic.
      name: payload?.name || siteName,
      siteName: payload?.siteName || payload?.site_name || siteName,
      subsites: subsitesBySite.get(siteId) || {},
    }
  }) as any as Site[]

  // Do not drop sites based on name; some legacy exports store name under different keys
  // (or omit it entirely). Keep all sites so selectors remain consistent.
  sitesCache.set(companyId, { data: rows, timestamp: Date.now() })
  return rows
}

export const createSubsiteInDb: typeof firebaseProvider.createSubsiteInDb = async (
  companyId: string,
  siteId: string,
  subsiteData,
) => {
  invalidateSitesCache(companyId)
  const result: any = await authedDataFetch(`/company/subsites`, {
    method: "POST",
    body: JSON.stringify({
      data: {
        id: String(subsiteData?.id || subsiteData?.subsiteID || globalThis.crypto?.randomUUID?.() || `subsite:${Date.now()}`),
        company_id: companyId,
        site_id: siteId,
        payload: subsiteData || {},
        updated_at: Date.now(),
        created_at: Date.now(),
      },
    }),
  })
  return String(result?.id || "")
}

export const updateSubsiteInDb: typeof firebaseProvider.updateSubsiteInDb = async (
  companyId: string,
  siteId: string,
  subsiteId: string,
  updates,
) => {
  invalidateSitesCache(companyId)
  const payload = updates?.dataManagement
    ? { ...updates, dataManagement: normalizeDataManagement(updates.dataManagement) }
    : updates
  await authedDataFetch(`/company/subsites/${encodeURIComponent(subsiteId)}`, {
    method: "PATCH",
    body: JSON.stringify({ updates: { company_id: companyId, site_id: siteId, payload, updated_at: Date.now() } }),
  })
}

export const getSubsiteFromDb: typeof firebaseProvider.getSubsiteFromDb = async (
  companyId: string,
  siteId: string,
  subsiteId: string,
) => {
  const result: any = await authedDataFetch(
    `/company/subsites/${encodeURIComponent(subsiteId)}${query({ companyId, siteId })}`,
    { method: "GET" },
  )
  const row = result?.row || null
  if (!row) return null
  return { id: row.id, subsiteID: row.id, companyID: row.company_id, siteId: row.site_id, ...(row.payload || {}) } as any
}

export const deleteSubsiteFromDb: typeof firebaseProvider.deleteSubsiteFromDb = async (
  companyId: string,
  siteId: string,
  subsiteId: string,
) => {
  invalidateSitesCache(companyId)
  await authedDataFetch(`/company/subsites/${encodeURIComponent(subsiteId)}${query({ companyId, siteId })}`, {
    method: "DELETE",
  })
}

export const fetchCompanySetupFromDb: typeof firebaseProvider.fetchCompanySetupFromDb = async (companyId: string) => {
  if (isAdminDemoCompanyId(companyId)) {
    const m = await loadDemoModule()
    return m.getAdminDemoSetup()
  }
  const result: any = await authedDataFetch(`/company/setups${query({ companyId })}`, { method: "GET" })
  const rows = (result?.rows ?? []) as any[]
  const row = rows.find((r: any) => String(r.company_id) === String(companyId)) || rows[0] || null
  if (row?.payload) return row.payload
  const companyRow: any = await authedDataFetch(`/company/companies/${encodeURIComponent(companyId)}`, { method: "GET" })
  const flat = flattenCompanyDbRow(companyRow?.row)
  return flat?.setup ?? null
}

export const saveCompanySetupToDb: typeof firebaseProvider.saveCompanySetupToDb = async (companyId: string, setup) => {
  const now = Date.now()
  const id = companyId
  await authedDataFetch(`/company/setups/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({
      data: {
        id,
        company_id: companyId,
        setup_stage: (setup as any)?.setupStage || (setup as any)?.setup_stage || "complete",
        payload: setup || {},
        created_at: now,
        updated_at: now,
      },
    }),
  })
}

const resolveMembershipDisplayLabel = (
  data: Record<string, unknown>,
  firstName: string,
  lastName: string,
): string => {
  const fromNames = [firstName, lastName].filter(Boolean).join(" ").trim()
  if (fromNames) return fromNames
  const display = String(data.displayName || data.display_name || "").trim()
  if (display) return display
  const site = String(data.siteName || data.site_name || "").trim()
  const subsite = String(data.subsiteName || data.subsite_name || "").trim()
  if (site && subsite) return `Site Account - ${site} / ${subsite}`
  if (site) return `Site Account - ${site}`
  return ""
}

export const getCompanyUsersFromDb: typeof firebaseProvider.getCompanyUsersFromDb = async (companyId: string) => {
  if (isAdminDemoCompanyId(companyId)) {
    const m = await loadDemoModule()
    return m.getAdminDemoCompanyUsers()
  }
  const result: any = await authedDataFetch(`/company/memberships?companyId=${encodeURIComponent(companyId)}`, {
    method: "GET",
  })
  const rows = (result?.rows ?? []) as any[]
  return Promise.all(rows.map(async (row: any) => {
    const data = row?.data && typeof row.data === "object" ? row.data : {}
    const uid = String(row.user_id || row.uid || "").trim()
    const profile = uid ? await fetchUserProfileFromSettingsDb(uid).catch(() => null) : null
    const profileData = profile && typeof profile === "object" ? profile : {}
    const employeeId = String(data.employeeId || data.employeeID || "").trim()
    const employeePath = String(data.employeePath || data.hrPath || "").trim()
    const employeeProfile =
      employeeId && employeePath
        ? (await import("./HRs")
            .then(({ fetchEmployees }) => fetchEmployees(employeePath))
            .then((employees: any[]) =>
              employees.find((employee: any) =>
                String(employee?.id || employee?.employeeID || employee?.employeeId || "").trim() === employeeId,
              ) || null,
            )
            .catch(() => null))
        : null
    const firstName = String(
      row.first_name ||
        data.firstName ||
        data.first_name ||
        employeeProfile?.firstName ||
        employeeProfile?.first_name ||
        profileData.firstName ||
        profileData.first_name ||
        "",
    ).trim()
    const lastName = String(
      row.last_name ||
        data.lastName ||
        data.last_name ||
        employeeProfile?.lastName ||
        employeeProfile?.last_name ||
        profileData.lastName ||
        profileData.last_name ||
        "",
    ).trim()
    const email = String(
      row.email ||
        data.email ||
        data.primaryEmail ||
        employeeProfile?.email ||
        profileData.email ||
        profileData.primaryEmail ||
        "",
    ).trim()
    const displayName = String(
      row.display_name ||
        resolveMembershipDisplayLabel(data, firstName, lastName) ||
        profileData.displayName ||
        profileData.display_name ||
        "",
    ).trim()
    const accountRole =
      typeof (data as any).accountRole === "string" && String((data as any).accountRole).trim()
        ? String((data as any).accountRole).trim()
        : typeof (data as any).account_role === "string" && String((data as any).account_role).trim()
          ? String((data as any).account_role).trim()
          : typeof row.role === "string" && String(row.role).trim()
            ? String(row.role).trim()
            : "staff"
    return {
      ...row,
      uid,
      userId: uid,
      email,
      firstName,
      lastName,
      displayName: displayName || email || "",
      role: accountRole,
      companyRole: accountRole,
      accountRole,
      department: row.department,
      companyDepartment: row.department,
    }
  }))
}

export const getUserCompaniesFromDb: typeof firebaseProvider.getUserCompaniesFromDb = async (uid: string) => {
  const result: any = await authedDataFetch(`/company/memberships?userId=${encodeURIComponent(uid)}`, {
    method: "GET",
  })
  const data = result?.rows ?? []
  const rows = await Promise.all(
    (data || []).map(async (row: any) => {
      let companyName = resolveCompanyNameFromRow(row)
      if (!isUsableCompanyName(companyName, row?.company_id) && row?.company_id) {
        try {
          const companyResult: any = await authedDataFetch(`/company/companies/${encodeURIComponent(row.company_id)}`, {
            method: "GET",
          })
          companyName = resolveCompanyNameFromRow(companyResult?.company || companyResult?.row || null)
        } catch {
          // ignore and fall back to company id
        }
      }
      return {
        companyID: row.company_id,
        companyName: isUsableCompanyName(companyName, row?.company_id) ? companyName : String(row.company_id || ""),
        userPermission: row?.role || "",
      }
    }),
  )

  // Append the admin-demo company for 1Stop staff. The legacy `uid === "admin-support"`
  // check only matched the virtual support UID; real platform admins authenticate with
  // their own Firebase UIDs, so we detect platform-admin access by probing the
  // RLS-guarded `/company/companies` endpoint (it only succeeds for staff users).
  const demoOption = getAdminDemoViewerOption()
  const alreadyHasDemo = rows.some((r: any) => String(r?.companyID || "") === demoOption.id)
  if (alreadyHasDemo) return rows

  if (uid === "admin-support") {
    return [...rows, { companyID: demoOption.id, companyName: demoOption.name, userPermission: "owner" }]
  }

  try {
    const platformProbe: any = await authedDataFetch(`/company/companies`, { method: "GET" }).catch(() => null)
    const isPlatformAdmin = platformProbe !== null && platformProbe?.ok !== false
    if (isPlatformAdmin) {
      return [...rows, { companyID: demoOption.id, companyName: demoOption.name, userPermission: "owner" }]
    }
  } catch {
    // ignore – non-admins will fail the platform probe
  }

  return rows
}

export const removeUserCompanyFromDb: typeof firebaseProvider.removeUserCompanyFromDb = async (
  userId: string,
  companyId: string,
): Promise<void> => {
  if (!userId || !companyId) return
  const { error } = await sb()
    .from("company_user_memberships")
    .delete()
    .eq("user_id", userId)
    .eq("company_id", companyId)
  if (error) throw error
}

export const removeCompanyUserFromDb: typeof firebaseProvider.removeCompanyUserFromDb = async (
  companyId: string,
  userId: string,
): Promise<void> => {
  if (!companyId || !userId) return
  const { error } = await sb()
    .from("company_user_memberships")
    .delete()
    .eq("company_id", companyId)
    .eq("user_id", userId)
  if (error) throw error
}

export const getCompanyUserFromDb: typeof firebaseProvider.getCompanyUserFromDb = async (
  companyId: string,
  userId: string,
): Promise<any | null> => {
  const result: any = await authedDataFetch(
    `/company/memberships?companyId=${encodeURIComponent(companyId)}&userId=${encodeURIComponent(userId)}`,
    { method: "GET" },
  )
  const rows = result?.rows ?? []
  return rows.length ? rows[0] : null
}

/** Map client membership fields to Postgres column names for company_user_memberships. */
function normalizeMembershipPatch(updates: Record<string, any>): Record<string, unknown> {
  const patch: Record<string, unknown> = {}

  const inboundData =
    updates.data && typeof updates.data === "object" && !Array.isArray(updates.data)
      ? ({ ...(updates.data as Record<string, unknown>) } as Record<string, unknown>)
      : {}

  const accountRole =
    updates.accountRole ??
    inboundData.accountRole ??
    inboundData.account_role ??
    (typeof updates.role === "string" ? updates.role : undefined)

  if (accountRole !== undefined || updates.role !== undefined) {
    patch.role = accountRole ?? updates.role ?? null
  }

  if ("department" in updates) {
    patch.department = updates.department ?? null
  }

  const accessLevel = updates.access_level ?? updates.accessLevel
  if (accessLevel !== undefined) {
    patch.access_level = accessLevel
  }

  if ("assigned_sites" in updates || "assignedSites" in updates) {
    patch.assigned_sites = updates.assigned_sites ?? updates.assignedSites ?? []
  }

  if ("assigned_subsites" in updates || "assignedSubsites" in updates) {
    patch.assigned_subsites = updates.assigned_subsites ?? updates.assignedSubsites ?? []
  }

  if ("site_id" in updates || "siteId" in updates) {
    const siteId = "site_id" in updates ? updates.site_id : updates.siteId
    patch.site_id = siteId ?? null
  }

  if ("subsite_id" in updates || "subsiteId" in updates) {
    const subsiteId = "subsite_id" in updates ? updates.subsite_id : updates.subsiteId
    patch.subsite_id = subsiteId ?? null
  }

  if (accessLevel === "company") {
    patch.site_id = null
    patch.subsite_id = null
    if (!("assigned_sites" in patch)) patch.assigned_sites = []
    if (!("assigned_subsites" in patch)) patch.assigned_subsites = []
  } else {
    const assignedSites = patch.assigned_sites as string[] | undefined
    if (Array.isArray(assignedSites) && assignedSites.length !== 1) {
      patch.site_id = null
    }
    const assignedSubsites = patch.assigned_subsites as string[] | undefined
    if (accessLevel === "site" || (Array.isArray(assignedSubsites) && assignedSubsites.length !== 1)) {
      patch.subsite_id = null
    }
  }

  if (updates.joined_at !== undefined || updates.joinedAt !== undefined) {
    patch.joined_at = updates.joined_at ?? updates.joinedAt
  }

  if (updates.is_default !== undefined || updates.isDefault !== undefined) {
    patch.is_default = Boolean(updates.is_default ?? updates.isDefault)
  }

  const embedded: Record<string, unknown> = { ...inboundData }
  if (accountRole !== undefined) embedded.accountRole = accountRole

  const dataFieldMap: Array<[keyof typeof updates, string]> = [
    ["siteName", "siteName"],
    ["subsiteName", "subsiteName"],
    ["companyName", "companyName"],
    ["companyID", "companyID"],
    ["companyId", "companyID"],
    ["employeeId", "employeeId"],
    ["employeeID", "employeeId"],
    ["employeePath", "employeePath"],
    ["removedAt", "removedAt"],
    ["removedReason", "removedReason"],
    ["email", "email"],
    ["displayName", "displayName"],
    ["firstName", "firstName"],
    ["lastName", "lastName"],
    ["first_name", "firstName"],
    ["last_name", "lastName"],
  ]

  for (const [sourceKey, targetKey] of dataFieldMap) {
    if (updates[sourceKey] !== undefined) {
      embedded[targetKey] = updates[sourceKey]
    }
  }

  if (Object.keys(embedded).length > 0) {
    patch.data = embedded
  }

  return patch
}

export const updateCompanyUserInDb: typeof firebaseProvider.updateCompanyUserInDb = async (
  companyId: string,
  userId: string,
  updates: Record<string, any>,
): Promise<void> => {
  const normalized = normalizeMembershipPatch(updates)
  await authedDataFetch(
    `/company/memberships?companyId=${encodeURIComponent(companyId)}&userId=${encodeURIComponent(userId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({
        updates: {
          ...normalized,
          company_id: companyId,
          user_id: userId,
        },
      }),
    },
  )
}

export const getUserCompanyFromDb: typeof firebaseProvider.getUserCompanyFromDb = async (
  userId: string,
  companyId: string,
): Promise<any | null> => {
  const row = await getCompanyUserFromDb(companyId, userId)
  if (!row) return null
  const assignedSites = Array.isArray(row.assigned_sites)
    ? row.assigned_sites
    : Array.isArray(row.assignedSites)
      ? row.assignedSites
      : []
  const assignedSubsites = Array.isArray(row.assigned_subsites)
    ? row.assigned_subsites
    : Array.isArray(row.assignedSubsites)
      ? row.assignedSubsites
      : []
  const dataRaw = row.data && typeof row.data === "object" && !Array.isArray(row.data) ? row.data : {}
  const accountRoleFromData =
    typeof (dataRaw as any).accountRole === "string" && String((dataRaw as any).accountRole).trim()
      ? String((dataRaw as any).accountRole).trim()
      : typeof (dataRaw as any).account_role === "string" && String((dataRaw as any).account_role).trim()
        ? String((dataRaw as any).account_role).trim()
        : typeof row.role === "string" && String(row.role).trim()
          ? String(row.role).trim()
          : null

  return {
    ...row,
    uid: row.user_id || row.uid,
    accessLevel: normalizeMembershipAccessLevel(row),
    assignedSites,
    assignedSubsites,
    siteId: row.site_id || row.siteId || null,
    subsiteId: row.subsite_id || row.subsiteId || null,
    role: accountRoleFromData || row.role || null,
    accountRole: accountRoleFromData,
    data: dataRaw as Record<string, unknown>,
  }
}

export const updateUserCompanyInDb: typeof firebaseProvider.updateUserCompanyInDb = async (
  userId: string,
  companyId: string,
  updates: Record<string, any>,
): Promise<void> => updateCompanyUserInDb(companyId, userId, updates)

// Used by CompanyContext to derive accessible site/subsite lists.
export const getUserCompanyAssociation: typeof firebaseProvider.getUserCompanyAssociation = async (
  userId: string,
  companyId: string,
): Promise<any | null> => {
  const assoc = await getCompanyUserFromDb(companyId, userId)
  if (!assoc) return null
  return {
    companyId,
    userId,
    role: assoc.role || null,
    department: assoc.department || null,
    accessLevel: normalizeMembershipAccessLevel(assoc),
    siteId: assoc.site_id || assoc.siteId || null,
    subsiteId: assoc.subsite_id || assoc.subsiteId || null,
    assignedSites: Array.isArray(assoc.assigned_sites) ? assoc.assigned_sites : [],
    assignedSubsites: Array.isArray(assoc.assigned_subsites) ? assoc.assigned_subsites : [],
    data: assoc.data || {},
  }
}

export const addUserToCompanyInDb: typeof firebaseProvider.addUserToCompanyInDb = async (
  userId: string,
  companyId: string,
  companyData: any,
): Promise<void> => {
  const accountRole = String(companyData?.accountRole || companyData?.role || "staff").trim() || "staff"
  // `joinCode` authorizes a self-join server-side (Fix B). It is sent alongside the
  // membership payload (not stored as a column or inside the embedded `data` jsonb).
  const joinCode = companyData?.joinCode ? String(companyData.joinCode) : ""
  const { joinCode: _omitJoinCode, ...companyDataForEmbed } =
    companyData && typeof companyData === "object" ? (companyData as Record<string, any>) : {}
  const embedded = { ...companyDataForEmbed, accountRole } as Record<string, unknown>

  await authedDataFetch(`/company/memberships`, {
    method: "POST",
    body: JSON.stringify({
      data: {
        company_id: companyId,
        user_id: userId,
        role: companyData?.role || accountRole,
        department: companyData?.department || null,
        access_level: companyData?.accessLevel || companyData?.access_level || null,
        site_id: companyData?.siteId || null,
        subsite_id: companyData?.subsiteId || null,
        assigned_sites: Array.isArray(companyData?.assignedSites) ? companyData.assignedSites : [],
        assigned_subsites: Array.isArray(companyData?.assignedSubsites) ? companyData.assignedSubsites : [],
        joined_at: companyData?.joinedAt || Date.now(),
        is_default: Boolean(companyData?.isDefault),
        data: embedded,
      },
      ...(joinCode ? { joinCode } : {}),
    }),
  })
}

export const setCompanyUserInDb: typeof firebaseProvider.setCompanyUserInDb = async (
  companyId: string,
  userId: string,
  data: any,
): Promise<void> => {
  await addUserToCompanyInDb(userId, companyId, { ...(data || {}), joinedAt: data?.joinedAt || Date.now() })
}

export const fetchUserProfileFromDb: typeof firebaseProvider.fetchUserProfileFromDb = async (userId: string) => {
  const id = String(userId || "").trim()
  // Demo user ids are either the support virtual UID or contain the "demo-"
  // prefix (e.g. `demo-site-cafe-employee-3`). Skipping the heavy demo bundle
  // for everyone else keeps cold profile fetches cheap.
  if (id === "admin-support" || id.includes("demo-")) {
    const m = await loadDemoModule()
    const demoUser = m.getAdminDemoCompanyUsers().find(
      (user: any) => String(user?.uid || user?.userId || user?.user_id || "") === id,
    )
    if (demoUser) return demoUser as any
  }
  return fetchUserProfileFromSettingsDb(userId)
}

export const updateUserProfileInDb: typeof firebaseProvider.updateUserProfileInDb = async (userId: string, updates: any) =>
  updateUserProfileInSettingsDb(userId, updates)

export const fetchCompanyMessagesFromDb: typeof firebaseProvider.fetchCompanyMessagesFromDb = async (companyId: string) => {
  const result: any = await authedDataFetch(
    `/settings/generic/${encodeURIComponent(`companies/${companyId}/messages`)}`,
    { method: "GET" },
  ).catch(() => null)
  const payload = result?.row?.payload ?? null
  if (!payload || typeof payload !== "object") return []
  return Object.entries(payload)
    .filter(([, value]) => value && typeof value === "object" && !Array.isArray(value))
    .map(([id, value]) => ({ id, ...(value as any) }))
}

export const createCompanyMessageInDb: typeof firebaseProvider.createCompanyMessageInDb = async (
  companyId: string,
  message: any,
) => {
  const existing = await fetchCompanyMessagesFromDb(companyId)
  const id = String(message?.id || globalThis.crypto?.randomUUID?.() || `msg:${Date.now()}`)
  const now = Date.now()
  const next = {
    ...Object.fromEntries(existing.map((entry: any) => [String(entry?.id || ""), entry])),
    [id]: {
      ...(message || {}),
      id,
      createdAt: message?.createdAt || now,
      updatedAt: now,
    },
  }
  await authedDataFetch(`/settings/generic/${encodeURIComponent(`companies/${companyId}/messages`)}`, {
    method: "PUT",
    body: JSON.stringify({ data: next }),
  })
  return next[id]
}

// ---------------------------------------------------------------------------
// Invites / join codes (used by JoinCompany + onboarding)
// ---------------------------------------------------------------------------

const randomCode = (): string => Math.random().toString(36).slice(2, 10).toUpperCase()

const mapInviteRow = (row: any) => ({
  id: row.id,
  inviteID: row.id,
  code: row.code,
  email: row.email,
  companyID: row.company_id,
  companyName: row.company_name,
  siteId: row.site_id,
  siteName: row.site_name,
  subsiteId: row.subsite_id,
  subsiteName: row.subsite_name,
  role: row.role,
  accountRole: typeof row.role === "string" && row.role.trim() ? row.role.trim() : undefined,
  department: row.department,
  invitedBy: row.invited_by,
  invitedByName: row.invited_by_name,
  invitedAt: row.invited_at,
  expiresAt: row.expires_at,
  acceptedAt: row.accepted_at,
  acceptedBy: row.accepted_by,
  status: row.status,
  revoked: Boolean(row.revoked),
})

export const createSiteInviteInDb: typeof firebaseProvider.createSiteInviteInDb = async (
  companyId: string,
  siteId: string,
  inviteData: any,
): Promise<string> => {
  const id = String(inviteData?.id || inviteData?.inviteID || globalThis.crypto?.randomUUID?.() || randomCode())
  const code = String(inviteData?.code || randomCode())
  const now = Date.now()

  const row: any = {
    id,
    code,
    email: inviteData?.email || null,
    company_id: companyId,
    company_name: inviteData?.companyName || inviteData?.company_name || null,
    site_id: siteId,
    site_name: inviteData?.siteName || inviteData?.site_name || null,
    subsite_id: inviteData?.subsiteId || null,
    subsite_name: inviteData?.subsiteName || null,
    role: inviteData?.role || null,
    department: inviteData?.department || null,
    invited_by: inviteData?.invitedBy || null,
    invited_by_name: inviteData?.invitedByName || null,
    invited_at: inviteData?.invitedAt || now,
    expires_at: inviteData?.expiresAt || now + 7 * 24 * 60 * 60 * 1000,
    status: inviteData?.status || "pending",
    updated_at: now,
    created_at: inviteData?.created_at || now,
  }

  await authedDataFetch(`/company/siteInvites/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({ data: row }),
  })
  return id
}

export const getSiteInvitesFromDb: typeof firebaseProvider.getSiteInvitesFromDb = async (companyId: string) => {
  const result: any = await authedDataFetch(`/company/siteInvites${query({ companyId })}`, { method: "GET" })
  const data = result?.rows ?? []
  return (data || [])
    .filter((r: any) => Boolean(r?.site_id))
    .map((r: any) => mapInviteRow(r))
}

export const getSiteInviteByCodeFromDb: typeof firebaseProvider.getSiteInviteByCodeFromDb = async (code: string) => {
  const result: any = await authedDataFetch(`/company/siteInvites${query({ code })}`, { method: "GET" })
  const data = Array.isArray(result?.rows) ? result.rows.find((row: any) => Boolean(row?.site_id)) : null
  if (!data) return null
  return mapInviteRow(data)
}

export const updateSiteInviteInDb: typeof firebaseProvider.updateSiteInviteInDb = async (inviteId: string, updates: any) => {
  const id = String(inviteId || "").trim()
  if (!id) return
  const row: Record<string, any> = {}
  if (updates && typeof updates === "object") {
    if ("code" in updates) row.code = updates.code ?? null
    if ("email" in updates) row.email = updates.email ?? null
    if ("companyID" in updates || "companyId" in updates || "company_id" in updates) {
      row.company_id = updates.companyID || updates.companyId || updates.company_id || null
    }
    if ("companyName" in updates || "company_name" in updates) {
      row.company_name = updates.companyName || updates.company_name || null
    }
    if ("siteId" in updates || "siteID" in updates || "site_id" in updates) {
      row.site_id = updates.siteId || updates.siteID || updates.site_id || null
    }
    if ("siteName" in updates || "site_name" in updates) {
      row.site_name = updates.siteName || updates.site_name || null
    }
    if ("subsiteId" in updates || "subsiteID" in updates || "subsite_id" in updates) {
      row.subsite_id = updates.subsiteId || updates.subsiteID || updates.subsite_id || null
    }
    if ("subsiteName" in updates || "subsite_name" in updates) {
      row.subsite_name = updates.subsiteName || updates.subsite_name || null
    }
    if ("role" in updates) row.role = updates.role ?? null
    if ("department" in updates) row.department = updates.department ?? null
    if ("status" in updates) row.status = updates.status ?? null
    if ("invitedAt" in updates || "invited_at" in updates) row.invited_at = updates.invitedAt || updates.invited_at || null
    if ("invitedBy" in updates || "invited_by" in updates) row.invited_by = updates.invitedBy || updates.invited_by || null
    if ("invitedByName" in updates || "invited_by_name" in updates) {
      row.invited_by_name = updates.invitedByName || updates.invited_by_name || null
    }
    if ("expiresAt" in updates || "expires_at" in updates) row.expires_at = updates.expiresAt || updates.expires_at || null
    if ("acceptedAt" in updates || "accepted_at" in updates) row.accepted_at = updates.acceptedAt || updates.accepted_at || null
    if ("acceptedBy" in updates || "accepted_by" in updates) row.accepted_by = updates.acceptedBy || updates.accepted_by || null
    if ("revoked" in updates) row.revoked = Boolean(updates.revoked)
    row.updated_at = updates.updatedAt || updates.updated_at || Date.now()
  } else {
    row.updated_at = Date.now()
  }
  await authedDataFetch(`/company/siteInvites/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ updates: row }),
  })
}

export const createCompanyInviteInDb: typeof firebaseProvider.createCompanyInviteInDb = async (inviteData: any) => {
  const id = String(inviteData?.id || inviteData?.inviteID || globalThis.crypto?.randomUUID?.() || randomCode())
  const code = String(inviteData?.code || randomCode())
  const now = Date.now()

  const row: any = {
    id,
    code,
    email: inviteData?.email || null,
    company_id: inviteData?.companyID || inviteData?.companyId || null,
    company_name: inviteData?.companyName || inviteData?.company_name || null,
    site_id: null,
    site_name: null,
    subsite_id: null,
    subsite_name: null,
    role: inviteData?.role || null,
    department: inviteData?.department || null,
    invited_by: inviteData?.invitedBy || null,
    invited_by_name: inviteData?.invitedByName || null,
    invited_at: inviteData?.invitedAt || now,
    expires_at: inviteData?.expiresAt || now + 7 * 24 * 60 * 60 * 1000,
    accepted_at: inviteData?.acceptedAt || null,
    accepted_by: inviteData?.acceptedBy || null,
    revoked: Boolean(inviteData?.revoked),
    status: inviteData?.status || "pending",
    updated_at: now,
    created_at: inviteData?.created_at || now,
  }

  await authedDataFetch(`/company/siteInvites/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({ data: row }),
  })

  return { inviteId: id, code }
}

export const getCompanyInviteByCodeFromDb: typeof firebaseProvider.getCompanyInviteByCodeFromDb = async (code: string) => {
  const result: any = await authedDataFetch(`/company/siteInvites${query({ code })}`, { method: "GET" })
  const data = Array.isArray(result?.rows)
    ? result.rows.find((row: any) => !row?.site_id && !row?.subsite_id)
    : null
  if (!data) return null
  return mapInviteRow(data)
}

export const updateCompanyInviteInDb: typeof firebaseProvider.updateCompanyInviteInDb = async (inviteId: string, updates: any) => {
  const id = String(inviteId || "").trim()
  if (!id) return
  const row: Record<string, any> = {}

  if (updates && typeof updates === "object") {
    if ("code" in updates) row.code = updates.code ?? null
    if ("email" in updates) row.email = updates.email ?? null
    if ("companyID" in updates || "companyId" in updates || "company_id" in updates) {
      row.company_id = updates.companyID || updates.companyId || updates.company_id || null
    }
    if ("companyName" in updates || "company_name" in updates) {
      row.company_name = updates.companyName || updates.company_name || null
    }
    if ("role" in updates) row.role = updates.role ?? null
    if ("department" in updates) row.department = updates.department ?? null
    if ("status" in updates) row.status = updates.status ?? null
    if ("invitedAt" in updates || "invited_at" in updates) row.invited_at = updates.invitedAt || updates.invited_at || null
    if ("invitedBy" in updates || "invited_by" in updates) row.invited_by = updates.invitedBy || updates.invited_by || null
    if ("invitedByName" in updates || "invited_by_name" in updates) {
      row.invited_by_name = updates.invitedByName || updates.invited_by_name || null
    }
    if ("expiresAt" in updates || "expires_at" in updates) row.expires_at = updates.expiresAt || updates.expires_at || null
    if ("acceptedAt" in updates || "accepted_at" in updates) row.accepted_at = updates.acceptedAt || updates.accepted_at || null
    if ("acceptedBy" in updates || "accepted_by" in updates) row.accepted_by = updates.acceptedBy || updates.accepted_by || null
    if ("revoked" in updates) row.revoked = Boolean(updates.revoked)
    row.updated_at = updates.updatedAt || updates.updated_at || Date.now()
  } else {
    row.updated_at = Date.now()
  }

  await authedDataFetch(`/company/siteInvites/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({
      updates: row,
    }),
  })
}

export const createEmployeeJoinCodeInDb: typeof firebaseProvider.createEmployeeJoinCodeInDb = async (
  companyId: string,
  siteId: string,
  employeeId: string,
  roleId: string,
  expiresInDays = 7,
  subsiteId?: string,
): Promise<string> => {
  const code = randomCode()
  const now = Date.now()
  const expiresAt = now + Math.max(1, Number(expiresInDays || 7)) * 24 * 60 * 60 * 1000
  const row: any = {
    code,
    company_id: companyId,
    site_id: siteId,
    subsite_id: subsiteId || null,
    employee_id: employeeId,
    role_id: roleId,
    expires_at: expiresAt,
    revoked: false,
    created_at: now,
  }
  await authedDataFetch(`/company/employeeJoinCodes`, {
    method: "POST",
    body: JSON.stringify({ data: row }),
  })
  return code
}

export const getEmployeeJoinCodesFromDb: typeof firebaseProvider.getEmployeeJoinCodesFromDb = async (
  companyId: string,
  employeeId?: string,
) => {
  const result: any = await authedDataFetch(
    `/company/employeeJoinCodes${query({ companyId, employeeId: employeeId || undefined })}`,
    { method: "GET" },
  )
  const data = result?.rows ?? []
  return (data || []).map((r: any) => ({
    code: r.code,
    companyId: r.company_id,
    siteId: r.site_id,
    subsiteId: r.subsite_id,
    employeeId: r.employee_id,
    roleId: r.role_id,
    expiresAt: r.expires_at,
    revoked: Boolean(r.revoked),
    acceptedBy: r.accepted_by,
    acceptedAt: r.accepted_at,
  }))
}

export const getEmployeeJoinCodeByCodeFromDb: typeof firebaseProvider.getEmployeeJoinCodeByCodeFromDb = async (
  code: string,
) => {
  const result: any = await authedDataFetch(`/company/employeeJoinCodes${query({ code })}`, { method: "GET" })
  const data = Array.isArray(result?.rows) && result.rows.length ? result.rows[0] : null
  if (!data) return null
  return {
    code: data.code,
    companyId: data.company_id,
    siteId: data.site_id,
    subsiteId: data.subsite_id,
    employeeId: data.employee_id,
    roleId: data.role_id,
    expiresAt: data.expires_at,
    revoked: Boolean(data.revoked),
    acceptedBy: data.accepted_by,
    acceptedAt: data.accepted_at,
  }
}

export const revokeEmployeeJoinCodeInDb: typeof firebaseProvider.revokeEmployeeJoinCodeInDb = async (
  code: string,
) => {
  const result: any = await authedDataFetch(`/company/employeeJoinCodes${query({ code })}`, { method: "GET" })
  const row = Array.isArray(result?.rows) && result.rows.length ? result.rows[0] : null
  if (!row) return
  await authedDataFetch(`/company/employeeJoinCodes`, {
    method: "PATCH",
    body: JSON.stringify({ updates: { code: row.code, revoked: true } }),
  })
}

// ---------------------------------------------------------------------------
// Checklist type names (company-scoped categories for checklists)
// ---------------------------------------------------------------------------

const DEFAULT_CHECKLIST_TYPE_NAMES = [
  "Safety",
  "Maintenance",
  "Quality",
  "Operations",
  "Compliance",
  "Training",
] as const

const CHECKLIST_TYPES_SECTION = "checklistTypes"

const parseStoredCategoryList = (raw: unknown): string[] => {
  if (Array.isArray(raw)) return raw.map((x) => String(x).trim()).filter(Boolean)
  if (typeof raw === "string") {
    try {
      const p = JSON.parse(raw)
      return Array.isArray(p) ? p.map((x) => String(x).trim()).filter(Boolean) : []
    } catch {
      return []
    }
  }
  return []
}

/** Load merged checklist category names (defaults + any saved in company_section_settings). */
export async function fetchChecklistTypesFromDb(companyId: string): Promise<string[]> {
  const defaults = [...DEFAULT_CHECKLIST_TYPE_NAMES]
  if (isAdminDemoCompanyId(companyId)) return defaults

  let fromPayload: string[] = []
  try {
    const payload = await fetchCompanySectionSettings(
      companyId,
      null as any,
      null as any,
      CHECKLIST_TYPES_SECTION,
    )
    fromPayload = parseStoredCategoryList(
      (payload as any)?.categories ?? (payload as any)?.checklistCategories ?? (payload as any)?.names,
    )
  } catch {
    // ignore — fall back to defaults only
  }

  const merged = new Set(defaults)
  for (const name of fromPayload) {
    const trimmed = String(name || "").trim()
    if (trimmed) merged.add(trimmed)
  }
  return Array.from(merged)
}

export async function saveChecklistTypeInDb(companyId: string, category: string): Promise<void> {
  if (isAdminDemoCompanyId(companyId)) return
  const trimmed = String(category || "").trim()
  if (!trimmed) return
  const cur = await fetchChecklistTypesFromDb(companyId)
  const set = new Set(cur.map((c) => String(c).trim()).filter(Boolean))
  set.add(trimmed)
  await saveCompanySectionSettings(companyId, null, null, CHECKLIST_TYPES_SECTION, {
    categories: Array.from(set),
  })
}

export async function deleteChecklistTypeInDb(companyId: string, category: string): Promise<void> {
  if (isAdminDemoCompanyId(companyId)) return
  const kill = String(category || "").trim()
  if (!kill) return
  const cur = await fetchChecklistTypesFromDb(companyId)
  const next = cur.filter((c) => String(c).trim() !== kill)
  await saveCompanySectionSettings(companyId, null, null, CHECKLIST_TYPES_SECTION, {
    categories: next.length ? next : [...DEFAULT_CHECKLIST_TYPE_NAMES],
  })
}

// ---------------------------------------------------------------------------
// Checklist completions (Checklist History)
// ---------------------------------------------------------------------------

export const fetchChecklistCompletionsFromDb: typeof firebaseProvider.fetchChecklistCompletionsFromDb = async (path: string) => {
  // Path looks like:
  // - companies/{companyId}/data/company/checklistCompletions
  // - companies/{companyId}/sites/{siteId}/data/company/checklistCompletions
  // - companies/{companyId}/sites/{siteId}/subsites/{subsiteId}/checklistCompletions
  const parts = String(path || "").split("/").filter(Boolean)
  const companyId = parts[1] || null
  const siteIdx = parts.indexOf("sites")
  const subIdx = parts.indexOf("subsites")
  const siteId = siteIdx >= 0 ? parts[siteIdx + 1] : null
  const subsiteId = subIdx >= 0 ? parts[subIdx + 1] : null
  if (!companyId) return []
  if (isAdminDemoCompanyId(companyId)) {
    const m = await loadDemoModule()
    return m.getAdminDemoChecklistCompletions(siteId, subsiteId).map((row: any) => normalizeChecklistCompletionRecord(row))
  }

  const result: any = await authedDataFetch(
    `/company/checklistCompletions${query({
      companyId,
      siteId: siteId || undefined,
      subsiteId: subsiteId || undefined,
    })}`,
    { method: "GET" },
  )
  return (result?.rows || []).map((r: any) => normalizeChecklistCompletionRecord(r))
}

export const createChecklistCompletionInDb: typeof firebaseProvider.createChecklistCompletionInDb = async (path: string, completion: any) => {
  const parts = String(path || "").split("/").filter(Boolean)
  const companyId = parts[1] || null
  const siteIdx = parts.indexOf("sites")
  const subIdx = parts.indexOf("subsites")
  const siteId = siteIdx >= 0 ? parts[siteIdx + 1] : null
  const subsiteId = subIdx >= 0 ? parts[subIdx + 1] : null
  if (!companyId) throw new Error("Missing companyId for completion")

  const now = Date.now()
  const id = String(completion?.id || completion?.completionID || globalThis.crypto?.randomUUID?.() || `completion:${now}`)
  const payload = { ...(completion || {}), id }
  await authedDataFetch(`/company/checklistCompletions/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({
      data: {
        id,
        company_id: companyId,
        site_id: siteId || null,
        subsite_id: subsiteId || null,
        checklist_id: completion?.checklistId || completion?.checklistID || null,
        completion_id: completion?.completionId || completion?.completionID || null,
        payload,
        created_at: now,
        updated_at: now,
      },
    }),
  })
  return payload
}

export const deleteChecklistCompletionFromDb: typeof firebaseProvider.deleteChecklistCompletionFromDb = async (
  path: string,
  _checklistId: string,
  completionId: string,
) => {
  void path
  void _checklistId
  if (!completionId) return
  await authedDataFetch(`/company/checklistCompletions/${encodeURIComponent(completionId)}`, { method: "DELETE" })
}

// ---------------------------------------------------------------------------
// Company contract management
// ---------------------------------------------------------------------------

export const fetchContractTemplates: typeof firebaseProvider.fetchContractTemplates = async (companyId: string) => {
  if (isAdminDemoCompanyId(companyId)) return {}
  return await getCompanyContractTemplates(companyId)
}

export const saveContractTemplate: typeof firebaseProvider.saveContractTemplate = async (companyId: string, template: any) => {
  if (isAdminDemoCompanyId(companyId)) {
    return String(template?.id || `contract-template:${Date.now()}`)
  }
  const current = await getCompanyContractTemplates(companyId)
  const id = String(template?.id || globalThis.crypto?.randomUUID?.() || `contract-template:${Date.now()}`)
  const next = {
    ...current,
    [id]: {
      ...(current[id] || {}),
      ...(template || {}),
      id,
      updatedAt: Date.now(),
      createdAt: current[id]?.createdAt || template?.createdAt || Date.now(),
    },
  }
  await saveCompanyContractTemplates(companyId, next)
  return id
}

export const deleteContractTemplate: typeof firebaseProvider.deleteContractTemplate = async (
  companyId: string,
  templateId: string,
) => {
  if (isAdminDemoCompanyId(companyId)) return
  const current = await getCompanyContractTemplates(companyId)
  if (!current[templateId]) return
  const next = { ...current }
  delete next[templateId]
  await saveCompanyContractTemplates(companyId, next)
}

export const fetchContracts: typeof firebaseProvider.fetchContracts = async (companyId: string) => {
  if (isAdminDemoCompanyId(companyId)) return {}
  const result: any = await authedDataFetch(
    `/company/reports${query({ companyId, reportType: CONTRACT_REPORT_TYPE })}`,
    { method: "GET" },
  )
  const rows = (result?.rows || []) as any[]
  return Object.fromEntries(
    rows.map((row) => {
      const normalized = normalizeCompanyContractRow(row)
      return [normalized.id, normalized]
    }),
  )
}

export const saveContract: typeof firebaseProvider.saveContract = async (companyId: string, contract: any) => {
  if (isAdminDemoCompanyId(companyId)) {
    return String(contract?.id || `contract:${Date.now()}`)
  }
  const id = String(contract?.id || globalThis.crypto?.randomUUID?.() || `contract:${Date.now()}`)
  const nowTs = Date.now()
  await authedDataFetch(`/company/reports/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify({
      data: {
        id,
        company_id: companyId,
        site_id: null,
        subsite_id: null,
        report_type: CONTRACT_REPORT_TYPE,
        payload: {
          ...(contract || {}),
          id,
          updatedAt: nowTs,
          createdAt: contract?.createdAt || nowTs,
        },
        created_at: contract?.createdAt || nowTs,
        updated_at: nowTs,
      },
    }),
  })
  return id
}

export const updateContractField: typeof firebaseProvider.updateContractField = async (
  companyId: string,
  contractId: string,
  field: string,
  value: any,
) => {
  if (isAdminDemoCompanyId(companyId) || !contractId) return
  const existing: any = await authedDataFetch(
    `/company/reports/${encodeURIComponent(contractId)}${query({ companyId })}`,
    { method: "GET" },
  ).catch(() => null)
  const row = existing?.row || null
  const payload = {
    ...(row?.payload || {}),
    id: contractId,
    [field]: value,
    updatedAt: Date.now(),
  }
  await authedDataFetch(`/company/reports/${encodeURIComponent(contractId)}`, {
    method: "PUT",
    body: JSON.stringify({
      data: {
        id: contractId,
        company_id: companyId,
        site_id: null,
        subsite_id: null,
        report_type: CONTRACT_REPORT_TYPE,
        payload,
        created_at: row?.created_at || payload.createdAt || Date.now(),
        updated_at: Date.now(),
      },
    }),
  })
}
