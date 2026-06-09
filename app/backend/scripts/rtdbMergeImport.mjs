/**
 * Merge Firebase Realtime Database JSON exports and upsert scoped rows into Supabase
 * (same shape as ops-router: id, company_id, site_id, subsite_id, payload, created_at, updated_at).
 *
 * Security:
 *   - Never commit real RTDB exports or .env with service role keys.
 *   - Scrub secrets from exports before sharing (your sample contained mail credentials under _server).
 *
 * Merge: deep-merge `base` then `overlay` (overlay wins on leaf conflicts). Arrays are replaced by overlay if present.
 *
 * Usage (PowerShell, from repo root):
 *   $env:SUPABASE_URL = "https://YOUR_PROJECT.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY = "YOUR_SERVICE_ROLE_KEY"
 *   node --max-old-space-size=8192 app/backend/scripts/rtdbMergeImport.mjs `
 *     --base "stop-stock-a22f5-default-rtdb-export.json" `
 *     --overlay "stop-stock-a22f5-default-rtdb-export (1).json" `
 *     --write-merged "merged-rtdb.json" `
 *     --dry-run
 *
 * Upload (same env vars, no --dry-run):
 *   node --max-old-space-size=8192 app/backend/scripts/rtdbMergeImport.mjs `
 *     --base "stop-stock-a22f5-default-rtdb-export.json" `
 *     --overlay "stop-stock-a22f5-default-rtdb-export (1).json" `
 *     --import --batch 200
 *
 * Stock-only (default). Also: --include-hr --include-finance --include-bookings --include-settings --include-invites.
 * Company tree imports with --import (or --import-company). Pass --audit to compare counts vs Supabase.
 */

import fs from "node:fs"
import path from "node:path"
import process from "node:process"
import { fileURLToPath } from "node:url"
import { createClient } from "@supabase/supabase-js"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, "../../..")

const STOCK_FB_KEY_TO_TABLE = {
  products: "stock_products",
  items: "stock_items",
  measures: "stock_measures",
  suppliers: "stock_suppliers",
  purchases: "stock_purchases",
  purchaseOrders: "purchase_orders",
  counts: "stock_counts",
  stockCounts: "stock_counts",
  locations: "stock_locations",
  transfers: "stock_transfers",
  stockTransfers: "stock_transfers",
  courses: "stock_courses",
  categories: "product_categories",
  subcategories: "product_categories",
  salesDivisions: "product_categories",
  parProfiles: "par_level_profiles",
  parLevelProfiles: "par_level_profiles",
  parLevels: "par_level_profiles",
}

const CATEGORY_KIND_BY_FB_KEY = {
  categories: "Category",
  subcategories: "Subcategory",
  salesDivisions: "SaleDivision",
}

const HR_FB_KEY_TO_TABLE = {
  employees: "employees",
  roles: "roles",
  departments: "departments",
  schedules: "schedules",
  attendances: "attendances",
  timeOffs: "time_off_requests",
  time_offs: "time_off_requests",
  timeOffRequests: "time_off_requests",
  payrolls: "payroll_runs",
  contracts: "hr_contracts",
}

const FINANCE_FB_KEY_TO_TABLE = {
  accounts: "finance_accounts",
  transactions: "finance_transactions",
  bills: "finance_bills",
  invoices: "finance_invoices",
  contacts: "finance_contacts",
  budgets: "finance_budgets",
  payments: "finance_payments",
}

const UPSERT_ON_CONFLICT = {
  companies: "id",
  companies_directory: "id",
  company_sites: "company_id,id",
  company_subsites: "company_id,site_id,id",
  company_user_memberships: "company_id,user_id",
  site_invites: "id",
  employee_join_codes: "code",
}

const TABLES_WITH_BASE_PATH = new Set([
  "finance_accounts",
  "finance_bills",
  "finance_budgets",
  "finance_contacts",
  "finance_invoices",
  "finance_payments",
  "finance_transactions",
])

/** Must match ops-router PAYLOAD_JSON_TABLES — GET lists filter by base_path. */
const PAYLOAD_JSON_TABLES = new Set([
  "employees",
  "departments",
  "roles",
  "schedules",
  "attendances",
  "time_off_requests",
  "payroll_runs",
])

function tableNeedsBasePath(table) {
  return TABLES_WITH_BASE_PATH.has(table) || PAYLOAD_JSON_TABLES.has(table)
}

