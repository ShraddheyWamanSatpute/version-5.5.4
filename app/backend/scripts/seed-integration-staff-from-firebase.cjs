#!/usr/bin/env node
/**
 * Seeds public.integration_staff_users from Firebase RTDB users/{uid}
 * using the same rules as adminIntegrationsKSeries / lightspeed-k authz:
 *   - isAdmin => is_super_admin = true
 *   - OR adminStaff.active + integrations page permission
 *
 * Requires (same as migrate-all-to-supabase.cjs):
 *   VITE_SUPABASE_URL, VITE_SUPABASE_SERVICE_ROLE_KEY
 *   VITE_FIREBASE_DATABASE_URL (+ FIREBASE_DATABASE_SECRET if rules require it)
 *   OR: --file=<firebase-export.json> with a top-level "users" object
 *
 * Usage:
 *   node app/backend/scripts/seed-integration-staff-from-firebase.cjs
 *   node app/backend/scripts/seed-integration-staff-from-firebase.cjs --dry-run
 *   node app/backend/scripts/seed-integration-staff-from-firebase.cjs --file=export.json
 */

const path = require("path")
const fs = require("fs")
const https = require("https")
const { createClient } = require("@supabase/supabase-js")

const ENV_CANDIDATES = [
  path.join(__dirname, "../../../.env.local"),
  path.join(__dirname, "../../.env.local"),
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

if (!CONFIG.supabaseUrl || !CONFIG.supabaseKey) {
  console.error("ERROR: set VITE_SUPABASE_URL and VITE_SUPABASE_SERVICE_ROLE_KEY in .env.local")
  process.exit(1)
}
if (!FILE_PATH && !CONFIG.firebaseDbUrl) {
  console.error("ERROR: pass --file=<export.json> OR set VITE_FIREBASE_DATABASE_URL")
  process.exit(1)
}

let FIREBASE_SNAPSHOT = null
if (FILE_PATH) {
  const abs = path.isAbsolute(FILE_PATH) ? FILE_PATH : path.resolve(process.cwd(), FILE_PATH)
  if (!fs.existsSync(abs)) {
    console.error(`ERROR: file not found: ${abs}`)
    process.exit(1)
  }
  FIREBASE_SNAPSHOT = JSON.parse(fs.readFileSync(abs, "utf8"))
  console.log(`Loaded Firebase snapshot: ${abs}\n`)
}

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
        try {
          resolve(buf ? JSON.parse(buf) : null)
        } catch (e) {
          reject(e)
        }
      })
    })
    req.on("error", reject)
  })
}

function hasIntegrationsPage(user) {
  if (Boolean(user?.isAdmin)) return true
  const pages = user?.adminStaff?.pages ?? user?.adminStaff?.permissions?.pages ?? user?.adminStaff?.permissions
  if (Array.isArray(pages)) return pages.includes("integrations")
  if (pages && typeof pages === "object") {
    const v = pages.integrations
    if (typeof v === "boolean") return v
    if (v && typeof v === "object" && typeof v.view === "boolean") return Boolean(v.view)
  }
  return false
}

function shouldSeed(user) {
  if (!user || typeof user !== "object") return false
  if (Boolean(user.isAdmin)) return true
  if (Boolean(user.adminStaff?.active) && hasIntegrationsPage(user)) return true
  return false
}

function buildRow(uid, user) {
  const isSuper = Boolean(user.isAdmin)
  const staffActive = Boolean(user.adminStaff?.active) && !isSuper
  const staff_payload = {}
  if (user.adminStaff && typeof user.adminStaff === "object") {
    staff_payload.adminStaff = user.adminStaff
  } else if (staffActive) {
    staff_payload.adminStaff = { active: true, pages: ["integrations"] }
  }
  return {
    user_uid: uid,
    is_super_admin: isSuper,
    staff_active: staffActive,
    staff_payload,
    updated_at: new Date().toISOString(),
  }
}

async function main() {
  const users = await fbGet("users")
  if (!users || typeof users !== "object") {
    console.error("No users node at users/ — nothing to seed")
    process.exit(1)
  }

  const rows = []
  for (const [uid, raw] of Object.entries(users)) {
    if (!uid || !raw || typeof raw !== "object") continue
    if (!shouldSeed(raw)) continue
    rows.push(buildRow(uid, raw))
  }

  console.log(`Found ${rows.length} user(s) matching isAdmin or adminStaff+integrations.\n`)
  if (!rows.length) {
    console.log("Nothing to upsert.")
    return
  }

  for (const r of rows) {
    console.log(
      ` - ${r.user_uid}: super_admin=${r.is_super_admin} staff_active=${r.staff_active}`,
    )
  }

  if (DRY_RUN) {
    console.log("\n[--dry-run] skipping Supabase upsert.")
    return
  }

  const supabase = createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { error } = await supabase.from("integration_staff_users").upsert(rows, { onConflict: "user_uid" })
  if (error) {
    console.error("Supabase error:", error.message)
    process.exit(1)
  }
  console.log("\nUpserted integration_staff_users OK.")
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
