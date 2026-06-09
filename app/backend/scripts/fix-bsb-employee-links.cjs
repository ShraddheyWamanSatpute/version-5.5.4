#!/usr/bin/env node
/**
 * Repair old HR employee invite links for a company.
 *
 * Defaults to dry-run. Use --apply to write changes.
 *
 * Examples:
 *   node app/backend/scripts/fix-bsb-employee-links.cjs
 *   node app/backend/scripts/fix-bsb-employee-links.cjs --company=-OiwIY_11HxnitFFpgAm --apply
 */
const path = require("path")
const fs = require("fs")
const { createClient } = require("@supabase/supabase-js")

for (const envPath of [
  path.join(__dirname, "../../../.env.local"),
  path.join(__dirname, "../../.env.local"),
]) {
  if (fs.existsSync(envPath)) {
    require("dotenv").config({ path: envPath })
    break
  }
}

const args = process.argv.slice(2)
const getArg = (name, fallback = "") => {
  const hit = args.find((arg) => arg === `--${name}` || arg.startsWith(`--${name}=`))
  if (!hit) return fallback
  const [, value = "true"] = hit.split("=")
  return value
}

const APPLY = args.includes("--apply")
const COMPANY_ID = getArg("company", "-OiwIY_11HxnitFFpgAm")
const SITE_ID = getArg("site", "")
const INCLUDE_ALL_COMPANIES = args.includes("--all-companies")
const now = Date.now()

const supabaseUrl = process.env.VITE_SUPABASE_URL
const supabaseKey = process.env.VITE_SUPABASE_SERVICE_ROLE_KEY

if (!supabaseUrl || !supabaseKey) {
  console.error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_SERVICE_ROLE_KEY in .env.local")
  process.exit(1)
}

