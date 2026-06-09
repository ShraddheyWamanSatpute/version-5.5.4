import type { SupabaseClient } from "npm:@supabase/supabase-js@2"
import {
  batchRetrieveInventoryCounts,
  catalogVariationsFromObjects,
  listPayments,
  normKey,
  orderLineItems,
  searchCatalogObjects,
  searchOrders,
  squareOrderStatus,
  summarizeSquareOrder,
} from "./squareHttp.ts"
import { clearBackoffPatch, nextBackoffPatch, shouldSkipScheduleDueToBackoff } from "../_shared/scheduleBackoff.ts"
import { getSquarePosIntegrationValue, mergeSquarePosIntegrationValue } from "./posIntegration.ts"
import type { EnvName } from "./tokenStore.ts"
import { loadValidToken } from "./tokenStore.ts"

function mirrorScopeKeys(siteId?: string, subsiteId?: string) {
  return {
    site_key: String(siteId || "default").trim() || "default",
    subsite_key: String(subsiteId || "default").trim() || "default",
  }
}

async function upsertStockProduct(
  supabase: SupabaseClient,
  companyId: string,
  site_key: string,
  subsite_key: string,
  product_id: string,
  payload: Record<string, unknown>,
) {
  const { error } = await supabase.from("square_stock_products").upsert(
    {
      company_id: companyId,
      site_key,
      subsite_key,
      product_id,
      payload,
      updated_at: Date.now(),
    },
    { onConflict: "company_id,site_key,subsite_key,product_id" },
  )
  if (error) throw new Error(error.message)
}

async function upsertPosBill(
  supabase: SupabaseClient,
  companyId: string,
  site_key: string,
  subsite_key: string,
  bill_id: string,
  payload: Record<string, unknown>,
) {
  const { error } = await supabase.from("square_pos_bills").upsert(
    {
      company_id: companyId,
      site_key,
      subsite_key,
      bill_id,
      payload,
      updated_at: Date.now(),
    },
    { onConflict: "company_id,site_key,subsite_key,bill_id" },
  )
  if (error) throw new Error(error.message)
}

async function loadProductMaps(
  supabase: SupabaseClient,
  companyId: string,
  site_key: string,
  subsite_key: string,
) {
  const { data: productRows, error } = await supabase
    .from("square_stock_products")
    .select("product_id, payload")
    .eq("company_id", companyId)
    .eq("site_key", site_key)
    .eq("subsite_key", subsite_key)
  if (error) throw new Error(error.message)
  const bySku = new Map<string, { id: string; data: unknown }>()
  const byName = new Map<string, { id: string; data: unknown }>()
  for (const row of productRows || []) {
    const id = String((row as any).product_id)
    const p = (row as any).payload
    if (!p || typeof p !== "object") continue
    const sku = (p as any)?.sku
    const name = (p as any)?.name
    if (sku) bySku.set(normKey(String(sku)), { id, data: p })
    if (name) byName.set(normKey(String(name)), { id, data: p })
  }
  return { bySku, byName }
}

function resolveSquareLocationId(settings: Record<string, unknown>, body: Record<string, unknown>): string {
  const fromBody = String(body.squareLocationId ?? body.locationId ?? "").trim()
  if (fromBody) return fromBody
  return String(settings.squareLocationId ?? settings.locationId ?? "").trim()
}

