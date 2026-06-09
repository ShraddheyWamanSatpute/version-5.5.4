"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  Badge,
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Checkbox,
  Chip,
  Alert,
  Collapse,
  Divider,
  Drawer,
  FormControlLabel,
  Grid,
  IconButton,
  LinearProgress,
  Paper,
  Slider,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
  useTheme,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import {
  ShoppingCart as ShoppingCartIcon,
  Store as StoreIcon,
  Favorite as FavoriteIcon,
  FavoriteBorder as FavoriteBorderIcon,
  ViewModule as GridIcon,
  ViewList as ListIcon,
  ExpandMore as ExpandMoreIcon,
  ExpandLess as ExpandLessIcon,
  Remove as RemoveIcon,
  Add as AddIcon,
  Email as EmailIcon,
} from "@mui/icons-material"
import { useCompany } from "../../../backend/context/CompanyContext"
import { useStock } from "../../../backend/context/StockContext"
import type { Product, Purchase, PurchaseItem } from "../../../backend/interfaces/Stock"
import type { SupplyOrder } from "../../../backend/interfaces/Supply"
import { format } from "date-fns"
import { useNavigate } from "react-router-dom"
import { useSettings } from "../../../backend/context/SettingsContext"
import { usePermission } from "../../hooks/usePermission"
import { themeConfig } from "../../../theme/AppTheme"
import { drawerBelowAppBarPaperSx } from "../../constants/layoutChrome"
import BrandedAppLoader from "../../components/global/BrandedAppLoader"
import DataHeader from "../../components/reusable/DataHeader"
import EmptyStateCard from "../../components/reusable/EmptyStateCard"
import usePersistentStockOrderCart from "../../hooks/usePersistentStockOrderCart"
import { createOrder as createSupplyOrder, deleteOrder as deleteSupplyOrder, getSupplierConnection } from "../../../backend/data/Supply"
import { addFavoriteProduct, removeFavoriteProduct } from "../../../backend/data/Stock"
import { supabase } from "../../../backend/services/Supabase"
import StockEmailOrderPanel from "../../components/stock/StockEmailOrderPanel"
import StockOrderOrdersPanel from "../../components/stock/StockOrderOrdersPanel"
import CRUDModal from "../../components/reusable/CRUDModal"
import FormSection from "../../components/reusable/FormSection"
import type { StockOrderMethod } from "../../components/stock/stockOrderPurchaseUtils"

type OrderItem = {
  id: string
  productId: string
  sku: string
  name: string
  unitPrice: number
  quantity: number
  lineTotal: number
  taxAmount: number
  status: string
}

type OrderBuyer = {
  companyId: string
  siteId: string
  companyName: string
  siteName: string
  orderedBy: string
  orderedByName: string
  contactEmail: string
  contactPhone: string
  deliveryAddress: {
    line1: string
    line2: string
    city: string
    county: string
    postcode: string
    country: string
  }
}

type OrderSupplier = {
  supplierId: string
  supplierName: string
  supplierEmail: string
}

type OrderTotals = {
  subtotal: number
  taxTotal: number
  deliveryFee: number
  grandTotal: number
}

type OrderDates = {
  createdAt: number
  requestedDeliveryDate: number
}

type OrderPayment = {
  method: string
  status: string
}

type OrderNotes = {
  buyerNotes?: string
}

type OrderFlags = {
  hasDispute: boolean
  archived: boolean
}

type SupplierCompanyRow = {
  id: string
  name: string
  status?: string
}

type SupplierProductRow = {
  supplierCompanyId: string
  supplierCompanyName: string
  productId: string
  sku?: string
  name: string
  description?: string
  categoryId?: string
  categoryName?: string
  subcategoryId?: string
  subcategoryName?: string
  salesDivisionId?: string
  salesDivisionName?: string
  courseId?: string
  courseName?: string
  unitPrice: number
  trackStock: boolean
  stockQty?: number
  stockLabel?: string
  taxRate?: number
  minimumOrder?: number
  incrementBy?: number
  measureId?: string
  measureName?: string
}

type CartLine = SupplierProductRow & {
  quantity: number
}

/** Column layout for list view — one product per row. */
const ORDER_LIST_GRID_COLUMNS =
  "minmax(0, 1.8fr) minmax(0, 0.85fr) minmax(0, 0.95fr) minmax(0, 0.8fr) minmax(0, 0.8fr) minmax(0, 0.85fr) minmax(0, 1fr) 40px 108px"

const getMeasureLabel = (p: SupplierProductRow, measuresById: Map<string, string>) =>
  p.measureName || (p.measureId ? measuresById.get(p.measureId) : "") || "unit"

const formatPricePerMeasure = (unitPrice: number, measureLabel: string) =>
  `£${unitPrice.toFixed(2)} / ${measureLabel}`

/** Purchase tax % from product/unit (matches PurchaseOrderForm fallbacks). */
const normalizeTaxPercent = (raw: unknown): number => {
  const n = safeNumber(raw, NaN)
  if (!Number.isFinite(n) || n < 0) return 0
  // Some legacy rows store 0.2 instead of 20
  if (n > 0 && n <= 1) return Math.round(n * 10000) / 100
  return n
}

const resolvePurchaseTaxPercent = (unit: unknown, product: Product): number => {
  const u = unit as { taxPercent?: number; tax_percent?: number } | null | undefined
  const purchase = product.purchase as { taxPercent?: number; tax_percent?: number } | undefined

  if (u?.taxPercent != null || u?.tax_percent != null) {
    return normalizeTaxPercent(u.taxPercent ?? u.tax_percent)
  }
  if (purchase?.taxPercent != null || purchase?.tax_percent != null) {
    return normalizeTaxPercent(purchase.taxPercent ?? purchase.tax_percent)
  }
  if (product.taxPercent != null || (product as { tax_percent?: number }).tax_percent != null) {
    return normalizeTaxPercent(product.taxPercent ?? (product as { tax_percent?: number }).tax_percent)
  }
  return 0
}

/** Line total — unit prices are VAT-inclusive (same as purchase orders). */
const calcLineGrossTotal = (line: CartLine) => line.quantity * line.unitPrice

const calcLineTaxAmount = (line: CartLine) => {
  const gross = calcLineGrossTotal(line)
  const taxPercent = normalizeTaxPercent(line.taxRate)
  if (taxPercent <= 0 || gross <= 0) return 0
  return Math.round(((gross * taxPercent) / (100 + taxPercent)) * 100) / 100
}

const calcLineSubtotalExTax = (line: CartLine) =>
  Math.round((calcLineGrossTotal(line) - calcLineTaxAmount(line)) * 100) / 100

const StockOrderProductTaxonomy: React.FC<{ product: SupplierProductRow; compact?: boolean }> = ({
  product,
  compact = false,
}) => {
  const items = [
    { label: "Division", value: product.salesDivisionName },
    { label: "Category", value: product.categoryName },
    { label: "Subcategory", value: product.subcategoryName },
  ].filter((item) => Boolean(String(item.value || "").trim()))

  if (items.length === 0) return null

  return (
    <Stack spacing={compact ? 0.15 : 0.25} sx={{ mb: compact ? 0.75 : 1, minWidth: 0 }}>
      {items.map((item) => (
        <Typography
          key={item.label}
          variant="caption"
          color="text.secondary"
          sx={{ display: "block", lineHeight: 1.35 }}
          noWrap={compact}
          title={`${item.label}: ${item.value}`}
        >
          <Box component="span" sx={{ fontWeight: 600, color: "text.primary", mr: 0.5 }}>
            {item.label}:
          </Box>
          {item.value}
        </Typography>
      ))}
    </Stack>
  )
}

type FilterOption = { id: string; name: string }

type FilterSectionKey =
  | "suppliers"
  | "categories"
  | "subcategories"
  | "salesDivisions"
  | "courses"
  | "measures"
  | "price"
  | "options"

const CollapsibleFilterSection: React.FC<{
  title: string
  expanded: boolean
  onToggle: () => void
  children: React.ReactNode
  maxHeight?: number
}> = ({ title, expanded, onToggle, children, maxHeight = 180 }) => (
  <Box sx={{ mb: 0.5 }}>
    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 0.5 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
        {title}
      </Typography>
      <IconButton
        size="small"
        aria-label={expanded ? `Collapse ${title}` : `Expand ${title}`}
        onClick={onToggle}
        sx={{ color: themeConfig.brandColors.navy }}
      >
        {expanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
      </IconButton>
    </Box>
    <Collapse in={expanded} timeout="auto" unmountOnExit>
      <Box sx={{ maxHeight, overflow: "auto", mb: 2 }}>{children}</Box>
    </Collapse>
  </Box>
)

const mapFilterOptions = (items: any[] | undefined, fallbackName = "Item"): FilterOption[] =>
  (items || [])
    .map((row: any) => ({
      id: String(row?.id || row?.categoryId || row?.measureId || "").trim(),
      name: String(row?.name || row?.categoryName || row?.abbreviation || fallbackName).trim(),
      active: row?.active !== false,
    }))
    .filter((row) => Boolean(row.id) && Boolean(row.name) && row.active !== false)
    .sort((a, b) => a.name.localeCompare(b.name))

const FilterCheckboxList: React.FC<{
  options: FilterOption[]
  selectedIds: string[]
  onToggle: (id: string) => void
  emptyLabel?: string
}> = ({ options, selectedIds, onToggle, emptyLabel = "None available" }) => {
  if (options.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary" sx={{ py: 0.5 }}>
        {emptyLabel}
      </Typography>
    )
  }
  return (
    <>
      {options.map((opt) => {
        const checked = selectedIds.includes(opt.id)
        return (
          <FormControlLabel
            key={opt.id}
            control={<Checkbox checked={checked} onChange={() => onToggle(opt.id)} />}
            label={opt.name}
          />
        )
      })}
    </>
  )
}

