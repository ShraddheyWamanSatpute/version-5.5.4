import { createClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { SERVER_KEYS, getEnv } from "../_shared/serverKeys.ts"
import { readAuthzMode, enforcePlatformAdmin } from "../_shared/authz.ts"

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

type Action = "processDue"

function cleanPath(p: unknown): string {
  const s = String(p || "").trim()
  return s.replace(/^\/+/, "").replace(/\/+$/, "")
}

async function listPrefix(prefix: string) {
  const like = `${prefix.replace(/%/g, "\\%")}%`
  const { data, error } = await supabaseAdmin
    .from("admin_kv")
    .select("path,value")
    .like("path", like)
  if (error) throw new Error(error.message)
  return Array.isArray(data) ? data : []
}

async function put(path: string, value: unknown) {
  const now = Date.now()
  const { error } = await supabaseAdmin
    .from("admin_kv")
    .upsert({ path, value, updated_at: now, created_at: now }, { onConflict: "path" })
  if (error) throw new Error(error.message)
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401)
    const user = await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })
    // Admin/cron processor over `admin/social/*` — restrict to platform staff.
    await enforcePlatformAdmin(supabaseAdmin, user.uid, readAuthzMode(getEnv), "admin-social processDue")

    const raw = await req.json().catch(() => ({}))
    const data = raw && typeof raw === "object" && "data" in raw ? (raw as any).data : raw
    const action = String((data as any)?.action || "").trim() as Action

    if (action === "processDue") {
      // Minimal "processor": mark scheduled posts due as queued, then sent.
      const prefix = cleanPath("admin/social/posts/items")
      const now = Date.now()
      const rows = await listPrefix(prefix)

      let touched = 0
      for (const r of rows) {
        const path = String((r as any)?.path || "")
        const v = (r as any)?.value && typeof (r as any).value === "object" ? (r as any).value : {}
        const scheduledAt = typeof v?.scheduledAt === "number" ? v.scheduledAt : v?.scheduledAt ? Number(v.scheduledAt) : null
        const status = String(v?.status || "draft")
        if (!scheduledAt || !Number.isFinite(scheduledAt)) continue
        if (scheduledAt > now) continue
        if (status !== "scheduled" && status !== "queued") continue

        await put(path, {
          ...v,
          status: "sent",
          sentAt: now,
          updatedAt: now,
        })
        touched += 1
      }

      return json({ ok: true, success: true, touched })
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

