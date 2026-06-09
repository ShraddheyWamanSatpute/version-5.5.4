import { APP_KEYS } from "../../../backend/config/keys"
import { auth } from "../../../backend/services/Firebase"
import type { HospitalityIntegrationId, HospitalityIntegrationSection } from "./hospitalityIntegrations"

const FUNCTION_BY_INTEGRATION: Record<HospitalityIntegrationId, string> = {
  deliverect: "deliverect-k",
  fourth: "fourth-k",
  harri: "harri-k",
  "mapal-one": "mapal-one-k",
  rekki: "rekki-k",
  vitamojo: "vitamojo-k",
  marketman: "marketman-k",
}

export function getHospitalityConnectorEdgeBaseUrl(id: HospitalityIntegrationId): string {
  const root = String(APP_KEYS.supabase?.url || "").trim().replace(/\/+$/, "")
  if (!root) return ""
  return `${root}/functions/v1/${FUNCTION_BY_INTEGRATION[id]}`
}

export async function sendHospitalityConnectorTestMirror(input: {
  integrationId: HospitalityIntegrationId
  provider: string
  companyId: string
  siteId?: string | null
  subsiteId?: string | null
  section: HospitalityIntegrationSection
  externalLocationId?: string
  externalLocationName?: string
}) {
  const user = auth.currentUser
  if (!user) throw new Error("Sign in required")
  const edgeBase = getHospitalityConnectorEdgeBaseUrl(input.integrationId)
  if (!edgeBase) throw new Error("Missing Supabase Edge Function URL")

  const token = await user.getIdToken()
  const anon = String(APP_KEYS.supabase?.anonKey || "").trim()
  const sampleId = `test-${Date.now()}`
  const resp = await fetch(`${edgeBase}/ingest`, {
    method: "POST",
    headers: {
      apikey: anon,
      Authorization: `Bearer ${anon}`,
      "X-Firebase-Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      companyId: input.companyId,
      siteId: input.siteId || null,
      subsiteId: input.subsiteId || null,
      section: input.section,
      triggerSource: "stock-settings-test",
      record: {
        section: input.section,
        entityType: "connection-test",
        externalId: sampleId,
        payload: {
          id: sampleId,
          provider: input.provider,
          source: "Stock Settings test mirror",
          externalLocationId: input.externalLocationId || "",
          externalLocationName: input.externalLocationName || "",
          createdAt: Date.now(),
        },
        metadata: {
          integrationId: input.integrationId,
          test: true,
        },
      },
    }),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok || data?.ok === false) throw new Error(data?.error || `Request failed (${resp.status})`)
  return data as { ok: boolean; provider: string; syncRunId: string; mirrored: number; ids: string[] }
}

async function hospitalityConnectorRequest<T>(
  integrationId: HospitalityIntegrationId,
  op: string,
  body: Record<string, unknown>,
): Promise<T> {
  const user = auth.currentUser
  if (!user) throw new Error("Sign in required")
  const edgeBase = getHospitalityConnectorEdgeBaseUrl(integrationId)
  if (!edgeBase) throw new Error("Missing Supabase Edge Function URL")

  const token = await user.getIdToken()
  const anon = String(APP_KEYS.supabase?.anonKey || "").trim()
  const resp = await fetch(`${edgeBase}/${encodeURIComponent(op)}`, {
    method: "POST",
    headers: {
      apikey: anon,
      Authorization: `Bearer ${anon}`,
      "X-Firebase-Authorization": `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  })
  const data = await resp.json().catch(() => ({}))
  if (!resp.ok || data?.ok === false) throw new Error(data?.error || `Request failed (${resp.status})`)
  return data as T
}

export type HospitalityCredentialStatus = {
  stored: boolean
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

export async function getHospitalityCredentialStatus(input: {
  integrationId: HospitalityIntegrationId
  companyId: string
  siteId?: string | null
  subsiteId?: string | null
}) {
  const data = await hospitalityConnectorRequest<{ ok: boolean; credentials: HospitalityCredentialStatus }>(
    input.integrationId,
    "credential-status",
    input,
  )
  return data.credentials
}

export async function saveHospitalityCredentials(input: {
  integrationId: HospitalityIntegrationId
  companyId: string
  siteId?: string | null
  subsiteId?: string | null
  clientId?: string
  username?: string
  accountId?: string
  apiKeyLabel?: string
  apiKey?: string
  clientSecret?: string
  webhookSecret?: string
  baseUrl?: string
  environment?: string
  authMethod?: string
}) {
  const data = await hospitalityConnectorRequest<{ ok: boolean; credentials: HospitalityCredentialStatus }>(
    input.integrationId,
    "save-credentials",
    input,
  )
  return data.credentials
}

export async function deleteHospitalityCredentials(input: {
  integrationId: HospitalityIntegrationId
  companyId: string
  siteId?: string | null
  subsiteId?: string | null
}) {
  await hospitalityConnectorRequest<{ ok: boolean; deleted: boolean }>(input.integrationId, "delete-credentials", input)
}

export async function runHospitalityConnectorPull(input: {
  integrationId: HospitalityIntegrationId
  companyId: string
  siteId?: string | null
  subsiteId?: string | null
  section: HospitalityIntegrationSection
  entityType: string
  path: string
  recordsPath?: string
  externalIdField?: string
  authMode?: string
}) {
  return await hospitalityConnectorRequest<{
    ok: boolean
    provider: string
    syncRunId: string
    pulled: number
    mirrored: number
    ids: string[]
  }>(input.integrationId, "pull", input)
}