const STOCK_ORDER_HEADER_TABS = ["Browse", "Orders"] as const

const headerTabButtonSx = (selected: boolean) =>
  selected
    ? {
        bgcolor: themeConfig.brandColors.offWhite,
        color: themeConfig.brandColors.navy,
        "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
        whiteSpace: "nowrap" as const,
      }
    : {
        color: themeConfig.brandColors.offWhite,
        borderColor: alpha(themeConfig.brandColors.offWhite, 0.5),
        "&:hover": {
          borderColor: themeConfig.brandColors.offWhite,
          bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1),
        },
        whiteSpace: "nowrap" as const,
      }

const STOCK_ORDER_SORT_OPTIONS = [
  { value: "relevance", label: "Relevance" },
  { value: "name", label: "Name" },
  { value: "price", label: "Price" },
]

const ORDERS_SORT_OPTIONS = [
  { value: "createdAt", label: "Created" },
  { value: "deliveryDate", label: "Delivery date" },
  { value: "supplierDisplayName", label: "Supplier" },
  { value: "orderMethod", label: "Order method" },
  { value: "status", label: "Status" },
  { value: "totalIncVat", label: "Total" },
  { value: "lineItemCount", label: "Items" },
]

const ORDER_STATUS_FILTER_OPTIONS = [
  { id: "all", name: "All statuses" },
  { id: "Awaiting Submission", name: "Awaiting Submission" },
  { id: "Awaiting Approval", name: "Awaiting Approval" },
  { id: "Approved", name: "Approved" },
]

function safeNumber(v: unknown, fallback = 0) {
  const n = typeof v === "number" ? v : Number(v)
  return Number.isFinite(n) ? n : fallback
}

const numberNoSpinnersSx = {
  "& input[type=number]": { MozAppearance: "textfield" },
  "& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button": {
    WebkitAppearance: "none",
    margin: 0,
  },
} as const

const BASKET_LINE_GRID_COLUMNS = "minmax(0, 1fr) 132px 76px"
const BASKET_QTY_CONTROL_SIZE = 32