const COMPANY_OMIT = new Set(["sites", "users", "data", "siteInvites", "employeeJoinCodes"])
const SITE_OMIT = new Set(["subsites", "data"])
const SUBSITE_OMIT = new Set(["data"])

/** Unmapped module collections → settings_kv (legacy RTDB paths). */
const MODULE_GENERIC_SETTINGS = {
  finance: [{ source: "daily_forecasts", targets: ["daily_forecasts", "dailyForecasts"] }],
  bookings: ["types", "tags", "preorderProfiles", "statuses", "tables", "bookings"],
  hr: [
    "trainings",
    "warnings",
    "jobs",
    "candidates",
    "interviews",
    "contractTemplates",
    "announcements",
    "benefits",
    "performanceReviews",
    "analytics",
  ],
}

function parseArgs(argv) {
  const o = {
    base: null,
    overlay: null,
    writeMerged: null,
    dryRun: false,
    import: false,
    batch: 150,
    includeHr: false,
    includeFinance: false,
    includeBookings: false,
    includeSettings: false,
    includeInvites: false,
    importCompany: false,
    audit: false,
    backfillHrBasePath: false,
    merged: null,
  }
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a === "--dry-run") o.dryRun = true
    else if (a === "--import") o.import = true
    else if (a === "--include-hr") o.includeHr = true
    else if (a === "--include-finance") o.includeFinance = true
    else if (a === "--include-bookings") o.includeBookings = true
    else if (a === "--include-settings") o.includeSettings = true
    else if (a === "--include-invites") o.includeInvites = true
    else if (a === "--import-company") o.importCompany = true
    else if (a === "--audit") o.audit = true
    else if (a === "--backfill-hr-base-path") o.backfillHrBasePath = true
    else if (a === "--base") o.base = argv[++i]
    else if (a === "--overlay") o.overlay = argv[++i]
    else if (a === "--write-merged") o.writeMerged = argv[++i]
    else if (a === "--merged") o.merged = argv[++i]
    else if (a === "--batch") o.batch = Number(argv[++i]) || 150
  }
  if (o.import) o.importCompany = true
  return o
}

function isPlainObject(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x)
}

function deepMergeOverlay(base, overlay) {
  if (!isPlainObject(base)) return structuredClone(overlay)
  if (!isPlainObject(overlay)) return structuredClone(base)
  const out = { ...base }
  for (const [k, v] of Object.entries(overlay)) {
    if (isPlainObject(v) && isPlainObject(out[k])) {
      out[k] = deepMergeOverlay(out[k], v)
    } else {
      out[k] = v
    }
  }
  return out
}

function readJson(p) {
  const abs = path.isAbsolute(p) ? p : path.join(repoRoot, p)
  const raw = fs.readFileSync(abs, "utf8")
  return JSON.parse(raw)
}

function toMillis(v, fallback = Date.now()) {
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string") {
    if (/^\d+$/.test(v)) return Number.parseInt(v, 10)
    const t = Date.parse(v)
    if (!Number.isNaN(t)) return t
  }
  return fallback
}

/** Flatten legacy double-nesting: data.stock.data.stock → merge children into one object */
function flattenStockNode(stockRoot) {
  if (!isPlainObject(stockRoot)) return {}
  let s = { ...stockRoot }
  while (isPlainObject(s.data) && isPlainObject(s.data.stock)) {
    const inner = s.data.stock
    const { data: _d, ...rest } = s
    s = { ...rest, ...inner }
  }
  return s
}

function parseScopeFromParts(parts) {
  // parts like ['companies','CID','sites','SID','subsites','SSID','data','stock']
  const out = { companyId: null, siteId: null, subsiteId: null }
  for (let i = 0; i < parts.length - 1; i++) {
    if (parts[i] === "companies") out.companyId = parts[i + 1] || null
    if (parts[i] === "sites") out.siteId = parts[i + 1] || null
    if (parts[i] === "subsites") out.subsiteId = parts[i + 1] || null
  }
  return out
}

function* walkDataModules(root, moduleName) {
  const stack = [{ node: root, parts: [] }]
  while (stack.length) {
    const { node, parts } = stack.pop()
    if (!isPlainObject(node)) continue
    const endsDataModule =
      parts.length >= 2 &&
      parts[parts.length - 2] === "data" &&
      parts[parts.length - 1] === moduleName
    if (endsDataModule) {
      yield { scope: parseScopeFromParts(parts), data: node, parts: [...parts] }
    }
    for (const [k, v] of Object.entries(node)) {
      if (!isPlainObject(v)) continue
      stack.push({ node: v, parts: [...parts, k] })
    }
  }
}

