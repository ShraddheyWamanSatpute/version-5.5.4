import type { EnvName } from "./tokenStore.ts"

function getEnvBaseUrl(environment: EnvName): string {
  return environment === "trial" ? "https://api.trial.lsk.lightspeed.app" : "https://api.lsk.lightspeed.app"
}

export async function apiJson<T>(opts: {
  environment: EnvName
  accessToken: string
  path: string
  method?: "GET" | "POST"
  body?: unknown
}): Promise<T> {
  const baseUrl = getEnvBaseUrl(opts.environment)
  const url = `${baseUrl}${opts.path.startsWith("/") ? "" : "/"}${opts.path}`
  const resp = await fetch(url, {
    method: opts.method || "GET",
    headers: {
      Authorization: `Bearer ${opts.accessToken}`,
      Accept: "application/json",
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  })
  if (!resp.ok) {
    const txt = await resp.text()
    throw new Error(`Lightspeed API error (${resp.status}) for ${opts.path}: ${txt.slice(0, 600)}`)
  }
  return (await resp.json()) as T
}

export function normKey(v: unknown): string {
  return String(v || "").trim().toLowerCase()
}

export function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

/** Strip whitespace + lowercase a unit name so "Bottle " and "bottle" compare equal. */
export function normalizeUnitName(value: unknown): string {
  return String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ")
}

/** Best-effort sales/base unit name on a Lightspeed item (defaults to "unit"). */
export function pickItemSalesUnit(it: any): string {
  const raw = String(
    it?.salesUnit?.name ??
      it?.salesUnit?.unitName ??
      it?.salesUnitName ??
      it?.unit?.name ??
      it?.unit?.unitName ??
      it?.unitName ??
      it?.measureUnit ??
      it?.measure?.name ??
      it?.uom?.name ??
      "",
  ).trim()
  return raw || "unit"
}

/** Best-effort purchase/case unit name on a Lightspeed item (falls back to sales unit). */
export function pickItemPurchaseUnit(it: any): string {
  const raw = String(
    it?.purchaseUnit?.name ??
      it?.purchaseUnit?.unitName ??
      it?.purchaseUnitName ??
      it?.purchaseMeasure ??
      it?.packageUnit?.name ??
      it?.caseUnit?.name ??
      it?.packUnit?.name ??
      it?.case?.unit?.name ??
      "",
  ).trim()
  return raw || pickItemSalesUnit(it)
}

/** Pack/case size — how many sales units fit in one purchase unit. Defaults to 1. */
export function pickItemPurchasePackQuantity(it: any): number {
  const candidates = [
    it?.purchaseUnit?.quantity,
    it?.purchaseUnit?.packQuantity,
    it?.purchaseUnit?.factor,
    it?.purchaseUnit?.conversion,
    it?.packageQuantity,
    it?.packQuantity,
    it?.packSize,
    it?.casePackSize,
    it?.case?.quantity,
  ]
  for (const c of candidates) {
    const n = Number(c)
    if (Number.isFinite(n) && n > 0) return n
  }
  return 1
}

/** Numeric stock count from an availability row (handles common Lightspeed field aliases). */
export function pickAvailabilityCount(row: any): number {
  const n = Number(
    row?.availableQuantity ??
      row?.available ??
      row?.quantity ??
      row?.onHand ??
      row?.onHandQuantity ??
      row?.stock ??
      0,
  )
  return Number.isFinite(n) ? n : 0
}

/** Source unit name on an availability row (may be empty when Lightspeed reports in the item's base unit). */
export function pickAvailabilityUnit(row: any): string {
  return String(
    row?.unit?.name ??
      row?.unitName ??
      row?.measureUnit ??
      row?.inventoryUnit ??
      row?.salesUnit?.name ??
      row?.salesUnitName ??
      row?.uom ??
      "",
  ).trim()
}

export async function fetchAllItems(
  environment: EnvName,
  accessToken: string,
  businessLocationId: number,
): Promise<any[]> {
  const pageSize = 200
  let offset = 0
  const items: any[] = []
  while (true) {
    const qs = new URLSearchParams({
      businessLocationId: String(businessLocationId),
      offset: String(offset),
      amount: String(pageSize),
    })
    const resp: any = await apiJson<any>({
      environment,
      accessToken,
      path: `/items/v1/items?${qs.toString()}`,
      method: "GET",
    })
    const page: any[] = Array.isArray(resp)
      ? resp
      : Array.isArray(resp?.items)
        ? resp.items
        : resp
          ? [resp]
          : []
    if (!page.length) break
    items.push(...page)
    if (page.length < pageSize) break
    offset += pageSize
  }
  return items
}

export async function fetchBusinesses(environment: EnvName, accessToken: string): Promise<any> {
  return apiJson<any>({ environment, accessToken, path: "/o/op/data/businesses", method: "GET" })
}

export async function fetchSales(
  environment: EnvName,
  accessToken: string,
  businessLocationId: number,
  startDate?: string,
  endDate?: string,
): Promise<any[]> {
  const out: any[] = []
  const include = ["payments", "table", "staff", "consumer"]
  const pageSize = 100
  let nextPageToken: string | undefined = undefined

  const toIso = endDate && String(endDate).trim() ? String(endDate).trim() : new Date().toISOString()
  const fromDefault = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
  const fromIso = startDate && String(startDate).trim() ? String(startDate).trim() : fromDefault

  while (true) {
    const qs = new URLSearchParams({
      from: fromIso,
      to: toIso,
      include: include.join(","),
      pageSize: String(pageSize),
    })
    if (nextPageToken) qs.set("nextPageToken", nextPageToken)

    const resp: any = await apiJson<any>({
      environment,
      accessToken,
      path: `/f/v2/business-location/${businessLocationId}/sales?${qs.toString()}`,
      method: "GET",
    })

    const rows: any[] = Array.isArray(resp?.sales)
      ? resp.sales
      : Array.isArray(resp?.data)
        ? resp.data
        : Array.isArray(resp)
          ? resp
          : []
    out.push(...rows)

    nextPageToken = resp?.nextPageToken || resp?.next_page_token || undefined
    if (!nextPageToken || rows.length < pageSize) break
  }

  return out
}

export async function fetchAvailability(
  environment: EnvName,
  accessToken: string,
  businessLocationId: number,
  skus: string[],
): Promise<any[]> {
  const results: any[] = []
  for (const part of chunk(skus.filter(Boolean), 200)) {
    const qs = new URLSearchParams({
      businessLocationId: String(businessLocationId),
    })
    for (const sku of part) qs.append("sku", sku)

    const resp: any = await apiJson<any>({
      environment,
      accessToken,
      path: `/o/op/1/itemAvailability?${qs.toString()}`,
      method: "GET",
    })
    const rows: any[] = Array.isArray(resp)
      ? resp
      : Array.isArray(resp?.availabilities)
        ? resp.availabilities
        : Array.isArray(resp?.data)
          ? resp.data
          : []
    results.push(...rows)
  }
  return results
}

export function buildLocationOptions(raw: any): Array<{
  businessId?: number
  businessName?: string
  businessLocationId: number
  businessLocationName?: string
}> {
  const businesses: any[] = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.businesses)
      ? raw.businesses
      : Array.isArray(raw?.data)
        ? raw.data
        : []
  const out: any[] = []
  for (const b of businesses) {
    const bId = b?.id ?? b?.businessId
    const bName = b?.name ?? b?.businessName
    const locs: any[] = Array.isArray(b?.businessLocations)
      ? b.businessLocations
      : Array.isArray(b?.locations)
        ? b.locations
        : Array.isArray(b?.business_locations)
          ? b.business_locations
          : []

    for (const loc of locs) {
      const locId = Number(loc?.id ?? loc?.businessLocationId ?? loc?.business_location_id)
      if (!Number.isFinite(locId)) continue
      out.push({
        businessId: Number.isFinite(Number(bId)) ? Number(bId) : undefined,
        businessName: bName ? String(bName) : undefined,
        businessLocationId: locId,
        businessLocationName: loc?.name ? String(loc.name) : undefined,
      })
    }
  }
  const seen = new Set<string>()
  return out.filter((x) => {
    const k = `${x.businessLocationId}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

export function pickLightspeedFinancialSaleId(s: any): string {
  return String(
    s?.receiptId ?? s?.accountReference ?? s?.accountFiscId ?? s?.saleId ?? s?.orderId ?? s?.id ?? "",
  ).trim()
}

export function extractLightspeedSaleLineItems(s: any): Array<{
  name: string
  quantity: number
  price: number
  sku?: string
}> {
  const lines = Array.isArray(s?.salesLines) ? s.salesLines : []
  const out: Array<{ name: string; quantity: number; price: number; sku?: string }> = []
  for (const line of lines) {
    const name = String(
      line?.name ?? line?.itemName ?? line?.description ?? line?.sku ?? "Item",
    ).trim()
    const qty = Number(line?.quantity ?? line?.qty ?? 1)
    const gross = Number(line?.totalNetAmountWithTax ?? line?.amount ?? line?.netAmountWithTax ?? 0)
    const unit = Number.isFinite(qty) && qty > 0 && Number.isFinite(gross) ? gross / qty : gross
    out.push({
      name: name || "Item",
      quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
      price: Number.isFinite(unit) ? unit : 0,
      sku: line?.sku ? String(line.sku) : undefined,
    })
  }
  return out
}

export function lightspeedSalePaymentStatus(s: any): {
  status: string
  paymentStatus: string
  paymentMethod: string
} {
  const raw = String(s?.status ?? s?.saleStatus ?? "").toLowerCase()
  const voided = raw.includes("void") || raw.includes("cancel") || Boolean(s?.voided)
  if (voided) {
    return { status: "void", paymentStatus: "voided", paymentMethod: "lightspeed" }
  }
  const payments = Array.isArray(s?.payments) ? s.payments : []
  const refunded = payments.some((p: any) => {
    const st = String(p?.status ?? p?.paymentStatus ?? "").toLowerCase()
    return st.includes("refund") || Boolean(p?.refunded)
  })
  if (refunded) {
    return { status: "paid", paymentStatus: "refunded", paymentMethod: "lightspeed" }
  }
  return { status: "paid", paymentStatus: "completed", paymentMethod: "lightspeed" }
}

export function summarizeLightspeedFinancialSale(s: any): { total: number; tax: number; subtotal: number } {
  const lines = Array.isArray(s?.salesLines) ? s.salesLines : []
  let total = 0
  let tax = 0
  for (const line of lines) {
    const gross = Number(line?.totalNetAmountWithTax)
    const t = Number(line?.taxAmount)
    if (Number.isFinite(gross)) total += gross
    if (Number.isFinite(t)) tax += t
  }
  if (lines.length === 0 && Array.isArray(s?.payments)) {
    for (const p of s.payments) {
      const v = Number(p?.netAmountWithTax)
      if (Number.isFinite(v)) total += v
    }
  }
  const sub = Number(s?.subtotal?.amount ?? s?.subTotalAmount ?? s?.subtotal)
  const topTotal = Number(s?.total?.amount ?? s?.totalAmount ?? s?.total)
  const topTax = Number(s?.tax?.amount ?? s?.taxAmount ?? s?.tax)
  if (Number.isFinite(topTotal) && topTotal > 0) {
    return {
      total: topTotal,
      tax: Number.isFinite(topTax) ? topTax : tax,
      subtotal: Number.isFinite(sub) && sub >= 0
        ? sub
        : Math.max(0, topTotal - (Number.isFinite(topTax) ? topTax : tax)),
    }
  }
  const subtotal = Number.isFinite(sub) && sub >= 0 ? sub : Math.max(0, total - tax)
  return { total: Number.isFinite(total) ? total : 0, tax: Number.isFinite(tax) ? tax : 0, subtotal }
}
