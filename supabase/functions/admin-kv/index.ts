import { createClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { SERVER_KEYS, getEnv } from "../_shared/serverKeys.ts"
import {
  readAuthzMode,
  enforceCompanyAccess,
  enforcePlatformAdmin,
  type AuthzMode,
} from "../_shared/authz.ts"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-firebase-authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

const supabaseAdmin = createClient(SERVER_KEYS.supabase.url, SERVER_KEYS.supabase.serviceRoleKey)

type Action = "get" | "put" | "del" | "listPrefix"

function cleanPath(p: unknown): string {
  const s = String(p || "").trim()
  return s.replace(/^\/+/, "").replace(/\/+$/, "")
}

// Authorize a KV path/prefix by namespace:
//   companies/<id>/...  -> company membership
//   users/<uid>/...     -> the owning user only
//   admin/* , public/* , anything else -> platform staff only
// Honors the staged OPS_AUTHZ_ENFORCE mode (default "log": compute + warn, allow).
async function authorizeKvPath(uid: string, path: string, mode: AuthzMode, op: string): Promise<void> {
  if (mode === "off") return
  const parts = path.split("/").filter(Boolean)
  if (parts[0] === "companies" && parts[1]) {
    await enforceCompanyAccess(supabaseAdmin, uid, parts[1], mode, `admin-kv ${op} ${path}`)
    return
  }
  if (parts[0] === "users" && parts[1]) {
    if (parts[1] === uid) return
    if (mode === "on") {
      console.warn(`admin-kv authz DENY (other user) uid=${uid} path=${path}`)
      const e = new Error("Forbidden") as Error & { status?: number }
      e.status = 403
      throw e
    }
    console.warn(`admin-kv authz WOULD-DENY (other user) uid=${uid} path=${path}`)
    return
  }
  await enforcePlatformAdmin(supabaseAdmin, uid, mode, `admin-kv ${op} ${path}`)
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401)
    const actor = await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })
    const uid = String(actor.uid || "").trim()
    if (!uid) return json({ ok: false, error: "Invalid user" }, 401)

    const raw = await req.json().catch(() => ({}))
    const data = raw && typeof raw === "object" && "data" in raw ? (raw as any).data : raw
    const action = String((data as any)?.action || "").trim() as Action

    // Authorize the target path/prefix before any read/write.
    const targetPath = cleanPath((data as any)?.path ?? (data as any)?.prefix)
    if (targetPath) await authorizeKvPath(uid, targetPath, readAuthzMode(getEnv), action)

    if (action === "get") {
      const path = cleanPath((data as any)?.path)
      if (!path) return json({ ok: false, error: "Missing path" }, 400)
      const { data: row, error } = await supabaseAdmin.from("admin_kv").select("value").eq("path", path).maybeSingle()
      if (error) throw error
      return json({ ok: true, value: (row as any)?.value ?? null })
    }

    if (action === "put") {
      const path = cleanPath((data as any)?.path)
      if (!path) return json({ ok: false, error: "Missing path" }, 400)
      const value = (data as any)?.value ?? {}
      const now = Date.now()
      const { error } = await supabaseAdmin
        .from("admin_kv")
        .upsert({ path, value, updated_at: now, created_at: now }, { onConflict: "path" })
      if (error) throw error
      return json({ ok: true, success: true })
    }

    if (action === "del") {
      const path = cleanPath((data as any)?.path)
      if (!path) return json({ ok: false, error: "Missing path" }, 400)
      const { error } = await supabaseAdmin.from("admin_kv").delete().eq("path", path)
      if (error) throw error
      return json({ ok: true, success: true })
    }

    if (action === "listPrefix") {
      const prefix = cleanPath((data as any)?.prefix)
      if (!prefix) return json({ ok: false, error: "Missing prefix" }, 400)
      const like = `${prefix.replace(/%/g, "\\%")}%`
      const { data: rows, error } = await supabaseAdmin
        .from("admin_kv")
        .select("path,value,updated_at,created_at")
        .like("path", like)
      if (error) throw error
      return json({ ok: true, rows: Array.isArray(rows) ? rows : [] })
    }

    return json({ ok: false, error: "Unknown action" }, 400)
  } catch (e) {
    const status =
      (e as { status?: number })?.status === 403 ||
      (e instanceof Error && e.message === "Forbidden")
        ? 403
        : 500
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, status)
  }
})

