/** Read `isEnabled` from Supabase `pos_integration_settings` for mirror gating. */

import { restGetRows } from "./supabaseMembership"

export type PosMirrorProvider = "lightspeed" | "square"

function scopeKeys(siteId?: string | null, subsiteId?: string | null) {
  const s = String(siteId ?? "").trim()
  const ss = String(subsiteId ?? "").trim()
  return {
    sitePart: s && s !== "default" ? s : "company",
    subsitePart: ss && ss !== "default" ? ss : "none",
  }
}

export function posIntegrationSettingsRowId(
  provider: PosMirrorProvider,
  companyId: string,
  siteId?: string | null,
  subsiteId?: string | null,
): string {
  const { sitePart, subsitePart } = scopeKeys(siteId, subsiteId)
  return `${provider}:${String(companyId).trim()}:${sitePart}:${subsitePart}`
}

export async function isPosIntegrationEnabled(
  provider: PosMirrorProvider,
  companyId: string,
  siteId?: string | null,
  subsiteId?: string | null,
): Promise<boolean> {
  const rowId = posIntegrationSettingsRowId(provider, companyId, siteId, subsiteId)
  const rows = await restGetRows(
    `pos_integration_settings?id=eq.${encodeURIComponent(rowId)}&select=value`,
  )
  const v = rows?.[0]?.value
  if (!v || typeof v !== "object" || Array.isArray(v)) return false
  return (v as Record<string, unknown>).isEnabled === true
}
