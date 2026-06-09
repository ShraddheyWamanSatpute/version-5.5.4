import type { SupabaseClient } from "npm:@supabase/supabase-js@2"
import {
  buildLocationOptions,
  fetchAllItems,
  fetchAvailability,
  fetchSales,
  normalizeUnitName,
  normKey,
  extractLightspeedSaleLineItems,
  lightspeedSalePaymentStatus,
  pickAvailabilityCount,
  pickAvailabilityUnit,
  pickItemPurchasePackQuantity,
  pickItemPurchaseUnit,
  pickItemSalesUnit,
  pickLightspeedFinancialSaleId,
  summarizeLightspeedFinancialSale,
} from "./lightspeedHttp.ts"
import { clearBackoffPatch, nextBackoffPatch } from "../_shared/scheduleBackoff.ts"
import { getLightspeedPosIntegrationValue, mergeLightspeedPosIntegrationValue } from "./posIntegration.ts"
import type { EnvName } from "./tokenStore.ts"
import { shouldSkipScheduleDueToBackoff } from "../_shared/scheduleBackoff.ts"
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
  const { error } = await supabase.from("lightspeed_stock_products").upsert(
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
  const { error } = await supabase.from("lightspeed_pos_bills").upsert(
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
    .from("lightspeed_stock_products")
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

export async function runLightspeedKSyncCore(input: {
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
  const settings = await getLightspeedPosIntegrationValue(supabase, companyId, siteId, subsiteId)
  if (settings?.isEnabled === false) {
    const err = new Error("Lightspeed integration is disabled. Enable it in integration settings to sync.")
    ;(err as any).status = 400
    throw err
  }
  const b = body && typeof body === "object" ? body : {}

  const syncProducts = b.syncProducts !== undefined ? Boolean(b.syncProducts) : Boolean(settings?.syncProducts)
  const syncSales = b.syncSales !== undefined ? Boolean(b.syncSales) : Boolean(settings?.syncSales)
  const syncInventory = b.syncInventory !== undefined ? Boolean(b.syncInventory) : Boolean(settings?.syncInventory)

  const overrideStock = (settings as any)?.overrideStockDataOnSync !== false
  const overridePosBill = (settings as any)?.overridePosBillDataOnSync !== false
  const overrideFinance = (settings as any)?.overrideFinanceDataOnSync !== false

  const businessLocationId = Number(b.businessLocationId ?? settings?.businessLocationId ?? 0)
  if (!Number.isFinite(businessLocationId) || businessLocationId <= 0) {
    const err = new Error("Missing businessLocationId. Use 'Discover locations' then save a location.")
    ;(err as any).status = 400
    throw err
  }

  try {
    await mergeLightspeedPosIntegrationValue(supabase, companyId, siteId, subsiteId, {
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
    }

    const { bySku, byName } = await loadProductMaps(supabase, companyId, site_key, subsite_key)

    if (syncProducts) {
      const items = await fetchAllItems(env, accessToken, businessLocationId)
      for (const it of items) {
        try {
          const itemId = String(it?.id ?? it?.itemId ?? "")
          const name = String(it?.name ?? it?.description ?? "").trim()
          if (!itemId || !name) continue

          const sku = String(it?.sku ?? it?.skuCode ?? it?.PLU ?? it?.plu ?? itemId).trim()
          const price = Number(it?.price?.amount ?? it?.price ?? it?.unitPrice ?? 0)
          const cost = Number(it?.cost?.amount ?? it?.cost ?? 0)
          const categoryId = it?.categoryId ? String(it.categoryId) : "default"
          const categoryName = it?.categoryName
            ? String(it.categoryName)
            : it?.category?.name
              ? String(it.category.name)
              : undefined

          const salesMeasure = pickItemSalesUnit(it)
          const purchaseMeasure = pickItemPurchaseUnit(it)
          const purchasePackQty = pickItemPurchasePackQuantity(it)
          const differentPurchaseUnit =
            normalizeUnitName(purchaseMeasure) !== normalizeUnitName(salesMeasure) || purchasePackQty > 1
          const perBasePurchasePrice =
            Number.isFinite(cost) && cost > 0 && purchasePackQty > 0 ? cost / purchasePackQty : cost

          const local: Record<string, unknown> = {
            name,
            sku,
            type: "product",
            categoryId,
            categoryName,
            subcategoryId: "default",
            salesDivisionId: "default",
            active: it?.active !== undefined ? Boolean(it.active) : true,
            salesPrice: Number.isFinite(price) ? price : 0,
            purchasePrice: Number.isFinite(cost) ? cost : 0,
            predictedStock: 0,
            salesMeasure,
            purchaseMeasure,
            baseUnit: salesMeasure,
            salesBaseUnit: salesMeasure,
            salesBaseQuantity: 1,
            purchaseBaseUnit: salesMeasure,
            purchaseBaseQuantity: purchasePackQty,
            quantityOfBaseUnits: purchasePackQty,
            description: it?.description ? String(it.description) : undefined,
            image: it?.imageUrl ? String(it.imageUrl) : undefined,
            metadata: {
              lightspeedk: {
                businessLocationId,
                itemId,
                sku,
                salesMeasure,
                purchaseMeasure,
                purchasePackQuantity: purchasePackQty,
              },
            },
          }

          if (Number.isFinite(price) && price > 0) {
            local.sale = {
              price,
              measure: salesMeasure,
              quantity: 1,
              supplierId: "default",
              defaultMeasure: salesMeasure,
              units: [{ measure: salesMeasure, price, quantity: 1 }],
            }
          }
          if (Number.isFinite(cost) && cost > 0) {
            const purchaseUnits: Array<Record<string, unknown>> = [
              { measure: purchaseMeasure, price: cost, quantity: purchasePackQty },
            ]
            if (differentPurchaseUnit) {
              purchaseUnits.push({
                measure: salesMeasure,
                price: perBasePurchasePrice,
                quantity: 1,
              })
            }
            local.purchase = {
              price: cost,
              measure: purchaseMeasure,
              quantity: purchasePackQty,
              supplierId: "default",
              defaultMeasure: purchaseMeasure,
              units: purchaseUnits,
            }
          }

          const skuKey = normKey(sku)
          const nameKey = normKey(name)
          const existing =
            (skuKey && bySku.get(skuKey)) ||
            (nameKey && byName.get(nameKey)) ||
            undefined

          if (existing && !overrideStock) {
            ;(result.products as any).skipped = ((result.products as any).skipped || 0) + 1
            continue
          }

          if (existing) {
            const prev = (existing.data && typeof existing.data === "object")
              ? (existing.data as Record<string, unknown>)
              : {}
            const merged = {
              ...prev,
              ...local,
              id: existing.id,
              updatedAt: new Date().toISOString(),
            }
            await upsertStockProduct(supabase, companyId, site_key, subsite_key, existing.id, merged)
            ;(result.products as any).updated++
          } else {
            const deterministicId = `lightspeedk_${businessLocationId}_${itemId}`.replace(/[^\w-]/g, "_")
            const createdAt = new Date().toISOString()
            const merged = {
              ...local,
              id: deterministicId,
              createdAt,
              updatedAt: createdAt,
            }
            await upsertStockProduct(supabase, companyId, site_key, subsite_key, deterministicId, merged)
            ;(result.products as any).created++
            if (sku) bySku.set(skuKey, { id: deterministicId, data: merged })
            if (name) byName.set(nameKey, { id: deterministicId, data: merged })
          }
        } catch {
          ;(result.products as any).errors++
        }
      }
    }

    if (syncInventory) {
      try {
        const { bySku: invBySku } = await loadProductMaps(supabase, companyId, site_key, subsite_key)
        const skuToId = new Map<string, string>()
        for (const [skuNorm, v] of invBySku) {
          skuToId.set(skuNorm, v.id)
        }
        const skus = Array.from(skuToId.keys())
        const availabilityRows = await fetchAvailability(env, accessToken, businessLocationId, skus)
        for (const row of availabilityRows) {
          try {
            const sku = String(row?.sku ?? row?.itemSku ?? "").trim()
            if (!sku) continue
            const id = skuToId.get(normKey(sku))
            if (!id) continue
            if (!overrideStock) {
              ;(result.inventory as any).skipped = ((result.inventory as any).skipped || 0) + 1
              continue
            }
            const rawQty = pickAvailabilityCount(row)
            const rawUnit = pickAvailabilityUnit(row)
            const { data: curRow, error: selErr } = await supabase
              .from("lightspeed_stock_products")
              .select("payload")
              .eq("company_id", companyId)
              .eq("site_key", site_key)
              .eq("subsite_key", subsite_key)
              .eq("product_id", id)
              .maybeSingle()
            if (selErr) throw new Error(selErr.message)
            const prev = (curRow?.payload && typeof curRow.payload === "object")
              ? (curRow.payload as Record<string, unknown>)
              : {}

            const prevSale = (prev as any)?.sale && typeof (prev as any).sale === "object"
              ? ((prev as any).sale as Record<string, unknown>)
              : {}
            const prevPurchase = (prev as any)?.purchase && typeof (prev as any).purchase === "object"
              ? ((prev as any).purchase as Record<string, unknown>)
              : {}
            const prevMeta = (prev as any)?.metadata && typeof (prev as any).metadata === "object"
              ? ((prev as any).metadata as Record<string, unknown>)
              : {}
            const prevLsMeta = (prevMeta as any)?.lightspeedk && typeof (prevMeta as any).lightspeedk === "object"
              ? ((prevMeta as any).lightspeedk as Record<string, unknown>)
              : {}

            const salesMeasure = String(
              (prev as any)?.salesMeasure ??
                prevSale.measure ??
                (prevLsMeta as any).salesMeasure ??
                "unit",
            ).trim() || "unit"
            const purchaseMeasure = String(
              (prev as any)?.purchaseMeasure ??
                prevPurchase.measure ??
                (prevLsMeta as any).purchaseMeasure ??
                salesMeasure,
            ).trim() || salesMeasure
            const purchasePackQtyRaw = Number(
              prevPurchase.quantity ??
                (prevLsMeta as any).purchasePackQuantity ??
                (prev as any)?.quantityOfBaseUnits ??
                1,
            )
            const purchasePackQty = Number.isFinite(purchasePackQtyRaw) && purchasePackQtyRaw > 0
              ? purchasePackQtyRaw
              : 1

            const rawUnitNorm = normalizeUnitName(rawUnit)
            const salesNorm = normalizeUnitName(salesMeasure)
            const purchaseNorm = normalizeUnitName(purchaseMeasure)

            let salesQty = rawQty
            let purchaseQty = purchasePackQty > 0 ? rawQty / purchasePackQty : 0
            let countedAs: "sales" | "purchase" | "assumed_sales" = "assumed_sales"

            if (rawUnitNorm && rawUnitNorm === purchaseNorm && purchaseNorm !== salesNorm) {
              salesQty = rawQty * purchasePackQty
              purchaseQty = rawQty
              countedAs = "purchase"
            } else if (rawUnitNorm && rawUnitNorm === salesNorm) {
              salesQty = rawQty
              purchaseQty = purchasePackQty > 0 ? rawQty / purchasePackQty : 0
              countedAs = "sales"
            }

            const safeSales = Number.isFinite(salesQty) ? salesQty : 0
            const safePurchase = Number.isFinite(purchaseQty) ? purchaseQty : 0

            const merged = {
              ...prev,
              quantity: safeSales,
              predictedStock: safeSales,
              salesBaseQuantity: 1,
              purchaseBaseQuantity: purchasePackQty,
              updatedAt: new Date().toISOString(),
              metadata: {
                ...prevMeta,
                lightspeedk: {
                  ...prevLsMeta,
                  lastAvailability: {
                    rawQuantity: rawQty,
                    rawUnit: rawUnit || null,
                    salesMeasure,
                    salesQuantity: safeSales,
                    purchaseMeasure,
                    purchaseQuantity: safePurchase,
                    purchasePackQuantity: purchasePackQty,
                    countedAs,
                    at: Date.now(),
                  },
                },
              },
            }
            await upsertStockProduct(supabase, companyId, site_key, subsite_key, id, merged)
            ;(result.inventory as any).updated++
          } catch {
            ;(result.inventory as any).errors++
          }
        }
      } catch {
        ;(result.inventory as any).errors++
      }
    }

    if (syncSales && overrideFinance) {
      const sales = await fetchSales(env, accessToken, businessLocationId, startDate, endDate)
      const { data: billRows, error: billErr } = await supabase
        .from("lightspeed_pos_bills")
        .select("bill_id")
        .eq("company_id", companyId)
        .eq("site_key", site_key)
        .eq("subsite_key", subsite_key)
      if (billErr) throw new Error(billErr.message)
      const existingIds = new Set((billRows || []).map((r: any) => String(r.bill_id)))

      for (const s of sales) {
        try {
          const saleId = pickLightspeedFinancialSaleId(s)
          if (!saleId) continue

          const { total, tax, subtotal } = summarizeLightspeedFinancialSale(s)

          const createdAt = (() => {
            const when = Date.parse(
              String(s?.timeClosed ?? s?.date ?? s?.createdAt ?? s?.closedAt ?? s?.timeOfOpening ?? ""),
            )
            return Number.isFinite(when) ? when : Date.now()
          })()

          const raw: any = s
          const tableName =
            raw?.tableName ||
            raw?.table?.name ||
            raw?.table?.tableName ||
            raw?.table?.displayName ||
            raw?.tableNumber ||
            raw?.metadata?.tableName ||
            "TAKEAWAY"
          const staffName =
            raw?.staff?.name ||
            raw?.ownerName ||
            raw?.staffName ||
            raw?.customerName ||
            "System"

          const billId = `lightspeedk_${businessLocationId}_${saleId}`.replace(/[^\w-]/g, "_")
          const pay = lightspeedSalePaymentStatus(s)
          const lineItems = extractLightspeedSaleLineItems(s)
          const payments = Array.isArray(s?.payments) ? s.payments : []

          const bill: Record<string, unknown> = {
            id: billId,
            tableName: String(tableName),
            tableNumber: String(tableName),
            server: String(staffName),
            staffName: String(staffName),
            items: lineItems,
            subtotal: Number.isFinite(subtotal) ? subtotal : 0,
            tax: Number.isFinite(tax) ? tax : 0,
            total: Number.isFinite(total) ? total : 0,
            status: pay.status,
            paymentStatus: pay.paymentStatus,
            serviceCharge: 0,
            discount: 0,
            createdAt,
            updatedAt: Date.now(),
            paymentMethod: pay.paymentMethod,
            locationId: String(businessLocationId),
            locationName: settings?.businessLocationName ? String(settings.businessLocationName) : undefined,
            metadata: {
              lightspeedk: {
                saleId,
                businessLocationId,
                payments,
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

    await mergeLightspeedPosIntegrationValue(supabase, companyId, siteId, subsiteId, {
      syncStatus: "success",
      syncError: null,
      lastSyncAt: Date.now(),
      updatedAt: Date.now(),
      ...clearBackoffPatch(),
    })

    return result
  } catch (e: unknown) {
    try {
      const prev = await getLightspeedPosIntegrationValue(supabase, companyId, siteId, subsiteId)
      await mergeLightspeedPosIntegrationValue(supabase, companyId, siteId, subsiteId, {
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
    .eq("provider", "lightspeedk")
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

    const settings = await getLightspeedPosIntegrationValue(supabase, companyId, siteId, subsiteId)
    if (settings?.isEnabled === false) continue
    if (!settings.autoSyncEnabled) continue
    if (shouldSkipScheduleDueToBackoff(settings)) continue
    const bl = Number(settings.businessLocationId || 0)
    if (!Number.isFinite(bl) || bl <= 0) continue
    const intervalMin = Math.max(5, Number(settings.autoSyncInterval || 30))
    const lastOk = Number(settings.lastScheduledSyncAt || 0)
    if (lastOk && Date.now() - lastOk < intervalMin * 60 * 1000) continue

    try {
      await runLightspeedKSyncCore({
        supabase,
        triggeredBy: "schedule",
        companyId,
        siteId,
        subsiteId,
      })
      await mergeLightspeedPosIntegrationValue(supabase, companyId, siteId, subsiteId, {
        lastScheduledSyncAt: Date.now(),
      })
      ran++
    } catch { /* continue */ }
  }
  return { tokenDocs: list.length, ran }
}

export { buildLocationOptions }
