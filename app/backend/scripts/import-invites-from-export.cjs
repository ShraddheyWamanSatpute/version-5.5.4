#!/usr/bin/env node
const fs = require("fs")
const path = require("path")
const { createClient } = require("@supabase/supabase-js")

require("dotenv").config({ path: path.join(__dirname, "../../../.env.local") })

const exportPath =
  process.argv.find((a) => a.startsWith("--file="))?.slice("--file=".length) ||
  "stop-stock-a22f5-default-rtdb-export (2).json"

const abs = path.isAbsolute(exportPath) ? exportPath : path.join(__dirname, "../../../", exportPath)
const j = JSON.parse(fs.readFileSync(abs, "utf8"))
const sb = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})

const now = () => Date.now()
function toMs(v, fallback) {
  if (v == null) return fallback !== undefined ? fallback : now()
  if (typeof v === "number") return v
  if (typeof v === "string" && /^\d+$/.test(v)) return parseInt(v, 10)
  const t = Date.parse(v)
  return Number.isNaN(t) ? (fallback !== undefined ? fallback : now()) : t
}

function roleString(role) {
  if (role == null) return null
  if (typeof role === "string") return role
  if (typeof role === "object") return role.name || role.id || null
  return String(role)
}

const siteRows = []
const pushInvite = (id, v, defaultCompanyId) => {
  if (!v || typeof v !== "object") return
  const inviteId = String(v.id || id)
  siteRows.push({
    id: inviteId,
    code: String(v.code || inviteId),
    email: v.email ?? null,
    company_id: v.companyID || v.companyId || v.company_id || defaultCompanyId || null,
    company_name: v.companyName ?? null,
    site_id: v.siteID || v.siteId || v.site_id || null,
    site_name: v.siteName ?? null,
    subsite_id: v.subsiteID || v.subsiteId || v.subsite_id || null,
    subsite_name: v.subsiteName ?? null,
    role: roleString(v.role),
    department: v.department ?? null,
    invited_by: v.invitedBy ?? null,
    invited_by_name: v.invitedByName ?? null,
    invited_at: toMs(v.invitedAt, null),
    expires_at: toMs(v.expiresAt, null),
    status: v.status || "pending",
    accepted_by: v.acceptedBy ?? null,
    accepted_at: toMs(v.acceptedAt, null),
    created_at: toMs(v.createdAt, now()),
    updated_at: toMs(v.updatedAt, now()),
  })
}

for (const [id, v] of Object.entries(j.siteInvites || {})) pushInvite(id, v)
for (const [cid, c] of Object.entries(j.companies || {})) {
  for (const [id, v] of Object.entries(c.siteInvites || {})) pushInvite(id, v, cid)
}

const codeRows = []
const pushCode = (code, v, defaultCompanyId) => {
  if (!v || typeof v !== "object") return
  const codeStr = String(v.code || code)
  codeRows.push({
    code: codeStr,
    company_id: v.companyID || v.companyId || v.company_id || defaultCompanyId || null,
    site_id: v.siteID || v.siteId || v.site_id || null,
    subsite_id: v.subsiteID || v.subsiteId || v.subsite_id || null,
    employee_id: v.employeeID || v.employeeId || v.employee_id || null,
    role_id: v.roleID || v.roleId || v.role_id || null,
    created_at: toMs(v.createdAt, now()),
    expires_at: toMs(v.expiresAt, null),
    revoked: Boolean(v.revoked),
    accepted_by: v.acceptedBy ?? null,
    accepted_at: toMs(v.acceptedAt, null),
  })
}

for (const [code, v] of Object.entries(j.joinCodes || {})) pushCode(code, v)
for (const [cid, c] of Object.entries(j.companies || {})) {
  for (const [code, v] of Object.entries(c.employeeJoinCodes || {})) pushCode(code, v, cid)
}

async function main() {
  if (siteRows.length) {
    const { error } = await sb.from("site_invites").upsert(siteRows, { onConflict: "id" })
    console.log(`site_invites: ${siteRows.length}`, error ? error.message : "ok")
  }
  if (codeRows.length) {
    const { error } = await sb.from("employee_join_codes").upsert(codeRows, { onConflict: "code" })
    console.log(`employee_join_codes: ${codeRows.length}`, error ? error.message : "ok")
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
