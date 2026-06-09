import type { SupabaseClient } from "npm:@supabase/supabase-js@2"

export type HospitalityMirrorProvider =
  | "lightspeed"
  | "square"
  | "deliverect"
  | "fourth"
  | "harri"
  | "mapal"
  | "rekki"
  | "vitamojo"
  | "marketman"

export type HospitalityMirrorSection = "stock" | "pos" | "supply" | "finance" | "hr" | "analytics"
export type HospitalitySyncRunStatus = "running" | "success" | "error" | "cancelled"

export function hospitalityScopeKeys(siteId?: string | null, subsiteId?: string | null) {
  return {
    site_key: String(siteId || "default").trim() || "default",
    subsite_key: String(subsiteId || "default").trim() || "default",
  }
}

export function hospitalityMirrorRecordId(input: {
  provider: HospitalityMirrorProvider
  companyId: string
  siteKey: string
  subsiteKey: string
  section: HospitalityMirrorSection
  entityType: string
  externalId: string
}): string {
  const entity = String(input.entityType).trim().replace(/[^\w.-]/g, "_")
  const ext = String(input.externalId).trim().replace(/[^\w.-]/g, "_")
  return `${input.provider}:${input.companyId}:${input.siteKey}:${input.subsiteKey}:${input.section}:${entity}:${ext}`
}

export function hospitalitySyncRunId(input: {
  provider: HospitalityMirrorProvider
  companyId: string
  siteKey: string
  subsiteKey: string
  triggerSource?: string
}): string {
  const trigger = String(input.triggerSource || "manual").trim().replace(/[^\w.-]/g, "_") || "manual"
  return `${input.provider}:${input.companyId}:${input.siteKey}:${input.subsiteKey}:${trigger}:${Date.now()}`
}

export async function startHospitalitySyncRun(
  supabase: SupabaseClient,
  input: {
    provider: HospitalityMirrorProvider
    companyId: string
    siteId?: string | null
    subsiteId?: string | null
    triggerSource?: string
    metadata?: Record<string, unknown>
  },
): Promise<string> {
  const { site_key, subsite_key } = hospitalityScopeKeys(input.siteId, input.subsiteId)
  const id = hospitalitySyncRunId({
    provider: input.provider,
    companyId: input.companyId,
    siteKey: site_key,
    subsiteKey: subsite_key,
    triggerSource: input.triggerSource,
  })
  const { error } = await supabase.from("integration_sync_runs").insert({
    id,
    provider: input.provider,
    company_id: input.companyId,
    site_key,
    subsite_key,
    status: "running",
    trigger_source: input.triggerSource || "manual",
    started_at: Date.now(),
    metadata: input.metadata || {},
  })
  if (error) throw new Error(error.message)
  return id
}

export async function finishHospitalitySyncRun(
  supabase: SupabaseClient,
  input: {
    id: string
    status: HospitalitySyncRunStatus
    counts?: Record<string, unknown>
    error?: string | null
    metadata?: Record<string, unknown>
  },
): Promise<void> {
  const { error } = await supabase
    .from("integration_sync_runs")
    .update({
      status: input.status,
      finished_at: Date.now(),
      counts: input.counts || {},
      error: input.error || null,
      metadata: input.metadata || {},
    })
    .eq("id", input.id)
  if (error) throw new Error(error.message)
}

export async function upsertHospitalityMirrorRecord(
  supabase: SupabaseClient,
  input: {
    provider: HospitalityMirrorProvider
    companyId: string
    siteId?: string | null
    subsiteId?: string | null
    section: HospitalityMirrorSection
    entityType: string
    externalId: string
    localId?: string | null
    payload: Record<string, unknown>
    sourceUpdatedAt?: number | null
    syncRunId?: string | null
    metadata?: Record<string, unknown>
  },
): Promise<string> {
  const { site_key, subsite_key } = hospitalityScopeKeys(input.siteId, input.subsiteId)
  const id = hospitalityMirrorRecordId({
    provider: input.provider,
    companyId: input.companyId,
    siteKey: site_key,
    subsiteKey: subsite_key,
    section: input.section,
    entityType: input.entityType,
    externalId: input.externalId,
  })
  const { error } = await supabase.from("integration_mirror_records").upsert(
    {
      id,
      provider: input.provider,
      company_id: input.companyId,
      site_key,
      subsite_key,
      section: input.section,
      entity_type: String(input.entityType).trim(),
      external_id: String(input.externalId).trim(),
      local_id: input.localId ? String(input.localId).trim() : null,
      payload: input.payload || {},
      source_updated_at: input.sourceUpdatedAt || null,
      received_at: Date.now(),
      sync_run_id: input.syncRunId || null,
      metadata: input.metadata || {},
    },
    { onConflict: "provider,company_id,site_key,subsite_key,section,entity_type,external_id" },
  )
  if (error) throw new Error(error.message)
  return id
}