export async function runSquareKSyncCore(input: {
  supabase: SupabaseClient
  triggeredBy: "http" | "schedule"
  companyId: string
  siteId?: string
  subsiteId?: string
  startDate?: string
  endDate?: string
  body?: Record<string, unknown>
}): Promise<Record<string, unknown>> {
  const { supabase, companyId, siteId, subsiteId, startDate, endDate, body } = input
  const { site_key, subsite_key } = mirrorScopeKeys(siteId, subsiteId)
  const settings = await getSquarePosIntegrationValue(supabase, companyId, siteId, subsiteId)
  if (settings?.isEnabled === false) {
    const err = new Error("Square integration is disabled. Enable it in integration settings to sync.")
    ;(err as any).status = 400
    throw err
  }
  const b = body && typeof body === "object" ? body : {}

  const syncProducts = b.syncProducts !== undefined ? Boolean(b.syncProducts) : Boolean(settings?.syncProducts)
  const syncSales = b.syncSales !== undefined ? Boolean(b.syncSales) : Boolean(settings?.syncSales)
  const syncPayments = b.syncPayments !== undefined ? Boolean(b.syncPayments) : (syncSales && settings?.syncPayments !== false)
  const syncInventory = b.syncInventory !== undefined ? Boolean(b.syncInventory) : Boolean(settings?.syncInventory)

  const overrideStock = (settings as any)?.overrideStockDataOnSync !== false
  const overridePosBill = (settings as any)?.overridePosBillDataOnSync !== false

  const locationId = resolveSquareLocationId(settings, b)
  if (!locationId) {
    const err = new Error("Missing Square location. Use Discover locations, then save a location.")
    ;(err as any).status = 400
    throw err
  }

  try {
    await mergeSquarePosIntegrationValue(supabase, companyId, siteId, subsiteId, {
      syncStatus: "syncing",
      syncError: null,
      lastSyncAt: Date.now(),
      updatedAt: Date.now(),
    })

    const { token, accessToken } = await loadValidToken(supabase, companyId, siteId, subsiteId)
    const env = (token.environment || (settings?.environment === "trial" ? "trial" : "production")) as EnvName

    const result: Record<string, unknown> = {
      ok: true,
      products: { created: 0, updated: 0, errors: 0 },
      inventory: { updated: 0, errors: 0 },
      sales: { created: 0, updated: 0, errors: 0 },
      payments: { linked: 0, errors: 0 },
    }

    const { bySku, byName } = await loadProductMaps(supabase, companyId, site_key, subsite_key)
    const variationIds: string[] = []

    if (syncProducts) {
      const objects = await searchCatalogObjects(env, accessToken)
      const variations = catalogVariationsFromObjects(objects)
      for (const v of variations) {
        try {
          variationIds.push(v.variationId)
          const local: Record<string, unknown> = {
            name: v.name,
            sku: v.sku,
            type: "product",
            categoryId: v.categoryId,
            categoryName: v.categoryId !== "default" ? v.categoryId : undefined,
            subcategoryId: "default",
            salesDivisionId: "default",
            active: true,
            salesPrice: v.priceAmount,
            purchasePrice: 0,
            predictedStock: 0,
            metadata: {
              square: {
                locationId,
                itemId: v.itemId,
                variationId: v.variationId,
                sku: v.sku,
              },
            },
          }
          if (v.priceAmount > 0) {
            local.sale = {
              price: v.priceAmount,
              measure: "unit",
              quantity: 1,
              supplierId: "default",
              defaultMeasure: "unit",
              units: [{ measure: "unit", price: v.priceAmount, quantity: 1 }],
            }
          }

          const skuKey = normKey(v.sku)
          const nameKey = normKey(v.name)
          const existing =
            (skuKey && bySku.get(skuKey)) ||
            (nameKey && byName.get(nameKey)) ||
            undefined

          if (existing && !overrideStock) {
            ;(result.products as any).skipped = ((result.products as any).skipped || 0) + 1
            continue
          }

          const deterministicId = `square_${locationId}_${v.variationId}`.replace(/[^\w-]/g, "_")

          if (existing) {
            const prev = (existing.data && typeof existing.data === "object")
              ? (existing.data as Record<string, unknown>)
              : {}
            const merged = { ...prev, ...local, id: existing.id, updatedAt: new Date().toISOString() }
            await upsertStockProduct(supabase, companyId, site_key, subsite_key, existing.id, merged)
            ;(result.products as any).updated++
          } else {
            const createdAt = new Date().toISOString()
            const merged = { ...local, id: deterministicId, createdAt, updatedAt: createdAt }
            await upsertStockProduct(supabase, companyId, site_key, subsite_key, deterministicId, merged)
            ;(result.products as any).created++
            if (v.sku) bySku.set(skuKey, { id: deterministicId, data: merged })
            if (v.name) byName.set(nameKey, { id: deterministicId, data: merged })
          }
        } catch {
          ;(result.products as any).errors++
        }
      }
    }

    if (syncInventory) {
      try {
        let ids = variationIds
        if (!ids.length) {
          const { data: rows } = await supabase
            .from("square_stock_products")
            .select("payload")
            .eq("company_id", companyId)
            .eq("site_key", site_key)
            .eq("subsite_key", subsite_key)
          for (const row of rows || []) {
            const p = (row as any).payload
            const vid = (p as any)?.metadata?.square?.variationId
            if (vid) ids.push(String(vid))
          }
        }
        const counts = await batchRetrieveInventoryCounts(env, accessToken, locationId, ids)
        const { bySku: invBySku } = await loadProductMaps(supabase, companyId, site_key, subsite_key)
        for (const [variationId, qty] of counts) {
          try {
            let productId: string | undefined
            for (const [, v] of invBySku) {
              const p = v.data as Record<string, unknown>
              const meta = (p?.metadata as any)?.square
              if (meta?.variationId === variationId) {
                productId = v.id
                break
              }
            }
            if (!productId) {
              productId = `square_${locationId}_${variationId}`.replace(/[^\w-]/g, "_")
            }
            if (!overrideStock) {
              ;(result.inventory as any).skipped = ((result.inventory as any).skipped || 0) + 1
              continue
            }
            const { data: curRow, error: selErr } = await supabase
              .from("square_stock_products")
              .select("payload")
              .eq("company_id", companyId)
              .eq("site_key", site_key)
              .eq("subsite_key", subsite_key)
              .eq("product_id", productId)
              .maybeSingle()
            if (selErr) throw new Error(selErr.message)
            const prev = (curRow?.payload && typeof curRow.payload === "object")
              ? (curRow.payload as Record<string, unknown>)
              : {}
            const merged = {
              ...prev,
              quantity: Number.isFinite(qty) ? qty : 0,
              predictedStock: Number.isFinite(qty) ? qty : 0,
              updatedAt: new Date().toISOString(),
            }
            await upsertStockProduct(supabase, companyId, site_key, subsite_key, productId, merged)
            ;(result.inventory as any).updated++
          } catch {
            ;(result.inventory as any).errors++
          }
        }
      } catch {
        ;(result.inventory as any).errors++
      }
    }

    if (syncSales) {
      const orders = await searchOrders(env, accessToken, locationId, startDate, endDate)
      const paymentsByOrder = new Map<string, Record<string, unknown>[]>()
      if (syncPayments) {
        try {
          const payments = await listPayments(env, accessToken, locationId, startDate, endDate)
          for (const p of payments) {
            const oid = String(p.order_id || "").trim()
            if (!oid) continue
            const list = paymentsByOrder.get(oid) || []
            list.push(p)
            paymentsByOrder.set(oid, list)
          }
        } catch {
          ;(result.payments as any).errors++
        }
      }

      const { data: billRows, error: billErr } = await supabase
        .from("square_pos_bills")
        .select("bill_id")
        .eq("company_id", companyId)
        .eq("site_key", site_key)
        .eq("subsite_key", subsite_key)
      if (billErr) throw new Error(billErr.message)
      const existingIds = new Set((billRows || []).map((r: any) => String(r.bill_id)))

      for (const order of orders) {
        try {
          const orderId = String(order.id || "").trim()
          if (!orderId) continue
          const { subtotal, tax, total } = summarizeSquareOrder(order)
          const createdAt = (() => {
            const when = Date.parse(String(order.created_at || order.closed_at || ""))
            return Number.isFinite(when) ? when : Date.now()
          })()

          const billId = `square_${locationId}_${orderId}`.replace(/[^\w-]/g, "_")
          const linkedPayments = paymentsByOrder.get(orderId) || []
          if (linkedPayments.length) {
            ;(result.payments as any).linked = Number((result.payments as any).linked || 0) + linkedPayments.length
          }

          const orderStatus = squareOrderStatus(order)
          let paymentStatus = orderStatus.paymentStatus
          if (linkedPayments.some((p) => String(p.status || "").toUpperCase() === "FAILED")) {
            paymentStatus = "failed"
          } else if (linkedPayments.some((p) => String(p.status || "").toUpperCase() === "CANCELED")) {
            paymentStatus = "voided"
          } else if (
            linkedPayments.some((p) =>
              String(p.refund_ids || p.refundIds || "").length > 0 ||
              String(p.status || "").toLowerCase().includes("refund")
            )
          ) {
            paymentStatus = "refunded"
          }

          const bill: Record<string, unknown> = {
            id: billId,
            tableName: "SQUARE",
            tableNumber: "SQUARE",
            server: "Square",
            staffName: "Square",
            items: orderLineItems(order),
            subtotal,
            tax,
            total,
            status: orderStatus.status,
            paymentStatus,
            serviceCharge: 0,
            discount: 0,
            createdAt,
            updatedAt: Date.now(),
            paymentMethod: linkedPayments.length ? "square" : "square_order",
            locationId,
            locationName: settings?.squareLocationName ? String(settings.squareLocationName) : undefined,
            metadata: {
              square: {
                orderId,
                locationId,
                payments: linkedPayments,
              },
            },
          }

          const existed = existingIds.has(billId)
          if (existed && !overridePosBill) {
            ;(result.sales as any).skipped = ((result.sales as any).skipped || 0) + 1
            continue
          }
          await upsertPosBill(supabase, companyId, site_key, subsite_key, billId, bill)
          if (existed) {
            ;(result.sales as any).updated++
          } else {
            ;(result.sales as any).created++
            existingIds.add(billId)
          }
        } catch {
          ;(result.sales as any).errors++
        }
      }
    }

    await mergeSquarePosIntegrationValue(supabase, companyId, siteId, subsiteId, {
      syncStatus: "success",
      syncError: null,
      lastSyncAt: Date.now(),
      updatedAt: Date.now(),
      ...clearBackoffPatch(),
    })

    return result
  } catch (e: unknown) {
    try {
      const prev = await getSquarePosIntegrationValue(supabase, companyId, siteId, subsiteId)
      await mergeSquarePosIntegrationValue(supabase, companyId, siteId, subsiteId, {
        syncStatus: "error",
        syncError: e instanceof Error ? e.message : "Sync failed",
        updatedAt: Date.now(),
        ...nextBackoffPatch(prev),
      })
    } catch { /* ignore */ }
    throw e
  }
}

