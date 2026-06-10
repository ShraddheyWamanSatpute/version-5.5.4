import { createClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { decryptSecret, encryptSecret } from "../_shared/secretsCrypto.ts"
import { SERVER_KEYS, getEnv } from "../_shared/serverKeys.ts"
import { readAuthzMode, enforceCompanyAccess } from "../_shared/authz.ts"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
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

type Action =
  | "hmrcSaveClientSecret"
  | "hmrcGetConnectionStatus"
  | "hmrcExchangeCodeAndStoreTokens"
  | "hmrcRefreshAccessToken"

type Level = "company" | "site" | "subsite"

function parseLevel(v: any): Level {
  if (v === "company" || v === "site" || v === "subsite") return v
  throw new Error("Invalid level (company|site|subsite)")
}

function normId(v: any, fallback: string): string {
  const s = String(v ?? "").trim()
  return s || fallback
}

async function getRow(args: { companyId: string; siteId: string; subsiteId: string; level: Level }) {
  const { data, error } = await supabaseAdmin
    .from("hmrc_secret_settings")
    .select("*")
    .eq("company_id", args.companyId)
    .eq("site_id", args.siteId)
    .eq("subsite_id", args.subsiteId)
    .eq("level", args.level)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data as any
}

async function upsertRow(args: {
  companyId: string
  siteId: string
  subsiteId: string
  level: Level
  patch: Record<string, any>
}) {
  const now = Date.now()
  const { error } = await supabaseAdmin
    .from("hmrc_secret_settings")
    .upsert(
      {
        company_id: args.companyId,
        site_id: args.siteId,
        subsite_id: args.subsiteId,
        level: args.level,
        updated_at: now,
        ...(args.patch || {}),
      },
      { onConflict: "company_id,site_id,subsite_id,level" },
    )
  if (error) throw new Error(error.message)
}

function hmrcBaseUrl(environment: "sandbox" | "production"): string {
  return environment === "production" ? "https://api.service.hmrc.gov.uk" : "https://test-api.service.hmrc.gov.uk"
}

async function exchangeCode(opts: {
  clientId: string
  clientSecret: string
  code: string
  redirectUri: string
  environment: "sandbox" | "production"
}) {
  const tokenUrl = `${hmrcBaseUrl(opts.environment)}/oauth/token`
  const credentials = btoa(`${opts.clientId}:${opts.clientSecret}`)
  const res = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${credentials}`,
      Accept: "application/json",
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      code: opts.code,
      redirect_uri: opts.redirectUri,
    }).toString(),
  })
  const raw = await res.text().catch(() => "")
  if (!res.ok) throw new Error(`HMRC token exchange failed: HTTP ${res.status} ${raw.slice(0, 500)}`)
  const tokenData = raw ? JSON.parse(raw) : {}
  return tokenData as any
}

async function refreshToken(opts: {
  clientId: string
  clientSecret: string
  refreshToken: string
  environment: "sandbox" | "production"
}) {
  const tokenUrl = `${hmrcBaseUrl(opts.environment)}/oauth/token`
  const credentials = btoa(`${opts.clientId}:${opts.clientSecret}`)
  const res = await fetch(tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${credentials}`,
      Accept: "application/json",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: opts.refreshToken,
    }).toString(),
  })
  const raw = await res.text().catch(() => "")
  if (!res.ok) throw new Error(`HMRC token refresh failed: HTTP ${res.status} ${raw.slice(0, 500)}`)
  const tokenData = raw ? JSON.parse(raw) : {}
  return tokenData as any
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401)
    const user = await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })

    const body = await req.json().catch(() => ({}))
    const data = body?.data && typeof body.data === "object" ? body.data : body
    const action = String((data as any)?.action || (data as any)?.name || "").trim() as Action

    const companyId = String((data as any)?.companyId || "").trim()
    if (!companyId) return json({ ok: false, error: "companyId is required" }, 400)
    await enforceCompanyAccess(supabaseAdmin, user.uid, companyId, readAuthzMode(getEnv), `hmrc-secure-tokens ${action}`)

    const siteId = normId((data as any)?.siteId, "default")
    const subsiteId = normId((data as any)?.subsiteId, "default")

    if (action === "hmrcSaveClientSecret") {
      const level = parseLevel((data as any)?.level)
      const clientId = String((data as any)?.clientId || "").trim()
      const clientSecret = String((data as any)?.clientSecret || "").trim()
      if (!clientSecret || clientSecret.length < 8) return json({ ok: false, error: "clientSecret is required" }, 400)

      await upsertRow({
        companyId,
        siteId,
        subsiteId,
        level,
        patch: {
          client_id: clientId || null,
          client_secret_enc: clientSecret ? await encryptSecret(clientSecret) : null,
        },
      })
      return json({ success: true, storedAt: level })
    }

    if (action === "hmrcGetConnectionStatus") {
      // Search order: subsite → site → company
      const levels: Array<{ level: Level; site: string; subsite: string }> = [
        { level: "subsite", site: siteId, subsite: subsiteId },
        { level: "site", site: siteId, subsite: "default" },
        { level: "company", site: "default", subsite: "default" },
      ]

      let found: any = null
      let foundAt: Level | null = null
      for (const l of levels) {
        const row = await getRow({ companyId, siteId: l.site, subsiteId: l.subsite, level: l.level })
        if (row) {
          found = row
          foundAt = l.level
          break
        }
      }

      if (!foundAt) return json({ connected: false, status: "disconnected", foundAt: null })

      const hasClientSecret = Boolean(found?.client_secret_enc)
      const tokenExpiry = typeof found?.token_expiry === "number" ? found.token_expiry : 0
      const hasRefreshToken = Boolean(found?.refresh_token_enc)

      if (!hasRefreshToken) return json({ connected: false, status: "disconnected", foundAt, hasClientSecret })
      const now = Date.now()
      if (tokenExpiry > now + 300000) return json({ connected: true, status: "connected", foundAt, tokenExpiry, hasClientSecret })
      return json({ connected: true, status: "expired", foundAt, tokenExpiry, hasClientSecret })
    }

    if (action === "hmrcExchangeCodeAndStoreTokens") {
      const code = String((data as any)?.code || "").trim()
      const redirectUri = String((data as any)?.redirectUri || "").trim()
      const environment = ((data as any)?.environment === "production" ? "production" : "sandbox") as "sandbox" | "production"
      const clientId = String((data as any)?.clientId || (data as any)?.hmrcClientId || "").trim()
      if (!code) return json({ ok: false, error: "code is required" }, 400)
      if (!redirectUri) return json({ ok: false, error: "redirectUri is required" }, 400)
      if (!clientId) return json({ ok: false, error: "clientId is required" }, 400)

      // Prefer stored secret on subsite/site/company.
      const levels: Array<{ level: Level; site: string; subsite: string }> = [
        { level: "subsite", site: siteId, subsite: subsiteId },
        { level: "site", site: siteId, subsite: "default" },
        { level: "company", site: "default", subsite: "default" },
      ]

      let found: any = null
      let foundAt: Level | null = null
      for (const l of levels) {
        const row = await getRow({ companyId, siteId: l.site, subsiteId: l.subsite, level: l.level })
        if (row?.client_secret_enc) {
          found = row
          foundAt = l.level
          break
        }
      }

      if (!foundAt) return json({ ok: false, error: "Missing HMRC client secret. Save it first." }, 412)

      const clientSecret = await decryptSecret(String(found.client_secret_enc))
      const tokenData = await exchangeCode({ clientId, clientSecret, code, redirectUri, environment })
      const expiresIn = Number(tokenData.expires_in || 0)
      const expiryTime = Date.now() + Math.max(0, expiresIn) * 1000

      await upsertRow({
        companyId,
        siteId: foundAt === "company" ? "default" : siteId,
        subsiteId: foundAt === "subsite" ? subsiteId : "default",
        level: foundAt,
        patch: {
          client_id: clientId,
          access_token_enc: await encryptSecret(String(tokenData.access_token || "")),
          refresh_token_enc: await encryptSecret(String(tokenData.refresh_token || "")),
          token_expiry: expiryTime,
          environment,
        },
      })

      return json({ success: true, storedAt: foundAt, tokenExpiry: expiryTime })
    }

    if (action === "hmrcRefreshAccessToken") {
      const levels: Array<{ level: Level; site: string; subsite: string }> = [
        { level: "subsite", site: siteId, subsite: subsiteId },
        { level: "site", site: siteId, subsite: "default" },
        { level: "company", site: "default", subsite: "default" },
      ]

      let found: any = null
      let foundAt: Level | null = null
      for (const l of levels) {
        const row = await getRow({ companyId, siteId: l.site, subsiteId: l.subsite, level: l.level })
        if (row?.refresh_token_enc && row?.client_secret_enc && row?.client_id) {
          found = row
          foundAt = l.level
          break
        }
      }

      if (!foundAt) return json({ ok: false, error: "Missing HMRC refresh token. Reconnect to HMRC." }, 412)

      const clientId = String(found.client_id || "").trim()
      const clientSecret = await decryptSecret(String(found.client_secret_enc))
      const refresh = await decryptSecret(String(found.refresh_token_enc))
      const environment = (found.environment === "production" ? "production" : "sandbox") as "sandbox" | "production"

      const tokenData = await refreshToken({ clientId, clientSecret, refreshToken: refresh, environment })
      const expiresIn = Number(tokenData.expires_in || 0)
      const expiryTime = Date.now() + Math.max(0, expiresIn) * 1000
      const nextRefresh = String(tokenData.refresh_token || refresh)

      await upsertRow({
        companyId,
        siteId: foundAt === "company" ? "default" : siteId,
        subsiteId: foundAt === "subsite" ? subsiteId : "default",
        level: foundAt,
        patch: {
          access_token_enc: await encryptSecret(String(tokenData.access_token || "")),
          refresh_token_enc: await encryptSecret(nextRefresh),
          token_expiry: expiryTime,
          updated_at: Date.now(),
        },
      })

      return json({ success: true, storedAt: foundAt, tokenExpiry: expiryTime })
    }

    return json({ ok: false, error: "Unknown action" }, 404)
  } catch (e) {
    const status =
      (e as { status?: number })?.status === 403 ||
      (e instanceof Error && e.message === "Forbidden")
        ? 403
        : 500
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, status)
  }
})

