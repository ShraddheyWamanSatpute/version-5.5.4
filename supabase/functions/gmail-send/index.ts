import { createClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { SERVER_KEYS, requireEnv, getEnv } from "../_shared/serverKeys.ts"
import { readAuthzMode, enforceCompanyAccess } from "../_shared/authz.ts"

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

function base64UrlEncodeBytes(bytes: Uint8Array): string {
  let binary = ""
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

function toRFC822(opts: { from: string; to: string; subject: string; text: string }): string {
  const lines = [
    `From: ${opts.from}`,
    `To: ${opts.to}`,
    `Subject: ${opts.subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    opts.text,
  ]
  return lines.join("\r\n")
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

async function refreshAccessToken(refreshToken: string): Promise<{
  access_token: string
  expires_in?: number
  scope?: string
  token_type?: string
}> {
  const body = new URLSearchParams({
    client_id: googleClientId(),
    client_secret: googleClientSecret(),
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  })
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  })
  const text = await res.text().catch(() => "")
  const payload = text ? JSON.parse(text) : {}
  if (!res.ok) throw new Error(payload?.error_description || payload?.error || `Token refresh failed (${res.status})`)
  const at = String(payload?.access_token || "").trim()
  if (!at) throw new Error("Missing refreshed access_token")
  return payload
}

type GmailSendInput = {
  recipientEmail: string
  subject: string
  body: string
  companyId: string
  siteId?: string
  subsiteId?: string
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401)
    const user = await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })

    const raw = await req.json().catch(() => ({}))
    const data = (raw && typeof raw === "object" && "data" in raw) ? (raw as any).data : raw
    const input = (data || {}) as Partial<GmailSendInput>

    const recipientEmail = String(input.recipientEmail || "").trim()
    const subject = String(input.subject || "").trim()
    const body = String(input.body || "")
    const companyId = String(input.companyId || "").trim()
    const siteId = String(input.siteId || "default").trim() || "default"
    const subsiteId = String(input.subsiteId || "default").trim() || "default"

    if (!recipientEmail || !subject || !body) {
      return json({ ok: false, error: "recipientEmail, subject, and body are required" }, 400)
    }
    if (!companyId) return json({ ok: false, error: "companyId is required" }, 400)
    await enforceCompanyAccess(supabaseAdmin, user.uid, companyId, readAuthzMode(getEnv), "gmail-send")

    // Shared bookings mailbox token (no user_id in id)
    const tokenId = `${companyId}_${siteId}_${subsiteId}_gmail`
    const { data: tok, error: tokErr } = await supabaseAdmin
      .from("oauth_tokens")
      .select("*")
      .eq("id", tokenId)
      .maybeSingle()
    if (tokErr) throw tokErr
    if (!tok) return json({ ok: false, error: "Gmail OAuth not connected for this site/subsite" }, 404)

    let accessToken = String((tok as any)?.access_token || "").trim()
    const refreshToken = String((tok as any)?.refresh_token || "").trim()
    const expiresAt = typeof (tok as any)?.expires_at === "number" ? Number((tok as any).expires_at) : null
    const now = Date.now()

    if ((!accessToken || (expiresAt && expiresAt <= now + 30_000)) && refreshToken) {
      const refreshed = await refreshAccessToken(refreshToken)
      accessToken = String(refreshed.access_token || "").trim()
      const nextExpiresAt = typeof refreshed.expires_in === "number" ? now + refreshed.expires_in * 1000 : null
      const patch: Record<string, unknown> = {
        access_token: accessToken,
        token_type: refreshed.token_type || (tok as any)?.token_type || null,
        scope: refreshed.scope || (tok as any)?.scope || null,
        expires_at: nextExpiresAt,
        updated_at: now,
        last_used_at: now,
      }
      await supabaseAdmin.from("oauth_tokens").update(patch).eq("id", tokenId)
    }

    if (!accessToken) {
      return json({ ok: false, error: "Missing Gmail access token; reconnect Gmail" }, 401)
    }

    const fromEmail = String((tok as any)?.email || "").trim() || "me"
    const rfc822 = toRFC822({
      from: fromEmail === "me" ? "me" : fromEmail,
      to: recipientEmail,
      subject,
      text: body,
    })
    const rawMsg = base64UrlEncodeBytes(new TextEncoder().encode(rfc822))

    const sendRes = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw: rawMsg }),
    })
    const sendText = await sendRes.text().catch(() => "")
    const sendPayload = sendText ? JSON.parse(sendText) : {}
    if (!sendRes.ok) {
      const msg =
        sendPayload?.error?.message ||
        sendPayload?.error_description ||
        `Gmail send failed (${sendRes.status})`
      return json({ ok: false, error: msg }, 502)
    }

    await supabaseAdmin.from("oauth_tokens").update({ last_used_at: now, updated_at: now }).eq("id", tokenId)

    return json({
      success: true,
      message: `Email sent successfully to ${recipientEmail}`,
      messageId: sendPayload?.id || null,
    })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const status = (e as { status?: number })?.status === 403 || msg === "Forbidden" ? 403 : 500
    return json({ ok: false, error: msg }, status)
  }
})

