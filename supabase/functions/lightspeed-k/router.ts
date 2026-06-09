import type { SupabaseClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { SERVER_KEYS } from "../_shared/serverKeys.ts"
import {
  handleDeleteProductLink,
  handleListProductLinks,
  handleUpsertProductLink,
} from "../_shared/integrationProductLinkRoutes.ts"
import {
  requireCompanyMemberOrAdminSupport,
  requireIntegrationsActor,
} from "./authz.ts"
import {
  listCompaniesFromSupabase,
  listSitesFromSupabase,
  listSubsitesFromSupabase,
} from "./adminSupabaseDirectory.ts"
import {
  K_OPERATOR_TABLE,
  LIGHTSPEED_K_DEFAULT_SCOPES,
  lightspeedPosRowMeta,
  normalizeLightspeedKOauthScopes,
  operatorOAuthDocId,
  tokenDocId,
} from "./constants.ts"
import { buildLocationOptions, fetchBusinesses, fetchAllItems, fetchSales } from "./lightspeedHttp.ts"
import {
  appendLightspeedIntegrationAudit,
  getLightspeedPosIntegrationValue,
  mergeLightspeedPosIntegrationValue,
} from "./posIntegration.ts"
import { runLightspeedKSyncCore, runScheduleTick } from "./syncRun.ts"
import {
  deletePosOauthToken,
  loadOperatorOAuthCreds,
  loadOperatorOAuthRow,
  loadValidToken,
  resolveOAuthClientId,
  upsertPosOauthToken,
} from "./tokenStore.ts"
import type { EnvName } from "./tokenStore.ts"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-firebase-authorization, x-client-info, apikey, content-type, x-lightspeed-schedule-secret",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  })
}

function text(body: string, status = 200) {
  return new Response(body, { status, headers: { ...cors, "Cache-Control": "no-store" } })
}

function redirect(url: string, status = 302) {
  return new Response(null, { status, headers: { Location: url, ...cors } })
}

function base64UrlEncodeJson(obj: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj))
  let bin = ""
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!)
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function base64UrlDecodeJson(raw: string): unknown {
  const pad = raw.length % 4 === 0 ? "" : "=".repeat(4 - (raw.length % 4))
  const b64 = raw.replace(/-/g, "+").replace(/_/g, "/") + pad
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)!
  return JSON.parse(new TextDecoder().decode(out))
}

function getEnvBaseUrl(environment: EnvName): string {
  return environment === "trial" ? "https://api.trial.lsk.lightspeed.app" : "https://api.lsk.lightspeed.app"
}

function defaultCallbackUrl(req: Request): string {
  const u = new URL(req.url)
  return `${u.origin}/functions/v1/lightspeed-k/callback`
}

/** Prevent open redirects: only same-origin relative paths allowed. */
function sanitizeReturnPath(raw: string): string {
  const s = String(raw ?? "").trim().slice(0, 2048)
  if (!s.startsWith("/") || s.startsWith("//")) return "/Stock/Settings"
  return s
}

function sanitizeReturnOrigin(raw: string): string {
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

async function exchangeCodeForToken(opts: {
  environment: EnvName
  code: string
  redirectUri: string
  operator?: { clientId: string; clientSecret: string } | null
}): Promise<{
  access_token: string
  token_type: string
  expires_in: number
  refresh_token: string
  scope?: string
}> {
  const clientId = opts.operator?.clientId || SERVER_KEYS.lightspeed.clientId
  const clientSecret = opts.operator?.clientSecret || SERVER_KEYS.lightspeed.clientSecret
  if (!clientId || !clientSecret) throw new Error("Missing Lightspeed K credentials")

  const baseUrl = getEnvBaseUrl(opts.environment)
  const url = `${baseUrl}/oauth/token?${new URLSearchParams({
    grant_type: "authorization_code",
    code: opts.code,
    redirect_uri: opts.redirectUri,
  }).toString()}`
  const auth = btoa(`${clientId}:${clientSecret}`)
  const resp = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
  })
  const txt = await resp.text()
  if (!resp.ok) throw new Error(`Lightspeed token exchange failed (${resp.status}): ${txt.slice(0, 800)}`)
  return JSON.parse(txt)
}

