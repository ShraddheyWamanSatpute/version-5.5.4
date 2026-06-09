#!/usr/bin/env node
/**
 * ============================================================================
 * COMPLETE Firebase → Supabase Migration
 * ============================================================================
 *
 * Migrates every module (company, supply, finance, stock, hr, bookings, pos,
 * notifications, messenger, location, product, settings, admin, analytics,
 * content) from the Firebase Realtime Database into the Supabase schema
 * inspected on 2026-04-17 (53 tables).
 *
 * Reads Firebase via the public REST endpoint using a database secret (no
 * firebase-admin install required).
 *
 * Usage:
 *   # Option A: read from a local Firebase JSON export (RECOMMENDED — fastest)
 *   node app/backend/scripts/migrate-all-to-supabase.cjs --file=firebase-export.json
 *
 *   # Option B: read live from Firebase REST (needs secret if rules deny reads)
 *   node app/backend/scripts/migrate-all-to-supabase.cjs
 *
 *   # Filters / modes
 *   node app/backend/scripts/migrate-all-to-supabase.cjs --file=fb.json stock
 *   node app/backend/scripts/migrate-all-to-supabase.cjs --file=fb.json --dry-run
 *
 * Required .env.local vars:
 *   VITE_SUPABASE_URL
 *   VITE_SUPABASE_SERVICE_ROLE_KEY
 *   VITE_FIREBASE_DATABASE_URL       (only for Option B)
 *   FIREBASE_DATABASE_SECRET         (only for Option B, if rules deny reads)
 * ============================================================================
 */

const path = require("path")
const fs = require("fs")
const https = require("https")
const { createClient } = require("@supabase/supabase-js")

// Try both standard locations for .env.local (project root, then app/)
const ENV_CANDIDATES = [
  path.join(__dirname, "../../../.env.local"), // project root
  path.join(__dirname, "../../.env.local"),    // app/.env.local
]
for (const envPath of ENV_CANDIDATES) {
  if (fs.existsSync(envPath)) {
    require("dotenv").config({ path: envPath })
    console.log(`Loaded env from: ${envPath}`)
    break
  }
}

const CONFIG = {
  supabaseUrl: process.env.VITE_SUPABASE_URL,
  supabaseKey: process.env.VITE_SUPABASE_SERVICE_ROLE_KEY,
  firebaseDbUrl: (process.env.VITE_FIREBASE_DATABASE_URL || "").replace(/\/$/, ""),
  firebaseSecret: process.env.FIREBASE_DATABASE_SECRET || null,
}

const args = process.argv.slice(2)
const DRY_RUN = args.includes("--dry-run")
const FILE_ARG = args.find((a) => a.startsWith("--file="))
const FILE_PATH = FILE_ARG ? FILE_ARG.slice("--file=".length) : null
const ONLY_MODULE = args.find((a) => !a.startsWith("--")) || null

if (!CONFIG.supabaseUrl || !CONFIG.supabaseKey) {
  console.error("ERROR: missing env vars (VITE_SUPABASE_URL, VITE_SUPABASE_SERVICE_ROLE_KEY)")
  process.exit(1)
}
if (!FILE_PATH && !CONFIG.firebaseDbUrl) {
  console.error("ERROR: pass --file=<export.json> OR set VITE_FIREBASE_DATABASE_URL")
  process.exit(1)
}

// Load the local Firebase export once (if provided)
let FIREBASE_SNAPSHOT = null
if (FILE_PATH) {
  const abs = path.isAbsolute(FILE_PATH) ? FILE_PATH : path.resolve(process.cwd(), FILE_PATH)
  if (!fs.existsSync(abs)) {
    console.error(`ERROR: file not found: ${abs}`)
    process.exit(1)
  }
  console.log(`Loading Firebase snapshot from: ${abs}`)
  FIREBASE_SNAPSHOT = JSON.parse(fs.readFileSync(abs, "utf8"))
  console.log(`✓ Loaded (${(fs.statSync(abs).size / 1024 / 1024).toFixed(2)} MB)\n`)
}

const supabase = createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

// ---------------------------------------------------------------------------
// Firebase fetch helper
//   - In file mode: resolve path from the loaded snapshot (sync, wrapped in a Promise)
//   - In REST mode: HTTP GET against the Firebase REST endpoint
// ---------------------------------------------------------------------------
function resolveSnapshotPath(p) {
  if (!FIREBASE_SNAPSHOT) return null
  const parts = p.split("/").filter(Boolean)
  let node = FIREBASE_SNAPSHOT
  for (const part of parts) {
    if (node == null || typeof node !== "object") return null
    node = node[part]
  }
  return node == null ? null : node
}

function fbGet(p) {
  if (FIREBASE_SNAPSHOT) {
    return Promise.resolve(resolveSnapshotPath(p))
  }
  const suffix = CONFIG.firebaseSecret ? `?auth=${encodeURIComponent(CONFIG.firebaseSecret)}` : ""
  const url = `${CONFIG.firebaseDbUrl}/${p}.json${suffix}`
  return new Promise((resolve, reject) => {
    const req = https.get(url, (res) => {
      let buf = ""
      res.on("data", (c) => (buf += c))
      res.on("end", () => {
        if (res.statusCode && res.statusCode >= 400) {
          return reject(new Error(`HTTP ${res.statusCode} for ${p}: ${buf.slice(0, 200)}`))
        }
        try { resolve(JSON.parse(buf || "null")) } catch (e) { reject(e) }
      })
    })
    req.on("error", reject)
    req.setTimeout(30000, () => { req.destroy(); reject(new Error(`Timeout for ${p}`)) })
  })
}

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------
const stats = { tables: {}, errors: [] }
function track(table, inserted, err) {
  if (!stats.tables[table]) stats.tables[table] = { inserted: 0, errors: 0 }
  stats.tables[table].inserted += inserted
  if (err) {
    stats.tables[table].errors += 1
    stats.errors.push({ table, error: err })
  }
}

// ---------------------------------------------------------------------------
// Supabase upsert helper
// ---------------------------------------------------------------------------
async function upsert(table, rows) {
  if (!rows.length) return
  if (DRY_RUN) {
    console.log(`    [DRY] would upsert ${rows.length} → ${table}`)
    track(table, rows.length, null)
    return
  }
  const onConflict =
    table === "company_sites"
      ? "company_id,id"
      : table === "company_subsites"
        ? "company_id,site_id,id"
        : table === "employee_join_codes"
          ? "code"
          : "id"
  const chunk = table === "checklist_completions" || table === "settings_kv" ? 75 : 500
  for (let i = 0; i < rows.length; i += chunk) {
    const slice = rows.slice(i, i + chunk)
    let lastErr = null
    for (let attempt = 1; attempt <= 3; attempt++) {
      const { error } = await supabase.from(table).upsert(slice, { onConflict })
      if (!error) {
        lastErr = null
        break
      }
      lastErr = error.message
      if (attempt < 3) await new Promise((r) => setTimeout(r, attempt * 1500))
    }
    if (lastErr) {
      console.error(`    ✗ ${table} (${slice.length} rows): ${lastErr}`)
      track(table, 0, lastErr)
      return
    }
  }
  track(table, rows.length, null)
  console.log(`    ✓ ${table}: ${rows.length} rows`)
}

