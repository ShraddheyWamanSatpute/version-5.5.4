/**
 * Lightspeed K-Series non-secret integration settings in Supabase `pos_integration_settings`
 * (same row id shape as app/frontend/components/pos/POSIntegrationSettings.tsx).
 */

const TABLE = "pos_integration_settings"
const PROVIDER = "lightspeed"

function getSupabaseConfig(): { url: string; serviceRoleKey: string } {
  const url = String(process.env.SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "")
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim()
  if (!url || !serviceRoleKey) {
    throw Object.assign(new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY"), { status: 500 })
  }
  return { url, serviceRoleKey }
}

async function supabaseRequest(path: string, init?: RequestInit): Promise<any> {
  const { url, serviceRoleKey } = getSupabaseConfig()
  const res = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => "")
    throw Object.assign(new Error(text || `Supabase request failed (${res.status})`), { status: 502 })
  }
  const text = await res.text().catch(() => "")
  return text ? JSON.parse(text) : null
}

function normalizeScope(siteId?: string, subsiteId?: string): { siteId?: string; subsiteId?: string } {
  const s = String(siteId ?? "").trim()
  const ss = String(subsiteId ?? "").trim()
  return {
    siteId: !s || s === "default" ? undefined : s,
    subsiteId: !ss || ss === "default" ? undefined : ss,
  }
}

/** Row id + FK columns for `pos_integration_settings` (matches POS UI). */
export function lightspeedPosRowMeta(companyId: string, siteId?: string, subsiteId?: string) {
  const { siteId: s, subsiteId: ss } = normalizeScope(siteId, subsiteId)
  const idSid = s || "company"
  const idSsid = ss || "none"
  return {
    rowId: `lightspeed:${String(companyId).trim()}:${idSid}:${idSsid}`,
    company_id: String(companyId).trim(),
    site_id: s ?? null,
    subsite_id: ss ?? null,
  }
}

function stripUndefinedShallow(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v
  }
  return out
}

export async function getLightspeedPosIntegrationValue(
  companyId: string,
  siteId?: string,
  subsiteId?: string
): Promise<Record<string, any>> {
  const { rowId } = lightspeedPosRowMeta(companyId, siteId, subsiteId)
  const rows = (await supabaseRequest(
    `${TABLE}?id=eq.${encodeURIComponent(rowId)}&select=value`,
    { method: "GET" }
  )) as any[]
  const v = rows?.[0]?.value
  return v && typeof v === "object" ? v : {}
}

async function getLightspeedPosIntegrationRow(companyId: string, siteId?: string, subsiteId?: string): Promise<any | null> {
  const { rowId } = lightspeedPosRowMeta(companyId, siteId, subsiteId)
  const rows = (await supabaseRequest(
    `${TABLE}?id=eq.${encodeURIComponent(rowId)}&select=*`,
    { method: "GET" }
  )) as any[]
  return rows?.[0] || null
}

/** Merge `patch` into the JSON `value` column (shallow merge at root of value). Creates row if missing. */
export async function mergeLightspeedPosIntegrationValue(
  companyId: string,
  siteId: string | undefined,
  subsiteId: string | undefined,
  patch: Record<string, any>
): Promise<void> {
  const meta = lightspeedPosRowMeta(companyId, siteId, subsiteId)
  const now = Date.now()
  const prev = await getLightspeedPosIntegrationValue(companyId, siteId, subsiteId)
  const nextValue = { ...prev, ...stripUndefinedShallow(patch) }
  const existing = await getLightspeedPosIntegrationRow(companyId, siteId, subsiteId)

  if (existing) {
    await supabaseRequest(`${TABLE}?id=eq.${encodeURIComponent(meta.rowId)}`, {
      method: "PATCH",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ value: nextValue, updated_at: now }),
    })
    return
  }

  await supabaseRequest(TABLE, {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      id: meta.rowId,
      company_id: meta.company_id,
      site_id: meta.site_id,
      subsite_id: meta.subsite_id,
      provider: PROVIDER,
      value: nextValue,
      created_at: now,
      updated_at: now,
    }),
  })
}

export async function appendLightspeedIntegrationAudit(
  companyId: string,
  siteId: string | undefined,
  subsiteId: string | undefined,
  entry: Record<string, any>
): Promise<void> {
  const val = await getLightspeedPosIntegrationValue(companyId, siteId, subsiteId)
  const list = Array.isArray(val.integrationAudit) ? val.integrationAudit.slice() : []
  list.push({ ...entry })
  await mergeLightspeedPosIntegrationValue(companyId, siteId, subsiteId, {
    integrationAudit: list.slice(-200),
  })
}