async function buildAuthorizeUrl(req: Request, opts: {
  companyId: string
  siteId?: string
  subsiteId?: string
  returnPath: string
  returnOrigin?: string
  environment: EnvName
  scope: string
}, supabase: SupabaseClient): Promise<string> {
  const opRow = await loadOperatorOAuthRow(supabase, opts.companyId, opts.siteId, opts.subsiteId)
  const clientId = resolveOAuthClientId(opRow)
  if (!clientId) {
    throw new Error(
      "Missing Lightspeed OAuth Client ID. In 1Stop, enter Client ID + Secret under Integrations, click Connect again, or ask support to set LIGHTSPEEDK_CLIENT_ID on the server.",
    )
  }

  const redirectUri =
    (opRow?.redirect_uri && String(opRow.redirect_uri).trim()) ||
    SERVER_KEYS.lightspeed.redirectUri ||
    defaultCallbackUrl(req)

  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
  const scopeNorm = normalizeLightspeedKOauthScopes(opts.scope)
  const state = base64UrlEncodeJson({
    provider: "lightspeedk",
    companyId: opts.companyId,
    siteId: opts.siteId || "default",
    subsiteId: opts.subsiteId || "default",
    returnPath: sanitizeReturnPath(opts.returnPath),
    returnOrigin: sanitizeReturnOrigin(opts.returnOrigin || req.headers.get("origin") || req.headers.get("referer") || ""),
    environment: opts.environment,
    scope: scopeNorm,
    nonce,
    ts: Date.now(),
  })

  const baseUrl = getEnvBaseUrl(opts.environment)
  return `${baseUrl}/oauth/authorize?${new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: scopeNorm,
    state,
  }).toString()}`
}