// Special-case upsert for composite primary keys.
async function upsertCompanyUserMemberships(rows) {
  if (!rows.length) return
  const table = "company_user_memberships"
  if (DRY_RUN) {
    console.log(`    [DRY] would upsert ${rows.length} → ${table}`)
    track(table, rows.length, null)
    return
  }
  const chunk = 500
  for (let i = 0; i < rows.length; i += chunk) {
    const slice = rows.slice(i, i + chunk)
    const { error } = await supabase
      .from(table)
      .upsert(slice, { onConflict: "company_id,user_id" })
    if (error) {
      console.error(`    ✗ ${table} (${slice.length} rows): ${error.message}`)
      track(table, 0, error.message)
      return
    }
  }
  track(table, rows.length, null)
  console.log(`    ✓ ${table}: ${rows.length} rows`)
}

// ---------------------------------------------------------------------------
// Row builders for each table family
// ---------------------------------------------------------------------------
const now = () => Date.now()

// Coerce any timestamp-ish value (number | epoch-string | ISO date string) to epoch ms.
// Returns `fallback` (default: now) for null/undefined/invalid values.
function toMs(v, fallback) {
  if (v == null) return fallback !== undefined ? fallback : now()
  if (typeof v === "number" && Number.isFinite(v)) return v
  if (typeof v === "string") {
    // Pure integer string
    if (/^\d+$/.test(v)) return parseInt(v, 10)
    // ISO or parseable date
    const t = Date.parse(v)
    if (!Number.isNaN(t)) return t
  }
  return fallback !== undefined ? fallback : now()
}

// Standard site-scoped: id, company_id, site_id?, subsite_id?, payload, ts
function buildStd(obj, { companyId, siteId = null, subsiteId = null }) {
  if (!obj || typeof obj !== "object") return []
  return Object.entries(obj)
    .filter(([, v]) => v && typeof v === "object")
    .map(([id, v]) => ({
      id,
      company_id: companyId,
      site_id: siteId,
      subsite_id: subsiteId,
      payload: v,
      created_at: toMs(v.createdAt || v.created_at),
      updated_at: toMs(v.updatedAt || v.updated_at),
    }))
}

function mergeObjectMaps(...sources) {
  const merged = {}
  for (const source of sources) {
    if (!source || typeof source !== "object" || Array.isArray(source)) continue
    Object.assign(merged, source)
  }
  return merged
}

// Finance / payroll_runs add base_path
function buildFinance(obj, scope, basePath) {
  return buildStd(obj, scope).map((r) => ({ ...r, base_path: basePath }))
}

// Supply tables add supply_path
function buildSupply(obj, scope, supplyPath) {
  return buildStd(obj, scope).map((r) => ({ ...r, supply_path: supplyPath }))
}

// supply_client_invites extras: code*, status*, expires_at
function buildSupplyInvites(obj, scope, supplyPath) {
  return buildSupply(obj, scope, supplyPath).map((r) => {
    const exp = r.payload.expiresAt || r.payload.expires_at
    return {
      ...r,
      code: r.payload.code || r.id,
      status: r.payload.status || "pending",
      expires_at: exp ? toMs(exp) : null,
    }
  })
}

// supply_settings: no created_at column, has section*
function buildSupplySettings(obj, scope, supplyPath) {
  if (!obj || typeof obj !== "object") return []
  return Object.entries(obj)
    .filter(([, v]) => v && typeof v === "object")
    .map(([id, v]) => ({
      id,
      company_id: scope.companyId,
      site_id: scope.siteId || null,
      subsite_id: scope.subsiteId || null,
      section: v.section || id,
      payload: v,
      updated_at: toMs(v.updatedAt || v.updated_at),
    }))
}

// supply_supplier_connections: flat schema
function buildSupplyConnections(obj) {
  if (!obj || typeof obj !== "object") return []
  return Object.entries(obj)
    .filter(([, v]) => v && typeof v === "object")
    .map(([id, v]) => ({
      id,
      customer_company_id: v.customerCompanyId || v.customer_company_id,
      supplier_company_id: v.supplierCompanyId || v.supplier_company_id,
      linked_at: toMs(v.linkedAt || v.linked_at),
      updated_at: toMs(v.updatedAt || v.updated_at),
      payload: v,
    }))
    .filter((r) => r.customer_company_id && r.supplier_company_id)
}

function buildHrContracts(obj, { companyId, siteId = null, subsiteId = null }) {
  if (!obj || typeof obj !== "object") return []
  return Object.entries(obj)
    .filter(([, v]) => v && typeof v === "object")
    .map(([id, v]) => ({
      id,
      company_id: companyId,
      site_id: siteId,
      subsite_id: subsiteId,
      value: v,
      created_at: toMs(v.createdAt || v.created_at),
      updated_at: toMs(v.updatedAt || v.updated_at),
    }))
}

// User-scoped tables: adds user_id
function buildUserScoped(obj, scope) {
  return buildStd(obj, scope).map((r) => ({
    ...r,
    user_id: r.payload.userId || r.payload.user_id || r.id,
  }))
}

