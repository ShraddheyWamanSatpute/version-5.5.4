import type { SupabaseClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "./firebaseAuth.ts"
import {
  finishHospitalitySyncRun,
  startHospitalitySyncRun,
  type HospitalityMirrorProvider,
  type HospitalityMirrorSection,
  upsertHospitalityMirrorRecord,
} from "./hospitalityMirror.ts"
import { requireCompanyMemberOrAdminSupport } from "../lightspeed-k/authz.ts"
import { SERVER_KEYS } from "./serverKeys.ts"
import { validateHospitalityWebhook } from "./hospitalityWebhookValidation.ts"
import {
  deleteHospitalityCredentials,
  getHospitalityCredentialStatus,
  loadHospitalityCredentialsForServer,
  saveHospitalityCredentials,
} from "./hospitalityCredentialStore.ts"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-firebase-authorization, x-client-info, apikey, content-type, x-1stop-webhook-secret, x-1stop-signature, x-hub-signature-256, x-signature, x-webhook-signature, x-webhook-event-id",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
}

const PROVIDER_SECTIONS: Record<HospitalityMirrorProvider, HospitalityMirrorSection[]> = {
  lightspeed: ["stock", "pos", "finance", "analytics"],
  square: ["stock", "pos", "finance", "analytics"],
  deliverect: ["pos", "stock", "analytics"],
  fourth: ["hr", "analytics", "stock", "supply", "finance"],
  harri: ["hr", "analytics"],
  mapal: ["pos", "analytics", "hr", "stock"],
  rekki: ["supply", "stock", "finance"],
  vitamojo: ["pos", "analytics", "stock", "finance"],
  marketman: ["stock", "supply", "finance", "pos", "analytics"],
}

const SECTION_SET = new Set<HospitalityMirrorSection>(["stock", "pos", "supply", "finance", "hr", "analytics"])

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  })
}

function clean(raw: unknown): string {
  return String(raw || "").trim()
}

function normalizeSection(raw: unknown): HospitalityMirrorSection {
  const section = clean(raw) as HospitalityMirrorSection
  if (!SECTION_SET.has(section)) {
    const err = new Error("Missing or invalid section")
    ;(err as any).status = 400
    throw err
  }
  return section
}

function normalizeRecord(raw: unknown, fallbackSection?: unknown) {
  const row = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const section = normalizeSection(row.section || fallbackSection)
  const entityType = clean(row.entityType || row.entity_type || row.type)
  const externalId = clean(row.externalId || row.external_id || row.id)
  if (!entityType) {
    const err = new Error("Record is missing entityType")
    ;(err as any).status = 400
    throw err
  }
  if (!externalId) {
    const err = new Error("Record is missing externalId")
    ;(err as any).status = 400
    throw err
  }
  const payload = row.payload && typeof row.payload === "object" && !Array.isArray(row.payload)
    ? (row.payload as Record<string, unknown>)
    : row
  const sourceUpdatedAt = Number(row.sourceUpdatedAt || row.source_updated_at || 0)
  return {
    section,
    entityType,
    externalId,
    localId: clean(row.localId || row.local_id) || null,
    payload,
    sourceUpdatedAt: Number.isFinite(sourceUpdatedAt) && sourceUpdatedAt > 0 ? sourceUpdatedAt : null,
    metadata: row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
      ? (row.metadata as Record<string, unknown>)
      : {},
  }
}

function firstSupportedSection(provider: HospitalityMirrorProvider): HospitalityMirrorSection {
  return PROVIDER_SECTIONS[provider][0] || "analytics"
}

function webhookExternalId(req: Request, body: Record<string, unknown>): string {
  const fromHeader =
    clean(req.headers.get("x-webhook-event-id")) ||
    clean(req.headers.get("x-event-id")) ||
    clean(req.headers.get("x-request-id"))
  if (fromHeader) return fromHeader
  const fromBody =
    clean(body.eventId || body.event_id || body.id || body.orderId || body.order_id || body.reference || body.uuid)
  return fromBody || `webhook-${Date.now()}`
}

function valueAtPath(source: unknown, path: unknown): unknown {
  const cleanPath = clean(path)
  if (!cleanPath) return source
  return cleanPath.split(".").reduce<unknown>((cursor, part) => {
    if (!cursor || typeof cursor !== "object") return undefined
    return (cursor as Record<string, unknown>)[part]
  }, source)
}

function recordsFromProviderPayload(payload: unknown, path?: unknown): unknown[] {
  const selected = valueAtPath(payload, path)
  if (Array.isArray(selected)) return selected
  if (selected && typeof selected === "object") {
    const row = selected as Record<string, unknown>
    for (const key of ["records", "items", "data", "results"]) {
      if (Array.isArray(row[key])) return row[key] as unknown[]
    }
  }
  return selected === undefined || selected === null ? [] : [selected]
}

