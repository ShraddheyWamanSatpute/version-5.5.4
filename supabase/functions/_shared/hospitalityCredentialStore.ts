import type { SupabaseClient } from "npm:@supabase/supabase-js@2"
import { decryptSecret, encryptSecret } from "./secretsCrypto.ts"
import { hospitalityScopeKeys, type HospitalityMirrorProvider } from "./hospitalityMirror.ts"

export type HospitalityCredentialStatus = {
  stored: boolean
  provider: HospitalityMirrorProvider
  companyId: string
  siteKey: string
  subsiteKey: string
  hasApiKey: boolean
  hasClientSecret: boolean
  hasAccessToken: boolean
  hasRefreshToken: boolean
  hasWebhookSecret: boolean
  tokenExpiry: number | null
  baseUrl: string
  clientId: string
  username: string
  accountId: string
  apiKeyLabel: string
  environment: string
  authMethod: string
  updatedAt: number | null
}

function credentialRowId(provider: HospitalityMirrorProvider, companyId: string, siteKey: string, subsiteKey: string): string {
  return `${provider}:${companyId}:${siteKey}:${subsiteKey}`
}

function clean(raw: unknown): string {
  return String(raw || "").trim()
}

function publicStatus(provider: HospitalityMirrorProvider, companyId: string, siteKey: string, subsiteKey: string, row: any): HospitalityCredentialStatus {
  return {
    stored: Boolean(row),
    provider,
    companyId,
    siteKey,
    subsiteKey,
    hasApiKey: Boolean(row?.api_key_enc),
    hasClientSecret: Boolean(row?.client_secret_enc),
    hasAccessToken: Boolean(row?.access_token_enc),
    hasRefreshToken: Boolean(row?.refresh_token_enc),
    hasWebhookSecret: Boolean(row?.webhook_secret_enc),
    tokenExpiry: typeof row?.token_expiry === "number" ? row.token_expiry : null,
    baseUrl: clean(row?.base_url),
    clientId: clean(row?.client_id),
    username: clean(row?.username),
    accountId: clean(row?.account_id),
    apiKeyLabel: clean(row?.api_key_label),
    environment: clean(row?.environment),
    authMethod: clean(row?.auth_method),
    updatedAt: typeof row?.updated_at === "number" ? row.updated_at : null,
  }
}

export async function getHospitalityCredentialStatus(
  supabase: SupabaseClient,
  input: {
    provider: HospitalityMirrorProvider
    companyId: string
    siteId?: string | null
    subsiteId?: string | null
  },
): Promise<HospitalityCredentialStatus> {
  const { site_key, subsite_key } = hospitalityScopeKeys(input.siteId, input.subsiteId)
  const { data, error } = await supabase
    .from("hospitality_integration_secrets")
    .select("*")
    .eq("provider", input.provider)
    .eq("company_id", input.companyId)
    .eq("site_key", site_key)
    .eq("subsite_key", subsite_key)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return publicStatus(input.provider, input.companyId, site_key, subsite_key, data)
}