function getScopedModulePath(scope, moduleName) {
  const { companyId, siteId, subsiteId } = scope
  const companyRoot = `companies/${companyId}`
  if (siteId && subsiteId) {
    return `${companyRoot}/sites/${siteId}/subsites/${subsiteId}/data/${moduleName}`
  }
  if (siteId) return `${companyRoot}/sites/${siteId}/data/${moduleName}`
  return `${companyRoot}/data/${moduleName}`
}

function parseLegacyPath(p) {
  if (!p) return {}
  const parts = String(p).split("/").filter(Boolean)
  const out = {}
  for (let i = 0; i < parts.length - 1; i++) {
    const seg = parts[i]
    const next = parts[i + 1]
    if (seg === "companies") out.companyId = next
    else if (seg === "sites") out.siteId = next
    else if (seg === "subsites") out.subsiteId = next
  }
  return out
}

function flattenSettingsTree(node, basePath) {
  const rows = []
  const now = Date.now()
  const walk = (value, path) => {
    if (value === null || value === undefined) return
    const parsed = parseLegacyPath(path)
    if (typeof value !== "object") {
      rows.push({
        id: path,
        company_id: parsed.companyId || null,
        site_id: parsed.siteId || null,
        subsite_id: parsed.subsiteId || null,
        payload: { value },
        created_at: now,
        updated_at: now,
      })
      return
    }
    rows.push({
      id: path,
      company_id: parsed.companyId || null,
      site_id: parsed.siteId || null,
      subsite_id: parsed.subsiteId || null,
      payload: value,
      created_at: now,
      updated_at: now,
    })
    for (const [k, v] of Object.entries(value)) {
      walk(v, `${path}/${k}`)
    }
  }
  walk(node, basePath)
  return rows
}

function buildModuleGenericSettingsRows(data, scope, moduleName, collections) {
  if (!isPlainObject(data)) return []
  const rows = []
  const basePath = getScopedModulePath(scope, moduleName)
  for (const descriptor of collections) {
    const sourceKey = typeof descriptor === "string" ? descriptor : descriptor.source
    const targetKeys = typeof descriptor === "string" ? [descriptor] : descriptor.targets
    const payload = data[sourceKey]
    if (!isPlainObject(payload)) continue
    for (const targetKey of targetKeys) {
      rows.push(...flattenSettingsTree(payload, `${basePath}/${targetKey}`))
    }
  }
  return rows
}

function collectModuleSettingsRows(merged, moduleName) {
  const collections = MODULE_GENERIC_SETTINGS[moduleName]
  if (!collections) return []
  const rows = []
  for (const { scope, data } of walkDataModules(merged, moduleName)) {
    const flat = moduleName === "stock" ? flattenStockNode(data) : data
    rows.push(...buildModuleGenericSettingsRows(flat, scope, moduleName, collections))
  }
  return rows
}

function collectCompanySettingsRows(merged) {
  const rows = []
  for (const [companyId, companyNode] of Object.entries(merged.companies || {})) {
    if (!isPlainObject(companyNode)) continue
    if (isPlainObject(companyNode.settings)) {
      rows.push(...flattenSettingsTree(companyNode.settings, `companies/${companyId}/settings`))
    }
    for (const [siteId, siteNode] of Object.entries(companyNode.sites || {})) {
      if (!isPlainObject(siteNode)) continue
      if (isPlainObject(siteNode.settings)) {
        rows.push(...flattenSettingsTree(siteNode.settings, `companies/${companyId}/sites/${siteId}/settings`))
      }
      for (const [subsiteId, subsiteNode] of Object.entries(siteNode.subsites || {})) {
        if (isPlainObject(subsiteNode?.settings)) {
          rows.push(
            ...flattenSettingsTree(
              subsiteNode.settings,
              `companies/${companyId}/sites/${siteId}/subsites/${subsiteId}/settings`,
            ),
          )
        }
      }
    }
  }
  return rows
}

