import { createClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { SERVER_KEYS, getEnv } from "../_shared/serverKeys.ts"
import { readAuthzMode, enforceCompanyAccess } from "../_shared/authz.ts"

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

const supabaseAdmin = createClient(
  SERVER_KEYS.supabase.url,
  SERVER_KEYS.supabase.serviceRoleKey,
)

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401)
    const user = await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })
    const authzMode = readAuthzMode(getEnv)

    const url = new URL(req.url)
    const tokenDocId = url.searchParams.get("tokenDocId")
    if (tokenDocId) {
      // token doc ids are `${companyId}_...`; authorize against that company.
      await enforceCompanyAccess(supabaseAdmin, user.uid, tokenDocId.split("_")[0] || null, authzMode, "oauth-status token")
      const { data, error } = await supabaseAdmin
        .from("oauth_tokens")
        .select("id,email,access_token,expires_at,connected_at")
        .eq("id", tokenDocId)
        .maybeSingle()
      if (error) throw error
      const exists = Boolean(data?.id)
      const valid = Boolean(data?.access_token) && (!data?.expires_at || Number(data.expires_at) > Date.now())
      return json({
        exists,
        valid,
        email: data?.email || null,
        connectedAt: data?.connected_at || null,
      })
    }

    const companyId = url.searchParams.get("company_id") || url.searchParams.get("companyId")
    const siteId = url.searchParams.get("site_id") || url.searchParams.get("siteId") || "default"
    const subsiteId = url.searchParams.get("subsite_id") || url.searchParams.get("subsiteId") || "default"
    const userId = url.searchParams.get("user_id") || url.searchParams.get("userId") || ""

    if (!companyId) {
      return json({
        gmail: { connected: false, email: null, connectedAt: null },
        outlook: { connected: false, email: null, connectedAt: null },
      })
    }
    await enforceCompanyAccess(supabaseAdmin, user.uid, companyId, authzMode, "oauth-status status")

    const gmailId = userId
      ? `${companyId}_${siteId}_${subsiteId}_${userId}_gmail`
      : `${companyId}_${siteId}_${subsiteId}_gmail`
    const outlookId = userId
      ? `${companyId}_${siteId}_${subsiteId}_${userId}_outlook`
      : `${companyId}_${siteId}_${subsiteId}_outlook`

    const [gmail, outlook] = await Promise.all([
      supabaseAdmin.from("oauth_tokens").select("id,email,access_token,expires_at,connected_at").eq("id", gmailId).maybeSingle(),
      supabaseAdmin.from("oauth_tokens").select("id,email,access_token,expires_at,connected_at").eq("id", outlookId).maybeSingle(),
    ])

    const gmailValid = Boolean(gmail.data?.access_token) && (!gmail.data?.expires_at || Number(gmail.data.expires_at) > Date.now())
    const outlookValid = Boolean(outlook.data?.access_token) && (!outlook.data?.expires_at || Number(outlook.data.expires_at) > Date.now())

    return json({
      gmail: { connected: gmailValid, email: gmail.data?.email || null, connectedAt: gmail.data?.connected_at || null },
      outlook: { connected: outlookValid, email: outlook.data?.email || null, connectedAt: outlook.data?.connected_at || null },
    })
  } catch (e) {
    const status =
      (e as { status?: number })?.status === 403 ||
      (e instanceof Error && e.message === "Forbidden")
        ? 403
        : 500
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, status)
  }
})

