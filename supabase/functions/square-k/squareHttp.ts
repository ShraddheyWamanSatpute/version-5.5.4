import type { EnvName } from "./tokenStore.ts"

export const SQUARE_API_VERSION = "2024-10-17"

function connectBase(environment: EnvName): string {
  return environment === "trial" ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com"
}

export function normKey(s: string): string {
  return String(s ?? "").trim().toLowerCase()
}

async function parseJson(resp: Response): Promise<Record<string, unknown>> {
  const txt = await resp.text()
  if (!txt) return {}
  try {
    return JSON.parse(txt) as Record<string, unknown>
  } catch {
    throw new Error(`Square API invalid JSON (${resp.status}): ${txt.slice(0, 400)}`)
  }
}

export async function squareApiJson(
  environment: EnvName,
  accessToken: string,
  method: string,
  path: string,
  body?: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const base = connectBase(environment)
  const url = `${base}/v2${path.startsWith("/") ? path : `/${path}`}`
  const resp = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Square-Version": SQUARE_API_VERSION,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await parseJson(resp)
  if (!resp.ok) {
    const errs = Array.isArray(data.errors) ? data.errors : []
    const msg = errs.map((e: any) => e?.detail || e?.code).filter(Boolean).join("; ") ||
      JSON.stringify(data).slice(0, 600)
    throw new Error(`Square API ${resp.status}: ${msg}`)
  }
  return data
}

export type SquareLocationOption = {
  squareLocationId: string
  locationName: string
  status?: string
}

export async function fetchLocations(environment: EnvName, accessToken: string): Promise<unknown[]> {
  const data = await squareApiJson(environment, accessToken, "GET", "/locations")
  return Array.isArray(data.locations) ? data.locations : []
}

export function buildLocationOptions(raw: unknown[]): SquareLocationOption[] {
  const out: SquareLocationOption[] = []
  for (const row of raw) {
    if (!row || typeof row !== "object") continue
    const r = row as Record<string, unknown>
    const id = String(r.id || "").trim()
    if (!id) continue
    const status = String(r.status || "").trim()
    if (status && status !== "ACTIVE") continue
    out.push({
      squareLocationId: id,
      locationName: String(r.name || r.business_name || id).trim(),
      status: status || undefined,
    })
  }
  return out
}

export async function searchCatalogObjects(
  environment: EnvName,
  accessToken: string,
): Promise<Record<string, unknown>[]> {
  const objects: Record<string, unknown>[] = []
  let cursor: string | undefined
  do {
    const body: Record<string, unknown> = {
      object_types: ["ITEM", "ITEM_VARIATION", "CATEGORY"],
      limit: 1000,
    }
    if (cursor) body.cursor = cursor
    const data = await squareApiJson(environment, accessToken, "POST", "/catalog/search", body)
    const batch = Array.isArray(data.objects) ? data.objects as Record<string, unknown>[] : []
    objects.push(...batch)
    cursor = data.cursor ? String(data.cursor) : undefined
  } while (cursor)
  return objects
}

export type CatalogVariationRow = {
  variationId: string
  itemId: string
  name: string
  sku: string
  priceAmount: number
  categoryId: string
  rawVariation: Record<string, unknown>
  rawItem?: Record<string, unknown>
}

export function catalogVariationsFromObjects(objects: Record<string, unknown>[]): CatalogVariationRow[] {
  const items = new Map<string, Record<string, unknown>>()
  const categories = new Map<string, string>()
  for (const obj of objects) {
    const type = String(obj.type || "")
    const id = String(obj.id || "")
    const d = obj.item_data || obj.category_data || obj.item_variation_data
    if (type === "ITEM" && id) items.set(id, obj)
    if (type === "CATEGORY" && id) {
      const name = (d as any)?.name ? String((d as any).name) : id
      categories.set(id, name)
    }
  }

  const rows: CatalogVariationRow[] = []
  for (const obj of objects) {
    if (String(obj.type || "") !== "ITEM_VARIATION") continue
    const variationId = String(obj.id || "").trim()
    if (!variationId) continue
    const vd = (obj.item_variation_data || {}) as Record<string, unknown>
    const itemId = String(vd.item_id || "").trim()
    const itemObj = itemId ? items.get(itemId) : undefined
    const itemData = (itemObj?.item_data || {}) as Record<string, unknown>
    const variationName = String(vd.name || "").trim()
    const itemName = String(itemData.name || "").trim()
    const name = variationName && itemName && variationName !== itemName
      ? `${itemName} — ${variationName}`
      : (itemName || variationName || variationId)
    const sku = String(vd.sku || vd.upc || variationId).trim()
    let priceAmount = 0
    const pm = vd.price_money as Record<string, unknown> | undefined
    if (pm && pm.amount != null) {
      const amt = Number(pm.amount)
      const denom = Number(pm.currency === "JPY" ? 1 : 100)
      priceAmount = Number.isFinite(amt) ? amt / denom : 0
    }
    const catIds = Array.isArray(itemData.category_id) ? itemData.category_id : itemData.categories
    let categoryId = "default"
    if (Array.isArray(catIds) && catIds.length) {
      const first = catIds[0] as Record<string, unknown> | string
      categoryId = typeof first === "string" ? first : String((first as any)?.id || "default")
    } else if (typeof itemData.category_id === "string") {
      categoryId = itemData.category_id
    }
    rows.push({
      variationId,
      itemId: itemId || variationId,
      name,
      sku,
      priceAmount,
      categoryId,
      rawVariation: obj,
      rawItem: itemObj,
    })
  }
  return rows
}