function collectAllSettingsRows(merged, flags) {
  const chunks = []
  if (flags.includeSettings) chunks.push(...collectCompanySettingsRows(merged))
  if (flags.includeFinance) chunks.push(...collectModuleSettingsRows(merged, "finance"))
  if (flags.includeHr) chunks.push(...collectModuleSettingsRows(merged, "hr"))
  if (flags.includeBookings) chunks.push(...collectModuleSettingsRows(merged, "bookings"))
  return dedupeRows("settings_kv", chunks)
}

function collectSiteInvites(merged) {
  const rows = []
  const now = Date.now()
  const pushInvite = (id, v, defaultCompanyId = null) => {
    if (!isPlainObject(v)) return
    const inviteId = String(v.inviteID || v.inviteId || v.id || id)
    const created = toMillis(v.createdAt ?? v.created_at ?? v.invitedAt ?? v.invited_at, now)
    const updated = toMillis(v.updatedAt ?? v.updated_at, created)
    rows.push({
      id: inviteId,
      code: String(v.code || inviteId),
      email: v.email ?? null,
      company_id: v.companyID || v.companyId || v.company_id || defaultCompanyId || null,
      company_name: v.companyName || v.company_name || null,
      site_id: v.siteID || v.siteId || v.site_id || null,
      site_name: v.siteName || v.site_name || null,
      subsite_id: v.subsiteID || v.subsiteId || v.subsite_id || null,
      subsite_name: v.subsiteName || v.subsite_name || null,
      role: typeof v.role === "object" ? membershipRoleString(v.role) : v.role ?? null,
      department: v.department ?? null,
      invited_by: v.invitedBy || v.invited_by || null,
      invited_by_name: v.invitedByName || v.invited_by_name || null,
      invited_at: toMillis(v.invitedAt ?? v.invited_at, null),
      expires_at: toMillis(v.expiresAt ?? v.expires_at, null),
      status: v.status || "pending",
      accepted_by: v.acceptedBy || v.accepted_by || null,
      accepted_at: toMillis(v.acceptedAt ?? v.accepted_at, null),
      created_at: created,
      updated_at: updated,
    })
  }
  for (const [id, v] of Object.entries(merged.siteInvites || {})) pushInvite(id, v)
  for (const [companyId, companyNode] of Object.entries(merged.companies || {})) {
    if (!isPlainObject(companyNode?.siteInvites)) continue
    for (const [id, v] of Object.entries(companyNode.siteInvites)) pushInvite(id, v, companyId)
  }
  return dedupeRows("site_invites", rows)
}

function collectEmployeeJoinCodes(merged) {
  const rows = []
  const now = Date.now()
  const pushCode = (code, v, defaultCompanyId = null) => {
    if (!isPlainObject(v)) return
    const codeStr = String(v.code || code)
    if (!codeStr) return
    const created = toMillis(v.createdAt ?? v.created_at, now)
    rows.push({
      code: codeStr,
      company_id: v.companyID || v.companyId || v.company_id || defaultCompanyId || null,
      site_id: v.siteID || v.siteId || v.site_id || null,
      subsite_id: v.subsiteID || v.subsiteId || v.subsite_id || null,
      employee_id: v.employeeID || v.employeeId || v.employee_id || null,
      role_id: v.roleID || v.roleId || v.role_id || null,
      created_at: created,
      expires_at: toMillis(v.expiresAt ?? v.expires_at, null),
      revoked: Boolean(v.revoked),
      accepted_by: v.acceptedBy || v.accepted_by || null,
      accepted_at: toMillis(v.acceptedAt ?? v.accepted_at, null),
    })
  }
  for (const [code, v] of Object.entries(merged.joinCodes || {})) pushCode(code, v)
  for (const [companyId, companyNode] of Object.entries(merged.companies || {})) {
    if (!isPlainObject(companyNode?.employeeJoinCodes)) continue
    for (const [code, v] of Object.entries(companyNode.employeeJoinCodes)) pushCode(code, v, companyId)
  }
  return dedupeRows("employee_join_codes", rows)
}

function buildRowsForMapRecords(table, scope, mapObj, categoryKind, basePath = null) {
  const rows = []
  if (!isPlainObject(mapObj)) return rows
  const { companyId, siteId, subsiteId } = scope
  if (!companyId) return rows
  for (const [fid, rec] of Object.entries(mapObj)) {
    if (!isPlainObject(rec)) continue
    const id = String(rec.id || fid)
    const payload = categoryKind ? { ...rec, id, kind: rec.kind || categoryKind } : { ...rec, id }
    const created = toMillis(rec.createdAt ?? rec.created_at, Date.now())
    const updated = toMillis(rec.updatedAt ?? rec.updated_at, created)
    const row = {
      id,
      company_id: companyId,
      site_id: siteId,
      subsite_id: subsiteId,
      payload,
      created_at: created,
      updated_at: updated,
    }
    if (basePath) row.base_path = basePath
    rows.push(row)
  }
  return rows
}

