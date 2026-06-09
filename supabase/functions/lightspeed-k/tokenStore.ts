import type { SupabaseClient } from "npm:@supabase/supabase-js@2"
import { SERVER_KEYS } from "../_shared/serverKeys.ts"
import {
  K_OPERATOR_TABLE,
  POS_OAUTH_TABLE,
  operatorOAuthDocId,
  tokenDocId,
} from "./constants.ts"
import { mergeLightspeedPosIntegrationValue } from "./posIntegration.ts"

export type EnvName = "production" | "trial"

export type StoredToken = {
  id: string
  provider: string
  company_id: string
  site_id: string
  subsite_id: string
  environment: EnvName
  scope: string | null
  access_token: string
  refresh_token: string
  token_type: string
  expires_at_sec: number
}

export type OperatorOAuthRow = {
  client_id: string
  client_secret?: string
  redirect_uri?: string
  scope?: string
  environment?: EnvName
}

/** Tenant-stored OAuth app row (client_id may exist without secret after first save). */
export async function loadOperatorOAuthRow(
  supabase: SupabaseClient,
  companyId: string,
  siteId?: string,
  subsiteId?: string,
): Promise<OperatorOAuthRow | null> {
  const id = operatorOAuthDocId(companyId, siteId, subsiteId)
  const { data, error } = await supabase.from(K_OPERATOR_TABLE).select("*").eq("id", id).maybeSingle()
  if (error || !data) return null
  const client_id = String((data as any).client_id || "").trim()
  if (!client_id) return null
  const client_secret = String((data as any).client_secret || "").trim()
  return {
    client_id,
    client_secret: client_secret || undefined,
    redirect_uri: (data as any).redirect_uri ? String((data as any).redirect_uri).trim() : undefined,
    scope: (data as any).scope ? String((data as any).scope) : undefined,
    environment: (data as any).environment === "trial" ? "trial" : "production",
  }
}

export function resolveOAuthClientId(row: OperatorOAuthRow | null): string {
  return String(row?.client_id || SERVER_KEYS.lightspeed.clientId || "").trim()
}

/** Full credentials for token exchange / refresh (requires client secret). */
export async function loadOperatorOAuthCreds(
  supabase: SupabaseClient,
  companyId: string,
  siteId?: string,
  subsiteId?: string,
): Promise<{
  client_id: string
  client_secret: string
  redirect_uri?: string
  scope?: string
  environment?: EnvName
} | null> {
  const row = await loadOperatorOAuthRow(supabase, companyId, siteId, subsiteId)
  const client_id = resolveOAuthClientId(row)
  const client_secret = String(row?.client_secret || SERVER_KEYS.lightspeed.clientSecret || "").trim()
  if (!client_id || !client_secret) return null
  return {
    client_id,
    client_secret,
    redirect_uri: row?.redirect_uri,
    scope: row?.scope,
    environment: row?.environment,
  }
}

function getEnvBaseUrl(environment: EnvName): string {
  return environment === "trial" ? "https://api.trial.lsk.lightspeed.app" : "https://api.lsk.lightspeed.app"
}

async function refreshAccessToken(opts: {
  environment: EnvName
  refreshToken: string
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
  if (!clientId || !clientSecret) throw new Error("Missing Lightspeed K client credentials")

  const baseUrl = getEnvBaseUrl(opts.environment)
  const auth = btoa(`${clientId}:${clientSecret}`)
  const resp = await fetch(`${baseUrl}/oauth/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: opts.refreshToken,
    }).toString(),
  })
  const txt = await resp.text()
  if (!resp.ok) throw new Error(`Lightspeed token refresh failed (${resp.status}): ${txt.slice(0, 800)}`)
  return JSON.parse(txt)
}

export async function loadValidToken(
  supabase: SupabaseClient,
  companyId: string,
  siteId?: string,
  subsiteId?: string,
): Promise<{ token: StoredToken; accessToken: string }> {
  const id = tokenDocId(companyId, siteId, subsiteId)
  const { data, error } = await supabase.from(POS_OAUTH_TABLE).select("*").eq("id", id).maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) {
    const err = new Error("Not connected to Lightspeed (missing token)")
    ;(err as any).status = 400
    throw err
  }
  const row = data as unknown as StoredToken
  if (!row.access_token || !row.refresh_token) {
    const err = new Error("Invalid Lightspeed token document")
    ;(err as any).status = 500
    throw err
  }

  const nowSec = Math.floor(Date.now() / 1000)
  const expiry = Number(row.expires_at_sec || 0)
  const shouldRefresh = !expiry || expiry <= nowSec + 300

  if (!shouldRefresh) {
    return { token: row, accessToken: row.access_token }
  }

  const op = await loadOperatorOAuthCreds(supabase, companyId, siteId, subsiteId)
  const refreshed = await refreshAccessToken({
    environment: (row.environment || "production") as EnvName,
    refreshToken: row.refresh_token,
    operator: op ? { clientId: op.client_id, clientSecret: op.client_secret } : null,
  })
  const expiresAtSec = nowSec + (Number(refreshed.expires_in) || 3600)

  const { error: upErr } = await supabase.from(POS_OAUTH_TABLE).update({
    access_token: refreshed.access_token,
    refresh_token: refreshed.refresh_token || row.refresh_token,
    token_type: refreshed.token_type || row.token_type,
    scope: refreshed.scope || row.scope,
    expires_at_sec: expiresAtSec,
    updated_at: new Date().toISOString(),
  }).eq("id", id)
  if (upErr) throw new Error(upErr.message)

  await mergeLightspeedPosIntegrationValue(supabase, companyId, siteId, subsiteId, {
    tokenType: refreshed.token_type || row.token_type,
    tokenExpiry: expiresAtSec,
    scope: refreshed.scope || row.scope,
    updatedAt: Date.now(),
  })

  const next = {
    ...row,
    access_token: refreshed.access_token,
    refresh_token: refreshed.refresh_token || row.refresh_token,
    token_type: refreshed.token_type || row.token_type,
    scope: (refreshed.scope || row.scope) as string | null,
    expires_at_sec: expiresAtSec,
  } as StoredToken
  return { token: next, accessToken: String(refreshed.access_token) }
}

export async function deletePosOauthToken(
  supabase: SupabaseClient,
  companyId: string,
  siteId?: string,
  subsiteId?: string,
): Promise<void> {
  const id = tokenDocId(companyId, siteId, subsiteId)
  await supabase.from(POS_OAUTH_TABLE).delete().eq("id", id)
}

export async function upsertPosOauthToken(
  supabase: SupabaseClient,
  row: {
    id: string
    provider: string
    company_id: string
    site_id: string
    subsite_id: string
    environment: EnvName
    scope: string | null
    access_token: string
    refresh_token: string
    token_type: string
    expires_at_sec: number
  },
): Promise<void> {
  const { error } = await supabase.from(POS_OAUTH_TABLE).upsert(
    {
      ...row,
      connected_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  )
  if (error) throw new Error(error.message)
}
