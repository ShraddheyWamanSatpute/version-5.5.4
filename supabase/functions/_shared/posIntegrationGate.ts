import type { SupabaseClient } from "npm:@supabase/supabase-js@2"

export type PosMirrorProvider = "lightspeed" | "square"

function scopeKeys(siteId?: string, subsiteId?: string) {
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
  siteId?: string,
  subsiteId?: string,
): string {
  const { sitePart, subsitePart } = scopeKeys(siteId, subsiteId)
  return `${provider}:${String(companyId).trim()}:${sitePart}:${subsitePart}`
}

/** True only when `value.isEnabled === true` on the scope's integration row. */
export async function isPosIntegrationEnabled(
  supabase: SupabaseClient,
  provider: PosMirrorProvider,
  companyId: string,
  siteId?: string,
  subsiteId?: string,
): Promise<boolean> {
  const rowId = posIntegrationSettingsRowId(provider, companyId, siteId, subsiteId)
  const { data, error } = await supabase.from("pos_integration_settings").select("value").eq("id", rowId).maybeSingle()
  if (error) return false
  const v = data?.value
  if (!v || typeof v !== "object" || Array.isArray(v)) return false
  return (v as Record<string, unknown>).isEnabled === true
}
