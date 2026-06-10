import { createClient } from "npm:@supabase/supabase-js@2"
import { SERVER_KEYS, getEnv, requireEnv } from "../_shared/serverKeys.ts"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { readAuthzMode, userHasCompanyAccess } from "../_shared/authz.ts"
import { signOAuthState, verifyOAuthState, isSignedOAuthState } from "../_shared/oauthState.ts"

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

function redirect(url: string, status: 302 | 303 = 302) {
  return new Response(null, {
    status,
    headers: { ...corsHeaders, Location: url },
  })
}

function base64UrlEncode(input: string): string {
  const bytes = new TextEncoder().encode(input)
  let binary = ""
  for (const b of bytes) binary += String.fromCharCode(b)
  // btoa is available in Deno/Edge
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

function sanitizeReturnPath(raw: unknown, fallback: string): string {
  const s = String(raw ?? "").trim().slice(0, 2048)
  if (!s) return fallback
  if (!s.startsWith("/") || s.startsWith("//")) return fallback
  return s
}

function sanitizeReturnOrigin(raw: unknown): string {
  const s = String(raw ?? "").trim().slice(0, 256)
  if (!s) return ""
  try {
    const u = new URL(s)
    if (u.protocol !== "http:" && u.protocol !== "https:") return ""
    return u.origin
  } catch {
    return ""
  }
}

function buildReturnRedirect(decoded: any, fallback: string): string {
  const returnUrl = String(decoded?.returnUrl || "").trim()
  if (returnUrl) {
    try {
      const u = new URL(returnUrl)
      if (u.protocol === "http:" || u.protocol === "https:") return u.toString()
    } catch {
      // fall through to origin + path
    }
  }
  const returnPath = sanitizeReturnPath(decoded?.returnPath, fallback)
  const returnOrigin = sanitizeReturnOrigin(decoded?.returnOrigin)
  return `${returnOrigin}${returnPath}`
}

const supabaseAdmin = createClient(
  SERVER_KEYS.supabase.url,
  SERVER_KEYS.supabase.serviceRoleKey,
)

function googleClientId(): string {
  return requireEnv("GOOGLE_OAUTH_CLIENT_ID")
}
function googleClientSecret(): string {
  return requireEnv("GOOGLE_OAUTH_CLIENT_SECRET")
}

function resolveRedirectUri(req: Request): string {
  const override = getEnv("GOOGLE_OAUTH_REDIRECT_URI")
  if (override) return override
  const url = new URL(req.url)
  return `${url.origin}/functions/v1/oauth-google/callback`
}

function authUrl(opts: { redirectUri: string; state: string }): string {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth")
  u.searchParams.set("client_id", googleClientId())
  u.searchParams.set("redirect_uri", opts.redirectUri)
  u.searchParams.set("response_type", "code")
  u.searchParams.set("access_type", "offline")
  u.searchParams.set("prompt", "consent")
  u.searchParams.set("include_granted_scopes", "true")
  u.searchParams.set("scope", [
    "openid",
    "email",
    "https://www.googleapis.com/auth/gmail.send",
    "https://www.googleapis.com/auth/gmail.readonly",
  ].join(" "))
  u.searchParams.set("state", opts.state)
  return u.toString()
}

async function exchangeCodeForTokens(opts: { code: string; redirectUri: string }) {
  const body = new URLSearchParams({
    code: opts.code,
    client_id: googleClientId(),
    client_secret: googleClientSecret(),
    redirect_uri: opts.redirectUri,
    grant_type: "authorization_code",
  })
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  })
  const text = await res.text().catch(() => "")
  const payload = text ? JSON.parse(text) : {}
  if (!res.ok) throw new Error(payload?.error_description || payload?.error || `Token exchange failed (${res.status})`)
  return payload as {
    access_token?: string
    refresh_token?: string
    expires_in?: number
    token_type?: string
    scope?: string
    id_token?: string
  }
}