// location_products: location_id*, product_id*
function buildLocationProducts(obj, scope) {
  return buildStd(obj, scope).map((r) => ({
    ...r,
    location_id: r.payload.locationId || r.payload.location_id,
    product_id: r.payload.productId || r.payload.product_id,
  })).filter((r) => r.location_id && r.product_id)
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

// company_configs
function buildCompanyConfigs(obj, companyId) {
  if (!obj || typeof obj !== "object") return []
  return Object.entries(obj)
    .filter(([, v]) => v && typeof v === "object")
    .map(([id, v]) => ({
      id,
      company_id: companyId,
      config_type: v.configType || v.config_type || id,
      payload: v,
      created_at: toMs(v.createdAt),
      updated_at: toMs(v.updatedAt),
    }))
}

// company_permissions: flat schema w/ user_id, role, permissions
function buildCompanyPermissions(obj, companyId) {
  if (!obj || typeof obj !== "object") return []
  return Object.entries(obj)
    .filter(([, v]) => v && typeof v === "object")
    .map(([id, v]) => ({
      id,
      company_id: companyId,
      user_id: v.userId || v.user_id || id,
      role: v.role || "member",
      permissions: v.permissions || {},
      created_at: toMs(v.createdAt),
      updated_at: toMs(v.updatedAt),
    }))
}

// company_setups: setup_stage*
function buildCompanySetups(obj, companyId) {
  if (!obj || typeof obj !== "object") return []
  return Object.entries(obj)
    .filter(([, v]) => v && typeof v === "object")
    .map(([id, v]) => ({
      id,
      company_id: companyId,
      setup_stage: v.setupStage || v.setup_stage || "complete",
      payload: v,
      created_at: toMs(v.createdAt),
      updated_at: toMs(v.updatedAt),
    }))
}

function buildCompanySites(obj, companyId) {
  if (!obj || typeof obj !== "object") return []
  return Object.entries(obj)
    .filter(([, v]) => v && typeof v === "object")
    .map(([id, v]) => {
      const { data, subsites, ...payload } = v
      return {
        id,
        company_id: companyId,
        payload: Object.keys(payload).length ? payload : (v || {}),
        created_at: toMs(v.createdAt),
        updated_at: toMs(v.updatedAt),
      }
    })
}

function buildCompanySubsites(obj, companyId, siteId) {
  if (!obj || typeof obj !== "object") return []
  return Object.entries(obj)
    .filter(([, v]) => v && typeof v === "object")
    .map(([id, v]) => {
      const { data, ...payload } = v
      return {
        id,
        company_id: companyId,
        site_id: siteId,
        payload: Object.keys(payload).length ? payload : (v || {}),
        created_at: toMs(v.createdAt),
        updated_at: toMs(v.updatedAt),
      }
    })
}

function derivePrimaryCompanyId(user) {
  const direct = user.currentCompanyID || user.companyID || user.companyId || user.company_id
  if (direct) return String(direct)
  const companies = user.companies
  if (Array.isArray(companies)) {
    const first = companies.find((entry) => entry && typeof entry === "object")
    if (first) return String(first.companyID || first.companyId || first.company_id || "unknown")
  }
  if (companies && typeof companies === "object") {
    const firstKey = Object.keys(companies)[0]
    if (!firstKey) return "unknown"
    const firstEntry = companies[firstKey]
    return String((firstEntry && (firstEntry.companyID || firstEntry.companyId || firstEntry.company_id)) || firstKey || "unknown")
  }
  return "unknown"
}

function buildPersonalPayloadFromUser(user) {
  const nested = user?.settings?.personal && typeof user.settings.personal === "object" ? user.settings.personal : {}
  return {
    firstName: user.firstName || "",
    middleName: user.middleName || "",
    lastName: user.lastName || "",
    email: user.email || "",
    phone: user.phone || "",
    jobTitle: user.jobTitle || "",
    avatar: user.avatar || user.photoURL || "",
    address: user.address || user.personal?.address || nested.address || {},
    bankDetails: user.bankDetails || user.personal?.bankDetails || nested.bankDetails || {},
    niNumber: user.niNumber || user.personal?.niNumber || nested.niNumber || "",
    taxCode: user.taxCode || user.personal?.taxCode || nested.taxCode || "",
    emergencyContact: user.emergencyContact || user.personal?.emergencyContact || nested.emergencyContact || {},
    emergencyContacts: user.emergencyContacts || user.personal?.emergencyContacts || nested.emergencyContacts || [],
    ...nested,
  }
}

function buildPreferencesPayloadFromUser(user) {
  const settings = user?.settings && typeof user.settings === "object" ? user.settings : {}
  const nested = settings?.preferences && typeof settings.preferences === "object" ? settings.preferences : {}
  return {
    theme: settings.theme,
    notifications: settings.notifications,
    emailPreferences: settings.emailPreferences,
    language: settings.language,
    dashboardSettings: settings.dashboardSettings,
    ...nested,
  }
}

function buildBusinessPayloadFromCompany(company) {
  const settingsBusiness =
    (company?.settings?.business && typeof company.settings.business === "object" && company.settings.business) ||
    (company?.settings?.company?.business && typeof company.settings.company.business === "object" && company.settings.company.business) ||
    (company?.settings?.company?.businessSettings &&
      typeof company.settings.company.businessSettings === "object" &&
      company.settings.company.businessSettings) ||
    {}
  const businessInfo = company?.businessInfo && typeof company.businessInfo === "object" ? company.businessInfo : {}
  const businessDetails = company?.businessDetails && typeof company.businessDetails === "object" ? company.businessDetails : {}
  const business = company?.business && typeof company.business === "object" ? company.business : {}

  return {
    businessName:
      settingsBusiness.businessName ||
      businessInfo.businessName ||
      businessDetails.businessName ||
      company.businessName ||
      company.companyName ||
      company.legalName ||
      company.name ||
      "",
    businessAddress:
      settingsBusiness.businessAddress ||
      businessInfo.businessAddress ||
      businessDetails.businessAddress ||
      company.businessAddress ||
      company.companyAddress ||
      company.address ||
      "",
    businessPhone:
      settingsBusiness.businessPhone ||
      businessInfo.businessPhone ||
      businessDetails.businessPhone ||
      company.businessPhone ||
      company.companyPhone ||
      "",
    businessEmail:
      settingsBusiness.businessEmail ||
      businessInfo.businessEmail ||
      businessDetails.businessEmail ||
      company.businessEmail ||
      company.companyEmail ||
      "",
    taxNumber:
      settingsBusiness.taxNumber ||
      businessInfo.taxNumber ||
      businessDetails.taxNumber ||
      businessDetails.taxId ||
      company.taxNumber ||
      "",
    businessLogo:
      settingsBusiness.businessLogo ||
      settingsBusiness.logo ||
      businessInfo.businessLogo ||
      businessInfo.logo ||
      company.businessLogo ||
      company.companyLogo ||
      "",
    industry:
      settingsBusiness.industry ||
      businessInfo.industry ||
      businessDetails.industry ||
      company.industry ||
      company.companyIndustry ||
      "",
    ...business,
    ...businessInfo,
    ...businessDetails,
    ...settingsBusiness,
  }
}

function buildChecklistSectionRow(companyId, siteId, subsiteId, checklists) {
  if (!checklists || typeof checklists !== "object" || Array.isArray(checklists)) return null
  const values = Object.values(checklists).filter((value) => value && typeof value === "object")
  if (!values.length) return null
  const timestamps = values.map((value) => toMs(value.updatedAt || value.createdAt, now()))
  const updatedAt = timestamps.length ? Math.max(...timestamps) : now()
  const createdAt = timestamps.length ? Math.min(...timestamps) : updatedAt
  return {
    id: `section:${companyId}:${siteId || "company"}:${subsiteId || ""}:${"checklists"}`,
    company_id: companyId,
    site_id: siteId || null,
    subsite_id: subsiteId || null,
    section: "checklists",
    payload: { checklists },
    created_at: createdAt,
    updated_at: updatedAt,
  }
}

function buildChecklistCompletionRows(companyId, siteId, subsiteId, checklistCompletions) {
  if (!checklistCompletions || typeof checklistCompletions !== "object" || Array.isArray(checklistCompletions)) return []

  const looksLikeChecklistCompletion = (value) =>
    Boolean(
      value &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        (
          value.checklistId ||
          value.checklistID ||
          value.completedAt ||
          value.completedBy ||
          value.responses ||
          value.status ||
          value.startedAt
        ),
    )

  const buildChecklistCompletionRow = (checklistKey, completionId, completion) => {
    if (!completion || typeof completion !== "object" || Array.isArray(completion)) return null

    const payload = {
      ...completion,
      id:
        completion.id ||
        completion.completionId ||
        completion.completionID ||
        completionId ||
        `${checklistKey}:${toMs(completion.completedAt || completion.startedAt || completion.createdAt, now())}`,
      completionId:
        completion.completionId ||
        completion.completionID ||
        completionId ||
        `${checklistKey}:${toMs(completion.completedAt || completion.startedAt || completion.createdAt, now())}`,
      checklistId: completion.checklistId || completion.checklistID || checklistKey,
    }

    const createdAt = toMs(payload.startedAt || payload.createdAt || payload.completedAt, now())
    const updatedAt = toMs(payload.updatedAt || payload.completedAt || payload.createdAt || payload.startedAt, createdAt)

    return {
      id: String(payload.id),
      company_id: companyId,
      site_id: siteId || null,
      subsite_id: subsiteId || null,
      checklist_id: String(payload.checklistId || checklistKey),
      completion_id: String(payload.completionId),
      payload,
      created_at: createdAt,
      updated_at: updatedAt,
    }
  }

  const rows = []
  for (const [checklistKey, completionsById] of Object.entries(checklistCompletions)) {
    if (!completionsById || typeof completionsById !== "object" || Array.isArray(completionsById)) continue

    if (looksLikeChecklistCompletion(completionsById)) {
      const row = buildChecklistCompletionRow(
        checklistKey,
        completionsById.completionId || completionsById.completionID || completionsById.id || null,
        completionsById,
      )
      if (row) rows.push(row)
      continue
    }

    for (const [completionId, completion] of Object.entries(completionsById)) {
      const row = buildChecklistCompletionRow(checklistKey, completionId, completion)
      if (row) rows.push(row)
    }
  }

  return rows
}

// ---------------------------------------------------------------------------
// Module migrators
// ---------------------------------------------------------------------------

// --- Company root: companies, configs, permissions, setups ---
async function migrateCompany(companyIds) {
  console.log("\n═══ company ═══")
  const rows = []
  const setupRows = []
  for (const cid of companyIds) {
    const c = await fbGet(`companies/${cid}`)
    if (!c || typeof c !== "object") continue
    // Flatten the company root (strip sub-trees like sites/users/data)
    const { sites, users, data, ...payload } = c
    rows.push({
      id: cid,
      payload: Object.keys(payload).length ? payload : { name: cid },
      created_at: toMs(c.createdAt),
      updated_at: toMs(c.updatedAt),
    })
    // configs, permissions, setups (if present at company root)
    if (c.configs) await upsert("company_configs", buildCompanyConfigs(c.configs, cid))
    if (c.permissions) await upsert("company_permissions", buildCompanyPermissions(c.permissions, cid))
    // Firebase usually stores a single `setup` object per company (not a map),
    // so wrap it into { [cid]: setup } before handing to buildCompanySetups.
    if (c.setup && typeof c.setup === "object") {
      setupRows.push(...buildCompanySetups({ [cid]: c.setup }, cid))
    }
    if (c.setups) await upsert("company_setups", buildCompanySetups(c.setups, cid))
  }
  await upsert("companies", rows)
  if (setupRows.length) await upsert("company_setups", setupRows)
}

async function migrateCompanyInvitesAndCodes(companyIds) {
  console.log("\n═══ company invites / join codes ═══")
  for (const cid of companyIds) {
    // Site invites are commonly stored at companies/{cid}/siteInvites
    const siteInvites = await fbGet(`companies/${cid}/siteInvites`)
    if (siteInvites && typeof siteInvites === "object") {
      const rows = Object.entries(siteInvites)
        .filter(([, v]) => v && typeof v === "object")
        .map(([id, v]) => ({
          id,
          code: v.code || id,
          email: v.email || null,
          company_id: v.companyID || v.companyId || v.company_id || cid,
          company_name: v.companyName || v.company_name || null,
          site_id: v.siteID || v.siteId || v.site_id || null,
          site_name: v.siteName || v.site_name || null,
          subsite_id: v.subsiteID || v.subsiteId || v.subsite_id || null,
          subsite_name: v.subsiteName || v.subsite_name || null,
          role: v.role || null,
          department: v.department || null,
          invited_by: v.invitedBy || v.invited_by || null,
          invited_by_name: v.invitedByName || v.invited_by_name || null,
          invited_at: toMs(v.invitedAt || v.invited_at, null),
          expires_at: toMs(v.expiresAt || v.expires_at, null),
          status: v.status || "pending",
          accepted_by: v.acceptedBy || v.accepted_by || null,
          accepted_at: toMs(v.acceptedAt || v.accepted_at, null),
          created_at: toMs(v.createdAt || v.created_at, now()),
          updated_at: toMs(v.updatedAt || v.updated_at, now()),
        }))
      if (rows.length) await upsert("site_invites", rows)
    }

    // Employee join codes are commonly stored at companies/{cid}/employeeJoinCodes
    const joinCodes = await fbGet(`companies/${cid}/employeeJoinCodes`)
    if (joinCodes && typeof joinCodes === "object") {
      const rows = Object.entries(joinCodes)
        .filter(([, v]) => v && typeof v === "object")
        .map(([code, v]) => ({
          code: v.code || code,
          company_id: v.companyID || v.companyId || v.company_id || cid,
          site_id: v.siteID || v.siteId || v.site_id || null,
          subsite_id: v.subsiteID || v.subsiteId || v.subsite_id || null,
          employee_id: v.employeeID || v.employeeId || v.employee_id || null,
          role_id: v.roleID || v.roleId || v.role_id || null,
          created_at: toMs(v.createdAt || v.created_at, now()),
          expires_at: toMs(v.expiresAt || v.expires_at, null),
          revoked: Boolean(v.revoked),
          accepted_by: v.acceptedBy || v.accepted_by || null,
          accepted_at: toMs(v.acceptedAt || v.accepted_at, null),
        }))
        .filter((r) => r.code)
      if (rows.length) await upsert("employee_join_codes", rows)
    }
  }
}

// --- Top-level /users → user_profiles ---
// The root "users" node stores 1 record per uid with profile data and a
// "currentCompanyID" field. We map to user_profiles using that company_id.
async function migrateTopLevelUsers() {
  const users = await fbGet("users")
  if (!users || typeof users !== "object") return
  console.log("\n═══ users (top-level) ═══")
  const rows = []
  for (const [uid, v] of Object.entries(users)) {
    if (!v || typeof v !== "object") continue
    const companyId = derivePrimaryCompanyId(v)
    rows.push({
      id: uid,
      company_id: companyId,
      site_id: v.currentSiteID || v.siteID || null,
      subsite_id: null,
      user_id: uid,
      payload: v,
      created_at: toMs(v.createdAt),
      updated_at: toMs(v.updatedAt),
    })
  }
  await upsert("user_profiles", rows)
}

async function migrateTopLevelUserSettings() {
  const users = await fbGet("users")
  if (!users || typeof users !== "object") return
  console.log("\n═══ settings (from top-level users) ═══")

  const personalRows = []
  const preferenceRows = []

  for (const [uid, raw] of Object.entries(users)) {
    if (!raw || typeof raw !== "object") continue
    const companyId = derivePrimaryCompanyId(raw)
    const createdAt = toMs(raw.createdAt, now())
    const updatedAt = toMs(raw.updatedAt || raw.lastLogin, createdAt)
    const personalPayload = buildPersonalPayloadFromUser(raw)
    personalRows.push({
      id: `personal:${uid}`,
      company_id: companyId,
      site_id: null,
      subsite_id: null,
      user_id: uid,
      payload: personalPayload,
      created_at: createdAt,
      updated_at: updatedAt,
    })

    const preferencePayload = buildPreferencesPayloadFromUser(raw)
    if (Object.values(preferencePayload).some((value) => value !== undefined && value !== null)) {
      preferenceRows.push({
        id: `preferences:${uid}`,
        company_id: companyId,
        site_id: null,
        subsite_id: null,
        user_id: uid,
        payload: preferencePayload,
        created_at: createdAt,
        updated_at: updatedAt,
      })
    }
  }

  await upsert("personal_settings", personalRows)
  await upsert("preferences", preferenceRows)
}

// --- Memberships: users/{uid}/companies + companies/{cid}/users → company_user_memberships ---
async function migrateCompanyUserMemberships(companyIds) {
  console.log("\n═══ company_user_memberships ═══")
  const byKey = new Map()

  // From top-level users
  const users = await fbGet("users")
  if (users && typeof users === "object") {
    for (const [uid, v] of Object.entries(users)) {
      if (!v || typeof v !== "object") continue
      const companies = v.companies
      const currentCompanyID = v.currentCompanyID || v.companyID || v.company_id || null
      if (companies && typeof companies === "object") {
        for (const [companyIdRaw, entryRaw] of Object.entries(companies)) {
          const companyId = String((entryRaw && entryRaw.companyID) || (entryRaw && entryRaw.companyId) || companyIdRaw)
          if (!companyId) continue
          const entry = entryRaw && typeof entryRaw === "object" ? entryRaw : {}
          const key = `${companyId}:${uid}`
          byKey.set(key, {
            company_id: companyId,
            user_id: uid,
            role: entry.role || entry.userPermission || null,
            department: entry.department || null,
            access_level: entry.accessLevel || entry.access_level || null,
            site_id: entry.siteId || entry.site_id || null,
            subsite_id: entry.subsiteId || entry.subsite_id || null,
            assigned_sites: entry.assignedSites || entry.assigned_sites || [],
            assigned_subsites: entry.assignedSubsites || entry.assigned_subsites || [],
            joined_at: toMs(entry.joinedAt || entry.joined_at, null),
            is_default: Boolean(entry.isDefault || currentCompanyID === companyId),
            data: entry || {},
            created_at: toMs(entry.createdAt || entry.created_at, Date.now()),
            updated_at: toMs(entry.updatedAt || entry.updated_at, Date.now()),
          })
        }
      }
    }
  }

  // From companies/{cid}/users
  for (const cid of companyIds) {
    const usersNode = await fbGet(`companies/${cid}/users`)
    if (!usersNode || typeof usersNode !== "object") continue
    for (const [uid, entryRaw] of Object.entries(usersNode)) {
      const entry = entryRaw && typeof entryRaw === "object" ? entryRaw : {}
      const key = `${cid}:${uid}`
      if (byKey.has(key)) continue
      byKey.set(key, {
        company_id: cid,
        user_id: uid,
        role: entry.role || entry.userPermission || null,
        department: entry.department || null,
        access_level: entry.accessLevel || entry.access_level || null,
        site_id: entry.siteId || entry.site_id || null,
        subsite_id: entry.subsiteId || entry.subsite_id || null,
        assigned_sites: entry.assignedSites || entry.assigned_sites || [],
        assigned_subsites: entry.assignedSubsites || entry.assigned_subsites || [],
        joined_at: toMs(entry.joinedAt || entry.joined_at, null),
        is_default: Boolean(entry.isDefault),
        data: entry || {},
        created_at: toMs(entry.createdAt || entry.created_at, Date.now()),
        updated_at: toMs(entry.updatedAt || entry.updated_at, Date.now()),
      })
    }
  }

  await upsertCompanyUserMemberships(Array.from(byKey.values()))
}

// --- Company-root data (site-less): companies/{cid}/data/{module} ---
async function migrateCompanyRootData(companyIds, moduleFilter) {
  for (const cid of companyIds) {
    const data = await fbGet(`companies/${cid}/data`)
    if (!data || typeof data !== "object") continue
    const scope = { companyId: cid, siteId: null, subsiteId: null }
    for (const name of Object.keys(SITE_MODULES)) {
      if (moduleFilter && moduleFilter !== name) continue
      const key = name === "hr" ? (data.hr ? "hr" : "hrs") : name
      const payload = data[key]
      if (!payload || typeof payload !== "object") continue
      console.log(`\n─── ${name} @ ${cid}/(no-site) ───`)
      try {
        await SITE_MODULES[name](payload, scope)
      } catch (e) {
        console.error(`    ✗ ${name} crashed: ${e.message}`)
        stats.errors.push({ table: name, error: e.message })
      }
    }
  }
}

// --- Site-scoped modules ---
const SITE_MODULES = {
  supply: async (data, scope) => {
    const supplyPath = `companies/${scope.companyId}/sites/${scope.siteId}/data/supply`
    if (data.clients) await upsert("supply_clients", buildSupply(data.clients, scope, supplyPath))
    if (data.orders) await upsert("supply_orders", buildSupply(data.orders, scope, supplyPath))
    if (data.deliveries) await upsert("supply_deliveries", buildSupply(data.deliveries, scope, supplyPath))
    if (data.clientInvites) await upsert("supply_client_invites", buildSupplyInvites(data.clientInvites, scope, supplyPath))
    if (data.settings) await upsert("supply_settings", buildSupplySettings(data.settings, scope, supplyPath))
    // supplier connections tend to be a top-level list — still handle here if present
    if (data.supplierConnections) await upsert("supply_supplier_connections", buildSupplyConnections(data.supplierConnections))
  },
  finance: async (data, scope) => {
    const basePath = getScopedModulePath(scope, "finance")
    if (data.accounts) await upsert("finance_accounts", buildFinance(data.accounts, scope, basePath))
    if (data.transactions) await upsert("finance_transactions", buildFinance(data.transactions, scope, basePath))
    if (data.bills) await upsert("finance_bills", buildFinance(data.bills, scope, basePath))
    if (data.invoices) await upsert("finance_invoices", buildFinance(data.invoices, scope, basePath))
    if (data.contacts) await upsert("finance_contacts", buildFinance(data.contacts, scope, basePath))
    if (data.budgets) await upsert("finance_budgets", buildFinance(data.budgets, scope, basePath))
    if (data.payments) await upsert("finance_payments", buildFinance(data.payments, scope, basePath))
    const genericRows = buildModuleGenericSettingsRows(data, scope, "finance", [
      { source: "daily_forecasts", targets: ["daily_forecasts", "dailyForecasts"] },
    ])
    if (genericRows.length) {
      await upsert("settings_kv", genericRows)
    }
  },
  stock: async (data, scope) => {
    if (data.products) await upsert("stock_products", buildStd(data.products, scope))
    if (data.items) await upsert("stock_items", buildStd(data.items, scope))
    if (data.counts || data.stockCounts) {
      await upsert("stock_counts", buildStd(mergeObjectMaps(data.counts, data.stockCounts), scope))
    }
    if (data.locations) await upsert("stock_locations", buildStd(data.locations, scope))
    if (data.transfers) await upsert("stock_transfers", buildStd(data.transfers, scope))
    if (data.suppliers) await upsert("stock_suppliers", buildStd(data.suppliers, scope))
    if (data.measures) await upsert("stock_measures", buildStd(data.measures, scope))
    if (data.courses) await upsert("stock_courses", buildStd(data.courses, scope))
    if (data.purchases) await upsert("stock_purchases", buildStd(data.purchases, scope))
    if (data.purchaseOrders) await upsert("purchase_orders", buildStd(data.purchaseOrders, scope))
    if (data.parLevels || data.parProfiles) {
      await upsert("par_level_profiles", buildStd(mergeObjectMaps(data.parLevels, data.parProfiles), scope))
    }
    const categoryRows = mergeObjectMaps(
      data.categories,
      data.subcategories,
      data.salesDivisions,
      data.saleDivisions,
    )
    if (Object.keys(categoryRows).length) {
      await upsert("product_categories", buildStd(categoryRows, scope))
    }
  },
  hr: async (data, scope) => {
    const basePath = getScopedModulePath(scope, "hr")
    // tolerate "hr" and "hrs" Firebase keys (base_path required by ops-router)
    if (data.employees) await upsert("employees", buildFinance(data.employees, scope, basePath))
    if (data.departments) await upsert("departments", buildFinance(data.departments, scope, basePath))
    if (data.roles) await upsert("roles", buildFinance(data.roles, scope, basePath))
    if (data.schedules) await upsert("schedules", buildFinance(data.schedules, scope, basePath))
    if (data.attendances) await upsert("attendances", buildFinance(data.attendances, scope, basePath))
    if (data.contracts) await upsert("hr_contracts", buildHrContracts(data.contracts, scope))
    if (data.timeOffs || data.timeOffRequests || data.time_offs) {
      const src = data.timeOffs || data.timeOffRequests || data.time_offs
      await upsert("time_off_requests", buildFinance(src, scope, basePath))
    }
    if (data.payrollRuns || data.payrolls) {
      const src = data.payrollRuns || data.payrolls
      const basePath = getScopedModulePath(scope, "hr")
      await upsert("payroll_runs", buildFinance(src, scope, basePath))
    }
    const genericRows = buildHrGenericSettingsRows(data, scope)
    if (genericRows.length) {
      await upsert("settings_kv", genericRows)
    }
  },
  bookings: async (data, scope) => {
    if (data.bookings) await upsert("bookings", buildStd(data.bookings, scope))
    if (data.tables) await upsert("booking_tables", buildStd(data.tables, scope))
    if (data.statuses) await upsert("booking_statuses", buildStd(data.statuses, scope))
    const genericRows = buildModuleGenericSettingsRows(data, scope, "bookings", [
      "types",
      "tags",
      "preorderProfiles",
    ])
    if (genericRows.length) {
      await upsert("settings_kv", genericRows)
    }
  },
  pos: async (data, scope) => {
    if (data.bills) await upsert("pos_bills", buildStd(data.bills, scope))
    if (data.billItems) await upsert("pos_bill_items", buildStd(data.billItems, scope))
    if (data.sales) await upsert("pos_sales", buildStd(data.sales, scope))
    if (data.paymentTypes) await upsert("pos_payment_types", buildStd(data.paymentTypes, scope))
    if (data.devices) await upsert("pos_devices", buildStd(data.devices, scope))
    if (data.tables) await upsert("pos_tables", buildStd(data.tables, scope))
  },
  notifications: async (data, scope) => {
    if (data.notifications) await upsert("notifications", buildUserScoped(data.notifications, scope))
    if (data.reads) await upsert("notification_reads", buildUserScoped(data.reads, scope))
    if (data.settings) await upsert("notification_settings", buildUserScoped(data.settings, scope))
  },
  messenger: async (data, scope) => {
    if (data.conversations) await upsert("conversations", buildStd(data.conversations, scope))
    if (data.messages) await upsert("messages", buildStd(data.messages, scope))
    if (data.members) await upsert("conversation_members", buildStd(data.members, scope))
  },
  location: async (data, scope) => {
    if (data.locations) await upsert("locations", buildStd(data.locations, scope))
    if (data.products) await upsert("location_products", buildLocationProducts(data.products, scope))
  },
  product: async (data, scope) => {
    if (data.products) await upsert("products", buildStd(data.products, scope))
    if (data.categories) await upsert("product_categories", buildStd(data.categories, scope))
  },
  settings: async (data, scope) => {
    if (data.profiles) await upsert("user_profiles", buildUserScoped(data.profiles, scope))
    if (data.personal) await upsert("personal_settings", buildUserScoped(data.personal, scope))
    if (data.preferences) await upsert("preferences", buildUserScoped(data.preferences, scope))
  },
  admin: async (data, scope) => {
    if (data.profiles) await upsert("admin_profiles", buildStd(data.profiles, scope))
  },
  analytics: async (data, scope) => {
    // Firebase may store analytics as a flat map at `.../data/analytics/{id}`
    const src = data.events || data
    await upsert("analytics", buildStd(src, scope))
  },
  content: async (data, scope) => {
    const src = data.items || data
    await upsert("content", buildStd(src, scope))
  },
}

function flattenSettingsTree(node, basePath) {
  const rows = []
  const walk = (value, path) => {
    if (value === null || value === undefined) return
    if (typeof value !== "object") {
      rows.push({
        id: path,
        company_id: parseLegacyPath(path).companyId || null,
        site_id: parseLegacyPath(path).siteId || null,
        subsite_id: parseLegacyPath(path).subsiteId || null,
        payload: { value },
        updated_at: Date.now(),
        created_at: Date.now(),
      })
      return
    }
    // Store the full object at this path (Firebase get(path) returns whole object)
    rows.push({
      id: path,
      company_id: parseLegacyPath(path).companyId || null,
      site_id: parseLegacyPath(path).siteId || null,
      subsite_id: parseLegacyPath(path).subsiteId || null,
      payload: value,
      updated_at: Date.now(),
      created_at: Date.now(),
    })
    // Recurse to children so direct reads of deeper paths also work.
    for (const [k, v] of Object.entries(value)) {
      walk(v, `${path}/${k}`)
    }
  }
  walk(node, basePath)
  return rows
}

function getScopedModulePath(scope, moduleName) {
  const companyRoot = `companies/${scope.companyId}`
  if (scope.siteId && scope.subsiteId) {
    return `${companyRoot}/sites/${scope.siteId}/subsites/${scope.subsiteId}/data/${moduleName}`
  }
  if (scope.siteId) {
    return `${companyRoot}/sites/${scope.siteId}/data/${moduleName}`
  }
  return `${companyRoot}/data/${moduleName}`
}

function buildHrGenericSettingsRows(data, scope) {
  if (!data || typeof data !== "object") return []

  const rows = []
  const basePath = getScopedModulePath(scope, "hr")
  const collections = [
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
  ]

  for (const collection of collections) {
    const payload = data[collection]
    if (!payload || typeof payload !== "object") continue
    rows.push(...flattenSettingsTree(payload, `${basePath}/${collection}`))
  }

  return rows
}

function buildModuleGenericSettingsRows(data, scope, moduleName, collections) {
  if (!data || typeof data !== "object") return []

  const rows = []
  const basePath = getScopedModulePath(scope, moduleName)

  for (const descriptor of collections) {
    const sourceKey = typeof descriptor === "string" ? descriptor : descriptor.source
    const targetKeys = typeof descriptor === "string" ? [descriptor] : descriptor.targets
    const payload = data[sourceKey]
    if (!payload || typeof payload !== "object") continue
    for (const targetKey of targetKeys) {
      rows.push(...flattenSettingsTree(payload, `${basePath}/${targetKey}`))
    }
  }

  return rows
}

async function migrateCompanySettingsKv(companyIds) {
  for (const cid of companyIds) {
    const companyRoot = await fbGet(`companies/${cid}`)
    const settingsRoot = await fbGet(`companies/${cid}/settings`)
    if (settingsRoot && typeof settingsRoot === "object") {
      console.log(`\n─── company settings kv @ ${cid} ───`)
      const rows = flattenSettingsTree(settingsRoot, `companies/${cid}/settings`)
      await upsert("settings_kv", rows)
      await upsert("company_section_settings", [
        {
          id: `section:${cid}:company::company`,
          company_id: cid,
          site_id: null,
          subsite_id: null,
          section: "company",
          payload: settingsRoot,
          created_at: toMs(settingsRoot.createdAt, now()),
          updated_at: toMs(settingsRoot.updatedAt, now()),
        },
      ])
    }

    const business = buildBusinessPayloadFromCompany(companyRoot || {})
    if (Object.values(business).some((value) => value !== undefined && value !== null && value !== "")) {
      await upsert("business_settings", [
        {
          id: `business:${cid}`,
          company_id: cid,
          payload: business,
          created_at: toMs(companyRoot?.createdAt, now()),
          updated_at: toMs(companyRoot?.updatedAt || settingsRoot?.updatedAt, now()),
        },
      ])
    }

    // Site/subsite scoped settings tree (if present)
    const sites = await fbGet(`companies/${cid}/sites`)
    if (!sites || typeof sites !== "object") continue
    for (const sid of Object.keys(sites)) {
      const siteSettings = await fbGet(`companies/${cid}/sites/${sid}/settings`)
      if (siteSettings && typeof siteSettings === "object") {
        const siteRows = flattenSettingsTree(siteSettings, `companies/${cid}/sites/${sid}/settings`)
        await upsert("settings_kv", siteRows)
      }
      const subsites = await fbGet(`companies/${cid}/sites/${sid}/subsites`)
      if (subsites && typeof subsites === "object") {
        for (const ssid of Object.keys(subsites)) {
          const subSettings = await fbGet(`companies/${cid}/sites/${sid}/subsites/${ssid}/settings`)
          if (subSettings && typeof subSettings === "object") {
            const subRows = flattenSettingsTree(
              subSettings,
              `companies/${cid}/sites/${sid}/subsites/${ssid}/settings`,
            )
            await upsert("settings_kv", subRows)
          }
        }
      }
    }
  }
}

async function migrateCompanyChecklists(companyIds) {
  console.log("\n═══ company checklists ═══")
  for (const cid of companyIds) {
    const rows = []
    const companyChecklists = await fbGet(`companies/${cid}/checklists`)
    const companyRow = buildChecklistSectionRow(cid, null, null, companyChecklists)
    if (companyRow) rows.push(companyRow)

    const sites = await fbGet(`companies/${cid}/sites`)
    if (sites && typeof sites === "object") {
      for (const sid of Object.keys(sites)) {
        const siteChecklists = await fbGet(`companies/${cid}/sites/${sid}/checklists`)
        const siteRow = buildChecklistSectionRow(cid, sid, null, siteChecklists)
        if (siteRow) rows.push(siteRow)

        const subsites = await fbGet(`companies/${cid}/sites/${sid}/subsites`)
        if (!subsites || typeof subsites !== "object") continue
        for (const ssid of Object.keys(subsites)) {
          const subsiteChecklists = await fbGet(`companies/${cid}/sites/${sid}/subsites/${ssid}/checklists`)
          const subsiteRow = buildChecklistSectionRow(cid, sid, ssid, subsiteChecklists)
          if (subsiteRow) rows.push(subsiteRow)
        }
      }
    }

    if (rows.length) {
      await upsert("company_section_settings", rows)
    }
  }
}

async function migrateCompanyChecklistCompletions(companyIds) {
  console.log("\nâ•â•â• checklist completions â•â•â•")
  for (const cid of companyIds) {
    const rows = []

    const companyCompletions = await fbGet(`companies/${cid}/checklistCompletions`)
    rows.push(...buildChecklistCompletionRows(cid, null, null, companyCompletions))

    const sites = await fbGet(`companies/${cid}/sites`)
    if (sites && typeof sites === "object") {
      for (const sid of Object.keys(sites)) {
        const siteCompletions = await fbGet(`companies/${cid}/sites/${sid}/checklistCompletions`)
        rows.push(...buildChecklistCompletionRows(cid, sid, null, siteCompletions))

        const subsites = await fbGet(`companies/${cid}/sites/${sid}/subsites`)
        if (!subsites || typeof subsites !== "object") continue
        for (const ssid of Object.keys(subsites)) {
          const subsiteCompletions = await fbGet(`companies/${cid}/sites/${sid}/subsites/${ssid}/checklistCompletions`)
          rows.push(...buildChecklistCompletionRows(cid, sid, ssid, subsiteCompletions))
        }
      }
    }

    if (rows.length) {
      await upsert("checklist_completions", rows)
    }
  }
}

async function migrateSitesTree(companyIds, moduleFilter) {
  for (const cid of companyIds) {
    const sites = await fbGet(`companies/${cid}/sites`)
    if (!sites || typeof sites !== "object") continue

    const shouldPersistSiteEntities = !moduleFilter || moduleFilter === "company"
    if (shouldPersistSiteEntities) {
      // Persist the site/subsite entities themselves (not just the module data trees)
      await upsert("company_sites", buildCompanySites(sites, cid))
    }

    for (const sid of Object.keys(sites)) {
      const siteRoot = sites[sid]
      if (
        shouldPersistSiteEntities &&
        siteRoot &&
        typeof siteRoot === "object" &&
        siteRoot.subsites &&
        typeof siteRoot.subsites === "object"
      ) {
        await upsert("company_subsites", buildCompanySubsites(siteRoot.subsites, cid, sid))
      }

      if (moduleFilter === "company") continue

      const siteData = await fbGet(`companies/${cid}/sites/${sid}/data`)
      if (!siteData || typeof siteData !== "object") continue

      const runModule = async (name) => {
        if (moduleFilter && moduleFilter !== name) return
        // Normalize Firebase naming oddities
        const key = name === "hr" ? (siteData.hr ? "hr" : "hrs") : name
        const payload = siteData[key]
        if (!payload || typeof payload !== "object") return
        console.log(`\n─── ${name} @ ${cid}/${sid} ───`)
        try {
          await SITE_MODULES[name](payload, { companyId: cid, siteId: sid })
        } catch (e) {
          console.error(`    ✗ ${name} crashed: ${e.message}`)
          stats.errors.push({ table: name, error: e.message })
        }
      }

      for (const name of Object.keys(SITE_MODULES)) {
        await runModule(name)
      }

      // Subsites
      const subsites = await fbGet(`companies/${cid}/sites/${sid}/subsites`)
      if (subsites && typeof subsites === "object") {
        for (const ssid of Object.keys(subsites)) {
          const subData = await fbGet(`companies/${cid}/sites/${sid}/subsites/${ssid}/data`)
          if (!subData || typeof subData !== "object") continue
          for (const name of Object.keys(SITE_MODULES)) {
            if (moduleFilter && moduleFilter !== name) continue
            const key = name === "hr" ? (subData.hr ? "hr" : "hrs") : name
            const payload = subData[key]
            if (!payload) continue
            console.log(`\n─── ${name} @ ${cid}/${sid}/${ssid} ───`)
            try {
              await SITE_MODULES[name](payload, { companyId: cid, siteId: sid, subsiteId: ssid })
            } catch (e) {
              console.error(`    ✗ ${name} crashed: ${e.message}`)
              stats.errors.push({ table: name, error: e.message })
            }
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("════════════════════════════════════════════════════════════")
  console.log("  Firebase → Supabase : COMPLETE MIGRATION")
  console.log("════════════════════════════════════════════════════════════")
  console.log(`  Supabase : ${CONFIG.supabaseUrl}`)
  console.log(`  Firebase : ${FILE_PATH ? `local file (${FILE_PATH})` : CONFIG.firebaseDbUrl}`)
  console.log(`  Mode     : ${DRY_RUN ? "DRY RUN (no writes)" : "LIVE"}`)
  console.log(`  Filter   : ${ONLY_MODULE || "all modules"}`)
  console.log("════════════════════════════════════════════════════════════")

  // Sanity check Supabase connection
  if (!DRY_RUN) {
    const { error: pingErr } = await supabase.from("companies").select("id", { head: true, count: "exact" })
    if (pingErr) {
      console.error(`✗ Supabase connection failed: ${pingErr.message}`)
      process.exit(1)
    }
    console.log("✓ Supabase reachable")
  } else {
    console.log("✓ Supabase connectivity skipped in dry-run mode")
  }

  // Discover companies
  const companiesRoot = await fbGet("companies")
  if (!companiesRoot || typeof companiesRoot !== "object") {
    console.error("✗ Firebase /companies returned no data. Check FIREBASE_DATABASE_SECRET or database rules.")
    process.exit(1)
  }
  const companyIds = Object.keys(companiesRoot)
  console.log(`✓ Firebase reachable — ${companyIds.length} companies found\n`)

  // Phase 1: company-level
  if (!ONLY_MODULE || ONLY_MODULE === "company") {
    await migrateCompany(companyIds)
    await migrateCompanyInvitesAndCodes(companyIds)
  }

  // Phase 2: top-level /users → user_profiles
  if (!ONLY_MODULE || ONLY_MODULE === "users" || ONLY_MODULE === "settings") {
    await migrateTopLevelUsers()
    await migrateTopLevelUserSettings()
  }

  // Phase 2.5: memberships mapping → company_user_memberships (critical for app visibility)
  if (!ONLY_MODULE || ONLY_MODULE === "company" || ONLY_MODULE === "users" || ONLY_MODULE === "settings") {
    await migrateCompanyUserMemberships(companyIds)
  }

  // Phase 2.75: legacy settings trees → settings_kv (+ best-effort business_settings)
  if (!ONLY_MODULE || ONLY_MODULE === "settings") {
    await migrateCompanySettingsKv(companyIds)
  }

  if (!ONLY_MODULE || ONLY_MODULE === "company") {
    await migrateCompanyChecklists(companyIds)
    await migrateCompanyChecklistCompletions(companyIds)
  }

  // Phase 3: company-root data (site-less modules at companies/{cid}/data/*)
  if (!ONLY_MODULE || !["company", "users"].includes(ONLY_MODULE)) {
    await migrateCompanyRootData(companyIds, ONLY_MODULE || null)
  }

  // Phase 4: site-scoped + subsite-scoped modules
  if (!ONLY_MODULE) {
    await migrateSitesTree(companyIds, null)
  } else if (ONLY_MODULE === "company" || Object.prototype.hasOwnProperty.call(SITE_MODULES, ONLY_MODULE)) {
    await migrateSitesTree(companyIds, ONLY_MODULE)
  }

  // Report
  console.log("\n════════════════════════════════════════════════════════════")
  console.log("  SUMMARY")
  console.log("════════════════════════════════════════════════════════════")
  const tableKeys = Object.keys(stats.tables).sort()
  let total = 0
  for (const t of tableKeys) {
    const s = stats.tables[t]
    total += s.inserted
    console.log(`  ${t.padEnd(32)} ${String(s.inserted).padStart(6)} rows   ${s.errors ? `(${s.errors} errors)` : ""}`)
  }
  console.log("────────────────────────────────────────────────────────────")
  console.log(`  TOTAL ${String(total).padStart(38)} rows`)
  console.log(`  Tables touched: ${tableKeys.length}`)
  console.log(`  Errors: ${stats.errors.length}`)
  if (stats.errors.length) {
    console.log("\n  Errors:")
    stats.errors.forEach((e) => console.log(`    - ${e.table}: ${e.error}`))
  }

  const reportPath = path.join(__dirname, "migration-report.json")
  fs.writeFileSync(reportPath, JSON.stringify({ timestamp: new Date().toISOString(), stats }, null, 2))
  console.log(`\n  Report : ${reportPath}`)
  console.log("════════════════════════════════════════════════════════════")
}

main().catch((e) => {
  console.error("✗ Migration failed:", e)
  process.exit(1)
})