export async function routeLightspeed(req: Request, supabase: SupabaseClient): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })

  const url = new URL(req.url)
  const pathOp = url.pathname.replace(/\/+$/, "").split("/").pop() === "callback" ? "callback" : ""
  const op = String(url.searchParams.get("op") || pathOp || "").trim()

  try {
    if (op === "oauth" && req.method === "GET") {
      const companyId = String(url.searchParams.get("company_id") || "").trim()
      const siteId = String(url.searchParams.get("site_id") || "").trim() || undefined
      const subsiteId = String(url.searchParams.get("subsite_id") || "").trim() || undefined
      const returnPath = sanitizeReturnPath(String(url.searchParams.get("return_path") || "/Stock/Settings"))
      const returnOrigin = sanitizeReturnOrigin(String(url.searchParams.get("return_origin") || ""))
      const environment = (String(url.searchParams.get("environment") || "production") === "trial"
        ? "trial"
        : "production") as EnvName
      const oRow = await loadOperatorOAuthRow(supabase, companyId, siteId, subsiteId)
      const scope = normalizeLightspeedKOauthScopes(
        String(url.searchParams.get("scope") || oRow?.scope || LIGHTSPEED_K_DEFAULT_SCOPES),
      )
      if (!companyId) return text("Missing company_id", 400)
      try {
        const authUrl = await buildAuthorizeUrl(req, { companyId, siteId, subsiteId, returnPath, returnOrigin, environment, scope }, supabase)
        return redirect(authUrl)
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e)
        return text(msg, 400)
      }
    }

    if (op === "connect" && (req.method === "GET" || req.method === "POST")) {
      const q = url.searchParams
      const body = req.method === "POST" ? await req.json().catch(() => ({})) : {}
      const b = typeof body === "object" && body ? body as Record<string, unknown> : {}
      const companyId = String(q.get("company_id") || q.get("companyId") || b.company_id || b.companyId || "").trim()
      const siteId = String(q.get("site_id") || q.get("siteId") || b.site_id || b.siteId || "").trim() || undefined
      const subsiteId =
        String(q.get("subsite_id") || q.get("subsiteId") || b.subsite_id || b.subsiteId || "").trim() || undefined
      const returnPath = sanitizeReturnPath(
        String(q.get("return_path") || q.get("returnPath") || b.return_path || b.returnPath || "/Stock/Settings"),
      )
      const returnOrigin = sanitizeReturnOrigin(
        String(q.get("return_origin") || q.get("returnOrigin") || b.return_origin || b.returnOrigin || ""),
      )
      const environment = (String(q.get("environment") || b.environment || "production") === "trial"
        ? "trial"
        : "production") as EnvName
      const oRow = await loadOperatorOAuthRow(supabase, companyId, siteId, subsiteId)
      const scope = normalizeLightspeedKOauthScopes(
        String(q.get("scope") || b.scope || oRow?.scope || LIGHTSPEED_K_DEFAULT_SCOPES),
      )
      if (!companyId) return json({ ok: false, error: "Missing company_id" }, 400)
      const authUrl = await buildAuthorizeUrl(req, { companyId, siteId, subsiteId, returnPath, returnOrigin, environment, scope }, supabase)
      const mode = String(q.get("mode") || b.mode || "").toLowerCase()
      if (mode === "json") return json({ ok: true, url: authUrl, authUrl, data: { authUrl } })
      return redirect(authUrl)
    }

    if (op === "callback" && req.method === "GET") {
      const code = url.searchParams.get("code")
      const state = url.searchParams.get("state")
      const errQ = url.searchParams.get("error")
      if (errQ) return text(`OAuth error: ${errQ}`, 400)
      if (!code || !state) return text("Missing code or state", 400)

      const decoded = base64UrlDecodeJson(String(state)) as Record<string, unknown>
      if (String(decoded?.provider || "") !== "lightspeedk") {
        return text("Invalid OAuth state (provider)", 400)
      }
      const ts = Number(decoded?.ts)
      if (!Number.isFinite(ts) || Date.now() - ts > 25 * 60 * 1000) {
        return text("OAuth session expired. Please click Connect again.", 400)
      }
      const nonce = String(decoded?.nonce || "")
      if (nonce.length < 8) return text("Invalid OAuth state", 400)

      const companyId = String(decoded?.companyId || "").trim()
      const siteId = String(decoded?.siteId || "").trim()
      const subsiteId = String(decoded?.subsiteId || "").trim()
      const returnPath = sanitizeReturnPath(String(decoded?.returnPath || "/Stock/Settings"))
      const returnOrigin = sanitizeReturnOrigin(String(decoded?.returnOrigin || ""))
      const environment = (String(decoded?.environment || "production") === "trial" ? "trial" : "production") as EnvName
      const scopeHint = normalizeLightspeedKOauthScopes(String(decoded?.scope || LIGHTSPEED_K_DEFAULT_SCOPES))
      if (!companyId) return text("Invalid state (missing companyId)", 400)

      const o = await loadOperatorOAuthCreds(supabase, companyId, siteId, subsiteId)
      const redirectUri =
        (o?.redirect_uri && String(o.redirect_uri).trim()) ||
        SERVER_KEYS.lightspeed.redirectUri ||
        defaultCallbackUrl(req)

      const token = await exchangeCodeForToken({
        environment,
        code: String(code),
        redirectUri,
        operator: o ? { clientId: o.client_id, clientSecret: o.client_secret } : null,
      })
      const nowSec = Math.floor(Date.now() / 1000)
      const expiresAtSec = nowSec + (Number(token.expires_in) || 3600)

      await upsertPosOauthToken(supabase, {
        id: tokenDocId(companyId, siteId, subsiteId),
        provider: "lightspeedk",
        company_id: companyId,
        site_id: siteId || "default",
        subsite_id: subsiteId || "default",
        environment,
        scope: token.scope || scopeHint || null,
        access_token: token.access_token,
        refresh_token: token.refresh_token,
        token_type: token.token_type,
        expires_at_sec: expiresAtSec,
      })

      const s = siteId !== "default" ? siteId : undefined
      const ss = subsiteId !== "default" ? subsiteId : undefined
      await mergeLightspeedPosIntegrationValue(supabase, companyId, s, ss, {
        provider: "lightspeed",
        environment,
        scope: token.scope || scopeHint,
        tokenType: token.token_type,
        tokenExpiry: expiresAtSec,
        isEnabled: true,
        isConnected: true,
        connectedAt: Date.now(),
        syncStatus: "idle",
        updatedAt: Date.now(),
      })

      const sep = returnPath.includes("?") ? "&" : "?"
      return redirect(`${returnOrigin}${returnPath}${sep}success=true&provider=lightspeed`)
    }

    if (op === "refresh" && req.method === "POST") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      const body = await req.json().catch(() => ({})) as any
      const companyId = String(body.companyId || "").trim()
      const siteId = String(body.siteId || "").trim() || undefined
      const subsiteId = String(body.subsiteId || "").trim() || undefined
      if (!companyId) return json({ ok: false, error: "Missing companyId" }, 400)
      await requireCompanyMemberOrAdminSupport(supabase, user.uid, companyId)

      const { token: refreshedRow } = await loadValidToken(supabase, companyId, siteId, subsiteId)
      return json({ ok: true, tokenExpiry: refreshedRow.expires_at_sec })
    }

    if (op === "disconnect" && req.method === "POST") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      const body = await req.json().catch(() => ({})) as any
      const companyId = String(body.companyId || "").trim()
      const siteId = String(body.siteId || "").trim() || undefined
      const subsiteId = String(body.subsiteId || "").trim() || undefined
      if (!companyId) return json({ ok: false, error: "Missing companyId" }, 400)
      await requireCompanyMemberOrAdminSupport(supabase, user.uid, companyId)
      await deletePosOauthToken(supabase, companyId, siteId, subsiteId)
      await mergeLightspeedPosIntegrationValue(supabase, companyId, siteId, subsiteId, {
        isEnabled: false,
        isConnected: false,
        syncStatus: "idle",
        syncError: null,
        tokenType: null,
        tokenExpiry: null,
        scope: null,
        businessId: null,
        businessName: null,
        businessLocationId: null,
        businessLocationName: null,
        updatedAt: Date.now(),
      })
      return json({ ok: true })
    }

    /** Company/site members: store OAuth app Client ID (+ optional Client Secret) for this tenant — same DB path as admin. */
    if (op === "save-credentials" && req.method === "POST") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      const body = await req.json().catch(() => ({})) as Record<string, unknown>
      const company_id = String(body.company_id ?? body.companyId ?? "").trim()
      const site_raw = body.site_id ?? body.siteId
      const subsite_raw = body.subsite_id ?? body.subsiteId
      const site_id = String(
        site_raw !== undefined && site_raw !== null && site_raw !== "" ? site_raw : "default",
      ).trim() || "default"
      const subsite_id = String(
        subsite_raw !== undefined && subsite_raw !== null && subsite_raw !== "" ? subsite_raw : "default",
      ).trim() || "default"
      const envRaw = body.env ?? body.environment
      const env = String(envRaw || "production") === "trial" ? "trial" : "production"
      const client_id = String(body.client_id ?? body.clientId ?? "").trim()
      const client_secret = String(body.client_secret ?? body.clientSecret ?? "").trim()
      const redirect_uri =
        String(body.redirect_uri ?? body.redirectUri ?? "").trim() ||
        SERVER_KEYS.lightspeed.redirectUri ||
        defaultCallbackUrl(req)
      const scope = normalizeLightspeedKOauthScopes(String(body.scope ?? ""))
      if (!company_id || !client_id) {
        return json({ ok: false, error: "Missing company_id or client_id" }, 400)
      }

      await requireCompanyMemberOrAdminSupport(supabase, user.uid, company_id)

      const docId = operatorOAuthDocId(company_id, site_id, subsite_id)
      const firePayload: Record<string, unknown> = {
        id: docId,
        company_id,
        site_id,
        subsite_id,
        client_id,
        redirect_uri: redirect_uri || null,
        scope,
        environment: env,
        updated_at: new Date().toISOString(),
        updated_by_uid: user.uid,
      }
      if (client_secret) firePayload.client_secret = client_secret

      const { error: upOp } = await supabase.from(K_OPERATOR_TABLE).upsert(firePayload, { onConflict: "id" })
      if (upOp) return json({ ok: false, error: upOp.message }, 500)

      const oRow = await loadOperatorOAuthRow(supabase, company_id, site_id, subsite_id)
      const s = site_id === "default" ? undefined : site_id
      const ss = subsite_id === "default" ? undefined : subsite_id
      await mergeLightspeedPosIntegrationValue(supabase, company_id, s, ss, {
        clientId: client_id,
        redirectUri: redirect_uri || null,
        scope,
        environment: env,
        hasServerSecret: Boolean(client_secret || oRow?.client_secret),
        updatedAt: Date.now(),
      })
      await appendLightspeedIntegrationAudit(supabase, company_id, s, ss, {
        ts: Date.now(),
        action: "save_credentials",
        actorUid: user.uid,
      })
      return json({ ok: true })
    }

    if (op === "businesses" && (req.method === "GET" || req.method === "POST")) {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      const q = url.searchParams
      const body = req.method === "POST" ? await req.json().catch(() => ({})) : {}
      const b = typeof body === "object" && body ? body as Record<string, unknown> : {}
      const companyId = String(
        (req.method === "GET" ? q.get("companyId") : b.companyId) || "",
      ).trim()
      const siteId = String((req.method === "GET" ? q.get("siteId") : b.siteId) || "").trim() || undefined
      const subsiteId = String((req.method === "GET" ? q.get("subsiteId") : b.subsiteId) || "").trim() || undefined
      if (!companyId) return json({ ok: false, error: "Missing companyId" }, 400)
      await requireCompanyMemberOrAdminSupport(supabase, user.uid, companyId)
      const { token, accessToken } = await loadValidToken(supabase, companyId, siteId, subsiteId)
      const raw = await fetchBusinesses((token.environment || "production") as EnvName, accessToken)
      const locations = buildLocationOptions(raw)
      return json({ ok: true, locations, rawSummary: { count: locations.length } })
    }

    if (op === "save-location" && req.method === "POST") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      const body = await req.json().catch(() => ({})) as Record<string, unknown>
      const company_id = String(body.company_id ?? body.companyId ?? "").trim()
      const site_raw = body.site_id ?? body.siteId
      const subsite_raw = body.subsite_id ?? body.subsiteId
      const site_id = String(site_raw !== undefined && site_raw !== null && site_raw !== "" ? site_raw : "default").trim() || "default"
      const subsite_id = String(subsite_raw !== undefined && subsite_raw !== null && subsite_raw !== "" ? subsite_raw : "default").trim() || "default"
      const business_location_id = Number(body.business_location_id ?? body.businessLocationId ?? 0)
      if (!company_id || !Number.isFinite(business_location_id) || business_location_id <= 0) {
        return json({ ok: false, error: "Missing company_id or business_location_id" }, 400)
      }
      await requireCompanyMemberOrAdminSupport(supabase, user.uid, company_id)
      const s = site_id === "default" ? undefined : site_id
      const ss = subsite_id === "default" ? undefined : subsite_id
      const { token, accessToken } = await loadValidToken(supabase, company_id, s, ss)
      const env = (token.environment || "production") as EnvName
      const rawBiz = await fetchBusinesses(env, accessToken)
      const businesses = buildLocationOptions(rawBiz)
      const match = businesses.find((b) => b.businessLocationId === business_location_id)
      await mergeLightspeedPosIntegrationValue(supabase, company_id, s, ss, {
        businessLocationId: business_location_id,
        businessLocationName: match?.businessLocationName || "",
        updatedAt: Date.now(),
      })
      await appendLightspeedIntegrationAudit(supabase, company_id, s, ss, {
        ts: Date.now(),
        action: "save_business_location",
        actorUid: user.uid,
        businessLocationId: business_location_id,
      })
      return json({ ok: true })
    }

    if (op === "sync" && req.method === "POST") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      const body = await req.json().catch(() => ({})) as any
      const companyId = String(body.companyId || "").trim()
      const siteId = String(body.siteId || "").trim() || undefined
      const subsiteId = String(body.subsiteId || "").trim() || undefined
      if (!companyId) return json({ ok: false, error: "Missing companyId" }, 400)
      await requireCompanyMemberOrAdminSupport(supabase, user.uid, companyId)
      const result = await runLightspeedKSyncCore({
        supabase,
        triggeredBy: "http",
        companyId,
        siteId,
        subsiteId,
        startDate: body.startDate ? String(body.startDate) : undefined,
        endDate: body.endDate ? String(body.endDate) : undefined,
        body: typeof body === "object" ? body : undefined,
      })
      return json(result)
    }

    if (op === "schedule-tick" && req.method === "POST") {
      const secret = String(req.headers.get("x-lightspeed-schedule-secret") || "").trim()
      if (!SERVER_KEYS.lightspeedSchedule.tickSecret || secret !== SERVER_KEYS.lightspeedSchedule.tickSecret) {
        return json({ ok: false, error: "Unauthorized" }, 401)
      }
      const out = await runScheduleTick(supabase)
      return json({ ok: true, ...out })
    }

    if (op === "admin-status" && req.method === "GET") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      await requireIntegrationsActor(supabase, user.uid)

      const company_id = String(url.searchParams.get("company_id") || "").trim()
      const site_id = String(url.searchParams.get("site_id") || "default").trim() || "default"
      const subsite_id = String(url.searchParams.get("subsite_id") || "default").trim() || "default"
      if (!company_id) return json({ error: "Missing company_id" }, 400)
      const site = site_id === "default" ? undefined : site_id
      const subsite = subsite_id === "default" ? undefined : subsite_id
      const meta = lightspeedPosRowMeta(company_id, site, subsite)
      const raw = await getLightspeedPosIntegrationValue(supabase, company_id, site, subsite)
      const { data: opRow } = await supabase.from(K_OPERATOR_TABLE).select("*").eq("id", operatorOAuthDocId(company_id, site_id, subsite_id)).maybeSingle()
      const hasOpSecret = Boolean(opRow && String((opRow as any).client_secret || "").trim())

      const s = site_id === "default" ? undefined : site_id
      const ss = subsite_id === "default" ? undefined : subsite_id
      const tokId = tokenDocId(company_id, s, ss)
      const { data: tokRow } = await supabase.from("pos_oauth_tokens").select("id").eq("id", tokId).maybeSingle()

      const auditSource = Array.isArray(raw?.integrationAudit) ? raw.integrationAudit as unknown[] : []
      const audit = auditSource
        .filter((row) => row && typeof row === "object")
        .sort((a: any, b: any) => Number(b.ts || 0) - Number(a.ts || 0))

      const { integrationAudit: _omit, ...rawSettings } = raw || {}
      return json({
        settingsPath: meta.rowId,
        settings: {
          ...rawSettings,
          clientId: (raw as any)?.clientId || (opRow as any)?.client_id || "",
          redirectUri: (raw as any)?.redirectUri || (opRow as any)?.redirect_uri || "",
          scope: (raw as any)?.scope || (opRow as any)?.scope || "",
          env: (raw as any)?.environment || (opRow as any)?.environment || "production",
          isConnected: Boolean((raw as any)?.isConnected) || Boolean(tokRow),
          hasServerSecret: Boolean((raw as any)?.hasServerSecret) || hasOpSecret,
        },
        audit: audit.slice(0, 50),
      })
    }

    if (op === "admin-preview" && req.method === "GET") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      await requireIntegrationsActor(supabase, user.uid)

      const company_id = String(url.searchParams.get("company_id") || "").trim()
      const site_id = String(url.searchParams.get("site_id") || "default").trim() || "default"
      const subsite_id = String(url.searchParams.get("subsite_id") || "default").trim() || "default"
      const financial_from = String(url.searchParams.get("financial_from") || "").trim()
      const financial_to = String(url.searchParams.get("financial_to") || "").trim()
      const blRaw = String(url.searchParams.get("business_location_id") || "").trim()
      const businessLocationId = blRaw ? Number(blRaw) : NaN
      if (!company_id) return json({ error: "Missing company_id" }, 400)

      const s = site_id === "default" ? undefined : site_id
      const ss = subsite_id === "default" ? undefined : subsite_id
      const { token, accessToken } = await loadValidToken(supabase, company_id, s, ss)
      const env = (token.environment || "production") as EnvName
      const rawBiz = await fetchBusinesses(env, accessToken)
      const businesses = buildLocationOptions(rawBiz)
      const settings = await getLightspeedPosIntegrationValue(supabase, company_id, s, ss)
      const selectedId = Number.isFinite(businessLocationId) && businessLocationId > 0
        ? businessLocationId
        : Number(settings?.businessLocationId || 0)

      let itemCount = 0
      let financialCount = 0
      let selectedBusinessLocationName: string | null = null
      if (Number.isFinite(selectedId) && selectedId > 0) {
        const match = businesses.find((b) => b.businessLocationId === selectedId)
        selectedBusinessLocationName = match?.businessLocationName ? String(match.businessLocationName) : null
        const items = await fetchAllItems(env, accessToken, selectedId)
        itemCount = items.length
        const sales = await fetchSales(env, accessToken, selectedId, financial_from || undefined, financial_to || undefined)
        financialCount = sales.length
      }
      return json({
        businesses,
        selectedBusinessLocationId: Number.isFinite(selectedId) && selectedId > 0 ? selectedId : null,
        selectedBusinessLocationName,
        itemCount,
        financialCount,
      })
    }

    if (op === "admin-save-credentials" && req.method === "POST") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      await requireIntegrationsActor(supabase, user.uid)

      const body = await req.json().catch(() => ({})) as any
      const company_id = String(body.company_id || "").trim()
      const site_id = String(body.site_id || "default").trim() || "default"
      const subsite_id = String(body.subsite_id || "default").trim() || "default"
      const env = String(body.env || "production") === "trial" ? "trial" : "production"
      const client_id = String(body.client_id || "").trim()
      const client_secret = String(body.client_secret || "").trim()
      const redirect_uri = String(body.redirect_uri || "").trim() || defaultCallbackUrl(req)
      const scope = normalizeLightspeedKOauthScopes(String(body.scope ?? ""))
      if (!company_id || !client_id) return json({ error: "Missing company_id or client_id" }, 400)

      const docId = operatorOAuthDocId(company_id, site_id, subsite_id)
      const firePayload: Record<string, unknown> = {
        id: docId,
        company_id,
        site_id,
        subsite_id,
        client_id,
        redirect_uri: redirect_uri || null,
        scope,
        environment: env,
        updated_at: new Date().toISOString(),
        updated_by_uid: user.uid,
      }
      if (client_secret) firePayload.client_secret = client_secret

      const { error: upOp } = await supabase.from(K_OPERATOR_TABLE).upsert(firePayload, { onConflict: "id" })
      if (upOp) return json({ error: upOp.message }, 500)

      const oRow = await loadOperatorOAuthRow(supabase, company_id, site_id, subsite_id)
      const site = site_id === "default" ? undefined : site_id
      const subsite = subsite_id === "default" ? undefined : subsite_id
      await mergeLightspeedPosIntegrationValue(supabase, company_id, site, subsite, {
        clientId: client_id,
        redirectUri: redirect_uri || null,
        scope,
        environment: env,
        hasServerSecret: Boolean(client_secret || oRow?.client_secret),
        updatedAt: Date.now(),
      })
      await appendLightspeedIntegrationAudit(supabase, company_id, site, subsite, {
        ts: Date.now(),
        action: "admin_save_credentials",
        actorUid: user.uid,
      })
      return json({ ok: true })
    }

    if (op === "admin-save-location" && req.method === "POST") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      await requireIntegrationsActor(supabase, user.uid)

      const body = await req.json().catch(() => ({})) as any
      const company_id = String(body.company_id || "").trim()
      const site_id = String(body.site_id || "default").trim() || "default"
      const subsite_id = String(body.subsite_id || "default").trim() || "default"
      const business_location_id = Number(body.business_location_id ?? 0)
      if (!company_id || !Number.isFinite(business_location_id) || business_location_id <= 0) {
        return json({ error: "Missing company_id or business_location_id" }, 400)
      }
      const s = site_id === "default" ? undefined : site_id
      const ss = subsite_id === "default" ? undefined : subsite_id
      const { token, accessToken } = await loadValidToken(supabase, company_id, s, ss)
      const env = (token.environment || "production") as EnvName
      const rawBiz = await fetchBusinesses(env, accessToken)
      const businesses = buildLocationOptions(rawBiz)
      const match = businesses.find((b) => b.businessLocationId === business_location_id)
      await mergeLightspeedPosIntegrationValue(supabase, company_id, s, ss, {
        businessLocationId: business_location_id,
        businessLocationName: match?.businessLocationName || "",
        updatedAt: Date.now(),
      })
      await appendLightspeedIntegrationAudit(supabase, company_id, s, ss, {
        ts: Date.now(),
        action: "admin_save_business_location",
        actorUid: user.uid,
        businessLocationId: business_location_id,
      })
      return json({ ok: true })
    }

    if ((op === "admin-sync-items" || op === "admin-sync-financials") && req.method === "POST") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      await requireIntegrationsActor(supabase, user.uid)

      const body = await req.json().catch(() => ({})) as any
      const companyId = String(body.company_id || "").trim()
      const siteId = String(body.site_id || "default").trim()
      const subsiteId = String(body.subsite_id || "default").trim()
      const business_location_id = Number(body.business_location_id ?? 0)
      if (!companyId || !Number.isFinite(business_location_id) || business_location_id <= 0) {
        return json({ error: "Missing company_id or business_location_id" }, 400)
      }
      const s = siteId === "default" ? undefined : siteId
      const ss = subsiteId === "default" ? undefined : subsiteId
      const syncBody: Record<string, unknown> = {
        companyId,
        siteId: s,
        subsiteId: ss,
        businessLocationId: business_location_id,
        syncProducts: op === "admin-sync-items",
        syncSales: op === "admin-sync-financials",
        syncInventory: false,
      }
      if (op === "admin-sync-financials") {
        if (body.financial_from) syncBody.startDate = String(body.financial_from)
        if (body.financial_to) syncBody.endDate = String(body.financial_to)
      }
      const result = await runLightspeedKSyncCore({
        supabase,
        triggeredBy: "http",
        companyId,
        siteId: s,
        subsiteId: ss,
        startDate: syncBody.startDate as string | undefined,
        endDate: syncBody.endDate as string | undefined,
        body: syncBody,
      })
      return json(result)
    }

    if (op === "admin-list-companies" && req.method === "GET") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      await requireIntegrationsActor(supabase, user.uid)
      const companies = await listCompaniesFromSupabase(supabase)
      return json({ companies })
    }

    if (op === "admin-list-sites" && req.method === "GET") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      await requireIntegrationsActor(supabase, user.uid)
      const company_id = String(url.searchParams.get("company_id") || "").trim()
      if (!company_id) return json({ error: "Missing company_id" }, 400)
      const sites = await listSitesFromSupabase(supabase, company_id)
      return json({ sites })
    }

    if (op === "admin-list-subsites" && req.method === "GET") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      await requireIntegrationsActor(supabase, user.uid)
      const company_id = String(url.searchParams.get("company_id") || "").trim()
      const site_id = String(url.searchParams.get("site_id") || "").trim()
      if (!company_id || !site_id) return json({ error: "Missing company_id or site_id" }, 400)
      const subsites = await listSubsitesFromSupabase(supabase, company_id, site_id)
      return json({ subsites })
    }

    if (op === "list-product-links" && req.method === "GET") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      const companyId = String(url.searchParams.get("companyId") || "").trim()
      if (!companyId) return json({ ok: false, error: "Missing companyId" }, 400)
      await requireCompanyMemberOrAdminSupport(supabase, user.uid, companyId)
      const siteId = String(url.searchParams.get("siteId") || "").trim() || undefined
      const subsiteId = String(url.searchParams.get("subsiteId") || "").trim() || undefined
      return json(await handleListProductLinks("lightspeed", supabase, companyId, siteId, subsiteId))
    }

    if (op === "upsert-product-link" && req.method === "POST") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      const body = await req.json().catch(() => ({})) as Record<string, unknown>
      const companyId = String(body.companyId || "").trim()
      if (!companyId) return json({ ok: false, error: "Missing companyId" }, 400)
      await requireCompanyMemberOrAdminSupport(supabase, user.uid, companyId)
      return json(await handleUpsertProductLink("lightspeed", supabase, body))
    }

    if (op === "delete-product-link" && req.method === "POST") {
      const fb = getFirebaseBearerToken(req)
      if (!fb) return json({ ok: false, error: "Missing Authorization Bearer token" }, 401)
      const user = await verifyFirebaseIdToken(fb, { projectId: SERVER_KEYS.firebase.projectId })
      const body = await req.json().catch(() => ({})) as Record<string, unknown>
      const companyId = String(body.companyId || "").trim()
      if (!companyId) return json({ ok: false, error: "Missing companyId" }, 400)
      await requireCompanyMemberOrAdminSupport(supabase, user.uid, companyId)
      return json(await handleDeleteProductLink("lightspeed", supabase, body))
    }

    return json({ ok: false, error: `Unknown op "${op}". See lightspeed-k Edge Function docs.` }, 404)
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const status = (e as any)?.status && Number.isFinite((e as any).status) ? Number((e as any).status) : 500
    return json({ ok: false, error: msg }, status >= 400 && status < 600 ? status : 500)
  }
}
