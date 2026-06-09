import type { SupabaseClient } from "npm:@supabase/supabase-js@2"
import { lightspeedPosRowMeta } from "./constants.ts"

function stripUndefined(obj: Record<string, unknown>): Record<string, unknown> {
  const o: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) o[k] = v
  }
  return o
}

export async function getLightspeedPosIntegrationValue(
  supabase: SupabaseClient,
  companyId: string,
  siteId?: string,
  subsiteId?: string,
): Promise<Record<string, unknown>> {
  const { rowId } = lightspeedPosRowMeta(companyId, siteId, subsiteId)
  const { data, error } = await supabase.from("pos_integration_settings").select("value").eq("id", rowId).maybeSingle()
  if (error) throw new Error(error.message)
  const v = data?.value
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
}

export async function mergeLightspeedPosIntegrationValue(
  supabase: SupabaseClient,
  companyId: string,
  siteId: string | undefined,
  subsiteId: string | undefined,
  patch: Record<string, unknown>,
): Promise<void> {
  const meta = lightspeedPosRowMeta(companyId, siteId, subsiteId)
  const prev = await getLightspeedPosIntegrationValue(supabase, companyId, siteId, subsiteId)
  const nextValue = { ...prev, ...stripUndefined(patch as Record<string, unknown>) }
  const now = Date.now()

  const { data: existing } = await supabase.from("pos_integration_settings").select("created_at").eq("id", meta.rowId).maybeSingle()

  const row = {
    id: meta.rowId,
    company_id: meta.company_id,
    site_id: meta.site_id,
    subsite_id: meta.subsite_id,
    provider: "lightspeed",
    value: nextValue,
    updated_at: now,
    created_at: typeof existing?.created_at === "number" ? existing.created_at : now,
  }

  const { error } = await supabase.from("pos_integration_settings").upsert(row, { onConflict: "id" })
  if (error) throw new Error(error.message)
}

export async function appendLightspeedIntegrationAudit(
  supabase: SupabaseClient,
  companyId: string,
  siteId: string | undefined,
  subsiteId: string | undefined,
  entry: Record<string, unknown>,
): Promise<void> {
  const val = await getLightspeedPosIntegrationValue(supabase, companyId, siteId, subsiteId)
  const list = Array.isArray(val.integrationAudit) ? [...(val.integrationAudit as unknown[])] : []
  list.push(entry)
  await mergeLightspeedPosIntegrationValue(supabase, companyId, siteId, subsiteId, {
    integrationAudit: list.slice(-200) as unknown as Record<string, unknown>,
  })
}
