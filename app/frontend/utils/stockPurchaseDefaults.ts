export type PurchaseUnitLike = {
  measure?: string
  supplierId?: string
  [key: string]: unknown
}

export type PurchaseDefaultsLike = {
  defaultMeasure?: string
  defaultSupplier?: string
  units?: PurchaseUnitLike[]
  [key: string]: unknown
}

/** True when this row is the product's default purchase unit (measure + supplier). */
export function isPurchaseUnitDefault(
  purchase: PurchaseDefaultsLike | undefined,
  unit: PurchaseUnitLike,
): boolean {
  if (!purchase?.defaultMeasure) return false
  return (
    String(purchase.defaultMeasure) === String(unit.measure || "") &&
    String(purchase.defaultSupplier || "") === String(unit.supplierId || "")
  )
}

/**
 * Ensures defaultMeasure/defaultSupplier point at exactly one purchase unit row.
 * When only measure matches multiple rows, keeps the row matching defaultSupplier or the first match.
 */
export function normalizePurchaseDefaults<T extends PurchaseDefaultsLike>(
  purchase: T | undefined,
): T | undefined {
  if (!purchase?.units?.length) return purchase

  const units = purchase.units
  const exact = units.find((u) => isPurchaseUnitDefault(purchase, u))
  if (exact) return purchase

  const measureMatches = units.filter(
    (u) => String(u.measure || "") === String(purchase.defaultMeasure || ""),
  )
  const winner =
    measureMatches.find(
      (u) => String(u.supplierId || "") === String(purchase.defaultSupplier || ""),
    ) ||
    measureMatches[0] ||
    units[0]

  return {
    ...purchase,
    defaultMeasure: winner.measure,
    defaultSupplier: winner.supplierId,
  }
}

/** Resolves the default purchase unit row (measure + supplier). */
export function getDefaultPurchaseUnit<T extends PurchaseUnitLike>(
  purchase: PurchaseDefaultsLike | undefined,
): T | null {
  if (!purchase?.units?.length || !purchase.defaultMeasure) return null
  return (
    (purchase.units.find((u) => isPurchaseUnitDefault(purchase, u)) as T | undefined) ||
    null
  )
}

/** One row per measure for list UI; duplicate measures imply different suppliers. */
export function uniquePurchaseUnitsForDisplay(
  purchase: PurchaseDefaultsLike | undefined,
): PurchaseUnitLike[] {
  const units = purchase?.units || []
  if (!units.length) return []

  const byMeasure = new Map<string, PurchaseUnitLike>()
  for (const unit of units) {
    const measureId = String(unit.measure || "").trim()
    if (!measureId) continue
    const existing = byMeasure.get(measureId)
    if (!existing) {
      byMeasure.set(measureId, unit)
    } else if (isPurchaseUnitDefault(purchase, unit)) {
      byMeasure.set(measureId, unit)
    }
  }
  return Array.from(byMeasure.values())
}

/** All purchase unit rows for a measure (e.g. multiple suppliers on the same measure). */
export function purchaseUnitsForMeasure(
  purchase: PurchaseDefaultsLike | undefined,
  measureId?: string,
): PurchaseUnitLike[] {
  const mid = measureId ?? purchase?.defaultMeasure
  if (!mid) return []
  return (purchase?.units || []).filter(
    (u) => String(u.measure || "") === String(mid),
  )
}

/** Distinct supplier ids for the active (or given) purchase measure. */
export function uniqueSupplierIdsForPurchaseMeasure(
  purchase: PurchaseDefaultsLike | undefined,
  measureId?: string,
): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const unit of purchaseUnitsForMeasure(purchase, measureId)) {
    const sid = String(unit.supplierId || "").trim()
    if (!sid || seen.has(sid)) continue
    seen.add(sid)
    out.push(sid)
  }
  return out
}

/** Pick the purchase unit row when user selects a measure in the stock list. */
export function resolvePurchaseUnitForMeasure(
  purchase: PurchaseDefaultsLike | undefined,
  measureId: string,
): PurchaseUnitLike | undefined {
  const units = purchase?.units || []
  const matches = units.filter((u) => String(u.measure || "") === String(measureId))
  if (!matches.length) return undefined
  const preferredSupplier = String(purchase?.defaultSupplier || "")
  return (
    matches.find((u) => String(u.supplierId || "") === preferredSupplier) ||
    matches[0]
  )
}

/** Sales units: one chip per measure (sales rows are unique by measure). */
export function uniqueSalesUnitsForDisplay(
  units: PurchaseUnitLike[] | undefined,
  defaultMeasureId?: string,
): PurchaseUnitLike[] {
  if (!units?.length) return []
  const byMeasure = new Map<string, PurchaseUnitLike>()
  for (const unit of units) {
    const measureId = String(unit.measure || "").trim()
    if (!measureId) continue
    const existing = byMeasure.get(measureId)
    if (!existing) {
      byMeasure.set(measureId, unit)
    } else if (String(defaultMeasureId || "") === measureId) {
      byMeasure.set(measureId, unit)
    }
  }
  return Array.from(byMeasure.values())
}