const sb = createClient(supabaseUrl, supabaseKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const asString = (value) => (value == null ? "" : String(value)).trim()
const lower = (value) => asString(value).toLowerCase()
const compact = (value) => lower(value).replace(/[^a-z0-9]+/g, "")
const nameOf = (value) => [value?.firstName || value?.first_name, value?.lastName || value?.last_name].map(asString).filter(Boolean).join(" ").trim()
const displayOf = (value) =>
  nameOf(value) ||
  asString(value?.displayName || value?.display_name || value?.fullName || value?.employeeName || value?.name)

const buildEmployeePath = (employee) => {
  const parts = ["companies", employee.company_id]
  if (employee.site_id) parts.push("sites", employee.site_id)
  if (employee.subsite_id) parts.push("subsites", employee.subsite_id)
  parts.push("data", "hr")
  return parts.join("/")
}

const employeeUid = (payload) =>
  asString(payload?.userId || payload?.userID || payload?.user_id || payload?.uid || payload?.userUID || payload?.firebaseUid)

const membershipEmployeeId = (membership) => {
  const data = membership?.data && typeof membership.data === "object" ? membership.data : {}
  return asString(data.employeeId || data.employeeID || data.employee_id || membership.employee_id)
}

const membershipEmployeePath = (membership) => {
  const data = membership?.data && typeof membership.data === "object" ? membership.data : {}
  return asString(data.employeePath || data.hrPath || data.basePath)
}

const hasIdentity = (membership) => {
  const data = membership?.data && typeof membership.data === "object" ? membership.data : {}
  return Boolean(displayOf(data) || asString(data.email || membership.email))
}

const arrayIncludes = (list, value) =>
  Array.isArray(list) && value ? list.map((item) => asString(item)).includes(asString(value)) : false

const normalizeAccessLevel = (row) => {
  const raw = lower(row?.access_level || row?.accessLevel)
  if (raw === "company" || raw === "site" || raw === "subsite") return raw
  if (row?.subsite_id || row?.subsiteId) return "subsite"
  if (row?.site_id || row?.siteId) return "site"
  return "company"
}

const patchMembershipData = (membership, employee, payload) => {
  const data = membership?.data && typeof membership.data === "object" ? { ...membership.data } : {}
  const firstName = asString(payload.firstName || payload.first_name)
  const lastName = asString(payload.lastName || payload.last_name)
  const displayName = [firstName, lastName].filter(Boolean).join(" ").trim()
  const employeePath = buildEmployeePath(employee)

  return {
    ...data,
    accountRole: asString(data.accountRole || data.account_role || membership.role || "staff") || "staff",
    employeeId: employee.id,
    employeePath,
    firstName: data.firstName || firstName || undefined,
    lastName: data.lastName || lastName || undefined,
    displayName: data.displayName || displayName || undefined,
    email: data.email || asString(payload.email) || undefined,
  }
}

const scoreEmployeeForMembership = (membership, employee) => {
  const data = membership?.data && typeof membership.data === "object" ? membership.data : {}
  const payload = employee?.payload && typeof employee.payload === "object" ? employee.payload : {}
  let score = 0

  const explicitId = membershipEmployeeId(membership)
  if (explicitId && explicitId === employee.id) score += 100

  const membershipEmail = lower(data.email || membership.email)
  const employeeEmail = lower(payload.email)
  if (membershipEmail && employeeEmail && membershipEmail === employeeEmail) score += 50

  const membershipName = compact(displayOf(data) || membership.display_name)
  const employeeName = compact(displayOf(payload))
  if (membershipName && employeeName && membershipName === employeeName) score += 25

  if (membership.site_id && employee.site_id && membership.site_id === employee.site_id) score += 5
  if (membership.subsite_id && employee.subsite_id && membership.subsite_id === employee.subsite_id) score += 5
  return score
}

async function loadTable(table, select, filters = []) {
  let rows = []
  let from = 0
  const pageSize = 1000
  for (;;) {
    let q = sb.from(table).select(select).range(from, from + pageSize - 1)
    for (const [column, op, value] of filters) {
      q = q[op](column, value)
    }
    const { data, error } = await q
    if (error) throw new Error(`${table}: ${error.message}`)
    rows = rows.concat(data || [])
    if (!data || data.length < pageSize) break
    from += pageSize
  }
  return rows
}

async function main() {
  const companyFilters = INCLUDE_ALL_COMPANIES ? [] : [["company_id", "eq", COMPANY_ID]]
  const employeeFilters = [...companyFilters]
  if (SITE_ID) employeeFilters.push(["site_id", "eq", SITE_ID])

  console.log(`Mode: ${APPLY ? "APPLY" : "DRY RUN"}`)
  console.log(`Company: ${INCLUDE_ALL_COMPANIES ? "all" : COMPANY_ID}`)
  if (SITE_ID) console.log(`Site: ${SITE_ID}`)

  const [membershipsRaw, employeesRaw] = await Promise.all([
    loadTable(
      "company_user_memberships",
      "company_id,user_id,role,department,access_level,site_id,subsite_id,assigned_sites,assigned_subsites,joined_at,is_default,data,created_at,updated_at",
      companyFilters,
    ),
    loadTable("employees", "id,company_id,site_id,subsite_id,base_path,payload,created_at,updated_at", employeeFilters),
  ])

  const memberships = membershipsRaw.filter((row) => row.user_id && row.user_id !== "null")
  const nullMemberships = membershipsRaw.filter((row) => row.user_id === "null")
  const employees = employeesRaw.filter((row) => row?.id)
  const employeesByCompany = new Map()
  const employeesById = new Map()

  for (const employee of employees) {
    const key = `${employee.company_id}:${employee.id}`
    employeesById.set(key, employee)
    if (!employeesByCompany.has(employee.company_id)) employeesByCompany.set(employee.company_id, [])
    employeesByCompany.get(employee.company_id).push(employee)
  }

  const repairs = []
  const accessOnlyRepairs = []
  const warnings = []

  for (const membership of memberships) {
    const data = membership.data && typeof membership.data === "object" ? membership.data : {}
    const normalizedAccessLevel = normalizeAccessLevel(membership)
    const needsAccessOnly =
      asString(membership.access_level).toLowerCase() !== normalizedAccessLevel ||
      (membership.site_id && !arrayIncludes(membership.assigned_sites, membership.site_id)) ||
      (membership.subsite_id && !arrayIncludes(membership.assigned_subsites, membership.subsite_id))
    const explicitEmployeeId = membershipEmployeeId(membership)
    const employeeList = employeesByCompany.get(membership.company_id) || []
    let employee = explicitEmployeeId ? employeesById.get(`${membership.company_id}:${explicitEmployeeId}`) : null
    let reason = explicitEmployeeId ? "membership employeeId" : ""

    if (!employee) {
      const scored = employeeList
        .map((candidate) => ({ employee: candidate, score: scoreEmployeeForMembership(membership, candidate) }))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)

      if (scored.length && scored[0].score >= 50) {
        if (scored[1] && scored[1].score === scored[0].score) {
          warnings.push(`Ambiguous match for ${membership.user_id}: ${scored[0].employee.id} and ${scored[1].employee.id}`)
          continue
        }
        employee = scored[0].employee
        reason = `matched by ${scored[0].score >= 50 ? "email" : "name"}`
      }
    }

    if (!employee) {
      if (needsAccessOnly) {
        accessOnlyRepairs.push({
          membership,
          membershipPatch: {
            access_level: normalizedAccessLevel,
            assigned_sites: membership.site_id ? [membership.site_id] : [],
            assigned_subsites: membership.subsite_id ? [membership.subsite_id] : [],
            updated_at: now,
          },
        })
      }
      continue
    }
    const payload = employee.payload && typeof employee.payload === "object" ? employee.payload : {}
    const uid = employeeUid(payload)
    const needsEmployeeUid = uid !== membership.user_id
    const nextMembershipData = patchMembershipData(membership, employee, payload)
    const needsMembershipEmployee = membershipEmployeeId(membership) !== employee.id
    const needsMembershipPath = membershipEmployeePath(membership) !== buildEmployeePath(employee)
    const needsMembershipIdentity = !hasIdentity(membership)
    const needsAccess =
      (employee.subsite_id && membership.access_level !== "subsite") ||
      (!employee.subsite_id && employee.site_id && membership.access_level !== "site") ||
      (!employee.site_id && !employee.subsite_id && membership.access_level !== "company")
    const needsAssignedSite = Boolean(employee.site_id) && !arrayIncludes(membership.assigned_sites, employee.site_id)
    const needsAssignedSubsite = Boolean(employee.subsite_id) && !arrayIncludes(membership.assigned_subsites, employee.subsite_id)

    if (
      !needsEmployeeUid &&
      !needsMembershipEmployee &&
      !needsMembershipPath &&
      !needsMembershipIdentity &&
      !needsAccess &&
      !needsAssignedSite &&
      !needsAssignedSubsite
    ) {
      continue
    }

    repairs.push({
      reason,
      membership,
      employee,
      employeePayload: {
        ...payload,
        userId: membership.user_id,
        userID: membership.user_id,
        user_id: membership.user_id,
        uid: membership.user_id,
        userUID: membership.user_id,
        firebaseUid: membership.user_id,
        employeeId: employee.id,
      },
      membershipPatch: {
        role: asString(membership.role || data.accountRole || data.account_role || "staff") || "staff",
        access_level: employee.subsite_id ? "subsite" : employee.site_id ? "site" : "company",
        site_id: employee.site_id || null,
        subsite_id: employee.subsite_id || null,
        assigned_sites: employee.site_id ? [employee.site_id] : [],
        assigned_subsites: employee.subsite_id ? [employee.subsite_id] : [],
        data: nextMembershipData,
        updated_at: now,
      },
    })
  }

  console.log(`Membership rows: ${membershipsRaw.length}`)
  console.log(`Employee rows: ${employees.length}`)
  console.log(`Literal user_id=\"null\" memberships: ${nullMemberships.length}`)
  console.log(`Repairs found: ${repairs.length}`)
  console.log(`Access-only repairs found: ${accessOnlyRepairs.length}`)
  if (warnings.length) {
    console.log("\nWarnings:")
    for (const warning of warnings) console.log(`  - ${warning}`)
  }

  for (const repair of repairs) {
    const p = repair.employee.payload || {}
    console.log(
      `  ${APPLY ? "repair" : "would repair"} ${repair.membership.user_id} -> ${repair.employee.id}`,
      `(${displayOf(p) || p.email || "unnamed"}, ${repair.reason})`,
    )
  }

  for (const repair of accessOnlyRepairs) {
    console.log(
      `  ${APPLY ? "repair access" : "would repair access"} ${repair.membership.user_id}`,
      `(access=${repair.membershipPatch.access_level}, site=${repair.membership.site_id || ""})`,
    )
  }

  if (!APPLY) {
    console.log("\nDry run only. Re-run with --apply to write these changes.")
    return
  }

  for (const row of nullMemberships) {
    const { error } = await sb
      .from("company_user_memberships")
      .delete()
      .eq("company_id", row.company_id)
      .eq("user_id", row.user_id)
    if (error) console.log(`delete null membership ${row.company_id}: ${error.message}`)
  }

  for (const repair of repairs) {
    const { error: empError } = await sb
      .from("employees")
      .update({ payload: repair.employeePayload, updated_at: now })
      .eq("id", repair.employee.id)
      .eq("company_id", repair.employee.company_id)
    if (empError) {
      console.log(`employee ${repair.employee.id}: ${empError.message}`)
      continue
    }

    const { error: membershipError } = await sb
      .from("company_user_memberships")
      .update(repair.membershipPatch)
      .eq("company_id", repair.membership.company_id)
      .eq("user_id", repair.membership.user_id)
    if (membershipError) {
      console.log(`membership ${repair.membership.user_id}: ${membershipError.message}`)
      continue
    }
  }

  for (const repair of accessOnlyRepairs) {
    const { error } = await sb
      .from("company_user_memberships")
      .update(repair.membershipPatch)
      .eq("company_id", repair.membership.company_id)
      .eq("user_id", repair.membership.user_id)
    if (error) console.log(`membership access ${repair.membership.user_id}: ${error.message}`)
  }

  console.log("Repair complete.")
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
