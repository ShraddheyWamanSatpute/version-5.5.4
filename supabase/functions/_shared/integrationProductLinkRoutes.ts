import type { SupabaseClient } from "npm:@supabase/supabase-js@2"
import { deleteProductLink, listProductLinks, type ProductLinkProvider, upsertProductLink } from "./productLinks.ts"

function scopeKeys(siteId?: string, subsiteId?: string) {
  return {
    site_key: String(siteId || "default").trim() || "default",
    subsite_key: String(subsiteId || "default").trim() || "default",
  }
}

export async function handleListProductLinks(
  provider: ProductLinkProvider,
  supabase: SupabaseClient,
  companyId: string,
  siteId?: string,
  subsiteId?: string,
) {
  const { site_key, subsite_key } = scopeKeys(siteId, subsiteId)
  const links = await listProductLinks(supabase, provider, companyId, site_key, subsite_key)
  return { ok: true, links }
}

export async function handleUpsertProductLink(
  provider: ProductLinkProvider,
  supabase: SupabaseClient,
  body: Record<string, unknown>,
) {
  const company_id = String(body.companyId ?? body.company_id ?? "").trim()
  const site_id = String(body.siteId ?? body.site_id ?? "default").trim() || "default"
  const subsite_id = String(body.subsiteId ?? body.subsite_id ?? "default").trim() || "default"
  const external_id = String(body.externalId ?? body.external_id ?? "").trim()
  const local_product_id = String(body.localProductId ?? body.local_product_id ?? "").trim()
  if (!company_id || !external_id || !local_product_id) {
    const err = new Error("Missing companyId, externalId, or localProductId")
    ;(err as any).status = 400
    throw err
  }
  const site_key = site_id === "default" ? "default" : site_id
  const subsite_key = subsite_id === "default" ? "default" : subsite_id
  await upsertProductLink(supabase, {
    provider,
    company_id,
    site_key,
    subsite_key,
    external_id,
    local_product_id,
    external_sku: body.externalSku ? String(body.externalSku) : body.external_sku ? String(body.external_sku) : undefined,
    external_name: body.externalName ? String(body.externalName) : body.external_name ? String(body.external_name) : undefined,
  })
  return { ok: true }
}

export async function handleDeleteProductLink(
  provider: ProductLinkProvider,
  supabase: SupabaseClient,
  body: Record<string, unknown>,
) {
  const company_id = String(body.companyId ?? body.company_id ?? "").trim()
  const external_id = String(body.externalId ?? body.external_id ?? "").trim()
  const site_id = String(body.siteId ?? body.site_id ?? "default").trim() || "default"
  const subsite_id = String(body.subsiteId ?? body.subsite_id ?? "default").trim() || "default"
  if (!company_id || !external_id) {
    const err = new Error("Missing companyId or externalId")
    ;(err as any).status = 400
    throw err
  }
  const site_key = site_id === "default" ? "default" : site_id
  const subsite_key = subsite_id === "default" ? "default" : subsite_id
  await deleteProductLink(supabase, provider, company_id, site_key, subsite_key, external_id)
  return { ok: true }
}
