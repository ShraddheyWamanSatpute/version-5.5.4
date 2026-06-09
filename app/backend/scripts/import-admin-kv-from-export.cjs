#!/usr/bin/env node
/**
 * Import top-level Firebase `admin/*` tree into Supabase `admin_kv` (path → value jsonb).
 * migrate-all-to-supabase.cjs does not include this tree.
 *
 * Usage:
 *   node app/backend/scripts/import-admin-kv-from-export.cjs
 *   node app/backend/scripts/import-admin-kv-from-export.cjs --file="stop-stock-a22f5-default-rtdb-export (3).json"
 *   node app/backend/scripts/import-admin-kv-from-export.cjs --dry-run
 */
const path = require("path")
const fs = require("fs")
const { createClient } = require("@supabase/supabase-js")

const ENV_CANDIDATES = [
  path.join(__dirname, "../../../.env.local"),
  path.join(__dirname, "../../.env.local"),
]
for (const envPath of ENV_CANDIDATES) {
  if (fs.existsSync(envPath)) {
    require("dotenv").config({ path: envPath })
    break
  }
}

const args = process.argv.slice(2)
const DRY_RUN = args.includes("--dry-run")
const FILE_ARG = args.find((a) => a.startsWith("--file="))
const FILE_PATH =
  FILE_ARG?.slice("--file=".length) ||
  "stop-stock-a22f5-default-rtdb-export (3).json"

const abs = path.isAbsolute(FILE_PATH) ? FILE_PATH : path.join(__dirname, "../../../", FILE_PATH)
if (!fs.existsSync(abs)) {
  console.error("File not found:", abs)
  process.exit(1)
}

const snapshot = JSON.parse(fs.readFileSync(abs, "utf8"))
const adminRoot = snapshot.admin
if (!adminRoot || typeof adminRoot !== "object") {
  console.log("No admin node in export — nothing to import.")
  process.exit(0)
}

const now = Date.now()
const rows = []

function walk(node, basePath) {
  if (node === null || node === undefined) return
  if (typeof node !== "object" || Array.isArray(node)) {
    rows.push({ path: basePath, value: node, created_at: now, updated_at: now })
    return
  }
  rows.push({ path: basePath, value: node, created_at: now, updated_at: now })
  for (const [k, v] of Object.entries(node)) {
    walk(v, basePath ? `${basePath}/${k}` : k)
  }
}

walk(adminRoot, "admin")
console.log(`Found ${rows.length} admin_kv paths in export admin tree`)

if (DRY_RUN) {
  rows.slice(0, 20).forEach((r) => console.log(" ", r.path))
  process.exit(0)
}

const sb = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})

;(async () => {
  for (let i = 0; i < rows.length; i += 50) {
    const slice = rows.slice(i, i + 50)
    const { error } = await sb.from("admin_kv").upsert(slice, { onConflict: "path" })
    if (error) {
      console.error("Upsert failed:", error.message)
      process.exit(1)
    }
  }
  console.log(`Upserted ${rows.length} rows into admin_kv`)
})()
