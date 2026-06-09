import { createClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { getGoogleAccessTokenFromServiceAccountJson } from "../_shared/googleAccessToken.ts"
import { SERVER_KEYS } from "../_shared/serverKeys.ts"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-firebase-authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

const supabaseAdmin = createClient(SERVER_KEYS.supabase.url, SERVER_KEYS.supabase.serviceRoleKey)

/** Tables we want a hard `count(*)` for. Anything missing is reported as `null`. */
const COUNT_TABLES = [
  "admin_kv",
  "oauth_tokens",
  "companies",
  "company_sites",
  "company_user_memberships",
  "company_invites",
  "employees",
  "employee_join_codes",
  "lightspeed_oauth",
  "square_oauth",
  "messenger_messages",
  "push_subscription_targets",
] as const

type TableCount = { table: string; rows: number | null; error?: string }
type FirebaseAuthUser = {
  localId?: string
  email?: string
  emailVerified?: boolean
  createdAt?: string
  lastLoginAt?: string
  lastRefreshAt?: string
}

async function countTable(table: string): Promise<TableCount> {
  try {
    const { count, error } = await supabaseAdmin
      .from(table)
      .select("*", { count: "exact", head: true })
    if (error) return { table, rows: null, error: error.message }
    return { table, rows: count ?? 0 }
  } catch (e) {
    return { table, rows: null, error: e instanceof Error ? e.message : String(e) }
  }
}

async function rpc(fn: string, args: Record<string, unknown> = {}) {
  const { data, error } = await supabaseAdmin.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}

function toMs(value: unknown): number {
  const raw = String(value || "").trim()
  if (!raw) return 0
  const n = Number(raw)
  if (Number.isFinite(n) && n > 0) return n
  const parsed = Date.parse(raw)
  return Number.isFinite(parsed) ? parsed : 0
}

async function firebaseAuthStats() {
  const serviceAccountJson = SERVER_KEYS.firebaseRtdb.serviceAccountJson
  if (!serviceAccountJson) {
    return { error: "Missing FIREBASE_SERVICE_ACCOUNT_JSON; Firebase Auth analytics unavailable." }
  }

  const accessToken = await getGoogleAccessTokenFromServiceAccountJson(serviceAccountJson, [
    "https://www.googleapis.com/auth/identitytoolkit",
    "https://www.googleapis.com/auth/cloud-platform",
  ])

  const users: FirebaseAuthUser[] = []
  let pageToken = ""
  for (let page = 0; page < 250; page += 1) {
    const url = new URL(`https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(SERVER_KEYS.firebase.projectId)}/accounts:batchGet`)
    url.searchParams.set("maxResults", "1000")
    if (pageToken) url.searchParams.set("nextPageToken", pageToken)

    const resp = await fetch(url.toString(), {
      method: "GET",
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const text = await resp.text()
    if (!resp.ok) throw new Error(`Firebase Auth batchGet failed (${resp.status}): ${text.slice(0, 500)}`)
    const body = text ? JSON.parse(text) : {}
    users.push(...(Array.isArray(body?.users) ? body.users : []))
    pageToken = String(body?.nextPageToken || "").trim()
    if (!pageToken) break
  }

  const now = Date.now()
  const dayAgo = now - 24 * 60 * 60 * 1000
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000
  const thirtyDaysAgo = now - 30 * 24 * 60 * 60 * 1000
  const activeAt = (u: FirebaseAuthUser) => Math.max(toMs(u.lastLoginAt), toMs(u.lastRefreshAt))

  return {
    source: "firebase",
    total: users.length,
    confirmed: users.filter((u) => Boolean(u.emailVerified)).length,
    last_24h: users.filter((u) => activeAt(u) >= dayAgo).length,
    last_7d: users.filter((u) => activeAt(u) >= sevenDaysAgo).length,
    last_30d: users.filter((u) => activeAt(u) >= thirtyDaysAgo).length,
    created_7d: users.filter((u) => toMs(u.createdAt) >= sevenDaysAgo).length,
    created_30d: users.filter((u) => toMs(u.createdAt) >= thirtyDaysAgo).length,
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401)
    await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })

    const [dbSize, tableSizes, authStats, kvBreakdown, storageStats, tableCounts] = await Promise.all([
      rpc("admin_db_size").catch((e) => ({ error: e?.message || String(e) })),
      rpc("admin_table_sizes", { limit_count: 30 }).catch((e) => ({ error: e?.message || String(e) })),
      firebaseAuthStats().catch((e) => ({ source: "firebase", error: e?.message || String(e) })),
      rpc("admin_kv_breakdown").catch((e) => ({ error: e?.message || String(e) })),
      rpc("admin_storage_stats").catch((e) => ({ error: e?.message || String(e) })),
      Promise.all(COUNT_TABLES.map(countTable)),
    ])

    return json({
      ok: true,
      generatedAt: Date.now(),
      database: { size: dbSize },
      tables: { sizes: tableSizes, counts: tableCounts },
      auth: authStats,
      adminKv: { breakdown: kvBreakdown },
      storage: storageStats,
    })
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500)
  }
})
