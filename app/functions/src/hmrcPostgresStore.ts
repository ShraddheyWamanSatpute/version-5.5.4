/**
 * HMRC OAuth + settings mirrored in public.hmrc_secret_settings (Supabase REST).
 * Uses ENC:* blobs compatible with firebase-functions hrCrypto/hmrcSecretsUtil.
 */

import { db as adminDb } from "./admin"
import { getHMRCSecretsPath, getHMRCSettingsPath, type HMRCLevel } from "./hmrcPaths"
import { restGetRows, restPatch, restPost } from "./supabaseMembership"

export type HmrcDbRow = Record<string, unknown> & { id?: string }

export function normHmrcSiteId(siteId?: string | null): string {
  const s = String(siteId ?? "").trim()
  return s || "default"
}

export function normHmrcSubsiteId(subsiteId?: string | null): string {
  const s = String(subsiteId ?? "").trim()
  return s || "default"
}

function postgresKeysForLevel(level: HMRCLevel, siteId?: string | null, subsiteId?: string | null): {
  siteKey: string
  subsiteKey: string
} {
  if (level === "company") return { siteKey: "default", subsiteKey: "default" }
  if (level === "site") return { siteKey: normHmrcSiteId(siteId), subsiteKey: "default" }
  return { siteKey: normHmrcSiteId(siteId), subsiteKey: normHmrcSubsiteId(subsiteId) }
}

function rtdbPathIds(level: HMRCLevel, siteId?: string | null, subsiteId?: string | null) {
  if (level === "subsite")
    return { siteId: String(siteId || "").trim() || null, subsiteId: String(subsiteId || "").trim() || null }
  if (level === "site") return { siteId: String(siteId || "").trim() || null, subsiteId: null as string | null }
  return { siteId: null as string | null, subsiteId: null as string | null }
}

export async function fetchHmrcPgRowSingle(
  companyId: string,
  siteKey: string,
  subsiteKey: string,
  level: HMRCLevel,
): Promise<HmrcDbRow | null> {
  const params = new URLSearchParams({
    select: "*",
    company_id: `eq.${companyId}`,
    site_id: `eq.${siteKey}`,
    subsite_id: `eq.${subsiteKey}`,
    level: `eq.${level}`,
    limit: "1",
  })
  const rows = await restGetRows(`hmrc_secret_settings?${params.toString()}`)
  const row = Array.isArray(rows) && rows[0] ? (rows[0] as HmrcDbRow) : null
  return row ?? null
}

/** Walk subsite → site → company; first existing Postgres row. */
export async function findHmrcPostgresScope(
  companyId: string,
  siteId?: string | null,
  subsiteId?: string | null,
): Promise<{ level: HMRCLevel; siteKey: string; subsiteKey: string; row: HmrcDbRow } | null> {
  try {
    const s = normHmrcSiteId(siteId)
    const ss = normHmrcSubsiteId(subsiteId)
    const order: Array<{ level: HMRCLevel; siteKey: string; subsiteKey: string }> = []
    if (s !== "default" && ss !== "default") order.push({ level: "subsite", siteKey: s, subsiteKey: ss })
    if (s !== "default") order.push({ level: "site", siteKey: s, subsiteKey: "default" })
    order.push({ level: "company", siteKey: "default", subsiteKey: "default" })

    for (const o of order) {
      const row = await fetchHmrcPgRowSingle(companyId, o.siteKey, o.subsiteKey, o.level)
      if (row) return { ...o, row }
    }
  } catch {
    /* SUPABASE_* missing or network — fall through to RTDB detection */
  }
  return null
}

export async function resolveHmcrConfiguration(
  companyId: string,
  siteId?: string | null,
  subsiteId?: string | null,
): Promise<{
  level: HMRCLevel
  pgRow: HmrcDbRow | null
  postgresSiteKey: string
  postgresSubsiteKey: string
  rtdbSiteId: string | null
  rtdbSubsiteId: string | null
} | null> {
  const pg = await findHmrcPostgresScope(companyId, siteId, subsiteId)
  if (pg) {
    const ids = rtdbPathIds(pg.level, siteId, subsiteId)
    return {
      level: pg.level,
      pgRow: pg.row,
      postgresSiteKey: pg.siteKey,
      postgresSubsiteKey: pg.subsiteKey,
      rtdbSiteId: ids.siteId,
      rtdbSubsiteId: ids.subsiteId,
    }
  }

  const candidates: Array<{ level: HMRCLevel; si: string | null; su: string | null }> = []
  if (siteId && subsiteId) candidates.push({ level: "subsite", si: String(siteId), su: String(subsiteId) })
  if (siteId) candidates.push({ level: "site", si: String(siteId), su: null })
  candidates.push({ level: "company", si: null, su: null })

  for (const c of candidates) {
    const path = getHMRCSettingsPath({ companyId, siteId: c.si, subsiteId: c.su, level: c.level })
    const snap = await adminDb.ref(path).get()
    if (snap.exists()) {
      const keys = postgresKeysForLevel(c.level, c.si, c.su)
      return {
        level: c.level,
        pgRow: null,
        postgresSiteKey: keys.siteKey,
        postgresSubsiteKey: keys.subsiteKey,
        rtdbSiteId: rtdbPathIds(c.level, c.si, c.su).siteId,
        rtdbSubsiteId: rtdbPathIds(c.level, c.si, c.su).subsiteId,
      }
    }
  }
  return null
}