const basketQtyIconButtonSx = {
  width: BASKET_QTY_CONTROL_SIZE,
  height: BASKET_QTY_CONTROL_SIZE,
  flexShrink: 0,
  border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.2)}`,
  borderRadius: 1,
} as const

const basketQtyFieldSx = {
  width: 52,
  flexShrink: 0,
  m: 0,
  ...numberNoSpinnersSx,
  "& .MuiOutlinedInput-root": {
    height: BASKET_QTY_CONTROL_SIZE,
    borderRadius: 1,
  },
  "& .MuiOutlinedInput-input": {
    py: 0,
    px: 0.5,
    textAlign: "center",
  },
} as const

function makeId(prefix = "id") {
  try {
    // @ts-expect-error crypto may not exist in some envs
    if (typeof crypto !== "undefined" && crypto?.randomUUID) {
      // @ts-expect-error randomUUID type
      return `${prefix}_${crypto.randomUUID()}`
    }
  } catch {
    // ignore
  }
  return `${prefix}_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`
}

export default function StockOrder() {
  const theme = useTheme()
  const navigate = useNavigate()
  const { state: companyState } = useCompany()
  const { state: stockState, savePurchase, deletePurchase } = useStock()
  const { state: settingsState } = useSettings()
  const { canView, canEdit } = usePermission()
  const canViewPage = canView("stock", "orders")
  const canMutate = canEdit("stock", "orders")

  const [search, setSearch] = useState("")
  const [selectedSupplierIds, setSelectedSupplierIds] = useState<string[]>([])
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([])
  const [selectedSubcategoryIds, setSelectedSubcategoryIds] = useState<string[]>([])
  const [selectedSalesDivisionIds, setSelectedSalesDivisionIds] = useState<string[]>([])
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([])
  const [selectedMeasureIds, setSelectedMeasureIds] = useState<string[]>([])
  const [priceRange, setPriceRange] = useState<[number, number]>([0, 1000])
  const [inStockOnly, setInStockOnly] = useState(false)
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [sortBy, setSortBy] = useState<"relevance" | "name-asc" | "name-desc" | "price-asc" | "price-desc">("relevance")
  const orderSortHeader = useMemo(() => {
    if (sortBy === "relevance") return { value: "relevance", direction: "asc" as const }
    if (sortBy.startsWith("name")) return { value: "name", direction: sortBy === "name-asc" ? ("asc" as const) : ("desc" as const) }
    return { value: "price", direction: sortBy === "price-asc" ? ("asc" as const) : ("desc" as const) }
  }, [sortBy])
  const handleOrderSortChange = useCallback((value: string, direction: "asc" | "desc") => {
    if (value === "relevance") setSortBy("relevance")
    else if (value === "name") setSortBy(direction === "asc" ? "name-asc" : "name-desc")
    else if (value === "price") setSortBy(direction === "asc" ? "price-asc" : "price-desc")
  }, [])

  const GROUP_BY_OPTIONS = useMemo(
    () => [
      { value: "supplier", label: "Supplier" },
      { value: "category", label: "Category" },
      { value: "subcategory", label: "Subcategory" },
    ],
    [],
  )

  const handleGroupByChange = useCallback((value: string) => {
    if (value === "supplier" || value === "category" || value === "subcategory") setGroupBy(value)
  }, [])
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid")
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filterSectionsExpanded, setFilterSectionsExpanded] = useState<Record<FilterSectionKey, boolean>>({
    suppliers: false,
    categories: false,
    subcategories: false,
    salesDivisions: false,
    courses: false,
    measures: false,
    price: false,
    options: false,
  })
  const toggleFilterSection = useCallback((key: FilterSectionKey) => {
    setFilterSectionsExpanded((prev) => ({ ...prev, [key]: !prev[key] }))
  }, [])
  const toggleFilterId = useCallback((id: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }, [])
  const [groupBy, setGroupBy] = useState<"supplier" | "category" | "subcategory">("supplier")
  const [collapsedGroupKeys, setCollapsedGroupKeys] = useState<Set<string>>(() => new Set())
  const [cartOpen, setCartOpen] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [checkoutError, setCheckoutError] = useState("")
  const [emailDeliveryOpen, setEmailDeliveryOpen] = useState(false)
  const [emailDeliveryPurchaseIds, setEmailDeliveryPurchaseIds] = useState<string[]>([])
  const [placingEmailOrder, setPlacingEmailOrder] = useState(false)
  const [headerTab, setHeaderTab] = useState<0 | 1>(0)
  const [ordersSearch, setOrdersSearch] = useState("")
  const [ordersSortBy, setOrdersSortBy] = useState("createdAt")
  const [ordersSortDirection, setOrdersSortDirection] = useState<"asc" | "desc">("desc")
  const [ordersStatusFilter, setOrdersStatusFilter] = useState("all")
  const [ordersSupplierFilter, setOrdersSupplierFilter] = useState("all")
  const [ordersRefreshToken, setOrdersRefreshToken] = useState(0)

  const cartScope = useMemo(() => {
    const companyId = companyState.companyID
    if (!companyId) return null
    return {
      companyId,
      siteId: companyState.selectedSiteID || "company",
      userId: settingsState.auth?.uid || "anonymous",
    }
  }, [companyState.companyID, companyState.selectedSiteID, settingsState.auth?.uid])

  const { cart, setCart, clearCart } = usePersistentStockOrderCart<CartLine>(cartScope)

  const [favoriteProductIds, setFavoriteProductIds] = useState<Set<string>>(() => new Set())
  const [loadingFavorites, setLoadingFavorites] = useState(true)

  const stockCoreReady = Boolean(
    stockState.products.length ||
    stockState.measures.length ||
    stockState.suppliers.length ||
    stockState.categories.length,
  )
  const initialStockLoading = Boolean(!stockState.initialized && !stockCoreReady)
  const loadingAny = initialStockLoading || loadingFavorites
  const favoritesScope = useMemo(() => {
    const companyId = companyState.companyID
    if (!companyId) return null
    const siteId = companyState.selectedSiteID || "company"
    return { companyId, siteId }
  }, [companyState.companyID, companyState.selectedSiteID])

  const suppliers: SupplierCompanyRow[] = useMemo(() => {
    const rows = (stockState.suppliers || [])
      .map((s: any) => ({
        id: String(s?.id || s?.supplierId || s?.supplierID || s?.ref || "").trim(),
        name: String(s?.name || s?.companyName || s?.supplierName || "Supplier").trim(),
        status: String(s?.status || s?.active || "").trim(),
      }))
      .filter((s) => Boolean(s.id))
      .sort((a, b) => a.name.localeCompare(b.name))
    return rows
  }, [stockState.suppliers])

  const suppliersById = useMemo(() => {
    const m = new Map<string, SupplierCompanyRow>()
    suppliers.forEach((s) => m.set(s.id, s))
    return m
  }, [suppliers])

  const categories: FilterOption[] = useMemo(
    () => mapFilterOptions(stockState.categories, "Category"),
    [stockState.categories],
  )

  const subcategories: FilterOption[] = useMemo(
    () => mapFilterOptions(stockState.subcategories, "Subcategory"),
    [stockState.subcategories],
  )

  const salesDivisions: FilterOption[] = useMemo(
    () => mapFilterOptions(stockState.salesDivisions, "Sales division"),
    [stockState.salesDivisions],
  )

  const courses: FilterOption[] = useMemo(() => mapFilterOptions(stockState.courses, "Course"), [stockState.courses])

  const measures: FilterOption[] = useMemo(
    () => mapFilterOptions(stockState.measures, "Measure"),
    [stockState.measures],
  )

  const subcategoriesById = useMemo(() => {
    const m = new Map<string, string>()
    subcategories.forEach((c) => m.set(c.id, c.name))
    return m
  }, [subcategories])

  const salesDivisionsById = useMemo(() => {
    const m = new Map<string, string>()
    salesDivisions.forEach((c) => m.set(c.id, c.name))
    return m
  }, [salesDivisions])

  const coursesById = useMemo(() => {
    const m = new Map<string, string>()
    courses.forEach((c) => m.set(c.id, c.name))
    return m
  }, [courses])

  const measuresById = useMemo(() => {
    const m = new Map<string, string>()
    ;(stockState.measures || []).forEach((me: any) => {
      const id = String(me?.id || "").trim()
      const name = String(me?.name || me?.abbreviation || "").trim()
      if (id && name) m.set(id, name)
    })
    return m
  }, [stockState.measures])

  const products: SupplierProductRow[] = useMemo(() => {
    const catsById = new Map<string, string>()
    categories.forEach((c) => catsById.set(c.id, c.name))

    const out: SupplierProductRow[] = []

    ;(stockState.products || []).forEach((p: Product) => {
      if (!p) return
      if (p.active === false) return

      const productId = String(p.id || "").trim()
      if (!productId) return

      const name = String(p.name || "Untitled").trim()
      const sku = p.sku ? String(p.sku) : undefined
      const description = p.description ? String(p.description) : undefined
      const categoryId = p.categoryId ? String(p.categoryId) : undefined
      const categoryName = categoryId ? catsById.get(categoryId) : (p.categoryName ? String(p.categoryName) : undefined)
      const subcategoryId = String((p as any)?.subcategoryId || (p as any)?.subCategoryId || (p as any)?.subCategoryID || "").trim() || undefined
      const subcategoryName =
        String((p as any)?.subcategoryName || (p as any)?.subCategoryName || (p as any)?.subCategory || "").trim() ||
        (subcategoryId ? subcategoriesById.get(subcategoryId) : undefined) ||
        undefined
      const salesDivisionId = String(p.salesDivisionId || (p as any)?.salesDivisionID || "").trim() || undefined
      const salesDivisionName =
        String(p.salesDivisionName || (p as any)?.salesDivision || "").trim() ||
        (salesDivisionId ? salesDivisionsById.get(salesDivisionId) : undefined) ||
        undefined
      const courseId = String((p as any)?.course || (p as any)?.courseId || "").trim() || undefined
      const courseName =
        String((p as any)?.courseName || "").trim() || (courseId ? coursesById.get(courseId) : undefined) || undefined

      const defaultMeasureId = p.purchase?.defaultMeasure ? String(p.purchase.defaultMeasure) : undefined

      const trackStock = Boolean((p as any)?.stockTracking?.enabled)
      const stockQtyRaw =
        safeNumber((p as any)?.stockTracking?.currentStock, NaN) ||
        safeNumber((p as any)?.currentStock, NaN)
      const stockQty = Number.isFinite(stockQtyRaw) ? stockQtyRaw : undefined
      const stockLabel = trackStock && typeof stockQty === "number" ? `${stockQty}` : undefined

      const units: any[] = Array.isArray(p.purchase?.units) ? p.purchase!.units : []

      // Map best purchasable unit per supplierId (so "by supplier" stays clean)
      const bestUnitBySupplier = new Map<string, any>()
      units.forEach((u) => {
        const sid = String(u?.supplierId || (p.purchase as any)?.supplierId || (p as any)?.supplierId || "").trim()
        if (!sid) return

        const prev = bestUnitBySupplier.get(sid)
        if (!prev) {
          bestUnitBySupplier.set(sid, u)
          return
        }

        // Prefer the product's default purchase measure if available
        const prevIsDefault = defaultMeasureId && String(prev?.measure || "") === defaultMeasureId
        const nextIsDefault = defaultMeasureId && String(u?.measure || "") === defaultMeasureId
        if (!prevIsDefault && nextIsDefault) {
          bestUnitBySupplier.set(sid, u)
        }
      })

      // If we have no units, fall back to the single purchase config (supplierId/price/measure)
      if (bestUnitBySupplier.size === 0) {
        const sid = String((p.purchase as any)?.supplierId || (p as any)?.supplierId || "").trim()
        if (sid) {
          bestUnitBySupplier.set(sid, {
            supplierId: sid,
            measure: p.purchase?.measure || defaultMeasureId,
            price: p.purchase?.price,
            taxPercent: resolvePurchaseTaxPercent(
              { measure: p.purchase?.measure, price: p.purchase?.price, supplierId: sid },
              p,
            ),
          })
        } else {
          // No supplier assigned — keep it visible under an "Unassigned" group
          bestUnitBySupplier.set("unassigned", {
            supplierId: "unassigned",
            measure: p.purchase?.measure || defaultMeasureId,
            price: p.purchase?.price,
            taxPercent: resolvePurchaseTaxPercent(
              { measure: p.purchase?.measure, price: p.purchase?.price, supplierId: "unassigned" },
              p,
            ),
          })
        }
      }

      for (const [supplierId, u] of bestUnitBySupplier.entries()) {
        const supplierCompanyName =
          suppliersById.get(supplierId)?.name ||
          (supplierId === "unassigned" ? "Unassigned supplier" : "Supplier")

        const unitPrice = safeNumber(u?.price ?? (p.purchase as any)?.price, 0)
        const taxRate = resolvePurchaseTaxPercent(u, p)
        const measureId = u?.measure ? String(u.measure) : defaultMeasureId
        const measureName = measureId ? measuresById.get(measureId) : undefined

        out.push({
          supplierCompanyId: supplierId,
          supplierCompanyName,
          productId,
          sku,
          name,
          description,
          categoryId,
          categoryName,
          subcategoryId,
          subcategoryName,
          salesDivisionId,
          salesDivisionName,
          courseId,
          courseName,
          unitPrice,
          trackStock,
          stockQty,
          stockLabel,
          taxRate,
          minimumOrder: 1,
          incrementBy: 1,
          measureId,
          measureName,
        })
      }
    })

    return out
  }, [
    categories,
    subcategoriesById,
    salesDivisionsById,
    coursesById,
    measuresById,
    stockState.products,
    suppliersById,
  ])

  // Load favorites (SupplierHub-style) for this buyer company/site
  useEffect(() => {
    if (!favoritesScope) {
      setFavoriteProductIds(new Set())
      setLoadingFavorites(false)
      return
    }
    setLoadingFavorites(true)
    let alive = true
    const run = async () => {
      try {
        const { data, error } = await supabase
          .from("stock_favorite_products")
          .select("product_id")
          .eq("company_id", favoritesScope.companyId)
          .eq("site_id", favoritesScope.siteId)
        if (!alive) return
        if (error) throw error
        setFavoriteProductIds(new Set((data || []).map((r: any) => String(r?.product_id || ""))))
      } catch {
        if (!alive) return
        setFavoriteProductIds(new Set())
      } finally {
        if (!alive) return
        setLoadingFavorites(false)
      }
    }
    run()
    return () => {
      alive = false
    }
  }, [favoritesScope])

  const displayedProducts = useMemo(() => {
    const q = search.trim().toLowerCase()
    let r = products.slice()

    if (selectedSupplierIds.length > 0) {
      const setIds = new Set(selectedSupplierIds)
      r = r.filter((p) => setIds.has(p.supplierCompanyId))
    }
    if (selectedCategoryIds.length > 0) {
      const setIds = new Set(selectedCategoryIds)
      r = r.filter((p) => p.categoryId && setIds.has(p.categoryId))
    }
    if (selectedSubcategoryIds.length > 0) {
      const setIds = new Set(selectedSubcategoryIds)
      r = r.filter((p) => p.subcategoryId && setIds.has(p.subcategoryId))
    }
    if (selectedSalesDivisionIds.length > 0) {
      const setIds = new Set(selectedSalesDivisionIds)
      r = r.filter((p) => p.salesDivisionId && setIds.has(p.salesDivisionId))
    }
    if (selectedCourseIds.length > 0) {
      const setIds = new Set(selectedCourseIds)
      r = r.filter((p) => p.courseId && setIds.has(p.courseId))
    }
    if (selectedMeasureIds.length > 0) {
      const setIds = new Set(selectedMeasureIds)
      r = r.filter((p) => p.measureId && setIds.has(p.measureId))
    }
    if (inStockOnly) {
      r = r.filter((p) => !p.trackStock || (typeof p.stockQty === "number" && p.stockQty > 0))
    }
    r = r.filter((p) => p.unitPrice >= priceRange[0] && p.unitPrice <= priceRange[1])
    if (favoritesOnly) {
      r = r.filter((p) => favoriteProductIds.has(p.productId))
    }

    if (q) {
      r = r.filter((p) => {
        const hay = [
          p.name,
          p.sku || "",
          p.description || "",
          p.supplierCompanyName,
          p.salesDivisionName || "",
          p.categoryName || "",
          p.subcategoryName || "",
        ]
          .join(" ")
          .toLowerCase()
        return hay.includes(q)
      })
    }

    switch (sortBy) {
      case "name-asc":
        r.sort((a, b) => a.name.localeCompare(b.name))
        break
      case "name-desc":
        r.sort((a, b) => b.name.localeCompare(a.name))
        break
      case "price-asc":
        r.sort((a, b) => a.unitPrice - b.unitPrice)
        break
      case "price-desc":
        r.sort((a, b) => b.unitPrice - a.unitPrice)
        break
    }

    return r
  }, [
    products,
    search,
    selectedSupplierIds,
    selectedCategoryIds,
    selectedSubcategoryIds,
    selectedSalesDivisionIds,
    selectedCourseIds,
    selectedMeasureIds,
    inStockOnly,
    favoritesOnly,
    priceRange,
    sortBy,
    favoriteProductIds,
  ])

  // Progressive rendering (improves scroll fluidity for large catalogs)
  const ITEMS_PER_BATCH = 80
  const [visibleItemLimit, setVisibleItemLimit] = useState(ITEMS_PER_BATCH)
  const loadMoreRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    // Reset pagination when filters/search/sort change
    setVisibleItemLimit(ITEMS_PER_BATCH)
  }, [
    search,
    selectedSupplierIds,
    selectedCategoryIds,
    selectedSubcategoryIds,
    selectedSalesDivisionIds,
    selectedCourseIds,
    selectedMeasureIds,
    inStockOnly,
    favoritesOnly,
    priceRange,
    sortBy,
  ])

  const loadMore = useCallback(() => {
    setVisibleItemLimit((prev) => Math.min(displayedProducts.length, prev + ITEMS_PER_BATCH))
  }, [displayedProducts.length])

  useEffect(() => {
    if (!loadMoreRef.current) return
    if (visibleItemLimit >= displayedProducts.length) return

    const el = loadMoreRef.current
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMore()
        }
      },
      { threshold: 0.1, rootMargin: "600px" }, // prefetch before reaching the end
    )
    obs.observe(el)
    return () => obs.disconnect()
  }, [loadMore, visibleItemLimit, displayedProducts.length])

  useEffect(() => {
    setCollapsedGroupKeys(new Set())
  }, [groupBy])

  const allGroups = useMemo(() => {
    const map = new Map<string, { key: string; label: string; items: SupplierProductRow[] }>()

    const getGroupKeyAndLabel = (p: SupplierProductRow) => {
      if (groupBy === "supplier") {
        const key = p.supplierCompanyId || "unassigned"
        const label =
          suppliersById.get(key)?.name ||
          (key === "unassigned" ? "Unassigned supplier" : (p.supplierCompanyName || "Supplier"))
        return { key, label }
      }
      if (groupBy === "subcategory") {
        const label = (p.subcategoryName || "Uncategorized").trim()
        return { key: `subcategory:${label}`, label }
      }
      // category
      const label = (p.categoryName || "Uncategorized").trim()
      return { key: `category:${label}`, label }
    }

    displayedProducts.forEach((p) => {
      const { key, label } = getGroupKeyAndLabel(p)
      const existing = map.get(key)
      if (existing) existing.items.push(p)
      else map.set(key, { key, label, items: [p] })
    })

    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label))
  }, [displayedProducts, groupBy, suppliersById])

  const visibleGroups = useMemo(() => {
    // Important: allocate visible items in group-order so new content only appends at the bottom.
    let remaining = visibleItemLimit
    const out: Array<{ key: string; label: string; items: SupplierProductRow[]; totalCount: number }> = []

    for (const g of allGroups) {
      if (remaining <= 0) break
      const take = Math.min(g.items.length, remaining)
      out.push({
        key: g.key,
        label: g.label,
        items: g.items.slice(0, take),
        totalCount: g.items.length,
      })
      remaining -= take
    }
    return out
  }, [allGroups, visibleItemLimit])

  const cartLines = useMemo(() => Object.values(cart), [cart])
  const productsByCartKey = useMemo(() => {
    const m = new Map<string, SupplierProductRow>()
    for (const p of products) {
      m.set(`${p.supplierCompanyId}:${p.productId}`, p)
    }
    return m
  }, [products])

  /** Merge live catalog tax/price into persisted cart lines. */
  const enrichedCartLines = useMemo(
    () =>
      cartLines.map((l) => {
        const catalog = productsByCartKey.get(`${l.supplierCompanyId}:${l.productId}`)
        if (!catalog) {
          return { ...l, taxRate: normalizeTaxPercent(l.taxRate) }
        }
        return {
          ...l,
          taxRate: catalog.taxRate,
          unitPrice: catalog.unitPrice,
          measureId: catalog.measureId,
          measureName: catalog.measureName,
        }
      }),
    [cartLines, productsByCartKey],
  )

  const cartItemCount = useMemo(
    () => enrichedCartLines.reduce((s, l) => s + l.quantity, 0),
    [enrichedCartLines],
  )
  const cartTotals = useMemo(() => {
    let subtotal = 0
    let tax = 0
    let gross = 0
    for (const l of enrichedCartLines) {
      subtotal += calcLineSubtotalExTax(l)
      tax += calcLineTaxAmount(l)
      gross += calcLineGrossTotal(l)
    }
    subtotal = Math.round(subtotal * 100) / 100
    tax = Math.round(tax * 100) / 100
    gross = Math.round(gross * 100) / 100
    return { subtotal, tax, total: gross }
  }, [enrichedCartLines])

  const addToCart = (p: SupplierProductRow) => {
    const key = `${p.supplierCompanyId}:${p.productId}`
    setCart((prev) => {
      const existing = prev[key]
      const inc = safeNumber(p.incrementBy, 1)
      const base = existing?.quantity ?? 0
      const nextQty = base === 0 ? safeNumber(p.minimumOrder, 1) : base + inc
      return { ...prev, [key]: { ...p, quantity: nextQty } }
    })
    setCartOpen(true)
  }

  const toggleFavorite = async (productId: string) => {
    if (!canMutate) return
    const companyId = companyState.companyID
    if (!companyId) return
    const siteId = companyState.selectedSiteID || "company"
    if (favoriteProductIds.has(productId)) {
      await removeFavoriteProduct(companyId, siteId, productId)
      setFavoriteProductIds((prev) => {
        const next = new Set(prev)
        next.delete(productId)
        return next
      })
    } else {
      await addFavoriteProduct(companyId, siteId, productId)
      setFavoriteProductIds((prev) => new Set(prev).add(productId))
    }
  }

  const clearFilters = () => {
    setSelectedSupplierIds([])
    setSelectedCategoryIds([])
    setSelectedSubcategoryIds([])
    setSelectedSalesDivisionIds([])
    setSelectedCourseIds([])
    setSelectedMeasureIds([])
    setPriceRange([0, 1000])
    setInStockOnly(false)
    setFavoritesOnly(false)
    setSortBy("relevance")
  }

  const setQty = (key: string, quantity: number) => {
    const q = Math.max(0, Math.floor(quantity || 0))
    setCart((prev) => {
      if (!prev[key]) return prev
      if (q <= 0) {
        const next = { ...prev }
        delete next[key]
        return next
      }
      return { ...prev, [key]: { ...prev[key], quantity: q } }
    })
  }

  const createOrdersFromCart = async (opts?: { viaSupplierHub?: boolean }): Promise<string[]> => {
    const viaSupplierHub = opts?.viaSupplierHub === true
    if (!canMutate) return []
    if (!companyState.companyID) return []
    if (enrichedCartLines.length === 0) return []

    const now = new Date()

    // 2) Also create SupplierHub order record so supplier-side Supply → Orders can see it
    const orderedBy = settingsState.auth?.uid || "unknown"
    const orderedByName =
      (settingsState.settings?.personal?.firstName && settingsState.settings?.personal?.lastName)
        ? `${settingsState.settings.personal.firstName} ${settingsState.settings.personal.lastName}`
        : (settingsState.user?.displayName || settingsState.auth?.displayName || settingsState.auth?.email || "User")

    const buyerCompanyName =
      (companyState.company?.companyName as any) ||
      (companyState.companyName as any) ||
      "Buyer"

    const siteId = companyState.selectedSiteID || "company"
    const siteName = companyState.selectedSiteName || "Main Site"
    const selectedSite = companyState.sites?.find((s: any) => s.siteID === companyState.selectedSiteID)
    const addressSrc = selectedSite?.address || {}

    const buyer: OrderBuyer = {
      companyId: companyState.companyID,
      siteId,
      companyName: buyerCompanyName,
      siteName,
      orderedBy,
      orderedByName,
      contactEmail: String(settingsState.auth?.email || companyState.company?.companyEmail || companyState.companyEmail || ""),
      contactPhone: String(companyState.company?.companyPhone || companyState.companyPhone || ""),
      deliveryAddress: {
        line1: String(addressSrc.street || ""),
        line2: "",
        city: String(addressSrc.city || ""),
        county: String(addressSrc.state || ""),
        postcode: String(addressSrc.zipCode || ""),
        country: String(addressSrc.country || "United Kingdom"),
      },
    }

    // Group cart by supplier and place 1 order per supplier
    const grouped = new Map<string, CartLine[]>()
    enrichedCartLines.forEach((l) => {
      const arr = grouped.get(l.supplierCompanyId) || []
      arr.push(l)
      grouped.set(l.supplierCompanyId, arr)
    })

    if (grouped.has("unassigned")) {
      setCheckoutError("Assign a supplier to all products before checkout.")
      return []
    }

    const supplierConnections = new Map<string, Awaited<ReturnType<typeof getSupplierConnection>>>()
    const unresolvedSuppliers: string[] = []

    if (viaSupplierHub) {
      for (const supId of grouped.keys()) {
        const connection = await getSupplierConnection({
          customerCompanyId: companyState.companyID,
          supplierCompanyId: supId,
        }).catch(() => null)
        supplierConnections.set(supId, connection)

        if (!connection?.supplierSupplyPath) {
          unresolvedSuppliers.push(suppliersById.get(supId)?.name || supId)
        }
      }

      if (unresolvedSuppliers.length > 0) {
        setCheckoutError(`Connect these suppliers to Supplier Hub before checkout: ${unresolvedSuppliers.join(", ")}.`)
        return []
      }
    }

    const createdPurchases: string[] = []
    const createdSupplyOrders: Array<{ supplyPath: string; orderId: string }> = []

    try {
    for (const [supId, lines] of grouped.entries()) {
      const supName = suppliersById.get(supId)?.name || lines[0]?.supplierCompanyName || "Supplier"

      // 1) Create buyer-side stock purchase record per supplier
      const purchaseId = `order_${supId}_${Date.now()}`
      const purchaseItems: PurchaseItem[] = lines.map((l) => ({
        productId: l.productId,
        productName: l.name,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        totalPrice: l.quantity * l.unitPrice,
        supplierId: l.supplierCompanyId,
      }))
      const purchaseTotal = purchaseItems.reduce((s, it) => s + (it.totalPrice || 0), 0)
      const purchase: Purchase = {
        id: purchaseId,
        supplierId: supId,
        supplierName: supName,
        status: "Awaiting Submission",
        deliveryDate: format(now, "yyyy-MM-dd"),
        totalAmount: purchaseTotal,
        items: purchaseItems,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        dateUK: format(now, "dd/MM/yyyy"),
        timeUK: format(now, "HH:mm"),
        notes: `Created from Stock → Order`,
        orderMethod: (viaSupplierHub ? "supplier_hub" : "email") as StockOrderMethod,
      }
      // 2) Create SupplierHub order record
      const supplier: OrderSupplier = {
        supplierId: supId,
        supplierName: supName,
        supplierEmail: "",
      }

      const orderItems: Record<string, OrderItem> = {}
      let subtotal = 0
      let taxTotal = 0
      for (const l of lines) {
        const itemId = makeId("item")
        const lineGross = calcLineGrossTotal(l)
        const taxAmount = calcLineTaxAmount(l)
        const lineSubtotalExTax = calcLineSubtotalExTax(l)
        subtotal += lineSubtotalExTax
        taxTotal += taxAmount
        orderItems[itemId] = {
          id: itemId,
          productId: l.productId,
          sku: l.sku || "",
          name: l.name,
          unitPrice: l.unitPrice,
          quantity: l.quantity,
          lineTotal: Math.round(lineGross * 100) / 100,
          taxAmount,
          status: "pending",
        }
      }

      const totals: OrderTotals = {
        subtotal: Math.round(subtotal * 100) / 100,
        taxTotal: Math.round(taxTotal * 100) / 100,
        deliveryFee: 0,
        grandTotal: Math.round((subtotal + taxTotal) * 100) / 100,
      }

      const dates: OrderDates = {
        createdAt: Date.now(),
        requestedDeliveryDate: Date.now() + 24 * 60 * 60 * 1000,
      }

      const payment: OrderPayment = {
        method: "invoice",
        status: "pending",
      }

      const notes: OrderNotes = {
        buyerNotes: "Created from 1Stop Stock → Order",
      }

      const flags: OrderFlags = {
        hasDispute: false,
        archived: false,
      }

      if (viaSupplierHub) {
        const connection = supplierConnections.get(supId)
        const supplyOrder: Omit<SupplyOrder, "id"> = {
          orderNumber: purchaseId,
          clientId: companyState.companyID,
          clientName: companyState.companyName || companyState.selectedSiteName || buyerCompanyName,
          status: "confirmed",
          orderDate: dates.createdAt,
          requestedDeliveryDate: dates.requestedDeliveryDate,
          currency: "GBP",
          lines: lines.map((l) => ({
            id: makeId("line"),
            sku: l.sku || "",
            name: l.name,
            measureId: l.measureId,
            measureName: l.measureName,
            qty: l.quantity,
            unitPrice: l.unitPrice,
            notes: l.categoryName || undefined,
          })),
          subtotal: totals.subtotal,
          tax: totals.taxTotal,
          total: totals.grandTotal,
          reference: `1Stop stock purchase ${purchaseId}`,
          notes: notes.buyerNotes,
          createdAt: dates.createdAt,
          updatedAt: dates.createdAt,
        }
        const supplyPath = connection!.supplierSupplyPath!
        const supplyOrderId = await createSupplyOrder(supplyPath, supplyOrder)
        createdSupplyOrders.push({ supplyPath, orderId: supplyOrderId })
      }

      await savePurchase(purchase)
      createdPurchases.push(purchaseId)

      // OrderDB functionality removed - supplierhub module not available
      // const orderId = await OrderDB.createOrder({
      //   buyer,
      //   supplier,
      //   items: orderItems,
      //   totals,
      //   status: "CREATED",
      //   dates,
      //   payment,
      //   notes,
      //   flags,
      // } as any)
      // await OrderDB.updateOrderStatus(orderId, "PENDING_SUPPLIER", {}, orderedBy)
    }
    } catch (error) {
      await Promise.allSettled(createdPurchases.map((purchaseId) => deletePurchase(purchaseId)))
      await Promise.allSettled(createdSupplyOrders.map((record) => deleteSupplyOrder(record.supplyPath, record.orderId)))
      setCheckoutError("Checkout failed before all supplier orders were completed. Any partial records were rolled back.")
      return []
    }

    return createdPurchases
  }

  const placeEmailOrder = async () => {
    setPlacingEmailOrder(true)
    setCheckoutError("")
    try {
      const createdPurchases = await createOrdersFromCart({ viaSupplierHub: false })
      if (!createdPurchases.length) return
      setEmailDeliveryPurchaseIds(createdPurchases)
      setCheckoutOpen(false)
      setCartOpen(false)
      clearCart()
      setEmailDeliveryOpen(true)
      setHeaderTab(1)
      setOrdersRefreshToken((t) => t + 1)
    } finally {
      setPlacingEmailOrder(false)
    }
  }

  const placeDirectOrder = async () => {
    const createdPurchases = await createOrdersFromCart({ viaSupplierHub: true })
    if (!createdPurchases.length) return
    setCheckoutError("")
    setCheckoutOpen(false)
    setCartOpen(false)
    clearCart()
    navigate("/Stock/PurchaseOrders")
  }

  const ordersFilterOptions = useMemo(
    () => [
      {
        label: "Status",
        options: ORDER_STATUS_FILTER_OPTIONS,
        selectedValues: ordersStatusFilter ? [ordersStatusFilter] : ["all"],
        onSelectionChange: (values: string[]) => setOrdersStatusFilter(values[0] || "all"),
      },
      {
        label: "Supplier",
        options: [
          { id: "all", name: "All suppliers" },
          ...suppliers.map((s) => ({ id: s.name, name: s.name })),
        ],
        selectedValues: ordersSupplierFilter ? [ordersSupplierFilter] : ["all"],
        onSelectionChange: (values: string[]) => setOrdersSupplierFilter(values[0] || "all"),
      },
    ],
    [ordersStatusFilter, ordersSupplierFilter, suppliers],
  )

  const handleOrdersSortChange = useCallback((value: string, direction: "asc" | "desc") => {
    setOrdersSortBy(value)
    setOrdersSortDirection(direction)
  }, [])

  // Basic guards
  if (!companyState.companyID) {
    return (
      <Box sx={{ p: 3 }}>
        <Typography variant="h6">Order</Typography>
        <Typography variant="body2" color="text.secondary">
          Please select a company and site to start ordering.
        </Typography>
      </Box>
    )
  }

  return (
    <Box sx={{ p: 3 }}>
      {!canViewPage && (
        <Alert severity="error" sx={{ mb: 2 }}>
          You don't have permission to view Stock Orders.
        </Alert>
      )}
      {!canMutate && canViewPage && (
        <Alert severity="info" sx={{ mb: 2 }}>
          You have view-only access to Stock Orders.
        </Alert>
      )}
      <DataHeader
        showDateControls={false}
        searchTerm={headerTab === 0 ? search : ordersSearch}
        onSearchChange={headerTab === 0 ? setSearch : setOrdersSearch}
        searchPlaceholder={headerTab === 0 ? "Search products..." : "Search orders..."}
        sortOptions={headerTab === 0 ? STOCK_ORDER_SORT_OPTIONS : ORDERS_SORT_OPTIONS}
        sortValue={headerTab === 0 ? orderSortHeader.value : ordersSortBy}
        sortDirection={headerTab === 0 ? orderSortHeader.direction : ordersSortDirection}
        onSortChange={headerTab === 0 ? handleOrderSortChange : handleOrdersSortChange}
        showSortDirectionToggle={headerTab === 0 ? orderSortHeader.value !== "relevance" : true}
        groupByOptions={headerTab === 0 ? GROUP_BY_OPTIONS : []}
        groupByValue={headerTab === 0 ? groupBy : undefined}
        onGroupByChange={headerTab === 0 ? handleGroupByChange : undefined}
        filters={headerTab === 0 ? [] : ordersFilterOptions}
        showFiltersButton={headerTab === 0}
        filtersButtonVariant="icon"
        filtersExpanded={headerTab === 0 ? filtersOpen : false}
        onFiltersToggle={headerTab === 0 ? () => setFiltersOpen((o) => !o) : undefined}
        onRefresh={headerTab === 1 ? () => setOrdersRefreshToken((t) => t + 1) : undefined}
        additionalControls={
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
            {STOCK_ORDER_HEADER_TABS.map((label, index) => (
              <Button
                key={label}
                variant={headerTab === index ? "contained" : "outlined"}
                size="small"
                onClick={() => setHeaderTab(index as 0 | 1)}
                sx={headerTabButtonSx(headerTab === index)}
              >
                {label}
              </Button>
            ))}
          </Box>
        }
        actionsSlot={
          headerTab === 0 ? (
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <ToggleButtonGroup
                size="small"
                value={viewMode}
                exclusive
                onChange={(_, v) => v && setViewMode(v)}
                disabled={loadingAny}
                sx={{
                  "& .MuiToggleButton-root": {
                    color: themeConfig.brandColors.offWhite,
                    borderColor: alpha(themeConfig.brandColors.offWhite, 0.35),
                    padding: "6px 10px",
                  },
                  "& .MuiToggleButton-root.Mui-selected": {
                    color: themeConfig.brandColors.offWhite,
                    backgroundColor: alpha(themeConfig.brandColors.offWhite, 0.12),
                  },
                  "& .MuiToggleButton-root.Mui-selected:hover": {
                    backgroundColor: alpha(themeConfig.brandColors.offWhite, 0.18),
                  },
                }}
              >
                <ToggleButton value="grid" aria-label="Grid view">
                  <GridIcon fontSize="small" />
                </ToggleButton>
                <ToggleButton value="list" aria-label="List view">
                  <ListIcon fontSize="small" />
                </ToggleButton>
              </ToggleButtonGroup>
              <IconButton
                onClick={() => setCartOpen(true)}
                aria-label="Open basket"
                disabled={loadingAny}
                size="small"
                sx={{
                  color: themeConfig.brandColors.offWhite,
                  bgcolor: alpha(themeConfig.brandColors.offWhite, 0.08),
                  "&:hover": { bgcolor: alpha(themeConfig.brandColors.offWhite, 0.14) },
                }}
              >
                <Badge badgeContent={cartItemCount} color="primary">
                  <ShoppingCartIcon fontSize="small" />
                </Badge>
              </IconButton>
            </Box>
          ) : null
        }
      />

      {headerTab === 1 ? (
        <StockOrderOrdersPanel
          searchQuery={ordersSearch}
          sortBy={ordersSortBy}
          sortDirection={ordersSortDirection}
          statusFilter={ordersStatusFilter}
          supplierFilter={ordersSupplierFilter}
          refreshToken={ordersRefreshToken}
          onEmailOrder={(ids) => {
            setEmailDeliveryPurchaseIds(ids)
            setEmailDeliveryOpen(true)
          }}
        />
      ) : initialStockLoading ? (
        <Paper sx={{ p: 3, borderRadius: 2 }}>
          <BrandedAppLoader variant="inline" />
        </Paper>
      ) : suppliers.length === 0 ? (
        <Paper sx={{ p: 4, textAlign: "center" }}>
          <StoreIcon sx={{ fontSize: 48, color: "text.disabled", mb: 1 }} />
          <Typography variant="h6" sx={{ mb: 0.5 }}>
            No suppliers available
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Add suppliers in Stock → Suppliers, then assign them to products under the product purchase settings.
          </Typography>
        </Paper>
      ) : displayedProducts.length === 0 ? (
        <Paper sx={{ p: 4, textAlign: "center" }}>
          <Typography variant="h6" sx={{ mb: 0.5 }}>
            No products found
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Try adjusting search or filters.
          </Typography>
          <Button sx={{ mt: 2 }} variant="outlined" onClick={clearFilters}>
            Clear filters
          </Button>
        </Paper>
      ) : (
        <Stack spacing={3}>
          {visibleGroups.map((group) => {
            const isCollapsed = collapsedGroupKeys.has(group.key)
            return (
              <Box key={group.key}>
                <Paper
                  elevation={0}
                  sx={{
                    p: 1.5,
                    mb: 1,
                    borderRadius: 2,
                    border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.12)}`,
                    bgcolor: alpha(themeConfig.brandColors.navy, 0.04),
                  }}
                >
                  <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0 }}>
                      <IconButton
                        size="small"
                        aria-label={isCollapsed ? "Expand group" : "Collapse group"}
                        onClick={() =>
                          setCollapsedGroupKeys((prev) => {
                            const next = new Set(prev)
                            if (next.has(group.key)) next.delete(group.key)
                            else next.add(group.key)
                            return next
                          })
                        }
                        sx={{ color: themeConfig.brandColors.navy }}
                      >
                        {isCollapsed ? <ExpandMoreIcon fontSize="small" /> : <ExpandLessIcon fontSize="small" />}
                      </IconButton>
                      <Typography variant="h3" sx={{ fontWeight: 700 }} noWrap>
                        {group.label}
                      </Typography>
                    </Box>
                    <Chip
                      size="small"
                      variant="outlined"
                      sx={{
                        borderColor: alpha(themeConfig.brandColors.navy, 0.25),
                        bgcolor: themeConfig.brandColors.offWhite,
                      }}
                      label={
                        group.items.length === group.totalCount
                          ? `${group.totalCount} item${group.totalCount === 1 ? "" : "s"}`
                          : `Showing ${group.items.length} / ${group.totalCount}`
                      }
                    />
                  </Box>
                </Paper>
                {isCollapsed ? null : viewMode === "list" ? (
                  <Box
                    sx={{
                      border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.10)}`,
                      borderRadius: 2,
                      bgcolor: themeConfig.brandColors.offWhite,
                      overflowX: "auto",
                    }}
                  >
                    <Box
                      sx={{
                        display: "grid",
                        gridTemplateColumns: ORDER_LIST_GRID_COLUMNS,
                        gap: 2,
                        alignItems: "center",
                        px: 2,
                        py: 1,
                        minWidth: 1040,
                        bgcolor: alpha(themeConfig.brandColors.navy, 0.04),
                        borderBottom: `1px solid ${alpha(themeConfig.brandColors.navy, 0.10)}`,
                      }}
                    >
                      <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary" }}>
                        Product
                      </Typography>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary" }}>
                        SKU
                      </Typography>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary" }}>
                        Price / measure
                      </Typography>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary" }}>
                        Sales division
                      </Typography>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary" }}>
                        Category
                      </Typography>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary" }}>
                        Subcategory
                      </Typography>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary" }}>
                        Stock
                      </Typography>
                      <Box />
                      <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary", textAlign: "right" }}>
                        Action
                      </Typography>
                    </Box>
                    {group.items.map((p, rowIdx) => {
                      const measureLabel = getMeasureLabel(p, measuresById)
                      const addDisabled =
                        p.supplierCompanyId === "unassigned" ||
                        (p.trackStock && typeof p.stockQty === "number" && p.stockQty <= 0)
                      return (
                        <Box
                          key={`${p.supplierCompanyId}:${p.productId}`}
                          sx={{
                            display: "grid",
                            gridTemplateColumns: ORDER_LIST_GRID_COLUMNS,
                            gap: 2,
                            alignItems: "center",
                            px: 2,
                            py: 1.25,
                            minWidth: 1040,
                            borderTop:
                              rowIdx > 0 ? `1px solid ${alpha(themeConfig.brandColors.navy, 0.08)}` : undefined,
                          }}
                        >
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap title={p.name}>
                              {p.name}
                            </Typography>
                            {p.description ? (
                              <Typography variant="caption" color="text.secondary" noWrap title={p.description}>
                                {p.description}
                              </Typography>
                            ) : null}
                          </Box>
                          <Typography variant="body2" color="text.secondary" noWrap title={p.sku || ""}>
                            {p.sku || "—"}
                          </Typography>
                          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap title={formatPricePerMeasure(p.unitPrice, measureLabel)}>
                            {formatPricePerMeasure(p.unitPrice, measureLabel)}
                          </Typography>
                          <Typography variant="body2" color="text.secondary" noWrap title={p.salesDivisionName || ""}>
                            {p.salesDivisionName || "—"}
                          </Typography>
                          <Typography variant="body2" color="text.secondary" noWrap title={p.categoryName || ""}>
                            {p.categoryName || "—"}
                          </Typography>
                          <Typography variant="body2" color="text.secondary" noWrap title={p.subcategoryName || ""}>
                            {p.subcategoryName || "—"}
                          </Typography>
                          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                            {p.stockLabel ? (
                              <Chip size="small" label={p.stockLabel} variant="outlined" />
                            ) : (
                              <Typography variant="body2" color="text.secondary">
                                —
                              </Typography>
                            )}
                            {p.supplierCompanyId === "unassigned" ? (
                              <Chip size="small" label="Unassigned" color="warning" variant="outlined" />
                            ) : null}
                            {p.trackStock && typeof p.stockQty === "number" && p.stockQty <= 0 ? (
                              <Chip size="small" label="Out of stock" color="error" variant="outlined" />
                            ) : null}
                          </Stack>
                          <IconButton size="small" onClick={() => toggleFavorite(p.productId)}>
                            {favoriteProductIds.has(p.productId) ? (
                              <FavoriteIcon color="error" fontSize="small" />
                            ) : (
                              <FavoriteBorderIcon fontSize="small" />
                            )}
                          </IconButton>
                          <Button
                            size="small"
                            variant="contained"
                            startIcon={<ShoppingCartIcon />}
                            onClick={() => addToCart(p)}
                            disabled={addDisabled}
                            sx={{ justifySelf: "end" }}
                          >
                            {p.supplierCompanyId === "unassigned" ? "Assign" : "Add"}
                          </Button>
                        </Box>
                      )
                    })}
                  </Box>
                ) : (
                  <Grid container spacing={2}>
                    {group.items.map((p) => {
                      const measureLabel = getMeasureLabel(p, measuresById)
                      return (
                  <Grid
                    item
                    xs={6}
                    sm={4}
                    md={3}
                    lg={3}
                    xl={3}
                    key={`${p.supplierCompanyId}:${p.productId}`}
                  >
                      <Card
                        sx={{
                          height: "100%",
                          display: "flex",
                          flexDirection: "column",
                          // Helps browsers skip rendering offscreen cards (improves scroll smoothness)
                          contentVisibility: "auto",
                          containIntrinsicSize: "220px",
                          border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.10)}`,
                          boxShadow: "none",
                          bgcolor: themeConfig.brandColors.offWhite,
                          transition: theme.transitions.create(["transform", "box-shadow", "border-color"], {
                            duration: theme.transitions.duration.shortest,
                          }),
                          "&:hover": {
                            transform: "translateY(-1px)",
                            borderColor: alpha(themeConfig.brandColors.navy, 0.2),
                            boxShadow: themeConfig.shadows[2],
                          },
                        }}
                      >
                        <CardContent sx={{ flexGrow: 1 }}>
                          <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1 }}>
                            <Box sx={{ minWidth: 0 }}>
                              <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
                                {p.name}
                              </Typography>
                              {p.sku ? (
                                <Typography variant="caption" color="text.secondary" sx={{ display: "block" }} noWrap title={p.sku}>
                                  SKU: {p.sku}
                                </Typography>
                              ) : null}
                            </Box>
                            <IconButton size="small" onClick={() => toggleFavorite(p.productId)}>
                              {favoriteProductIds.has(p.productId) ? <FavoriteIcon color="error" /> : <FavoriteBorderIcon />}
                            </IconButton>
                          </Box>
                          <StockOrderProductTaxonomy product={p} compact />
                          {p.description ? (
                            <Typography
                              variant="body2"
                              color="text.secondary"
                              sx={{
                                mb: 1,
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                              }}
                            >
                              {p.description}
                            </Typography>
                          ) : null}
                          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                            <Chip
                              size="small"
                              label={formatPricePerMeasure(p.unitPrice, measureLabel)}
                              color="primary"
                              variant="outlined"
                              sx={{ borderColor: alpha(themeConfig.brandColors.navy, 0.25), maxWidth: "100%" }}
                            />
                            {p.stockLabel ? <Chip size="small" label={`Stock: ${p.stockLabel}`} variant="outlined" /> : null}
                            {p.supplierCompanyId === "unassigned" ? (
                              <Chip size="small" label="Assign supplier to order" color="warning" variant="outlined" />
                            ) : null}
                            {p.trackStock && typeof p.stockQty === "number" && p.stockQty <= 0 ? (
                              <Chip size="small" label="Out of stock" color="error" variant="outlined" />
                            ) : null}
                          </Stack>
                        </CardContent>
                        <CardActions>
                          <Button
                            fullWidth
                            variant="contained"
                            startIcon={<ShoppingCartIcon />}
                            onClick={() => addToCart(p)}
                            disabled={
                              p.supplierCompanyId === "unassigned" ||
                              (p.trackStock && typeof p.stockQty === "number" && p.stockQty <= 0)
                            }
                          >
                            {p.supplierCompanyId === "unassigned" ? "Assign supplier" : "Add"}
                          </Button>
                        </CardActions>
                      </Card>
                  </Grid>
                      )
                    })}
                  </Grid>
                )}
              </Box>
            )
          })}
        </Stack>
      )}

      {/* Load-more sentinel (improves scroll performance on large lists) */}
      {headerTab === 0 && displayedProducts.length > visibleItemLimit ? (
        <Box ref={loadMoreRef} sx={{ py: 3, textAlign: "center" }}>
          <Typography variant="body2" color="text.secondary">
            Loading more items…
          </Typography>
        </Box>
      ) : null}

      {/* Filters Drawer */}
      <Drawer
        anchor="left"
        open={filtersOpen && headerTab === 0}
        onClose={() => setFiltersOpen(false)}
        PaperProps={{
          sx: {
            ...drawerBelowAppBarPaperSx,
            width: 340,
            bgcolor: themeConfig.brandColors.offWhite,
            color: themeConfig.brandColors.navy,
            display: "flex",
            flexDirection: "column",
          },
        }}
      >
        <Box sx={{ p: 2, flex: 1, minHeight: 0, overflow: "auto" }}>
          <Box
            sx={{
              bgcolor: themeConfig.brandColors.navy,
              color: themeConfig.brandColors.offWhite,
              borderRadius: 2,
              px: 2,
              py: 1.25,
              mb: 2,
            }}
          >
            <Typography variant="h5" sx={{ textAlign: "center", fontWeight: 800, color: "inherit" }}>
              Filters
            </Typography>
          </Box>

          <CollapsibleFilterSection
            title="Suppliers"
            expanded={filterSectionsExpanded.suppliers}
            onToggle={() => toggleFilterSection("suppliers")}
          >
            <FilterCheckboxList
              options={suppliers.map((s) => ({ id: s.id, name: s.name }))}
              selectedIds={selectedSupplierIds}
              onToggle={(id) => toggleFilterId(id, setSelectedSupplierIds)}
              emptyLabel="No suppliers available"
            />
          </CollapsibleFilterSection>

          <CollapsibleFilterSection
            title="Categories"
            expanded={filterSectionsExpanded.categories}
            onToggle={() => toggleFilterSection("categories")}
          >
            <FilterCheckboxList
              options={categories}
              selectedIds={selectedCategoryIds}
              onToggle={(id) => toggleFilterId(id, setSelectedCategoryIds)}
            />
          </CollapsibleFilterSection>

          <CollapsibleFilterSection
            title="Subcategories"
            expanded={filterSectionsExpanded.subcategories}
            onToggle={() => toggleFilterSection("subcategories")}
          >
            <FilterCheckboxList
              options={subcategories}
              selectedIds={selectedSubcategoryIds}
              onToggle={(id) => toggleFilterId(id, setSelectedSubcategoryIds)}
            />
          </CollapsibleFilterSection>

          <CollapsibleFilterSection
            title="Sales divisions"
            expanded={filterSectionsExpanded.salesDivisions}
            onToggle={() => toggleFilterSection("salesDivisions")}
          >
            <FilterCheckboxList
              options={salesDivisions}
              selectedIds={selectedSalesDivisionIds}
              onToggle={(id) => toggleFilterId(id, setSelectedSalesDivisionIds)}
            />
          </CollapsibleFilterSection>

          <CollapsibleFilterSection
            title="Courses"
            expanded={filterSectionsExpanded.courses}
            onToggle={() => toggleFilterSection("courses")}
          >
            <FilterCheckboxList
              options={courses}
              selectedIds={selectedCourseIds}
              onToggle={(id) => toggleFilterId(id, setSelectedCourseIds)}
            />
          </CollapsibleFilterSection>

          <CollapsibleFilterSection
            title="Measures"
            expanded={filterSectionsExpanded.measures}
            onToggle={() => toggleFilterSection("measures")}
          >
            <FilterCheckboxList
              options={measures}
              selectedIds={selectedMeasureIds}
              onToggle={(id) => toggleFilterId(id, setSelectedMeasureIds)}
            />
          </CollapsibleFilterSection>

          <CollapsibleFilterSection
            title="Price"
            expanded={filterSectionsExpanded.price}
            onToggle={() => toggleFilterSection("price")}
            maxHeight={120}
          >
            <Box sx={{ px: 1 }}>
              <Slider
                value={priceRange}
                onChange={(_, v) => setPriceRange(v as [number, number])}
                valueLabelDisplay="auto"
                min={0}
                max={1000}
                disabled={loadingAny}
                sx={{ color: themeConfig.brandColors.navy }}
              />
              <Typography variant="caption" color="text.secondary">
                £{priceRange[0]} – £{priceRange[1]}
              </Typography>
            </Box>
          </CollapsibleFilterSection>

          <CollapsibleFilterSection
            title="Options"
            expanded={filterSectionsExpanded.options}
            onToggle={() => toggleFilterSection("options")}
            maxHeight={120}
          >
            <FormControlLabel
              control={<Checkbox checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} disabled={loadingAny} />}
              label="In stock only"
            />
            <FormControlLabel
              control={<Checkbox checked={favoritesOnly} onChange={(e) => setFavoritesOnly(e.target.checked)} disabled={loadingAny} />}
              label="Favorites only"
            />
          </CollapsibleFilterSection>

          <Divider sx={{ my: 2 }} />
          <Button variant="outlined" onClick={clearFilters} fullWidth>
            Clear filters
          </Button>
        </Box>
      </Drawer>

      {/* Cart Drawer */}
      <Drawer
        anchor="right"
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        PaperProps={{
          sx: {
            ...drawerBelowAppBarPaperSx,
            width: 420,
            bgcolor: themeConfig.brandColors.offWhite,
            color: themeConfig.brandColors.navy,
            display: "flex",
            flexDirection: "column",
          },
        }}
      >
        <Box
          sx={{
            p: 2,
            flex: 1,
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
            overflow: "hidden",
          }}
        >
          <Box
            sx={{
              bgcolor: themeConfig.brandColors.navy,
              color: themeConfig.brandColors.offWhite,
              borderRadius: 2,
              px: 2,
              py: 1.25,
              mb: 2,
              flexShrink: 0,
            }}
          >
            <Typography variant="h5" sx={{ textAlign: "center", fontWeight: 800, color: "inherit" }}>
              Basket
            </Typography>
            {cartItemCount > 0 ? (
              <Typography variant="caption" sx={{ display: "block", textAlign: "center", mt: 0.25, opacity: 0.85 }}>
                {cartItemCount} item{cartItemCount === 1 ? "" : "s"}
                {cartLines.length > 0
                  ? ` · ${[...new Set(cartLines.map((l) => l.supplierCompanyId))].length} supplier${
                      [...new Set(cartLines.map((l) => l.supplierCompanyId))].length === 1 ? "" : "s"
                    }`
                  : ""}
              </Typography>
            ) : null}
          </Box>

          {cartLines.length === 0 ? (
            <Box
              sx={{
                flex: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                minHeight: 280,
              }}
            >
              <EmptyStateCard
                icon={ShoppingCartIcon}
                title="Your basket is empty"
                description="Browse the catalogue and tap Add to cart on any product. Your items will appear here until you checkout."
                cardSx={{
                  width: "100%",
                  bgcolor: alpha(themeConfig.brandColors.navy, 0.03),
                  border: `1px dashed ${alpha(themeConfig.brandColors.navy, 0.2)}`,
                }}
                contentSx={{ py: 3, px: 2 }}
                iconSx={{ fontSize: 56, opacity: 0.85 }}
                action={
                  <Button variant="contained" fullWidth onClick={() => setCartOpen(false)}>
                    Browse products
                  </Button>
                }
              />
            </Box>
          ) : (
            <Stack spacing={0} sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
              {enrichedCartLines.map((l, idx) => {
                const key = `${l.supplierCompanyId}:${l.productId}`
                const measureLabel = getMeasureLabel(l, measuresById)
                const lineGross = calcLineGrossTotal(l)
                const lineTax = calcLineTaxAmount(l)
                return (
                  <React.Fragment key={key}>
                    {idx > 0 ? (
                      <Divider sx={{ borderColor: alpha(themeConfig.brandColors.navy, 0.12) }} />
                    ) : null}
                    <Box
                      sx={{
                        display: "grid",
                        gridTemplateColumns: BASKET_LINE_GRID_COLUMNS,
                        columnGap: 1.25,
                        alignItems: "center",
                        py: 1.25,
                      }}
                    >
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }} noWrap title={l.name}>
                          {l.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" noWrap title={measureLabel}>
                          {measureLabel}
                        </Typography>
                        <Typography variant="body2" sx={{ fontWeight: 600, mt: 0.25 }}>
                          {formatPricePerMeasure(l.unitPrice, measureLabel)}
                        </Typography>
                      </Box>

                      <Box
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 0.5,
                          width: 132,
                          flexShrink: 0,
                        }}
                      >
                        <IconButton
                          size="small"
                          aria-label="Decrease quantity"
                          disabled={l.quantity <= 0}
                          onClick={() => setQty(key, l.quantity - 1)}
                          sx={basketQtyIconButtonSx}
                        >
                          <RemoveIcon fontSize="small" />
                        </IconButton>
                        <TextField
                          size="small"
                          type="number"
                          variant="outlined"
                          aria-label="Quantity"
                          value={l.quantity}
                          onChange={(e) => setQty(key, Number(e.target.value))}
                          inputProps={{ min: 0 }}
                          sx={basketQtyFieldSx}
                        />
                        <IconButton
                          size="small"
                          aria-label="Increase quantity"
                          onClick={() => setQty(key, l.quantity + 1)}
                          sx={basketQtyIconButtonSx}
                        >
                          <AddIcon fontSize="small" />
                        </IconButton>
                      </Box>

                      <Box sx={{ width: 76, textAlign: "right", justifySelf: "end" }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 800, whiteSpace: "nowrap" }}>
                          £{lineGross.toFixed(2)}
                        </Typography>
                        {lineTax > 0 ? (
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ display: "block", opacity: 0.72, whiteSpace: "nowrap" }}
                          >
                            incl. tax £{lineTax.toFixed(2)}
                          </Typography>
                        ) : null}
                      </Box>
                    </Box>
                  </React.Fragment>
                )
              })}
              <Divider sx={{ borderColor: alpha(themeConfig.brandColors.navy, 0.12) }} />
              <Stack spacing={0.75}>
                <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                  <Typography variant="body2" color="text.secondary">
                    Subtotal
                  </Typography>
                  <Typography variant="body2">£{cartTotals.subtotal.toFixed(2)}</Typography>
                </Box>
                <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                  <Typography variant="body2" color="text.secondary">
                    Tax
                  </Typography>
                  <Typography variant="body2">£{cartTotals.tax.toFixed(2)}</Typography>
                </Box>
                <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                    Total
                  </Typography>
                  <Typography variant="subtitle1" sx={{ fontWeight: 900 }}>
                    £{cartTotals.total.toFixed(2)}
                  </Typography>
                </Box>
              </Stack>
              <Button
                variant="contained"
                onClick={() => {
                  setCheckoutError("")
                  setCheckoutOpen(true)
                }}
              >
                Checkout ({[...new Set(cartLines.map((l) => l.supplierCompanyId))].length} supplier
                {[...new Set(cartLines.map((l) => l.supplierCompanyId))].length === 1 ? "" : "s"})
              </Button>
              <Button variant="text" color="error" onClick={clearCart}>
                Clear cart
              </Button>
            </Stack>
          )}
        </Box>
      </Drawer>

      <CRUDModal
        open={checkoutOpen}
        onClose={() => {
          setCheckoutError("")
          setCheckoutOpen(false)
        }}
        title="Checkout"
        subtitle="Place email order creates purchase records per supplier (no Supplier Hub required). Direct order syncs to Supplier Hub when enabled."
        icon={<ShoppingCartIcon />}
        mode="edit"
        maxWidth="sm"
        fullWidth
        hideDefaultActions
        loading={placingEmailOrder}
        actions={
          <>
            <Button
              onClick={() => {
                setCheckoutError("")
                setCheckoutOpen(false)
              }}
              disabled={placingEmailOrder}
            >
              Cancel
            </Button>
            <Button
              variant="outlined"
              onClick={() => void placeDirectOrder()}
              disabled
              sx={{ color: "text.disabled", borderColor: "action.disabled" }}
            >
              Place direct order
            </Button>
            <Button
              variant="contained"
              onClick={() => void placeEmailOrder()}
              disabled={cartLines.length === 0 || placingEmailOrder}
            >
              {placingEmailOrder ? "Creating orders…" : "Place email order"}
            </Button>
          </>
        }
      >
        {checkoutError ? (
          <Alert severity="warning" sx={{ mb: 2 }}>
            {checkoutError}
          </Alert>
        ) : null}
        <FormSection
          title="Order summary"
          subtitle={`${[...new Set(cartLines.map((l) => l.supplierCompanyId))].length} supplier${
            [...new Set(cartLines.map((l) => l.supplierCompanyId))].length === 1 ? "" : "s"
          } · ${cartLines.length} line${cartLines.length === 1 ? "" : "s"}`}
          variant="plain"
        >
          <Paper
            variant="outlined"
            sx={{
              p: 2,
              borderColor: alpha(themeConfig.brandColors.navy, 0.12),
              bgcolor: alpha(themeConfig.brandColors.navy, 0.03),
            }}
          >
            {[...new Set(enrichedCartLines.map((l) => l.supplierCompanyId))].map((supId) => {
              const supName = suppliersById.get(supId)?.name || "Supplier"
              const lines = enrichedCartLines.filter((l) => l.supplierCompanyId === supId)
              const total = lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0)
              return (
                <Box key={supId} sx={{ mb: 2 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                    {supName}
                  </Typography>
                  {lines.map((l) => (
                    <Box
                      key={`${l.supplierCompanyId}:${l.productId}`}
                      sx={{ display: "flex", justifyContent: "space-between", py: 0.5, gap: 2 }}
                    >
                      <Typography variant="body2">
                        {l.quantity} × {l.name}
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                        £{(l.quantity * l.unitPrice).toFixed(2)}
                      </Typography>
                    </Box>
                  ))}
                  <Box sx={{ display: "flex", justifyContent: "space-between", mt: 1 }}>
                    <Typography variant="caption" color="text.secondary">
                      Supplier total
                    </Typography>
                    <Typography variant="caption" sx={{ fontWeight: 800 }}>
                      £{total.toFixed(2)}
                    </Typography>
                  </Box>
                  <Divider sx={{ mt: 1 }} />
                </Box>
              )
            })}
            <Divider sx={{ my: 1 }} />
            <Stack spacing={0.75}>
              <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                <Typography variant="body2" color="text.secondary">
                  Subtotal
                </Typography>
                <Typography variant="body2">£{cartTotals.subtotal.toFixed(2)}</Typography>
              </Box>
              <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                <Typography variant="body2" color="text.secondary">
                  Tax
                </Typography>
                <Typography variant="body2">£{cartTotals.tax.toFixed(2)}</Typography>
              </Box>
              <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 800 }}>
                  Total
                </Typography>
                <Typography variant="subtitle1" sx={{ fontWeight: 900 }}>
                  £{cartTotals.total.toFixed(2)}
                </Typography>
              </Box>
            </Stack>
          </Paper>
        </FormSection>
      </CRUDModal>

      <CRUDModal
        open={emailDeliveryOpen}
        onClose={() => {
          setEmailDeliveryOpen(false)
          setEmailDeliveryPurchaseIds([])
        }}
        workspaceFormShortcut={{
          crudEntity: "stockEmailOrders",
          crudMode: "edit",
          id: emailDeliveryPurchaseIds.join(",") || undefined,
        }}
        title="Email supplier orders"
        subtitle="One tab per supplier to edit the PO email, then use Send to dispatch from your Stock Gmail mailboxes."
        icon={<EmailIcon />}
        mode="edit"
        maxWidth="lg"
        fullWidth
        hideDefaultActions
        topBarActions={
          <Button size="small" variant="outlined" onClick={() => navigate("/Stock/PurchaseOrders")}>
            Purchase orders
          </Button>
        }
        actions={
          <Button
            variant="contained"
            onClick={() => {
              setEmailDeliveryOpen(false)
              setEmailDeliveryPurchaseIds([])
            }}
          >
            Done
          </Button>
        }
      >
        <StockEmailOrderPanel purchaseIds={emailDeliveryPurchaseIds} />
      </CRUDModal>
    </Box>
  )
}