function collectModuleRows(merged, moduleName, fbKeyToTable, includeCategoryKind) {
  const byTable = new Map()
  for (const { scope, data } of walkDataModules(merged, moduleName)) {
    const flat = moduleName === "stock" ? flattenStockNode(data) : data
    const scopeBasePath = getScopedModulePath(scope, moduleName)
    for (const [fbKey, table] of Object.entries(fbKeyToTable)) {
      if (!Object.prototype.hasOwnProperty.call(flat, fbKey)) continue
      const chunk = flat[fbKey]
      const kind = includeCategoryKind ? CATEGORY_KIND_BY_FB_KEY[fbKey] : null
      const basePath = tableNeedsBasePath(table) ? scopeBasePath : null
      const rows = buildRowsForMapRecords(table, scope, chunk, kind, basePath)
      if (!rows.length) continue
      if (!byTable.has(table)) byTable.set(table, [])
      byTable.get(table).push(...rows)
    }
  }
  return byTable
}

function dedupeRows(table, rows) {
  const seen = new Map()
  for (const r of rows) {
    let k
    if (table === "company_user_memberships") {
      k = `${r.company_id}|${r.user_id}`
    } else if (table === "companies" || table === "companies_directory") {
      k = r.id
    } else if (table === "company_sites") {
      k = `${r.company_id}|${r.id}`
    } else if (table === "company_subsites") {
      k = `${r.company_id}|${r.site_id}|${r.id}`
    } else if (table === "settings_kv" || table === "site_invites") {
      k = r.id
    } else if (table === "employee_join_codes") {
      k = r.code
    } else if (r.base_path) {
      k = `${r.base_path}|${r.id}`
    } else {
      k = `${r.company_id}|${r.site_id || ""}|${r.subsite_id || ""}|${r.id}`
    }
    seen.set(k, r)
  }
  return Array.from(seen.values())
}

function omitChildren(obj, omitSet) {
  if (!isPlainObject(obj)) return {}
  const out = {}
  for (const [k, v] of Object.entries(obj)) {
    if (omitSet.has(k)) continue
    out[k] = v
  }
  return out
}

function resolveDisplayName(payload, fallbackId) {
  const name =
    payload?.companyName ||
    payload?.name ||
    payload?.legalName ||
    payload?.displayName ||
    payload?.label ||
    ""
  return String(name || fallbackId || "").trim() || String(fallbackId || "")
}

function membershipRoleString(role) {
  if (role == null) return null
  if (typeof role === "string") return role
  if (isPlainObject(role)) {
    return String(role.name || role.label || role.id || "").trim() || null
  }
  return String(role)
}

function collectCompanyHierarchy(merged) {
  const companies = []
  const sites = []
  const subsites = []
  const directory = []
  const now = Date.now()

  for (const [companyId, companyNode] of Object.entries(merged.companies || {})) {
    if (!isPlainObject(companyNode)) continue
    const companyPayload = { id: companyId, ...omitChildren(companyNode, COMPANY_OMIT) }
    const created = toMillis(companyNode.createdAt ?? companyNode.created_at, now)
    const updated = toMillis(companyNode.updatedAt ?? companyNode.updated_at, created)
    companies.push({
      id: companyId,
      payload: companyPayload,
      created_at: created,
      updated_at: updated,
    })
    directory.push({
      id: companyId,
      display_name: resolveDisplayName(companyPayload, companyId),
      payload: { companyName: resolveDisplayName(companyPayload, companyId) },
      created_at: created,
      updated_at: updated,
    })

    for (const [siteId, siteNode] of Object.entries(companyNode.sites || {})) {
      if (!isPlainObject(siteNode)) continue
      const sitePayload = { id: siteId, ...omitChildren(siteNode, SITE_OMIT) }
      const siteCreated = toMillis(siteNode.createdAt ?? siteNode.created_at, created)
      const siteUpdated = toMillis(siteNode.updatedAt ?? siteNode.updated_at, siteCreated)
      sites.push({
        id: siteId,
        company_id: companyId,
        payload: sitePayload,
        created_at: siteCreated,
        updated_at: siteUpdated,
      })

      for (const [subsiteId, subsiteNode] of Object.entries(siteNode.subsites || {})) {
        if (!isPlainObject(subsiteNode)) continue
        const subsitePayload = { id: subsiteId, ...omitChildren(subsiteNode, SUBSITE_OMIT) }
        const subCreated = toMillis(subsiteNode.createdAt ?? subsiteNode.created_at, siteCreated)
        const subUpdated = toMillis(subsiteNode.updatedAt ?? subsiteNode.updated_at, subCreated)
        subsites.push({
          id: subsiteId,
          company_id: companyId,
          site_id: siteId,
          payload: subsitePayload,
          created_at: subCreated,
          updated_at: subUpdated,
        })
      }
    }
  }

  return {
    companies: dedupeRows("companies", companies),
    sites: dedupeRows("company_sites", sites),
    subsites: dedupeRows("company_subsites", subsites),
    directory: dedupeRows("companies_directory", directory),
  }
}

