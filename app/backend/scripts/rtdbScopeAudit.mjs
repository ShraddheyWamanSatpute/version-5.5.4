/**
 * Compare RTDB export scopes vs Supabase rows (per company/site path).
 * Usage: node app/backend/scripts/rtdbScopeAudit.mjs [--json export.json]
 */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createClient } from "@supabase/supabase-js"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, "../../..")
const exportPath =
  process.argv.find((a, i) => process.argv[i - 1] === "--json") ||
  path.join(repoRoot, "stop-stock-a22f5-default-rtdb-export (1).json")

const HR_KEYS = {
  employees: "employees",
  roles: "roles",
  departments: "departments",
  schedules: "schedules",
  attendances: "attendances",
  timeOffs: "time_off_requests",
}
const STOCK_KEYS = {
  products: "stock_products",
  measures: "stock_measures",
  suppliers: "stock_suppliers",
  counts: "stock_counts",
  categories: "product_categories",
  purchases: "stock_purchases",
  locations: "stock_locations",
  courses: "stock_courses",
  parProfiles: "par_level_profiles",
  parLevelProfiles: "par_level_profiles",
}

function isPlainObject(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x)
}

function parseScope(parts) {
  const o = { companyId: null, siteId: null, subsiteId: null }
  for (let i = 0; i < parts.length - 1; i++) {
    if (parts[i] === "companies") o.companyId = parts[i + 1]
    if (parts[i] === "sites") o.siteId = parts[i + 1]
    if (parts[i] === "subsites") o.subsiteId = parts[i + 1]
  }
  return o
}

function pathFor(scope, mod) {
  const { companyId: cid, siteId: sid, subsiteId: ssid } = scope
  if (sid && ssid) return `companies/${cid}/sites/${sid}/subsites/${ssid}/data/${mod}`
  if (sid) return `companies/${cid}/sites/${sid}/data/${mod}`
  return `companies/${cid}/data/${mod}`
}

function flattenModule(data, mod) {
  let s = { ...data }
  while (isPlainObject(s.data) && isPlainObject(s.data[mod])) {
    Object.assign(s, s.data[mod])
    delete s.data
  }
  return s
}

function* walkModules(root, mod) {
  const stack = [{ node: root, parts: [] }]
  while (stack.length) {
    const { node, parts } = stack.pop()
    if (!isPlainObject(node)) continue
    if (parts.length >= 2 && parts[parts.length - 2] === "data" && parts[parts.length - 1] === mod) {
      yield { scope: parseScope(parts), data: flattenModule(node, mod) }
    }
    for (const [k, v] of Object.entries(node)) {
      if (isPlainObject(v)) stack.push({ node: v, parts: [...parts, k] })
    }
  }
}

async function countDb(sb, mod, table, scope, basePath) {
  let q = sb.from(table).select("id", { count: "exact", head: true })
  if (mod === "hr") {
    q = q.eq("base_path", basePath)
  } else {
    q = q.eq("company_id", scope.companyId)
    if (scope.siteId) q = q.eq("site_id", scope.siteId)
    if (scope.subsiteId) q = q.eq("subsite_id", scope.subsiteId)
    else q = q.is("subsite_id", null)
  }
  const { count, error } = await q
  return { count: count ?? 0, error: error?.message }
}

async function main() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY")
    process.exit(1)
  }
  const sb = createClient(url, key, { auth: { persistSession: false } })
  const merged = JSON.parse(fs.readFileSync(exportPath, "utf8"))
  const { data: dir } = await sb.from("companies_directory").select("id,display_name")
  const companyName = (id) => dir?.find((d) => d.id === id)?.display_name || id

  const mismatches = []
  const ok = []

  for (const mod of ["hr", "stock"]) {
    const keyMap = mod === "hr" ? HR_KEYS : STOCK_KEYS
    for (const { scope, data } of walkModules(merged, mod)) {
      const bp = pathFor(scope, mod)
      const label = `${companyName(scope.companyId)} | ${bp.replace(`companies/${scope.companyId}/`, "")}`
      for (const [fbKey, table] of Object.entries(keyMap)) {
        const chunk = data[fbKey]
        const rtdbN = isPlainObject(chunk) ? Object.keys(chunk).length : 0
        if (!rtdbN) continue
        const { count, error } = await countDb(sb, mod, table, scope, bp)
        if (error) {
          mismatches.push({ label, table, rtdb: rtdbN, db: "?", error })
          continue
        }
        if (count !== rtdbN) {
          mismatches.push({ label, table, rtdb: rtdbN, db: count, basePath: bp })
        } else {
          ok.push({ label, table, n: rtdbN })
        }
      }
    }
  }

  console.log("\n=== Company / site scope audit (RTDB vs Supabase) ===\n")
  if (ok.length) {
    console.log(`OK (${ok.length} scopes):`)
    const byLabel = new Map()
    for (const r of ok) {
      if (!byLabel.has(r.label)) byLabel.set(r.label, [])
      byLabel.get(r.label).push(`${r.table}=${r.n}`)
    }
    for (const [label, items] of byLabel) {
      console.log(`  ${label}`)
      console.log(`    ${items.join(", ")}`)
    }
  }

  if (mismatches.length) {
    console.log(`\nMISMATCH (${mismatches.length}):`)
    for (const m of mismatches) {
      console.log(`  ${m.label}`)
      console.log(`    ${m.table}: rtdb=${m.rtdb} db=${m.db}${m.error ? ` err=${m.error}` : ""}`)
    }
  } else {
    console.log("\nNo mismatches for mapped stock/HR collections.")
  }

  const { data: companies } = await sb.from("companies").select("id")
  const { data: sites } = await sb.from("company_sites").select("id,company_id")
  console.log(`\nSupabase: ${companies?.length ?? 0} companies, ${sites?.length ?? 0} sites`)
  process.exit(mismatches.length ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