export async function batchRetrieveInventoryCounts(
  environment: EnvName,
  accessToken: string,
  locationId: string,
  catalogObjectIds: string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  const chunkSize = 100
  for (let i = 0; i < catalogObjectIds.length; i += chunkSize) {
    const slice = catalogObjectIds.slice(i, i + chunkSize)
    if (!slice.length) continue
    const data = await squareApiJson(environment, accessToken, "POST", "/inventory/counts/batch-retrieve", {
      location_ids: [locationId],
      catalog_object_ids: slice,
    })
    const counts = Array.isArray(data.counts) ? data.counts as Record<string, unknown>[] : []
    for (const c of counts) {
      const oid = String(c.catalog_object_id || "").trim()
      if (!oid) continue
      const qty = Number(c.quantity || 0)
      out.set(oid, Number.isFinite(qty) ? qty : 0)
    }
  }
  return out
}

export async function searchOrders(
  environment: EnvName,
  accessToken: string,
  locationId: string,
  startAt?: string,
  endAt?: string,
): Promise<Record<string, unknown>[]> {
  const orders: Record<string, unknown>[] = []
  let cursor: string | undefined
  const end = endAt || new Date().toISOString()
  const start = startAt || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

  do {
    const body: Record<string, unknown> = {
      location_ids: [locationId],
      limit: 500,
      query: {
        filter: {
          date_time_filter: {
            created_at: { start_at: start, end_at: end },
          },
        },
        sort: { sort_field: "CREATED_AT", sort_order: "DESC" },
      },
    }
    if (cursor) body.cursor = cursor
    const data = await squareApiJson(environment, accessToken, "POST", "/orders/search", body)
    const batch = Array.isArray(data.orders) ? data.orders as Record<string, unknown>[] : []
    orders.push(...batch)
    cursor = data.cursor ? String(data.cursor) : undefined
  } while (cursor)

  return orders
}

export async function listPayments(
  environment: EnvName,
  accessToken: string,
  locationId: string,
  startAt?: string,
  endAt?: string,
): Promise<Record<string, unknown>[]> {
  const payments: Record<string, unknown>[] = []
  let cursor: string | undefined
  const end = endAt || new Date().toISOString()
  const start = startAt || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()

  do {
    const params = new URLSearchParams({
      location_id: locationId,
      begin_time: start,
      end_time: end,
      sort_order: "DESC",
      limit: "100",
    })
    if (cursor) params.set("cursor", cursor)
    const data = await squareApiJson(environment, accessToken, "GET", `/payments?${params.toString()}`)
    const batch = Array.isArray(data.payments) ? data.payments as Record<string, unknown>[] : []
    payments.push(...batch)
    cursor = data.cursor ? String(data.cursor) : undefined
  } while (cursor)

  return payments
}

export function squareOrderStatus(order: Record<string, unknown>): {
  status: string
  paymentStatus: string
} {
  const state = String(order.state || "").toUpperCase()
  if (state === "CANCELED" || state === "CANCELLED") {
    return { status: "void", paymentStatus: "voided" }
  }
  if (state === "DRAFT") {
    return { status: "open", paymentStatus: "pending" }
  }
  return { status: "paid", paymentStatus: "completed" }
}

export function summarizeSquareOrder(order: Record<string, unknown>): {
  subtotal: number
  tax: number
  total: number
} {
  const money = (order.total_money || {}) as Record<string, unknown>
  const taxMoney = (order.total_tax_money || {}) as Record<string, unknown>
  const total = money.amount != null ? Number(money.amount) / 100 : 0
  const tax = taxMoney.amount != null ? Number(taxMoney.amount) / 100 : 0
  const subtotal = Math.max(0, total - tax)
  return {
    subtotal: Number.isFinite(subtotal) ? subtotal : 0,
    tax: Number.isFinite(tax) ? tax : 0,
    total: Number.isFinite(total) ? total : 0,
  }
}

export function orderLineItems(order: Record<string, unknown>): unknown[] {
  const items: unknown[] = []
  const lineItems = Array.isArray(order.line_items) ? order.line_items : []
  for (const li of lineItems) {
    if (!li || typeof li !== "object") continue
    const r = li as Record<string, unknown>
    const name = String(r.name || r.catalog_object_id || "Item")
    const qty = Number(r.quantity || 1)
    const base = (r.base_price_money || r.total_money || {}) as Record<string, unknown>
    const price = base.amount != null ? Number(base.amount) / 100 : 0
    items.push({
      name,
      quantity: Number.isFinite(qty) ? qty : 1,
      price: Number.isFinite(price) ? price : 0,
      catalogObjectId: r.catalog_object_id,
    })
  }
  return items
}
