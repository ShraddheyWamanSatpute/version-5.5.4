import type { StockTransfer } from "../interfaces/Stock"

export type StockTransferLocationContext = {
  siteId: string
  subsiteId?: string
}

export const matchesTransferSource = (
  transfer: StockTransfer,
  siteId: string,
  subsiteId?: string,
): boolean => {
  if (String(transfer.fromSiteId || "") !== String(siteId || "")) return false
  if (!subsiteId) return true
  return String(transfer.fromSubsiteId || "") === String(subsiteId)
}

export const matchesTransferDestination = (
  transfer: StockTransfer,
  siteId: string,
  subsiteId?: string,
): boolean => {
  if (String(transfer.toSiteId || "") !== String(siteId || "")) return false
  if (!subsiteId) return true
  return String(transfer.toSubsiteId || "") === String(subsiteId)
}

const transferGroupKey = (transfer: StockTransfer) => String(transfer.groupId || transfer.id || "").trim()

const preferTransferForLocation = (
  existing: StockTransfer,
  candidate: StockTransfer,
  siteId: string,
  subsiteId?: string,
): StockTransfer => {
  const score = (transfer: StockTransfer) => {
    if (matchesTransferSource(transfer, siteId, subsiteId) && transfer.transferType === "sent") return 3
    if (matchesTransferDestination(transfer, siteId, subsiteId) && transfer.transferType === "received") return 3
    return transfer.transferType === "sent" ? 1 : 0
  }
  return score(candidate) > score(existing) ? candidate : existing
}

export const shouldShowTransferAtLocation = (
  transfer: StockTransfer,
  siteId: string,
  subsiteId?: string,
): boolean => {
  if (matchesTransferSource(transfer, siteId, subsiteId)) return transfer.transferType === "sent"
  if (matchesTransferDestination(transfer, siteId, subsiteId)) return transfer.transferType === "received"
  return false
}

/** Merge transfers loaded from multiple stock paths; one logical row per group at this location. */
export const mergeStockTransfersForLocation = (
  lists: StockTransfer[][],
  context: StockTransferLocationContext,
): StockTransfer[] => {
  const siteId = String(context.siteId || "")
  const subsiteId = context.subsiteId ? String(context.subsiteId) : undefined
  const byGroup = new Map<string, StockTransfer>()

  for (const list of lists) {
    for (const transfer of list || []) {
      const key = transferGroupKey(transfer)
      if (!key) continue
      const existing = byGroup.get(key)
      if (!existing) {
        byGroup.set(key, transfer)
        continue
      }
      byGroup.set(key, preferTransferForLocation(existing, transfer, siteId, subsiteId))
    }
  }

  return Array.from(byGroup.values()).filter((transfer) => shouldShowTransferAtLocation(transfer, siteId, subsiteId))
}

/** Net base-unit change from fully approved transfers since a stock count date (for predicted stock). */
export const approvedTransferBaseDeltaForProduct = (
  productId: string,
  transfers: StockTransfer[],
  location: StockTransferLocationContext,
  convertToBaseUnits: (quantity: number, measureId: string) => number,
  sinceDate: Date,
): number => {
  let delta = 0
  const sinceMs = sinceDate.getTime()

  for (const transfer of transfers || []) {
    if (transfer.status !== "Approved" || !transfer.stockAdjustedAt) continue

    const trMs = Date.parse(String(transfer.stockAdjustedAt || transfer.date || transfer.updatedAt || ""))
    if (!Number.isFinite(trMs) || trMs < sinceMs) continue

    const fromHere = matchesTransferSource(transfer, location.siteId, location.subsiteId)
    const toHere = matchesTransferDestination(transfer, location.siteId, location.subsiteId)
    if (!fromHere && !toHere) continue

    for (const item of transfer.items || []) {
      if (String(item.productId || "") !== String(productId)) continue
      const baseQty = convertToBaseUnits(Number(item.quantity || 0), String(item.measureId || ""))
      if (fromHere) delta -= baseQty
      if (toHere) delta += baseQty
    }
  }

  return delta
}
