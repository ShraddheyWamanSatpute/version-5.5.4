export const safeTrim = (value: unknown): string => String(value ?? "").trim()

export type BarcodeCarrier = {
  sku?: unknown
  barcode?: unknown
}

export const getEffectivePrimaryBarcodeText = (product: BarcodeCarrier): string => {
  const primary = safeTrim(product?.barcode)
  if (primary) return primary
  return safeTrim(product?.sku)
}

export const mergeBarcodeAlias = (existing: unknown, alias: string): string[] => {
  const next = safeTrim(alias)
  if (!next) return Array.isArray(existing) ? (existing as any[]).map((x) => String(x)) : []
  const base = Array.isArray(existing) ? existing.map((x: any) => String(x)) : []
  if (base.includes(next)) return base
  return [...base, next]
}

export const removeBarcodeAlias = (existing: unknown, alias: string): string[] => {
  const target = String(alias)
  const base = Array.isArray(existing) ? existing.map((x: any) => String(x)) : []
  return base.filter((x) => x !== target)
}

export const applyGenerateBarcodeFromSku = <T extends BarcodeCarrier>(prev: T): T => {
  const sku = safeTrim(prev.sku)
  if (!sku) return prev
  if (safeTrim(prev.barcode)) return prev
  return { ...prev, barcode: sku }
}
