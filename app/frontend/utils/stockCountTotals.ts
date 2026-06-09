import type { Product, StockCountItem } from "../../backend/interfaces/Stock"
import * as StockFunctions from "../../backend/functions/Stock"

export type StockCountMetrics = {
  items: StockCountItem[]
  itemCount: number
  totalValue: number
}

/** Counted quantity for one line (sums location tabs when present). */
export function getStockCountItemQuantity(item: StockCountItem): number {
  if (item.locationTotals && typeof item.locationTotals === "object") {
    const sum = Object.values(item.locationTotals).reduce(
      (total, value) => total + (Number(value) || 0),
      0,
    )
    if (sum > 0 || Object.keys(item.locationTotals).length > 0) return sum
  }
  const qty = Number(item.countedQuantity ?? item.countedTotal ?? 0)
  return Number.isFinite(qty) ? qty : 0
}

export function syncStockCountItemQuantities(item: StockCountItem): StockCountItem {
  const countedQuantity = getStockCountItemQuantity(item)
  return {
    ...item,
    countedQuantity,
    countedTotal: countedQuantity,
  }
}

function findProduct(products: Product[], item: StockCountItem): Product | undefined {
  const productId = String(item.id || item.productId || "").trim()
  if (!productId) return undefined
  return products.find((p) => String(p.id) === productId)
}

function lineValueForItem(
  item: StockCountItem,
  products: Product[],
  measures: any[],
): number {
  const quantity = getStockCountItemQuantity(item)
  if (quantity <= 0) return 0

  const product = findProduct(products, item)
  if (!product) return 0

  const measureId =
    String(item.measureId || "").trim() ||
    String(product.purchase?.defaultMeasure || product.sale?.defaultMeasure || "")

  const costPerBase = StockFunctions.getProductCost(product, products, measures, measureId)
  const baseQty = StockFunctions.convertToBaseUnits(quantity, measureId, measures)
  return baseQty * costPerBase
}

/** Normalize item quantities and compute list totals for save/display. */
export function computeStockCountMetrics(
  rawItems: StockCountItem[],
  products: Product[],
  measures: any[],
): StockCountMetrics {
  const items = (rawItems || []).map(syncStockCountItemQuantities)
  let totalValue = 0
  let itemCount = 0

  for (const item of items) {
    const quantity = getStockCountItemQuantity(item)
    const productId = String(item.id || item.productId || "").trim()
    if (!productId || quantity <= 0) continue
    itemCount += 1
    totalValue += lineValueForItem(item, products, measures)
  }

  return {
    items,
    itemCount,
    totalValue: Math.round(totalValue * 100) / 100,
  }
}