export function settingsFromPgRow(row: HmrcDbRow | null | undefined): Record<string, unknown> {
  const p =
    row && row.settings_payload && typeof row.settings_payload === "object" ? (row.settings_payload as Record<string, unknown>) : {}
  const out: Record<string, unknown> = { ...p }
  const cid = String(row?.client_id ?? "").trim()
  if (cid) out.hmrcClientId = cid
  if (typeof row?.environment === "string" && row.environment) out.hmrcEnvironment = row.environment
  return out
}

export function secretsFromPgRow(row: HmrcDbRow | null | undefined): Record<string, unknown> {
  if (!row) return {}
  return {
    hmrcClientSecret: row.client_secret_enc ?? null,
    hmrcAccessToken: row.access_token_enc ?? null,
    hmrcRefreshToken: row.refresh_token_enc ?? null,
    hmrcTokenExpiry: typeof row.token_expiry === "number" ? row.token_expiry : 0,
    hmrcEnvironment: row.environment ?? null,
  }
}

export async function loadHmrcSettingsSecretsMerged(
  companyId: string,
  siteId?: string | null,
  subsiteId?: string | null,
): Promise<{ level: HMRCLevel; settings: Record<string, unknown>; secrets: Record<string, unknown> } | null> {
  const resolved = await resolveHmcrConfiguration(companyId, siteId, subsiteId)
  if (!resolved) return null

  const pgSettings = resolved.pgRow ? settingsFromPgRow(resolved.pgRow) : {}
  const pgSecrets = resolved.pgRow ? secretsFromPgRow(resolved.pgRow) : {}

  const sPath = getHMRCSettingsPath({
    companyId,
    siteId: resolved.rtdbSiteId,
    subsiteId: resolved.rtdbSubsiteId,
    level: resolved.level,
  })
  const secretsPath = getHMRCSecretsPath({
    companyId,
    siteId: resolved.rtdbSiteId,
    subsiteId: resolved.rtdbSubsiteId,
    level: resolved.level,
  })

  const [stSnap, seSnap] = await Promise.all([adminDb.ref(sPath).get(), adminDb.ref(secretsPath).get()])
  const rtSettings = ((stSnap.val() || {}) as Record<string, unknown>) || {}
  const rtSecrets = ((seSnap.val() || {}) as Record<string, unknown>) || {}

  return {
    level: resolved.level,
    settings: { ...rtSettings, ...pgSettings },
    secrets: { ...rtSecrets, ...pgSecrets },
  }
}

function omitUndefined(patch: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))
}

function mapSecretsToPgColumns(patch: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if ("hmrcClientSecret" in patch) out.client_secret_enc = patch.hmrcClientSecret
  if ("hmrcAccessToken" in patch) out.access_token_enc = patch.hmrcAccessToken
  if ("hmrcRefreshToken" in patch) out.refresh_token_enc = patch.hmrcRefreshToken
  if ("hmrcTokenExpiry" in patch) out.token_expiry = patch.hmrcTokenExpiry
  if ("hmrcEnvironment" in patch) out.environment = patch.hmrcEnvironment
  return out
}

/** Upsert HMRC row at explicit scope using Postgres composite keys aligned with Edge. */
export async function persistHmrcPgFields(
  companyId: string,
  level: HMRCLevel,
  patch: Record<string, unknown>,
  siteId?: string | null,
  subsiteId?: string | null,
): Promise<void> {
  const { siteKey, subsiteKey } = postgresKeysForLevel(level, siteId, subsiteId)
  const now = Date.now()
  const row = await fetchHmrcPgRowSingle(companyId, siteKey, subsiteKey, level)
  const pgPatch: Record<string, unknown> = {
    ...mapSecretsToPgColumns(patch),
    updated_at: now,
  }

  if ("client_id" in patch || "hmrcClientId" in patch) {
    const cid = String((patch as any).client_id ?? (patch as any).hmrcClientId ?? "").trim()
    if (cid) pgPatch.client_id = cid
  }

  if ("settings_payload" in patch && patch.settings_payload && typeof patch.settings_payload === "object") {
    pgPatch.settings_payload = patch.settings_payload
  }

  if (!row?.id) {
    const merged = omitUndefined({
      ...pgPatch,
      company_id: companyId,
      site_id: siteKey,
      subsite_id: subsiteKey,
      level,
      created_at: now,
      updated_at: now,
      settings_payload:
        pgPatch.settings_payload && typeof pgPatch.settings_payload === "object"
          ? pgPatch.settings_payload
          : ({} as Record<string, unknown>),
    })
    await restPost("hmrc_secret_settings", merged)
    return
  }

  delete (pgPatch as any).created_at
  await restPatch(`hmrc_secret_settings?id=eq.${encodeURIComponent(String(row.id))}`, omitUndefined(pgPatch as Record<string, unknown>))
}