function collectMemberships(merged) {
  const rows = []
  const now = Date.now()
  for (const [companyId, companyNode] of Object.entries(merged.companies || {})) {
    if (!isPlainObject(companyNode?.users)) continue
    for (const [userId, mem] of Object.entries(companyNode.users)) {
      if (!isPlainObject(mem)) continue
      const joined = toMillis(mem.joinedAt ?? mem.joined_at, now)
      const roleStr = membershipRoleString(mem.role)
      rows.push({
        company_id: companyId,
        user_id: userId,
        role: roleStr,
        department: mem.department ?? null,
        access_level: mem.accessLevel ?? mem.access_level ?? roleStr,
        site_id: mem.siteId ?? mem.site_id ?? null,
        subsite_id: mem.subsiteId ?? mem.subsite_id ?? null,
        assigned_sites: Array.isArray(mem.assignedSites)
          ? mem.assignedSites
          : Array.isArray(mem.assigned_sites)
            ? mem.assigned_sites
            : [],
        assigned_subsites: Array.isArray(mem.assignedSubsites)
          ? mem.assignedSubsites
          : Array.isArray(mem.assigned_subsites)
            ? mem.assigned_subsites
            : [],
        joined_at: joined,
        is_default: Boolean(mem.isDefault ?? mem.is_default),
        data: mem,
        created_at: joined,
        updated_at: toMillis(mem.updatedAt ?? mem.updated_at, joined),
      })
    }
  }
  return dedupeRows("company_user_memberships", rows)
}

async function countTable(sb, table) {
  const { count, error } = await sb.from(table).select("*", { count: "exact", head: true })
  if (error) return { count: null, error: error.message }
  return { count: count ?? 0, error: null }
}

async function runAudit(sb, rtdbCounts, dbCounts) {
  console.log("\n--- Audit: RTDB (merged export) vs Supabase ---")
  const lines = []
  for (const [label, rtdbN] of Object.entries(rtdbCounts)) {
    const db = dbCounts[label]
    const dbN = db?.count
    const status =
      dbN == null ? "?" : dbN === rtdbN ? "ok" : dbN < rtdbN ? "LOW" : dbN > rtdbN ? "HIGH" : "ok"
    lines.push({ label, rtdb: rtdbN, db: dbN ?? "err", status, err: db?.error })
  }
  lines.sort((a, b) => a.label.localeCompare(b.label))
  for (const l of lines) {
    const extra = l.err ? ` (${l.err})` : l.status !== "ok" ? ` [${l.status}]` : ""
    console.log(`  ${l.label.padEnd(28)} rtdb=${String(l.rtdb).padStart(5)}  db=${String(l.db).padStart(5)}${extra}`)
  }
}

/** Tables that store document body in `value` instead of `payload` (matches Supabase HR provider). */
const TABLES_USE_VALUE_COLUMN = new Set(["hr_contracts"])

function rowForTable(table, row) {
  if (!TABLES_USE_VALUE_COLUMN.has(table)) return row
  const { payload, ...rest } = row
  return { ...rest, value: payload }
}

function isMissingTableError(error) {
  const msg = String(error?.message || error || "").toLowerCase()
  return (
    msg.includes("could not find the table") ||
    msg.includes("schema cache") ||
    msg.includes("relation") && msg.includes("does not exist")
  )
}

