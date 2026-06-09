// Manual Supabase implementation for the Stock module.
import type * as firebaseProvider from "../../providerContracts/Stock"
import type { PurchaseOrder, StockCount, StockItem, Supplier } from "../../interfaces/Stock"
import { authedDataFetch } from "./http"

const query = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue
    search.set(key, String(value))
  }
  const suffix = search.toString()
  return suffix ? `?${suffix}` : ""
}

const makeId = () =>
  globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`

const toMs = (value: unknown, fallback = Date.now()) => {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string") {
    if (/^\d+$/.test(value)) return Number.parseInt(value, 10)
    const parsed = Date.parse(value)
    if (!Number.isNaN(parsed)) return parsed
  }
  return fallback
}

const normalizeUnit = (value: unknown) => {
  const raw = String(value || "").trim().toLowerCase()
  if (raw === "kg") return "g"
  if (raw === "l") return "ml"
  return raw
}

/** Persist stock settings/targets/integrations under settings_kv (stock/* routes are ops-router stubs). */
const readStockKv = async (path: string): Promise<Record<string, any>> => {
  if (!path) return {}
  const result: any = await authedDataFetch(`/settings/generic/${encodeURIComponent(path)}`, { method: "GET" }).catch(
    () => null,
  )
  const row = result?.row ?? null
  const payload = row?.payload && typeof row.payload === "object" ? row.payload : row?.payload
  return payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, any>) : {}
}

const writeStockKv = async (path: string, data: Record<string, any>) => {
  if (!path) throw new Error("Stock settings path is required")
  await authedDataFetch(`/settings/generic/${encodeURIComponent(path)}`, {
    method: "PUT",
    body: JSON.stringify({ data }),
  })
}

const normalizeTargetsById = (payload: Record<string, any>): Record<string, any> => {
  if (payload.byId && typeof payload.byId === "object" && !Array.isArray(payload.byId)) {
    return { ...(payload.byId as Record<string, any>) }
  }
  if (Array.isArray(payload.targets)) {
    const byId: Record<string, any> = {}
    for (const entry of payload.targets) {
      const id = String(entry?.id || "").trim()
      if (id) byId[id] = { ...entry, id }
    }
    return byId
  }
  return {}
}

const isBasePath = (value: string) => value.includes("/")

const resolveBasePathAndId = (first: string, second: string) =>
  isBasePath(first) ? { basePath: first, id: second } : { basePath: second, id: first }

const normalizeRecord = <T = any>(row: any): T => {
  const payload = row?.payload && typeof row.payload === "object" ? row.payload : row
  return {
    ...(payload || {}),
    id: payload?.id || row?.id || "",
  } as T
}

const normalizeList = <T = any>(rows: any[] | undefined | null): T[] =>
  (rows || []).map((row) => normalizeRecord<T>(row))

const normalizeMeasure = (row: any) => {
  const measure = normalizeRecord<any>(row)
  const quantity = Number(
    measure.quantity ?? measure.baseQuantity ?? measure.conversionFactor ?? 1,
  )
  const rawUnit = measure.unit || measure.baseUnit || measure.abbreviation || "unit"
  return {
    ...measure,
    quantity: Number.isFinite(quantity) ? quantity : 1,
    baseQuantity: Number.isFinite(quantity) ? quantity : 1,
    unit: rawUnit,
    baseUnit: measure.baseUnit || rawUnit,
  }
}

const normalizeCategoryKind = (kind: unknown) => {
  const normalized = String(kind || "").trim().toLowerCase()
  if (normalized === "saledivision" || normalized === "salesdivision") return "SaleDivision"
  if (normalized === "subcategory") return "Subcategory"
  return "Category"
}

const normalizeCategory = (row: any, forcedKind?: string) => {
  const category = normalizeRecord<any>(row)
  const kind = forcedKind || normalizeCategoryKind(category.kind)
  return {
    ...category,
    kind,
    active: category.active !== false,
  }
}

const buildPayloadCreate = (data: any, forcedId?: string) => {
  const raw = data && typeof data === "object" ? { ...data } : {}
  const id = String(forcedId || raw.id || makeId())
  const createdAt = toMs(raw.createdAt || raw.created_at)
  const updatedAt = toMs(raw.updatedAt || raw.updated_at, createdAt)
  return {
    id,
    payload: {
      ...raw,
      id,
    },
    created_at: createdAt,
    updated_at: updatedAt,
  }
}

const buildPayloadUpdate = (data: any, forcedId: string) => {
  const raw = data && typeof data === "object" ? { ...data } : {}
  const id = String(forcedId || raw.id || makeId())
  const createdAt = toMs(raw.createdAt || raw.created_at)
  const updatedAt = toMs(raw.updatedAt || raw.updated_at, Date.now())
  return {
    id,
    payload: {
      ...raw,
      id,
    },
    created_at: createdAt,
    updated_at: updatedAt,
  }
}

const createScopedPayloadRow = async (resource: string, basePath: string, data: any, forcedId?: string) => {
  const row = buildPayloadCreate(data, forcedId)
  await authedDataFetch(`/stock/${resource}`, {
    method: "POST",
    body: JSON.stringify({ basePath, data: row }),
  })
  return row.id
}

const updateScopedPayloadRow = async (resource: string, basePath: string, id: string, updates: any) => {
  await authedDataFetch(
    `/stock/${resource}/${encodeURIComponent(String(id))}${query({ basePath })}`,
    {
      method: "PATCH",
      body: JSON.stringify({ basePath, updates: buildPayloadUpdate(updates, id) }),
    },
  )
}

const deleteScopedPayloadRow = async (resource: string, basePath: string, id: string) => {
  await authedDataFetch(`/stock/${resource}/${encodeURIComponent(String(id))}${query({ basePath })}`, {
    method: "DELETE",
  })
}

const fetchScopedRows = async <T = any>(resource: string, basePath: string) => {
  const result = await authedDataFetch(`/stock/${resource}${query({ basePath })}`, { method: "GET" })
  return normalizeList<T>(result?.rows)
}

const fetchScopedRow = async <T = any>(resource: string, basePath: string, id: string) => {
  const result = await authedDataFetch(`/stock/${resource}/${encodeURIComponent(String(id))}${query({ basePath })}`, {
    method: "GET",
  })
  return result?.row ? normalizeRecord<T>(result.row) : null
}

const fetchCategoryRowsByKind = async (basePath: string, kind: "Category" | "Subcategory" | "SaleDivision") => {
  const result = await authedDataFetch(`/stock/categories${query({ basePath })}`, { method: "GET" })
  return (result?.rows || [])
    .map((row: any) => normalizeCategory(row))
    .filter((row: any) => normalizeCategoryKind(row.kind) === kind)
}

const findMeasure = (measures: any[], measureId: string) =>
  measures.find((measure: any) => String(measure?.id || "") === String(measureId || ""))

const convertToBase = (measureId: string, quantity: number, measures: any[]) => {
  const measure = findMeasure(measures, measureId)
  const numericQuantity = Number(quantity || 0)
  if (!measure) return numericQuantity
  const multiplier = Number(measure.quantity ?? measure.baseQuantity ?? measure.conversionFactor ?? 1) || 1
  const rawUnit = String(measure.unit || measure.baseUnit || "unit").trim().toLowerCase()
  const unitFactor = rawUnit === "kg" || rawUnit === "l" ? 1000 : 1
  return numericQuantity * multiplier * unitFactor
}

export const fetchSuppliers: typeof firebaseProvider.fetchSuppliers = async (basePath: string) =>
  fetchScopedRows<Supplier>("suppliers", basePath)

export const fetchSuppliersData: typeof firebaseProvider.fetchSuppliersData = async (basePath: string) =>
  fetchSuppliers(basePath)

export const fetchSuppliersFromBasePath: typeof firebaseProvider.fetchSuppliersFromBasePath = async (basePath: string) =>
  fetchSuppliers(basePath)

export const addSupplier: typeof firebaseProvider.addSupplier = async (basePath: string, supplier) =>
  createScopedPayloadRow("suppliers", basePath, supplier)

export const createSupplier: typeof firebaseProvider.createSupplier = async (supplierData, basePath: string) =>
  createScopedPayloadRow("suppliers", basePath, supplierData)

export const updateSupplier: typeof firebaseProvider.updateSupplier = async (basePath: string, supplierId: string, supplierData) => {
  await updateScopedPayloadRow("suppliers", basePath, supplierId, supplierData)
}

export const deleteSupplier: typeof firebaseProvider.deleteSupplier = async (basePath: string, supplierId: string) => {
  await deleteScopedPayloadRow("suppliers", basePath, supplierId)
}

export const fetchStockItems: typeof firebaseProvider.fetchStockItems = async (basePath: string) =>
  fetchScopedRows<StockItem>("items", basePath)

export const fetchStockItemsFromBasePath: typeof firebaseProvider.fetchStockItemsFromBasePath = async (basePath: string) =>
  fetchStockItems(basePath)

export const addStockItem: typeof firebaseProvider.addStockItem = async (basePath: string, item) =>
  createScopedPayloadRow("items", basePath, item)

export const updateStockItem: typeof firebaseProvider.updateStockItem = async (basePath: string, item) => {
  const id = String(item?.id || "")
  if (!id) throw new Error("Stock item id is required")
  await updateScopedPayloadRow("items", basePath, id, item)
}

export const deleteStockItem: typeof firebaseProvider.deleteStockItem = async (basePath: string, itemId: string) => {
  await deleteScopedPayloadRow("items", basePath, itemId)
}

export const fetchPurchaseOrders: typeof firebaseProvider.fetchPurchaseOrders = async (basePath: string) =>
  fetchScopedRows<PurchaseOrder>("purchaseOrders", basePath)

export const fetchPurchaseOrdersFromBasePath: typeof firebaseProvider.fetchPurchaseOrdersFromBasePath = async (basePath: string) =>
  fetchPurchaseOrders(basePath)

export const fetchProducts: typeof firebaseProvider.fetchProducts = async (basePath: string) =>
  fetchScopedRows<any>("products", basePath)

export const fetchProductById: typeof firebaseProvider.fetchProductById = async (first: string, second: string) => {
  const { basePath, id } = resolveBasePathAndId(first, second)
  return fetchScopedRow<any>("products", basePath, id)
}

export const updateProduct: typeof firebaseProvider.updateProduct = async (basePath: string, id: string, updates: any) => {
  await updateScopedPayloadRow("products", basePath, id, updates)
}

export const createProduct: typeof firebaseProvider.createProduct = async (basePath: string, product) => {
  const id = await createScopedPayloadRow("products", basePath, product)
  return { ...(product as any), id } as any
}

export const addProduct: typeof firebaseProvider.addProduct = async (basePath: string, product) =>
  createScopedPayloadRow("products", basePath, product)

export const saveProduct: typeof firebaseProvider.saveProduct = async (product, basePath: string, editing: boolean) => {
  if (editing && product?.id) {
    await updateScopedPayloadRow("products", basePath, String(product.id), product)
    return String(product.id)
  }
  return createScopedPayloadRow("products", basePath, product)
}

export const deleteProduct: typeof firebaseProvider.deleteProduct = async (basePath: string, productId: string) => {
  await deleteScopedPayloadRow("products", basePath, productId)
}

export const fetchMeasuresFromBasePath: typeof firebaseProvider.fetchMeasuresFromBasePath = async (basePath: string) => {
  const result = await authedDataFetch(`/stock/measures${query({ basePath })}`, { method: "GET" })
  return (result?.rows || []).map((row: any) => normalizeMeasure(row))
}

export const fetchMeasureData: typeof firebaseProvider.fetchMeasureData = async (first: string, second: string) => {
  const { basePath, id } = resolveBasePathAndId(first, second)
  const measure = await fetchScopedRow<any>("measures", basePath, id)
  if (!measure) throw new Error(`Measure not found for ID: ${id}`)
  const qty = Number(measure.quantity ?? measure.baseQuantity ?? measure.conversionFactor ?? 1) || 1
  const rawUnit = String(measure.unit || measure.baseUnit || "unit").trim().toLowerCase()
  if (rawUnit === "kg") return { totalQuantity: qty * 1000, unit: "g" }
  if (rawUnit === "l") return { totalQuantity: qty * 1000, unit: "ml" }
  return { totalQuantity: qty, unit: measure.unit || measure.baseUnit || "unit" }
}

export const fetchCategoriesFromBasePath: typeof firebaseProvider.fetchCategoriesFromBasePath = async (basePath: string) =>
  fetchCategoryRowsByKind(basePath, "Category")

export const fetchSubcategoriesFromBasePath: typeof firebaseProvider.fetchSubcategoriesFromBasePath = async (basePath: string) =>
  fetchCategoryRowsByKind(basePath, "Subcategory")

export const fetchSalesDivisionsFromBasePath: typeof firebaseProvider.fetchSalesDivisionsFromBasePath = async (basePath: string) =>
  fetchCategoryRowsByKind(basePath, "SaleDivision")

export const fetchCourses: typeof firebaseProvider.fetchCourses = async (basePath: string) => {
  const rows = await fetchScopedRows<any>("courses", basePath)
  return rows.filter((row: any) => row.active !== false).sort((a: any, b: any) => Number(a.displayOrder || 0) - Number(b.displayOrder || 0))
}

export const saveCourse: typeof firebaseProvider.saveCourse = async (basePath: string, course) => {
  const existing = await fetchCourses(basePath)
  const maxOrder = (existing || []).reduce(
    (max, row) => Math.max(max, Number(row?.displayOrder) || 0),
    -1,
  )
  const displayOrder =
    course?.displayOrder !== undefined && course?.displayOrder !== null
      ? Number(course.displayOrder)
      : maxOrder + 1

  return createScopedPayloadRow("courses", basePath, {
    active: true,
    ...course,
    displayOrder: Number.isFinite(displayOrder) ? displayOrder : maxOrder + 1,
  })
}

export const updateCourse: typeof firebaseProvider.updateCourse = async (basePath: string, courseId: string, course) => {
  const existing = await fetchScopedRow<any>("courses", basePath, courseId)
  const merged = {
    ...(existing || {}),
    ...(course && typeof course === "object" ? course : {}),
    id: courseId,
    active: (course && typeof course === "object" ? course.active : undefined) ?? existing?.active ?? true,
  }
  await updateScopedPayloadRow("courses", basePath, courseId, merged)
}

export const deleteCourse: typeof firebaseProvider.deleteCourse = async (basePath: string, courseId: string) => {
  await deleteScopedPayloadRow("courses", basePath, courseId)
}

export const fetchPurchases: typeof firebaseProvider.fetchPurchases = async (basePath: string) =>
  fetchScopedRows<any>("purchases", basePath)

export const fetchAllPurchasesFromBasePath: typeof firebaseProvider.fetchAllPurchasesFromBasePath = async (basePath: string) =>
  fetchScopedRows<any>("purchases", basePath)

export const fetchAllPurchases: typeof firebaseProvider.fetchAllPurchases = async (basePath: string) =>
  fetchAllPurchasesFromBasePath(basePath)

export const savePurchase: typeof firebaseProvider.savePurchase = async (basePath: string, purchase) => {
  const purchaseId = String(purchase?.id || "")
  if (purchaseId) {
    await updateScopedPayloadRow("purchases", basePath, purchaseId, purchase)
    return purchaseId
  }
  return createScopedPayloadRow("purchases", basePath, purchase)
}

export const deletePurchase: typeof firebaseProvider.deletePurchase = async (basePath: string, purchaseId: string) => {
  await deleteScopedPayloadRow("purchases", basePath, purchaseId)
}

export const fetchAllStockCountsFromBasePath: typeof firebaseProvider.fetchAllStockCountsFromBasePath = async (basePath: string) =>
  fetchScopedRows<StockCount>("counts", basePath)

export const deleteStockCountFromBasePath: typeof firebaseProvider.deleteStockCountFromBasePath = async (basePath: string, stockCountId: string) => {
  await deleteScopedPayloadRow("counts", basePath, stockCountId)
}

export const fetchAllStockTransfersFromBasePath: typeof firebaseProvider.fetchAllStockTransfersFromBasePath = async (basePath: string) =>
  fetchScopedRows<any>("transfers", basePath)

export const fetchStockTransferByIdFromBasePath: typeof firebaseProvider.fetchStockTransferByIdFromBasePath = async (basePath: string, transferId: string) =>
  fetchScopedRow<any>("transfers", basePath, transferId)

export const saveStockTransfer: typeof firebaseProvider.saveStockTransfer = async (basePath: string, transfer) => {
  const transferId = String(transfer?.id || "")
  if (transferId) {
    await updateScopedPayloadRow("transfers", basePath, transferId, transfer)
    return transferId
  }
  return String(await createScopedPayloadRow("transfers", basePath, transfer))
}

export const deleteStockTransferFromBasePath: typeof firebaseProvider.deleteStockTransferFromBasePath = async (basePath: string, transferId: string) => {
  await deleteScopedPayloadRow("transfers", basePath, transferId)
}

export const fetchLatestCountsForProductsFromBasePath: typeof firebaseProvider.fetchLatestCountsForProductsFromBasePath = async (
  basePath: string,
  products: any[],
  measures: any[],
) => {
  const allCounts = await fetchAllStockCountsFromBasePath(basePath)
  const result: Record<string, { baseQuantity: number; baseUnit: string; date: string }> = {}

  for (const product of products || []) {
    const productId = String(product?.id || "")
    if (!productId) continue
    const countsWithProduct = (allCounts || [])
      .filter((stock: any) => Array.isArray(stock?.items) && stock.items.some((item: any) => String(item?.id || item?.productId || "") === productId))
      .sort((a: any, b: any) => Date.parse(String(b?.dateUK || b?.date || 0)) - Date.parse(String(a?.dateUK || a?.date || 0)))

    for (const stock of countsWithProduct) {
      const entries = (stock.items || []).filter((item: any) => String(item?.id || item?.productId || "") === productId)
      const grouped: Record<string, number> = {}
      for (const entry of entries) {
        const measure = findMeasure(measures || [], String(entry?.measureId || ""))
        if (!measure) continue
        const unit = normalizeUnit(measure.unit || measure.baseUnit || "unit") || "unit"
        const qty = convertToBase(String(entry?.measureId || ""), Number(entry?.countedTotal ?? entry?.countedQuantity ?? 0), measures || [])
        grouped[unit] = (grouped[unit] || 0) + qty
      }

      const defaultMeasureId = product?.purchase?.defaultMeasure
      const targetMeasure = findMeasure(measures || [], String(defaultMeasureId || ""))
      const targetUnit = normalizeUnit(targetMeasure?.unit || targetMeasure?.baseUnit || "")
      if (targetUnit && grouped[targetUnit]) {
        result[productId] = {
          baseQuantity: grouped[targetUnit],
          baseUnit: targetUnit,
          date: String(stock?.dateUK || stock?.date || ""),
        }
        break
      }
    }
  }

  return result
}

export const fetchParLevels: typeof firebaseProvider.fetchParLevels = async (basePath: string) =>
  fetchScopedRows<any>("parLevels", basePath)

export const fetchParProfiles: typeof firebaseProvider.fetchParProfiles = async (basePath: string) =>
  fetchScopedRows<any>("parLevelProfiles", basePath)

export const saveParLevelProfile: typeof firebaseProvider.saveParLevelProfile = async (basePath: string, profile) => {
  const profileId = String(profile?.id || "")
  if (profileId) {
    await updateScopedPayloadRow("parLevelProfiles", basePath, profileId, profile)
    return
  }
  await createScopedPayloadRow("parLevelProfiles", basePath, profile)
}

export const deleteParProfile: typeof firebaseProvider.deleteParProfile = async (basePath: string, profileId: string) => {
  await deleteScopedPayloadRow("parLevelProfiles", basePath, profileId)
}

export const fetchSalesHistoryFromBasePath: typeof firebaseProvider.fetchSalesHistoryFromBasePath = async () => []

export const fetchPurchasesHistoryFromBasePath: typeof firebaseProvider.fetchPurchasesHistoryFromBasePath = async (basePath: string) =>
  fetchScopedRows<any>("purchases", basePath)

export const fetchCurrentStock: typeof firebaseProvider.fetchCurrentStock = async () => []

export const fetchPresetsFromDB: typeof firebaseProvider.fetchPresetsFromDB = async () => []
export const savePresetToDB: typeof firebaseProvider.savePresetToDB = async () => {}

export const fetchLocations: typeof firebaseProvider.fetchLocations = async (basePath: string) =>
  fetchScopedRows<any>("locations", basePath)

export const addStockLocation: typeof firebaseProvider.addStockLocation = async (basePath: string, location) =>
  createScopedPayloadRow("locations", basePath, location)

export const updateLocation: typeof firebaseProvider.updateLocation = async (basePath: string, locationId: string, location) => {
  await updateScopedPayloadRow("locations", basePath, locationId, location)
}

export const deleteLocation: typeof firebaseProvider.deleteLocation = async (basePath: string, locationId: string) => {
  await deleteScopedPayloadRow("locations", basePath, locationId)
}

export const updateStockLocation: typeof firebaseProvider.updateStockLocation = async (basePath: string, location) => {
  const locationId = String(location?.id || "")
  if (!locationId) throw new Error("Location id is required")
  await updateScopedPayloadRow("locations", basePath, locationId, location)
}

export const deleteStockLocation: typeof firebaseProvider.deleteStockLocation = async (basePath: string, locationId: string) => {
  await deleteScopedPayloadRow("locations", basePath, locationId)
}

export const saveMeasureToBasePath: typeof firebaseProvider.saveMeasureToBasePath = async (basePath: string, measure) =>
  createScopedPayloadRow("measures", basePath, measure)

export const updateMeasureInBasePath: typeof firebaseProvider.updateMeasureInBasePath = async (basePath: string, measureId: string, measure) => {
  await updateScopedPayloadRow("measures", basePath, measureId, measure)
}

export const deleteMeasureFromBasePath: typeof firebaseProvider.deleteMeasureFromBasePath = async (basePath: string, measureId: string) => {
  await deleteScopedPayloadRow("measures", basePath, measureId)
}

export const fetchTillScreen: typeof firebaseProvider.fetchTillScreen = async () => null
export const saveTillScreenWithId: typeof firebaseProvider.saveTillScreenWithId = async () => {}

export const fetchStockHistory: typeof firebaseProvider.fetchStockHistory = async () => []

export const fetchCategories: typeof firebaseProvider.fetchCategories = async (basePath: string) =>
  fetchCategoriesFromBasePath(basePath)

export const fetchMeasures: typeof firebaseProvider.fetchMeasures = async (basePath: string) =>
  fetchMeasuresFromBasePath(basePath)

export const fetchSales: typeof firebaseProvider.fetchSales = async (basePath: string) =>
  fetchScopedRows<any>("sales", basePath)
export const fetchStockCounts2: typeof firebaseProvider.fetchStockCounts2 = async (basePath: string) =>
  fetchAllStockCountsFromBasePath(basePath)
export const fetchDiscounts: typeof firebaseProvider.fetchDiscounts = async () => []
export const fetchPromotions: typeof firebaseProvider.fetchPromotions = async () => []

export const addPurchaseOrder: typeof firebaseProvider.addPurchaseOrder = async (basePath: string, purchaseOrder) =>
  createScopedPayloadRow("purchaseOrders", basePath, purchaseOrder)

export const updatePurchaseOrder: typeof firebaseProvider.updatePurchaseOrder = async (basePath: string, purchaseOrder) => {
  const id = String(purchaseOrder?.id || "")
  if (!id) throw new Error("Purchase order id is required")
  await updateScopedPayloadRow("purchaseOrders", basePath, id, purchaseOrder)
}

export const deletePurchaseOrder: typeof firebaseProvider.deletePurchaseOrder = async (
  basePath: string,
  purchaseOrderId: string,
) => {
  await deleteScopedPayloadRow("purchaseOrders", basePath, purchaseOrderId)
}

export const fetchAllStockCounts: typeof firebaseProvider.fetchAllStockCounts = async (basePath: string) =>
  fetchAllStockCountsFromBasePath(basePath)

export const saveStockCount: typeof firebaseProvider.saveStockCount = async (basePath: string, stock: StockCount) => {
  const stockId = String(stock?.id || "")
  if (stockId) {
    await updateScopedPayloadRow("counts", basePath, stockId, stock)
    return
  }
  await createScopedPayloadRow("counts", basePath, stock)
}

export const createCategory: typeof firebaseProvider.createCategory = async (categoryData, basePath: string) => {
  const id = await createScopedPayloadRow("categories", basePath, {
    active: true,
    kind: normalizeCategoryKind(categoryData?.kind),
    ...categoryData,
  })
  return String(id)
}

export const updateCategory: typeof firebaseProvider.updateCategory = async (
  categoryId: string,
  categoryData: any,
  basePath: string,
  kind: string,
) => {
  await updateScopedPayloadRow("categories", basePath, categoryId, {
    ...categoryData,
    kind: normalizeCategoryKind(kind || categoryData?.kind),
  })
}

export const deleteCategory: typeof firebaseProvider.deleteCategory = async (categoryId: string, _kind: string, basePath: string) => {
  await deleteScopedPayloadRow("categories", basePath, categoryId)
}

export const saveParLevel: typeof firebaseProvider.saveParLevel = async (basePath: string, parLevel) => {
  const id = String(parLevel?.id || "")
  if (id) {
    await updateScopedPayloadRow("parLevels", basePath, id, parLevel)
    return id
  }
  return createScopedPayloadRow("parLevels", basePath, parLevel)
}

export const deleteParLevel: typeof firebaseProvider.deleteParLevel = async (basePath: string, parLevelId: string) => {
  await deleteScopedPayloadRow("parLevels", basePath, parLevelId)
}

export const fetchStockSettings: typeof firebaseProvider.fetchStockSettings = async (path: string) => {
  const payload = await readStockKv(path)
  if (!payload || Object.keys(payload).length === 0) return null
  const { byId, targets, updatedAt, ...settings } = payload
  void byId
  void targets
  void updatedAt
  return settings
}

export const saveStockSettings: typeof firebaseProvider.saveStockSettings = async (path: string, settings: any) => {
  const existing = await readStockKv(path)
  const { byId, targets, ...rest } = existing
  void byId
  void targets
  await writeStockKv(path, {
    ...rest,
    ...(settings && typeof settings === "object" ? settings : {}),
    updatedAt: Date.now(),
  })
}

export const addFavoriteProduct: typeof firebaseProvider.addFavoriteProduct = async (
  companyId: string,
  siteId: string,
  productId: string,
): Promise<void> => {
  await authedDataFetch(`/stock/favoriteProducts/${encodeURIComponent(productId)}`, {
    method: "PUT",
    body: JSON.stringify({
      companyId,
      siteId,
      data: { product_id: productId, added_at: Date.now() },
    }),
  })
}

export const removeFavoriteProduct: typeof firebaseProvider.removeFavoriteProduct = async (
  companyId: string,
  siteId: string,
  productId: string,
): Promise<void> => {
  await authedDataFetch(
    `/stock/favoriteProducts/${encodeURIComponent(productId)}?companyId=${encodeURIComponent(companyId)}&siteId=${encodeURIComponent(siteId)}`,
    { method: "DELETE" },
  )
}

export const fetchStockTargets: typeof firebaseProvider.fetchStockTargets = async (path: string) => {
  const store = await readStockKv(path)
  const byId = normalizeTargetsById(store)
  return Object.values(byId).map((entry: any) => ({
    ...entry,
    id: String(entry?.id || ""),
  }))
}

export const saveStockTarget: typeof firebaseProvider.saveStockTarget = async (path: string, targetId: string, target: any) => {
  const id = String(targetId || "").trim()
  if (!id) throw new Error("Stock target id is required")
  const store = await readStockKv(path)
  const byId = normalizeTargetsById(store)
  const clean = Object.fromEntries(Object.entries(target || {}).filter(([, v]) => v !== undefined))
  byId[id] = { ...clean, id }
  await writeStockKv(path, { byId, updatedAt: Date.now() })
}

export const deleteStockTarget: typeof firebaseProvider.deleteStockTarget = async (path: string, targetId: string) => {
  const id = String(targetId || "").trim()
  if (!id) return
  const store = await readStockKv(path)
  const byId = normalizeTargetsById(store)
  delete byId[id]
  await writeStockKv(path, { byId, updatedAt: Date.now() })
}

export const fetchStockIntegrations: typeof firebaseProvider.fetchStockIntegrations = async (path: string) => {
  const store = await readStockKv(path)
  if (!store || typeof store !== "object") return {}
  const { byId, targets, updatedAt, ...integrations } = store
  void byId
  void targets
  void updatedAt
  if (integrations && Object.keys(integrations).length > 0) return integrations
  return {}
}

export const saveStockIntegration: typeof firebaseProvider.saveStockIntegration = async (path: string, integration: any) => {
  const integrationId = String(integration?.id || "").trim()
  if (!integrationId) return
  const store = await readStockKv(path)
  const { byId, targets, updatedAt, ...integrations } = store
  void byId
  void targets
  const clean = Object.fromEntries(Object.entries(integration).filter(([, v]) => v !== undefined))
  integrations[integrationId] = clean
  await writeStockKv(path, { ...integrations, updatedAt: Date.now() })
}
