/** Mirror Square K sync data into Postgres (parallel to Lightspeed K mirror). */

import { restGetRows } from "./supabaseMembership"

export async function fetchSquareStockProductMap(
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
  const rows = await restGetRows(`square_stock_products?${params.toString()}`)
  const out: Record<string, unknown> = {}
  for (const r of rows || []) {
    const pid = String((r as any)?.product_id ?? "").trim()
    if (!pid) continue
    const pload = (r as any)?.payload && typeof (r as any).payload === "object" ? (r as any).payload : {}
    out[pid] = { ...pload, id: pid }
  }
  return out
}

export async function fetchSquarePosBillPayloadMap(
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
  const rows = await restGetRows(`square_pos_bills?${params.toString()}`)
  const out: Record<string, unknown> = {}
  for (const r of rows || []) {
    const bid = String((r as any)?.bill_id ?? "").trim()
    if (!bid) continue
    out[bid] = (r as any)?.payload && typeof (r as any).payload === "object" ? (r as any).payload : {}
  }
  return out
}