export async function saveHospitalityCredentials(
  supabase: SupabaseClient,
  input: {
    provider: HospitalityMirrorProvider
    companyId: string
    siteId?: string | null
    subsiteId?: string | null
    clientId?: string
    username?: string
    accountId?: string
    apiKeyLabel?: string
    apiKey?: string
    clientSecret?: string
    accessToken?: string
    refreshToken?: string
    webhookSecret?: string
    tokenExpiry?: number | null
    baseUrl?: string
    environment?: string
    authMethod?: string
    metadata?: Record<string, unknown>
  },
): Promise<HospitalityCredentialStatus> {
  const { site_key, subsite_key } = hospitalityScopeKeys(input.siteId, input.subsiteId)
  const existing = await getHospitalityCredentialStatus(supabase, input)
  const patch: Record<string, unknown> = {
    id: credentialRowId(input.provider, input.companyId, site_key, subsite_key),
    provider: input.provider,
    company_id: input.companyId,
    site_key,
    subsite_key,
    updated_at: Date.now(),
    metadata: input.metadata || {},
  }

  if (input.clientId !== undefined) patch.client_id = clean(input.clientId) || null
  if (input.username !== undefined) patch.username = clean(input.username) || null
  if (input.accountId !== undefined) patch.account_id = clean(input.accountId) || null
  if (input.apiKeyLabel !== undefined) patch.api_key_label = clean(input.apiKeyLabel) || null
  if (input.environment !== undefined) patch.environment = clean(input.environment) || null
  if (input.authMethod !== undefined) patch.auth_method = clean(input.authMethod) || null
  if (input.baseUrl !== undefined) patch.base_url = clean(input.baseUrl) || null
  if (input.tokenExpiry !== undefined) patch.token_expiry = input.tokenExpiry || null
  if (input.apiKey) patch.api_key_enc = await encryptSecret(input.apiKey)
  if (input.clientSecret) patch.client_secret_enc = await encryptSecret(input.clientSecret)
  if (input.accessToken) patch.access_token_enc = await encryptSecret(input.accessToken)
  if (input.refreshToken) patch.refresh_token_enc = await encryptSecret(input.refreshToken)
  if (input.webhookSecret) patch.webhook_secret_enc = await encryptSecret(input.webhookSecret)

  const { error } = await supabase
    .from("hospitality_integration_secrets")
    .upsert(patch, { onConflict: "provider,company_id,site_key,subsite_key" })
  if (error) throw new Error(error.message)

  const next = await getHospitalityCredentialStatus(supabase, input)
  return {
    ...next,
    hasApiKey: next.hasApiKey || existing.hasApiKey,
    hasClientSecret: next.hasClientSecret || existing.hasClientSecret,
    hasAccessToken: next.hasAccessToken || existing.hasAccessToken,
    hasRefreshToken: next.hasRefreshToken || existing.hasRefreshToken,
    hasWebhookSecret: next.hasWebhookSecret || existing.hasWebhookSecret,
  }
}

export async function loadHospitalityCredentialsForServer(
  supabase: SupabaseClient,
  input: {
    provider: HospitalityMirrorProvider
    companyId: string
    siteId?: string | null
    subsiteId?: string | null
  },
): Promise<
  HospitalityCredentialStatus & {
    apiKey: string
    clientSecret: string
    accessToken: string
    refreshToken: string
    webhookSecret: string
  }
> {
  const { site_key, subsite_key } = hospitalityScopeKeys(input.siteId, input.subsiteId)
  const { data, error } = await supabase
    .from("hospitality_integration_secrets")
    .select("*")
    .eq("provider", input.provider)
    .eq("company_id", input.companyId)
    .eq("site_key", site_key)
    .eq("subsite_key", subsite_key)
    .maybeSingle()
  if (error) throw new Error(error.message)
  const status = publicStatus(input.provider, input.companyId, site_key, subsite_key, data)
  return {
    ...status,
    apiKey: data?.api_key_enc ? await decryptSecret(data.api_key_enc) : "",
    clientSecret: data?.client_secret_enc ? await decryptSecret(data.client_secret_enc) : "",
    accessToken: data?.access_token_enc ? await decryptSecret(data.access_token_enc) : "",
    refreshToken: data?.refresh_token_enc ? await decryptSecret(data.refresh_token_enc) : "",
    webhookSecret: data?.webhook_secret_enc ? await decryptSecret(data.webhook_secret_enc) : "",
  }
}

export async function deleteHospitalityCredentials(
  supabase: SupabaseClient,
  input: {
    provider: HospitalityMirrorProvider
    companyId: string
    siteId?: string | null
    subsiteId?: string | null
  },
): Promise<void> {
  const { site_key, subsite_key } = hospitalityScopeKeys(input.siteId, input.subsiteId)
  const { error } = await supabase
    .from("hospitality_integration_secrets")
    .delete()
    .eq("provider", input.provider)
    .eq("company_id", input.companyId)
    .eq("site_key", site_key)
    .eq("subsite_key", subsite_key)
  if (error) throw new Error(error.message)
}
