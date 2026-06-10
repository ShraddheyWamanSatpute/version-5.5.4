import { createClient } from "npm:@supabase/supabase-js@2"
import { buildPushHTTPRequest } from "npm:@pushforge/builder@2.0.4"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { readAuthzMode } from "../_shared/authz.ts"

type PushSubscriptionJson = {
  endpoint: string
  keys?: {
    p256dh?: string
    auth?: string
  }
}

type PushPayload = {
  title: string
  body?: string
  message?: string
  url?: string
  icon?: string
  badge?: string
  data?: Record<string, unknown>
}

type RequestBody = {
  shell?: "app" | "admin" | "mobile"
  endpoint?: string
  userId?: string
  companyId?: string
  siteId?: string
  subsiteId?: string
  payload: PushPayload
  // Optional safety limit when targeting a shell (prevents accidental blasts)
  limit?: number
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

const supabaseAdmin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
)

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

function parsePrivateJwk(): Record<string, unknown> {
  const raw = (Deno.env.get("WEB_PUSH_VAPID_PRIVATE_JWK") || "").trim()
  if (!raw) throw new Error("Missing WEB_PUSH_VAPID_PRIVATE_JWK secret (JWK JSON).")
  try {
    return JSON.parse(raw)
  } catch {
    throw new Error("Invalid WEB_PUSH_VAPID_PRIVATE_JWK (must be JSON).")
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405)

  try {
    const body = (await req.json()) as RequestBody
    if (!body?.payload?.title) return json({ error: "Missing payload.title" }, 400)

    // ---- Authorization (staged via OPS_AUTHZ_ENFORCE) ----
    // Server-to-server callers present the service-role key (full targeting).
    // Browser callers must present a verified Firebase token and may only push to
    // their own user_id. Unauthenticated requests are rejected when enforcing.
    const authzMode = readAuthzMode((k) => Deno.env.get(k) || undefined)
    const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim()
    const serviceRoleKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SB_SERVICE_ROLE_KEY") || "").trim()
    const isServiceCaller = Boolean(serviceRoleKey) && bearer === serviceRoleKey
    let callerUid = ""
    if (!isServiceCaller) {
      const fbToken = getFirebaseBearerToken(req)
      const projectId = (Deno.env.get("FIREBASE_PROJECT_ID") || "").trim()
      if (fbToken && projectId) {
        try {
          const verified = await verifyFirebaseIdToken(fbToken, { projectId })
          callerUid = String(verified.uid || "").trim()
        } catch {
          callerUid = ""
        }
      }
    }
    if (authzMode !== "off" && !isServiceCaller) {
      if (!callerUid) {
        console.warn(`web-push-send authz ${authzMode === "on" ? "DENY" : "WOULD-DENY"} (unauthenticated) shell=${body.shell || ""} endpoint=${body.endpoint || ""}`)
        if (authzMode === "on") return json({ ok: false, error: "Unauthorized" }, 401)
      } else {
        if (body.userId && body.userId !== callerUid) {
          console.warn(`web-push-send authz ${authzMode === "on" ? "DENY" : "WOULD-DENY"} (cross-user) caller=${callerUid} target=${body.userId}`)
          if (authzMode === "on") return json({ ok: false, error: "Forbidden" }, 403)
        }
        // When enforcing, confine a browser caller strictly to its own subscriptions.
        if (authzMode === "on") {
          body.userId = callerUid
          body.endpoint = undefined
        }
      }
    }

    const limit = Number.isFinite(body.limit) ? Math.max(1, Math.min(500, body.limit!)) : 200
    const privateJWK = parsePrivateJwk()
    const adminContact = (Deno.env.get("WEB_PUSH_ADMIN_CONTACT") || "mailto:admin@example.com").trim()

    // Query subscriptions
    let query = supabaseAdmin
      .from("push_subscriptions")
      .select("endpoint,p256dh,auth,shell,user_id,company_id,site_id,subsite_id")
      .order("last_seen_at", { ascending: false })
      .limit(limit)

    if (body.endpoint) {
      query = query.eq("endpoint", body.endpoint)
    } else {
      if (body.shell) query = query.eq("shell", body.shell)
      if (body.userId) query = query.eq("user_id", body.userId)
      if (body.companyId) query = query.eq("company_id", body.companyId)
      if (body.siteId) query = query.eq("site_id", body.siteId)
      if (body.subsiteId) query = query.eq("subsite_id", body.subsiteId)
    }

    const { data: rows, error } = await query
    if (error) return json({ error: error.message }, 500)

    const subs = (rows || []).map((r: any): PushSubscriptionJson => ({
      endpoint: String(r.endpoint),
      keys: {
        p256dh: r.p256dh ? String(r.p256dh) : undefined,
        auth: r.auth ? String(r.auth) : undefined,
      },
    }))

    const payload = body.payload
    const messagePayload = {
      title: payload.title,
      body: payload.body || payload.message || "",
      icon: payload.icon,
      badge: payload.badge,
      data: { ...(payload.data || {}), url: payload.url || (payload.data as any)?.url },
    }

    const results: Array<{ endpoint: string; ok: boolean; status?: number; error?: string }> = []

    for (const sub of subs) {
      try {
        const built = await buildPushHTTPRequest({
          privateJWK,
          subscription: sub,
          message: {
            payload: messagePayload,
            adminContact,
          },
        })

        const res = await fetch(built.endpoint, {
          method: "POST",
          headers: built.headers,
          body: built.body,
        })

        if (res.status === 404 || res.status === 410) {
          // Subscription is gone — delete it.
          await supabaseAdmin.from("push_subscriptions").delete().eq("endpoint", sub.endpoint)
        } else if (res.ok) {
          // Mark as seen
          await supabaseAdmin
            .from("push_subscriptions")
            .update({ last_seen_at: Date.now(), updated_at: Date.now() })
            .eq("endpoint", sub.endpoint)
        }

        results.push({ endpoint: sub.endpoint, ok: res.ok, status: res.status })
      } catch (e) {
        results.push({ endpoint: sub.endpoint, ok: false, error: e instanceof Error ? e.message : String(e) })
      }
    }

    const okCount = results.filter((r) => r.ok).length
    return json({
      ok: true,
      targeted: subs.length,
      delivered: okCount,
      results,
    })
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500)
  }
})
