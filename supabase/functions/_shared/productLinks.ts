import type { SupabaseClient } from "npm:@supabase/supabase-js@2"

export type ProductLinkProvider =
  | "lightspeed"
  | "square"
  | "deliverect"
  | "fourth"
  | "harri"
  | "mapal"
  | "rekki"
  | "vitamojo"
  | "marketman"

export function productLinkRowId(
  provider: ProductLinkProvider,
  companyId: string,
  siteKey: string,
  subsiteKey: string,
  externalId: string,
): string {
  const ext = String(externalId).trim().replace(/[^\w.-]/g, "_")
  return `${provider}:${companyId}:${siteKey}:${subsiteKey}:${ext}`
}

export async function listProductLinks(
  supabase: SupabaseClient,
  provider: ProductLinkProvider,
  companyId: string,
  siteKey: string,
  subsiteKey: string,
): Promise<Record<string, unknown>[]> {
  const { data, error } = await supabase
    .from("integration_product_links")
    .select("*")
    .eq("provider", provider)
    .eq("company_id", companyId)
    .eq("site_key", siteKey)
    .eq("subsite_key", subsiteKey)
    .order("updated_at", { ascending: false })
    .limit(500)
  if (error) throw new Error(error.message)
  return (data || []) as Record<string, unknown>[]
}

export async function upsertProductLink(
  supabase: SupabaseClient,
  row: {
    provider: ProductLinkProvider
    company_id: string
    site_key: string
    subsite_key: string
    external_id: string
    local_product_id: string
    external_sku?: string
    external_name?: string
    payload?: Record<string, unknown>
  },
): Promise<void> {
  const id = productLinkRowId(row.provider, row.company_id, row.site_key, row.subsite_key, row.external_id)
  const { error } = await supabase.from("integration_product_links").upsert(
    {
      id,
      provider: row.provider,
      company_id: row.company_id,
      site_key: row.site_key,
      subsite_key: row.subsite_key,
      external_id: String(row.external_id).trim(),
      local_product_id: String(row.local_product_id).trim(),
      external_sku: row.external_sku ? String(row.external_sku) : null,
      external_name: row.external_name ? String(row.external_name) : null,
      payload: row.payload || {},
      updated_at: Date.now(),
    },
    { onConflict: "id" },
  )
  if (error) throw new Error(error.message)
}

export async function deleteProductLink(
  supabase: SupabaseClient,
  provider: ProductLinkProvider,
  companyId: string,
  siteKey: string,
  subsiteKey: string,
  externalId: string,
): Promise<void> {
  const id = productLinkRowId(provider, companyId, siteKey, subsiteKey, externalId)
  const { error } = await supabase.from("integration_product_links").delete().eq("id", id)
  if (error) throw new Error(error.message)
}