export async function runScheduleTick(supabase: SupabaseClient): Promise<{ tokenDocs: number; ran: number }> {
  const { data: rows, error } = await supabase
    .from("pos_oauth_tokens")
    .select("id, company_id, site_id, subsite_id")
    .eq("provider", "square")
    .limit(250)
  if (error) throw new Error(error.message)
  const list = rows || []
  let ran = 0
  const SCHEDULE_MAX_TARGETS = 18

  for (const row of list) {
    if (ran >= SCHEDULE_MAX_TARGETS) break
    const companyId = String((row as any).company_id || "").trim()
    if (!companyId) continue
    const siteId = String((row as any).site_id || "default") === "default" ? undefined : String((row as any).site_id)
    const subsiteId = String((row as any).subsite_id || "default") === "default"
      ? undefined
      : String((row as any).subsite_id)

    const settings = await getSquarePosIntegrationValue(supabase, companyId, siteId, subsiteId)
    if (settings?.isEnabled === false) continue
    if (!settings.autoSyncEnabled) continue
    if (shouldSkipScheduleDueToBackoff(settings)) continue
    const loc = String(settings.squareLocationId || "").trim()
    if (!loc) continue
    const intervalMin = Math.max(5, Number(settings.autoSyncInterval || 30))
    const lastOk = Number(settings.lastScheduledSyncAt || 0)
    if (lastOk && Date.now() - lastOk < intervalMin * 60 * 1000) continue

    try {
      await runSquareKSyncCore({
        supabase,
        triggeredBy: "schedule",
        companyId,
        siteId,
        subsiteId,
      })
      await mergeSquarePosIntegrationValue(supabase, companyId, siteId, subsiteId, {
        lastScheduledSyncAt: Date.now(),
      })
      ran++
    } catch { /* continue */ }
  }
  return { tokenDocs: list.length, ran }
}
