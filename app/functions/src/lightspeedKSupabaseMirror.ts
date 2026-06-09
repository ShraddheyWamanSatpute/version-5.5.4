/** Mirror Lightspeed K sync data into Postgres (replaces RTDB stock/products and pos/bills for this worker). */

import { restGetRows, restUpsertMerge } from "./supabaseMembership"

const STOCK_PK = "company_id,site_key,subsite_key,product_id"
const BILLS_PK = "company_id,site_key,subsite_key,bill_id"

export function lsScopeKey(siteId?: string | null, subsiteId?: string | null): { site_key: string; subsite_key: string } {
  return {
    site_key: String(siteId ?? "").trim() || "default",
    subsite_key: String(subsiteId ?? "").trim() || "default",
  }
}

export async function fetchLightspeedStockProductMap(
  companyId: string,
  site_key: string,
  subsite_key: string,
): Promise<Record<string, unknown>> {
  const params = new URLSearchParams({
    select: "product_id,payload",
    company_id: `eq.${companyId}`,
    site_key: `eq.${site_key}`,
    subsite_key: `eq.${subsite_key}`,
  })
  const rows = await restGetRows(`lightspeed_stock_products?${params.toString()}`)
  const out: Record<string, unknown> = {}
  for (const r of rows || []) {
    const pid = String((r as any)?.product_id ?? "").trim()
    if (!pid) continue
    const pload = (r as any)?.payload && typeof (r as any).payload === "object" ? (r as any).payload : {}
    const merged = { ...pload, id: pid }
    out[pid] = merged
  }
  return out
}

export async function upsertLightspeedStockProduct(
  companyId: string,
  site_key: string,
  subsite_key: string,
  product: Record<string, unknown>,
): Promise<void> {
  const id = String(product.id ?? "").trim()
  if (!id) return
  await restUpsertMerge("lightspeed_stock_products", STOCK_PK, {
    company_id: companyId,
    site_key,
    subsite_key,
    product_id: id,
    payload: product,
    updated_at: Date.now(),
  })
}

export async function fetchLightspeedPosBillPayloadMap(
  companyId: string,
  site_key: string,
  subsite_key: string,
): Promise<Record<string, unknown>> {
  const params = new URLSearchParams({
    select: "bill_id,payload",
    company_id: `eq.${companyId}`,
    site_key: `eq.${site_key}`,
    subsite_key: `eq.${subsite_key}`,
  })
  const rows = await restGetRows(`lightspeed_pos_bills?${params.toString()}`)
  const out: Record<string, unknown> = {}
  for (const r of rows || []) {
    const bid = String((r as any)?.bill_id ?? "").trim()
    if (!bid) continue
    out[bid] = (r as any)?.payload && typeof (r as any).payload === "object" ? (r as any).payload : {}
  }
  return out
}

export async function upsertLightspeedPosBill(
  companyId: string,
  site_key: string,
  subsite_key: string,
  bill: Record<string, unknown>,
): Promise<void> {
  const id = String(bill.id ?? "").trim()
  if (!id) return
  await restUpsertMerge("lightspeed_pos_bills", BILLS_PK, {
    company_id: companyId,
    site_key,
    subsite_key,
    bill_id: id,
    payload: bill,
    updated_at: Date.now(),
  })
}
