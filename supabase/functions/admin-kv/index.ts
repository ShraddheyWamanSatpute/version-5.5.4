import { createClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { SERVER_KEYS } from "../_shared/serverKeys.ts"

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
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500)
  }
})