async function fetchUserEmail(accessToken: string): Promise<string> {
  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  const text = await res.text().catch(() => "")
  const payload = text ? JSON.parse(text) : {}
  if (!res.ok) throw new Error(payload?.error?.message || `Failed to fetch userinfo (${res.status})`)
  return String(payload?.email || "").trim()
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "GET" && req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    const url = new URL(req.url)
    const pathOp = url.pathname.replace(/\/+$/, "").split("/").pop() === "callback" ? "callback" : ""
    const op = String(url.searchParams.get("op") || pathOp || "oauth").trim()
    const redirectUri = resolveRedirectUri(req)

    // Authenticated initiation: verify the caller + company membership, then return
    // a Google authorize URL whose state is HMAC-signed (the callback verifies it).
    if (op === "begin") {
      const masterKey = (getEnv("EDGE_SECRETS_MASTER_KEY") || "").trim()
      const authzMode = readAuthzMode(getEnv)
      let bodyData: Record<string, unknown> = {}
      if (req.method === "POST") {
        const parsed = await req.json().catch(() => ({}))
        bodyData = ((parsed && typeof parsed === "object" && "data" in parsed ? (parsed as any).data : parsed) || {}) as Record<string, unknown>
      }
      const pick = (a: string, b: string) =>
        String((bodyData as any)?.[a] ?? (bodyData as any)?.[b] ?? url.searchParams.get(a) ?? url.searchParams.get(b) ?? "").trim()
      const companyId = pick("company_id", "companyId")
      const siteId = pick("site_id", "siteId") || "default"
      const subsiteId = pick("subsite_id", "subsiteId") || "default"
      const userId = pick("user_id", "userId") || "anonymous"
      const returnUrl = pick("return_url", "returnUrl")
      const returnPath = sanitizeReturnPath(pick("return_path", "returnPath"), "/Bookings/Settings")
      const returnOrigin = sanitizeReturnOrigin(pick("return_origin", "returnOrigin") || req.headers.get("origin") || req.headers.get("referer") || "")

      const fbToken = getFirebaseBearerToken(req)
      let uid = ""
      try {
        if (fbToken) uid = String((await verifyFirebaseIdToken(fbToken, { projectId: SERVER_KEYS.firebase.projectId })).uid || "").trim()
      } catch {
        uid = ""
      }
      if (authzMode !== "off") {
        if (!uid) {
          console.warn("oauth-google begin DENY (unauthenticated)")
          if (authzMode === "on") return json({ ok: false, error: "Unauthorized" }, 401)
        } else if (companyId) {
          let allowed = false
          try {
            allowed = await userHasCompanyAccess(supabaseAdmin, uid, companyId)
          } catch (e) {
            if (authzMode === "on") throw e
          }
          if (!allowed) {
            console.warn(`oauth-google begin ${authzMode === "on" ? "DENY" : "WOULD-DENY"} (not a member) uid=${uid} company=${companyId}`)
            if (authzMode === "on") return json({ ok: false, error: "Forbidden" }, 403)
          }
        }
      }
      if (!companyId) return json({ ok: false, error: "company_id is required" }, 400)
      if (!masterKey) return json({ ok: false, error: "Server is missing the OAuth signing secret" }, 500)

      const state = await signOAuthState(
        { provider: "gmail", companyId, siteId, subsiteId, userId, returnUrl, returnPath, returnOrigin },
        masterKey,
      )
      return json({ ok: true, url: authUrl({ redirectUri, state }) })
    }

    if (op === "oauth") {
      const companyId = String(url.searchParams.get("company_id") || "").trim()
      const siteId = String(url.searchParams.get("site_id") || "default").trim() || "default"
      const subsiteId = String(url.searchParams.get("subsite_id") || "default").trim() || "default"
      const userId = String(url.searchParams.get("user_id") || "anonymous").trim() || "anonymous"
      const returnUrl = String(url.searchParams.get("return_url") || "").trim()
      const returnPath = sanitizeReturnPath(url.searchParams.get("return_path"), "/Bookings/Settings")
      const returnOrigin = sanitizeReturnOrigin(url.searchParams.get("return_origin") || req.headers.get("origin") || req.headers.get("referer") || "")

      const stateObj = { provider: "gmail", companyId, siteId, subsiteId, userId, returnUrl, returnPath, returnOrigin, ts: Date.now() }
      const state = base64UrlEncode(JSON.stringify(stateObj))
      return redirect(authUrl({ redirectUri, state }), 302)
    }

    if (op === "callback") {
      const code = String(url.searchParams.get("code") || "").trim()
      const state = String(url.searchParams.get("state") || "").trim()
      const err = String(url.searchParams.get("error") || "").trim()
      const masterKey = (getEnv("EDGE_SECRETS_MASTER_KEY") || "").trim()
      const authzMode = readAuthzMode(getEnv)

      let decoded: any = null
      let redirectBase = "/Bookings/Settings"
      if (state) {
        if (isSignedOAuthState(state)) {
          decoded = await verifyOAuthState(state, masterKey)
          if (decoded) {
            redirectBase = buildReturnRedirect(decoded, redirectBase)
          } else if (authzMode !== "off") {
            console.warn("oauth-google callback DENY (invalid/expired signed state)")
            return redirect(`/Bookings/Settings?error=invalid_state`, 302)
          }
        } else {
          // Legacy unsigned state (pre-signed flow).
          try {
            decoded = JSON.parse(base64UrlDecode(state))
            redirectBase = buildReturnRedirect(decoded, redirectBase)
          } catch {
            decoded = null
          }
          if (authzMode === "on") {
            console.warn("oauth-google callback DENY (unsigned legacy state)")
            return redirect(`${redirectBase}?error=unsigned_state`, 302)
          } else if (authzMode === "log") {
            console.warn("oauth-google callback WOULD-DENY (unsigned legacy state; accepting in log mode)")
          }
        }
      }

      if (err) {
        return redirect(`${redirectBase}?error=oauth_failed&message=${encodeURIComponent(err)}`, 302)
      }
      if (!code || !state) {
        return redirect(`${redirectBase}?error=missing_parameters`, 302)
      }

      const tokens = await exchangeCodeForTokens({ code, redirectUri })
      const accessToken = String(tokens.access_token || "").trim()
      if (!accessToken) return redirect(`${redirectBase}?error=missing_access_token`, 302)

      const email = await fetchUserEmail(accessToken).catch(() => "")

      const companyId = String(decoded?.companyId || url.searchParams.get("company_id") || "").trim()
      const siteId = String(decoded?.siteId || url.searchParams.get("site_id") || "default").trim() || "default"
      const subsiteId = String(decoded?.subsiteId || url.searchParams.get("subsite_id") || "default").trim() || "default"
      const userId = String(decoded?.userId || url.searchParams.get("user_id") || "anonymous").trim() || "anonymous"

      if (!companyId) return redirect(`${redirectBase}?error=missing_company_id`, 302)

      // Bookings uses a shared mailbox token id (no userId). Admin can still be per-user.
      const returnPath = String(decoded?.returnPath || "").toLowerCase()
      const isBookings = returnPath.includes("/bookings")
      const tokenDocId = isBookings
        ? `${companyId}_${siteId}_${subsiteId}_gmail`
        : `${companyId}_${siteId}_${subsiteId}_${userId}_gmail`
      const now = Date.now()
      const expiresAt = typeof tokens.expires_in === "number" && Number.isFinite(tokens.expires_in)
        ? now + tokens.expires_in * 1000
        : null

      const row = {
        id: tokenDocId,
        provider: "gmail",
        email: email || null,
        company_id: companyId,
        site_id: siteId,
        subsite_id: subsiteId,
        user_id: isBookings ? null : userId,
        access_token: tokens.access_token || null,
        refresh_token: tokens.refresh_token || null,
        token_type: tokens.token_type || null,
        scope: tokens.scope || null,
        expires_at: expiresAt,
        connected_at: now,
        last_used_at: now,
        payload: tokens,
        created_at: now,
        updated_at: now,
      }

      const { error: upErr } = await supabaseAdmin.from("oauth_tokens").upsert(row, { onConflict: "id" })
      if (upErr) throw upErr

      const sep = redirectBase.includes("?") ? "&" : "?"
      return redirect(`${redirectBase}${sep}success=true&provider=gmail&email=${encodeURIComponent(email || "")}`, 302)
    }

    return json({ ok: false, error: `Unknown op "${op}"` }, 404)
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return json({ ok: false, error: msg }, 500)
  }
})