async function backfillHrBasePaths(sb) {
  const tables = [...PAYLOAD_JSON_TABLES]
  for (const table of tables) {
    let updated = 0
    let from = 0
    const pageSize = 200
    while (true) {
      const { data, error } = await sb
        .from(table)
        .select("id,company_id,site_id,subsite_id")
        .is("base_path", null)
        .range(from, from + pageSize - 1)
      if (error) {
        if (isMissingTableError(error)) break
        throw new Error(`${table} backfill: ${error.message}`)
      }
      if (!data?.length) break
      for (const row of data) {
        const base_path = getScopedModulePath(
          {
            companyId: row.company_id,
            siteId: row.site_id,
            subsiteId: row.subsite_id,
          },
          "hr",
        )
        const { error: upErr } = await sb.from(table).update({ base_path }).eq("id", row.id)
        if (upErr) throw new Error(`${table} update ${row.id}: ${upErr.message}`)
        updated++
      }
      if (data.length < pageSize) break
      from += pageSize
    }
    if (updated) console.log(`Backfilled base_path on ${table}: ${updated} rows`)
  }
}

async function upsertBatches(sb, table, rows, batchSize) {
  const onConflict = UPSERT_ON_CONFLICT[table] || "id"
  for (let i = 0; i < rows.length; i += batchSize) {
    const slice = rows.slice(i, i + batchSize).map((r) => rowForTable(table, r))
    const { error } = await sb.from(table).upsert(slice, { onConflict })
    if (error) {
      if (isMissingTableError(error)) {
        console.warn(`Skipping ${table}: table not in linked Supabase project (${error.message})`)
        return
      }
      throw new Error(`${table}: ${error.message}`)
    }
  }
}

