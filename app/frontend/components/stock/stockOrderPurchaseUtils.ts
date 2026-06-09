import type { Purchase } from "../../../backend/interfaces/Stock"

export type StockOrderMethod = "email" | "supplier_hub" | "manual"

export const getPurchaseOrderMethod = (purchase: Purchase): StockOrderMethod => {
  const raw = String((purchase as { orderMethod?: string }).orderMethod || "").trim()
  if (raw === "email" || raw === "supplier_hub" || raw === "manual") return raw
  if (String(purchase.notes || "").includes("Stock → Order")) return "email"
  return "manual"
}

export const formatPurchaseOrderMethod = (method: StockOrderMethod): string => {
  switch (method) {
    case "email":
      return "Email"
    case "supplier_hub":
      return "Supplier Hub"
    default:
      return "Manual"
  }
}

export const orderMethodChipColor = (
  method: StockOrderMethod,
): "default" | "primary" | "info" | "success" | "warning" => {
  switch (method) {
    case "email":
      return "info"
    case "supplier_hub":
      return "primary"
    default:
      return "default"
  }
}

export const purchaseStatusColor = (status: string) => {
  switch (status) {
    case "Approved":
      return "success"
    case "Awaiting Approval":
      return "warning"
    case "Awaiting Submission":
      return "info"
    default:
      return "default"
  }
}

export const safePurchaseNumber = (v: unknown, fallback = 0) => {
  const n = typeof v === "number" ? v : Number(v)
  return Number.isFinite(n) ? n : fallback
}

export const formatPurchaseGBP = (v: unknown) => {
  const n = safePurchaseNumber(v, NaN)
  if (!Number.isFinite(n)) return "£0.00"
  return `£${n.toFixed(2)}`
}

export const computePurchaseTotals = (purchase: Purchase) => {
  const items = Array.isArray(purchase.items) ? purchase.items : []
  const subtotalExVatFromItems = items.reduce(
    (sum, item) => sum + safePurchaseNumber((item as { priceExcludingVAT?: number }).priceExcludingVAT, 0),
    0,
  )
  const vatFromItems = items.reduce(
    (sum, item) => sum + safePurchaseNumber((item as { taxAmount?: number }).taxAmount, 0),
    0,
  )
  const totalIncVatFromItems = items.reduce((sum, item) => sum + safePurchaseNumber(item.totalPrice, 0), 0)

  const p = purchase as Record<string, unknown>
  const totalIncVat =
    safePurchaseNumber(p.totalAmount, NaN) ||
    safePurchaseNumber(p.totalValue, NaN) ||
    (Number.isFinite(totalIncVatFromItems) ? totalIncVatFromItems : 0)

  const vatAmount = safePurchaseNumber(p.totalTax, NaN) || (Number.isFinite(vatFromItems) ? vatFromItems : 0)

  const subtotalExVat =
    safePurchaseNumber(p.subtotal, NaN) ||
    safePurchaseNumber(p.totalExVat, NaN) ||
    (Number.isFinite(subtotalExVatFromItems) ? subtotalExVatFromItems : Math.max(0, totalIncVat - vatAmount))

  return { subtotalExVat, vatAmount, totalIncVat }
}

export const formatPurchaseDateUK = (purchase: Purchase): string => {
  if (purchase.dateUK) return purchase.dateUK
  const raw = purchase.createdAt || purchase.orderDate || purchase.deliveryDate
  if (!raw) return "—"
  try {
    const d = new Date(raw)
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString("en-GB")
    }
  } catch {
    /* ignore */
  }
  return String(raw)
}

export const purchaseLineItemCount = (purchase: Purchase) => {
  const items = Array.isArray(purchase.items) ? purchase.items : []
  return items.reduce((sum, item) => {
    const qty = safePurchaseNumber((item as { quantity?: number }).quantity, 0)
    return sum + (qty > 0 ? qty : 0)
  }, 0)
}