function externalIdFromRecord(record: unknown, explicitField: unknown): string {
  const row = record && typeof record === "object" && !Array.isArray(record) ? (record as Record<string, unknown>) : {}
  return (
    clean(valueAtPath(row, explicitField)) ||
    clean(row.id || row.uuid || row.externalId || row.external_id || row.reference || row.sku || row.code) ||
    `provider-record-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  )
}

function safeProviderUrl(baseUrl: string, path: string, query: unknown): string {
  if (!baseUrl) {
    const err = new Error("Missing provider baseUrl in secure credentials")
    ;(err as any).status = 400
    throw err
  }
  if (!path.startsWith("/")) {
    const err = new Error("Pull path must start with /")
    ;(err as any).status = 400
    throw err
  }
  const url = new URL(path, baseUrl.replace(/\/+$/, "") + "/")
  if (query && typeof query === "object" && !Array.isArray(query)) {
    for (const [key, value] of Object.entries(query as Record<string, unknown>)) {
      if (value !== undefined && value !== null && String(value) !== "") url.searchParams.set(key, String(value))
    }
  }
  return url.toString()
}

async function handlePull(
  req: Request,
  supabase: SupabaseClient,
  provider: HospitalityMirrorProvider,
): Promise<Response> {
  const url = new URL(req.url)
  const body = await req.json().catch(() => ({}))
  const b = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
  const companyId = clean(b.companyId || b.company_id || url.searchParams.get("company_id"))
  const siteId = clean(b.siteId || b.site_id || url.searchParams.get("site_id")) || null
  const subsiteId = clean(b.subsiteId || b.subsite_id || url.searchParams.get("subsite_id")) || null
  if (!companyId) return json({ ok: false, error: "Missing companyId" }, 400)

  const actorUid = await requireRequestActor(req, supabase, companyId)
  const section = normalizeSection(b.section || url.searchParams.get("section") || firstSupportedSection(provider))
  if (!PROVIDER_SECTIONS[provider].includes(section)) {
    return json({ ok: false, error: `${provider} does not support section ${section}` }, 400)
  }
  const entityType = clean(b.entityType || b.entity_type || b.type || "provider-record")
  const pullPath = clean(b.path || b.pullPath || b.pull_path || url.searchParams.get("path"))
  if (!pullPath) return json({ ok: false, error: "Missing pull path" }, 400)

  const credentials = await loadHospitalityCredentialsForServer(supabase, { provider, companyId, siteId, subsiteId })
  const targetUrl = safeProviderUrl(credentials.baseUrl, pullPath, b.query)
  const method = clean(b.method || "GET").toUpperCase()
  if (method !== "GET") return json({ ok: false, error: "Only GET pull requests are currently supported" }, 400)

  const headers = new Headers({ Accept: "application/json" })
  const bearer = credentials.accessToken || credentials.apiKey
  const authMode = clean(b.authMode || b.auth_mode || credentials.authMethod).toLowerCase()
  if (bearer && authMode !== "none") {
    if (authMode.includes("x-api-key") || authMode.includes("api key")) {
      headers.set("X-API-Key", bearer)
    } else {
      headers.set("Authorization", `Bearer ${bearer}`)
    }
  }
  if (credentials.clientId) headers.set("X-Client-ID", credentials.clientId)
  if (credentials.accountId) headers.set("X-Account-ID", credentials.accountId)

  const syncRunId = await startHospitalitySyncRun(supabase, {
    provider,
    companyId,
    siteId,
    subsiteId,
    triggerSource: "pull",
    metadata: {
      actorUid,
      section,
      entityType,
      path: pullPath,
    },
  })

  const ids: string[] = []
  try {
    const providerResp = await fetch(targetUrl, { method, headers })
    const text = await providerResp.text()
    let payload: unknown = text
    try {
      payload = text ? JSON.parse(text) : null
    } catch {
      payload = { raw: text }
    }
    if (!providerResp.ok) {
      throw new Error(`Provider request failed (${providerResp.status})`)
    }
    const records = recordsFromProviderPayload(payload, b.recordsPath || b.records_path)
    for (const record of records) {
      ids.push(
        await upsertHospitalityMirrorRecord(supabase, {
          provider,
          companyId,
          siteId,
          subsiteId,
          section,
          entityType,
          externalId: externalIdFromRecord(record, b.externalIdField || b.external_id_field),
          payload: record && typeof record === "object" && !Array.isArray(record)
            ? (record as Record<string, unknown>)
            : { value: record },
          syncRunId,
          metadata: {
            source: "provider-pull",
            path: pullPath,
          },
        }),
      )
    }
    await finishHospitalitySyncRun(supabase, {
      id: syncRunId,
      status: "success",
      counts: { mirrored: ids.length, pulled: records.length },
      metadata: { actorUid, operation: "pull", path: pullPath, providerStatus: providerResp.status },
    })
    return json({ ok: true, provider, syncRunId, pulled: records.length, mirrored: ids.length, ids })
  } catch (e) {
    await finishHospitalitySyncRun(supabase, {
      id: syncRunId,
      status: "error",
      counts: { mirrored: ids.length },
      error: e instanceof Error ? e.message : String(e),
      metadata: { actorUid, operation: "pull", path: pullPath },
    })
    throw e
  }
}

async function handleWebhook(
  req: Request,
  supabase: SupabaseClient,
  provider: HospitalityMirrorProvider,
): Promise<Response> {
  const url = new URL(req.url)
  const rawBody = await req.text()
  let body: Record<string, unknown> = {}
  try {
    body = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {}
  } catch {
    return json({ ok: false, error: "Invalid JSON" }, 400)
  }

  const companyId = clean(body.companyId || body.company_id || url.searchParams.get("company_id"))
  const siteId = clean(body.siteId || body.site_id || url.searchParams.get("site_id")) || null
  const subsiteId = clean(body.subsiteId || body.subsite_id || url.searchParams.get("subsite_id")) || null
  if (!companyId) return json({ ok: false, error: "Missing companyId" }, 400)

  const credentials = await loadHospitalityCredentialsForServer(supabase, { provider, companyId, siteId, subsiteId })
  const validation = await validateHospitalityWebhook({
    provider,
    req,
    rawBody,
    secretOverride: credentials.webhookSecret,
  })
  if (!validation.ok) return json({ ok: false, error: validation.error }, validation.status)

  const section = normalizeSection(body.section || url.searchParams.get("section") || firstSupportedSection(provider))
  if (!PROVIDER_SECTIONS[provider].includes(section)) {
    return json({ ok: false, error: `${provider} does not support section ${section}` }, 400)
  }

  const entityType = clean(body.eventType || body.event_type || body.type || "webhook-event") || "webhook-event"
  const externalId = webhookExternalId(req, body)
  const syncRunId = await startHospitalitySyncRun(supabase, {
    provider,
    companyId,
    siteId,
    subsiteId,
    triggerSource: "webhook",
    metadata: {
      validationMode: validation.mode,
      entityType,
      externalId,
    },
  })

  try {
    const id = await upsertHospitalityMirrorRecord(supabase, {
      provider,
      companyId,
      siteId,
      subsiteId,
      section,
      entityType,
      externalId,
      payload: body,
      syncRunId,
      metadata: {
        source: "webhook",
        validationMode: validation.mode,
      },
    })
    await finishHospitalitySyncRun(supabase, {
      id: syncRunId,
      status: "success",
      counts: { mirrored: 1, webhookEvents: 1 },
      metadata: { validationMode: validation.mode, entityType, externalId },
    })
    return json({ ok: true, provider, syncRunId, mirrored: 1, id })
  } catch (e) {
    await finishHospitalitySyncRun(supabase, {
      id: syncRunId,
      status: "error",
      counts: { mirrored: 0, webhookEvents: 1 },
      error: e instanceof Error ? e.message : String(e),
      metadata: { validationMode: validation.mode, entityType, externalId },
    })
    throw e
  }
}

async function requireRequestActor(req: Request, supabase: SupabaseClient, companyId: string): Promise<string> {
  const bearer = getFirebaseBearerToken(req)
  if (!bearer) {
    const err = new Error("Missing Firebase authorization")
    ;(err as any).status = 401
    throw err
  }
  const decoded = await verifyFirebaseIdToken(bearer, { projectId: SERVER_KEYS.firebase.projectId })
  const uid = clean(decoded.uid)
  if (!uid) {
    const err = new Error("Invalid Firebase authorization")
    ;(err as any).status = 401
    throw err
  }
  await requireCompanyMemberOrAdminSupport(supabase, uid, companyId)
  return uid
}

export async function routeHospitalityConnector(
  req: Request,
  supabase: SupabaseClient,
  provider: HospitalityMirrorProvider,
): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })

  const url = new URL(req.url)
  const pathOp = clean(url.pathname.replace(/\/+$/, "").split("/").pop())
  const knownPathOps = new Set([
    "capabilities",
    "health",
    "credential-status",
    "save-credentials",
    "delete-credentials",
    "ingest",
    "mirror",
    "pull",
    "webhook",
  ])
  const op = clean(url.searchParams.get("op") || (knownPathOps.has(pathOp) ? pathOp : "") || "capabilities")

  try {
    if (req.method === "GET" && (op === "capabilities" || op === "health")) {
      return json({
        ok: true,
        provider,
        phase: 4,
        sections: PROVIDER_SECTIONS[provider],
        operations: ["capabilities", "credential-status", "save-credentials", "delete-credentials", "ingest", "pull", "webhook"],
      })
    }

    if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)
    if (op === "webhook") return await handleWebhook(req, supabase, provider)
    if (op === "pull") return await handlePull(req, supabase, provider)
    if (op === "credential-status" || op === "save-credentials" || op === "delete-credentials") {
      const body = await req.json().catch(() => ({}))
      const b = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
      const companyId = clean(b.companyId || b.company_id || url.searchParams.get("company_id"))
      const siteId = clean(b.siteId || b.site_id || url.searchParams.get("site_id")) || null
      const subsiteId = clean(b.subsiteId || b.subsite_id || url.searchParams.get("subsite_id")) || null
      if (!companyId) return json({ ok: false, error: "Missing companyId" }, 400)
      const actorUid = await requireRequestActor(req, supabase, companyId)

      if (op === "credential-status") {
        const status = await getHospitalityCredentialStatus(supabase, { provider, companyId, siteId, subsiteId })
        return json({ ok: true, provider, credentials: status })
      }

      if (op === "delete-credentials") {
        await deleteHospitalityCredentials(supabase, { provider, companyId, siteId, subsiteId })
        return json({ ok: true, provider, deleted: true })
      }

      const status = await saveHospitalityCredentials(supabase, {
        provider,
        companyId,
        siteId,
        subsiteId,
        clientId: clean(b.clientId || b.client_id),
        username: clean(b.username),
        accountId: clean(b.accountId || b.account_id),
        apiKeyLabel: clean(b.apiKeyLabel || b.api_key_label),
        apiKey: clean(b.apiKey || b.api_key),
        clientSecret: clean(b.clientSecret || b.client_secret),
        accessToken: clean(b.accessToken || b.access_token),
        refreshToken: clean(b.refreshToken || b.refresh_token),
        webhookSecret: clean(b.webhookSecret || b.webhook_secret),
        tokenExpiry: b.tokenExpiry !== undefined || b.token_expiry !== undefined
          ? Number(b.tokenExpiry || b.token_expiry || 0)
          : null,
        baseUrl: clean(b.baseUrl || b.base_url),
        environment: clean(b.environment),
        authMethod: clean(b.authMethod || b.auth_method),
        metadata: {
          actorUid,
          source: "stock-settings",
        },
      })
      return json({ ok: true, provider, credentials: status })
    }
    if (op !== "ingest" && op !== "mirror") return json({ ok: false, error: "Unknown operation" }, 404)

    const body = await req.json().catch(() => ({}))
    const b = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
    const companyId = clean(b.companyId || b.company_id || url.searchParams.get("company_id"))
    const siteId = clean(b.siteId || b.site_id || url.searchParams.get("site_id")) || null
    const subsiteId = clean(b.subsiteId || b.subsite_id || url.searchParams.get("subsite_id")) || null
    if (!companyId) return json({ ok: false, error: "Missing companyId" }, 400)

    const actorUid = await requireRequestActor(req, supabase, companyId)
    const rawRecords = Array.isArray(b.records) ? b.records : [b.record || b]
    const records = rawRecords.map((record) => normalizeRecord(record, b.section))
    for (const record of records) {
      if (!PROVIDER_SECTIONS[provider].includes(record.section)) {
        return json({ ok: false, error: `${provider} does not support section ${record.section}` }, 400)
      }
    }

    const syncRunId = await startHospitalitySyncRun(supabase, {
      provider,
      companyId,
      siteId,
      subsiteId,
      triggerSource: clean(b.triggerSource || b.trigger_source || "manual-ingest"),
      metadata: {
        actorUid,
        operation: op,
        source: "hospitality-connector-route",
      },
    })

    const ids: string[] = []
    try {
      for (const record of records) {
        ids.push(
          await upsertHospitalityMirrorRecord(supabase, {
            provider,
            companyId,
            siteId,
            subsiteId,
            section: record.section,
            entityType: record.entityType,
            externalId: record.externalId,
            localId: record.localId,
            payload: record.payload,
            sourceUpdatedAt: record.sourceUpdatedAt,
            syncRunId,
            metadata: record.metadata,
          }),
        )
      }
      await finishHospitalitySyncRun(supabase, {
        id: syncRunId,
        status: "success",
        counts: { mirrored: ids.length },
        metadata: { actorUid, operation: op },
      })
    } catch (e) {
      await finishHospitalitySyncRun(supabase, {
        id: syncRunId,
        status: "error",
        counts: { mirrored: ids.length },
        error: e instanceof Error ? e.message : String(e),
        metadata: { actorUid, operation: op },
      })
      throw e
    }

    return json({ ok: true, provider, syncRunId, mirrored: ids.length, ids })
  } catch (e) {
    const status = Number((e as any)?.status || 500)
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, status)
  }
}
