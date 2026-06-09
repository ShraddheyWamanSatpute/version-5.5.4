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

const supabaseAdmin = createClient(
  SERVER_KEYS.supabase.url,
  SERVER_KEYS.supabase.serviceRoleKey,
)

type DisconnectInput = {
  tokenDocId?: string
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401)
    await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })

    const raw = await req.json().catch(() => ({}))
    const data = raw && typeof raw === "object" && "data" in raw ? (raw as any).data : raw
    const input = (data || {}) as DisconnectInput
    const tokenDocId = String(input?.tokenDocId || "").trim()
    if (!tokenDocId) return json({ ok: false, error: "tokenDocId is required" }, 400)

    const { error } = await supabaseAdmin.from("oauth_tokens").delete().eq("id", tokenDocId)
    if (error) throw error

    return json({ success: true })
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500)
  }
})