async function main() {
  const args = parseArgs(process.argv)
  let merged
  if (args.merged) {
    merged = readJson(args.merged)
  } else {
    if (!args.base) {
      console.error("Provide --base <export.json> [--overlay <newer.json>] or --merged <combined.json>")
      process.exit(1)
    }
    const base = readJson(args.base)
    merged = args.overlay ? deepMergeOverlay(base, readJson(args.overlay)) : base
  }
  if (args.writeMerged) {
    const outPath = path.isAbsolute(args.writeMerged) ? args.writeMerged : path.join(repoRoot, args.writeMerged)
    fs.writeFileSync(outPath, JSON.stringify(merged), "utf8")
    console.log("Wrote merged JSON:", outPath)
  }

  const stockBuckets = collectModuleRows(merged, "stock", STOCK_FB_KEY_TO_TABLE, true)
  const hrBuckets = args.includeHr ? collectModuleRows(merged, "hr", HR_FB_KEY_TO_TABLE, false) : new Map()
  const financeBuckets = args.includeFinance
    ? collectModuleRows(merged, "finance", FINANCE_FB_KEY_TO_TABLE, false)
    : new Map()
  const companyTree = collectCompanyHierarchy(merged)
  const memberships = collectMemberships(merged)
  const settingsRows = collectAllSettingsRows(merged, args)
  const siteInvites = args.includeInvites ? collectSiteInvites(merged) : []
  const joinCodes = args.includeInvites ? collectEmployeeJoinCodes(merged) : []

  const dedupeBuckets = (label, buckets) => {
    let n = 0
    for (const [t, rows] of buckets) {
      const d = dedupeRows(t, rows)
      buckets.set(t, d)
      console.log(`${label} → ${t}: ${d.length} rows`)
      n += d.length
    }
    return n
  }

  let total = dedupeBuckets("stock", stockBuckets)
  if (args.includeHr) total += dedupeBuckets("hr", hrBuckets)
  if (args.includeFinance) total += dedupeBuckets("finance", financeBuckets)

  const settingsEnabled =
    args.includeSettings || args.includeFinance || args.includeHr || args.includeBookings
  if (settingsEnabled) {
    console.log(`settings → settings_kv: ${settingsRows.length} rows`)
    total += settingsRows.length
  }
  if (args.includeInvites) {
    console.log(`invites → site_invites: ${siteInvites.length} rows`)
    console.log(`invites → employee_join_codes: ${joinCodes.length} rows`)
    total += siteInvites.length + joinCodes.length
  }

  if (args.importCompany || args.dryRun) {
    console.log(`company → companies: ${companyTree.companies.length} rows`)
    console.log(`company → company_sites: ${companyTree.sites.length} rows`)
    console.log(`company → company_subsites: ${companyTree.subsites.length} rows`)
    console.log(`company → companies_directory: ${companyTree.directory.length} rows`)
    console.log(`company → company_user_memberships: ${memberships.length} rows`)
    total +=
      companyTree.companies.length +
      companyTree.sites.length +
      companyTree.subsites.length +
      companyTree.directory.length +
      memberships.length
  }

  const rtdbAuditCounts = {
    companies: companyTree.companies.length,
    company_sites: companyTree.sites.length,
    company_subsites: companyTree.subsites.length,
    companies_directory: companyTree.directory.length,
    company_user_memberships: memberships.length,
  }
  for (const [t, rows] of stockBuckets) rtdbAuditCounts[t] = rows.length
  if (args.includeHr) for (const [t, rows] of hrBuckets) rtdbAuditCounts[t] = rows.length
  if (args.includeFinance) for (const [t, rows] of financeBuckets) rtdbAuditCounts[t] = rows.length
  if (settingsEnabled) rtdbAuditCounts.settings_kv = settingsRows.length
  if (args.includeInvites) {
    rtdbAuditCounts.site_invites = siteInvites.length
    rtdbAuditCounts.employee_join_codes = joinCodes.length
  }

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || ""
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY || ""
  const needSb = args.import || args.audit || args.backfillHrBasePath
  let sb = null
  if (needSb && url && key) {
    sb = createClient(url, key, { auth: { persistSession: false } })
  } else if (needSb && (args.import || args.audit)) {
    console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or VITE_* equivalents) for --import / --audit")
    process.exit(1)
  }

  if (args.audit && sb) {
    const dbCounts = {}
    for (const table of Object.keys(rtdbAuditCounts)) {
      dbCounts[table] = await countTable(sb, table)
    }
    await runAudit(sb, rtdbAuditCounts, dbCounts)
  }

  if (args.backfillHrBasePath && sb && !args.import) {
    await backfillHrBasePaths(sb)
    console.log("Done.")
    return
  }

  if (args.dryRun || !args.import) {
    console.log(`\nDry run / analysis only. Total rows (selected tables): ${total}`)
    if (!args.import) {
      console.log(
        "Pass --import with env vars. Flags: --include-hr --include-finance --include-bookings --include-settings --include-invites.",
      )
    }
    return
  }

  for (const [table, rows] of stockBuckets) {
    if (!rows.length) continue
    console.log(`Upserting ${table} (${rows.length})…`)
    await upsertBatches(sb, table, rows, args.batch)
  }
  for (const [table, rows] of hrBuckets) {
    if (!rows.length) continue
    console.log(`Upserting ${table} (${rows.length})…`)
    await upsertBatches(sb, table, rows, args.batch)
  }
  if (args.includeHr || args.backfillHrBasePath) {
    await backfillHrBasePaths(sb)
  }
  for (const [table, rows] of financeBuckets) {
    if (!rows.length) continue
    console.log(`Upserting ${table} (${rows.length})…`)
    await upsertBatches(sb, table, rows, args.batch)
  }
  if (settingsEnabled && settingsRows.length) {
    console.log(`Upserting settings_kv (${settingsRows.length})…`)
    await upsertBatches(sb, "settings_kv", settingsRows, args.batch)
  }
  if (args.includeInvites) {
    if (siteInvites.length) {
      console.log(`Upserting site_invites (${siteInvites.length})…`)
      await upsertBatches(sb, "site_invites", siteInvites, args.batch)
    }
    if (joinCodes.length) {
      console.log(`Upserting employee_join_codes (${joinCodes.length})…`)
      await upsertBatches(sb, "employee_join_codes", joinCodes, args.batch)
    }
  }
  if (args.importCompany) {
    const companyTables = [
      ["companies", companyTree.companies],
      ["company_sites", companyTree.sites],
      ["company_subsites", companyTree.subsites],
      ["companies_directory", companyTree.directory],
      ["company_user_memberships", memberships],
    ]
    for (const [table, rows] of companyTables) {
      if (!rows.length) continue
      console.log(`Upserting ${table} (${rows.length})…`)
      await upsertBatches(sb, table, rows, args.batch)
    }
  }
  if (args.audit && sb) {
    const dbCounts = {}
    for (const table of Object.keys(rtdbAuditCounts)) {
      dbCounts[table] = await countTable(sb, table)
    }
    await runAudit(sb, rtdbAuditCounts, dbCounts)
  }
  console.log("Done.")
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
