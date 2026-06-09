"use client"

import React, { useCallback, useDeferredValue, useMemo, useRef, useState } from "react"
import { useLocation } from "react-router-dom"
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Select,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material"
import {
  Add as AddIcon,
  AutoAwesome as AutoAwesomeIcon,
  CalendarMonth as CalendarMonthIcon,
  Close as CloseIcon,
  Edit as EditIcon,
  KeyboardArrowDown as ExpandDownIcon,
  KeyboardArrowUp as ExpandUpIcon,
  Print as PrintIcon,
  Remove as RemoveIcon,
  Save as SaveIcon,
} from "@mui/icons-material"
import { addDays, addWeeks, addMonths, format } from "date-fns"
import { enGB } from "date-fns/locale"
import { DatePicker } from "@mui/x-date-pickers/DatePicker"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import type { Product } from "../../../backend/interfaces/Stock"
import { useStock } from "../../../backend/context/StockContext"
import CRUDModal, { removeWorkspaceFormDraft, type CRUDModalFormRef } from "../reusable/CRUDModal"
import DataHeader from "../reusable/DataHeader"
import AddExpiryBulkForm, { type AddExpiryBulkFormValues } from "./forms/AddExpiryBulkForm"
import LabelPrintPreviewModal from "./LabelPrintPreviewModal"
import type { ExpiryLabelPrintRow } from "./utils/labelPrintHtml"
import { safeTrim } from "./utils/productBarcoding"

const toDateOnly = (value: unknown): string => {
  const raw = String(value || "").trim()
  if (!raw) return ""
  return raw.slice(0, 10)
}

/** Local calendar date for MUI X DatePicker (same yyyy-mm-dd semantics as DataHeader / CustomDateRangeDialog). */
const ymdToDate = (ymd: string): Date | null => {
  const d = toDateOnly(ymd)
  if (!d || d.length < 10) return null
  const [y, m, day] = d.split("-").map((x) => Number(x))
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(day)) return null
  const dt = new Date(y, m - 1, day)
  return Number.isFinite(dt.getTime()) ? dt : null
}

/** Shift a yyyy-mm-dd string by N calendar days (purchase shelf-life, etc.). */
const addDaysToYmd = (dateText: string, days: number): string => {
  const d = toDateOnly(dateText)
  if (!d) return ""
  const dt = new Date(`${d}T00:00:00`)
  if (!Number.isFinite(dt.getTime())) return ""
  dt.setDate(dt.getDate() + (Number(days) || 0))
  return dt.toISOString().slice(0, 10)
}

const daysUntil = (dateText: string): number | null => {
  const d = toDateOnly(dateText)
  if (!d) return null
  const dt = new Date(`${d}T00:00:00`)
  if (!Number.isFinite(dt.getTime())) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const diffMs = dt.getTime() - today.getTime()
  return Math.floor(diffMs / (1000 * 60 * 60 * 24))
}

function buildPurchaseDateFields(dateOnly: string): Record<string, string> {
  const d = toDateOnly(dateOnly)
  if (!d) return {}
  const dt = new Date(`${d}T12:00:00`)
  if (!Number.isFinite(dt.getTime())) return {}
  return {
    orderDate: dt.toISOString(),
    date: d,
    dateUK: dt.toLocaleDateString("en-GB"),
  }
}

export type ExpiryMode = "purchase" | "manual"

function normalizeExpiryType(raw: unknown): ExpiryMode {
  return raw === "manual" ? "manual" : "purchase"
}

function formatDateUk(dateOnly: string): string {
  const d = toDateOnly(dateOnly)
  if (!d || d.length < 10) return "—"
  const [y, m, day] = d.split("-")
  if (!y || !m || !day) return "—"
  return `${day.padStart(2, "0")}/${m.padStart(2, "0")}/${y}`
}

function dateToYmd(dt: Date | null): string {
  if (!dt || !Number.isFinite(dt.getTime())) return ""
  return dt.toISOString().slice(0, 10)
}

function computeTargetExpiryFromPreset(
  baseYmd: string,
  preset: "3d" | "2w" | "1m" | "3m" | "custom",
  customAmount: number,
  customUnit: "days" | "weeks" | "months",
): string {
  const base =
    ymdToDate(baseYmd) ??
    (() => {
      const t = new Date()
      t.setHours(12, 0, 0, 0)
      return t
    })()
  let dt = new Date(base.getTime())
  if (preset === "3d") dt = addDays(dt, 3)
  else if (preset === "2w") dt = addWeeks(dt, 2)
  else if (preset === "1m") dt = addMonths(dt, 1)
  else if (preset === "3m") dt = addMonths(dt, 3)
  else {
    const n = Math.max(0, Math.floor(Number(customAmount) || 0))
    if (customUnit === "days") dt = addDays(dt, n)
    else if (customUnit === "weeks") dt = addWeeks(dt, n)
    else dt = addMonths(dt, n)
  }
  return dateToYmd(dt)
}

type Row = {
  rowKey: string
  purchaseId: string
  purchaseDate: string
  supplierId?: string
  productId: string
  productName: string
  itemTypeDisplay: string
  salesDivision: string
  category: string
  subcategory: string
  barcode: string
  lotCode: string
  computedExpiryDate: string
  effectiveExpiryDate: string
  expiryType: ExpiryMode
  warnDays: number
  days: number | null
  status: "expired" | "expiring-soon" | "ok" | "no-expiry"
  itemIndex: number
  labelQty: number
  /** Used while editing to preview shelf-life from draft purchase date. */
  expirationEnabled?: boolean
  shelfLifeDays?: number
  /** Product has no purchase lines yet — save updates product expiration template, not a PO line. */
  catalogOnly?: boolean
}

type ExpiryLineDraft = {
  expiryType: ExpiryMode
  lotCode: string
  expiryOverride: string
  labelQty: number
  purchaseDate: string
}

type ExpiryAiSuggestion = {
  productName: string
  severity: "error" | "warning" | "info"
  daysText: string
  stockEstimate: number
  action: string
  reason: string
}

function shelfExpiryFromPurchaseYmd(row: Row, purchaseYmd: string): string {
  const pd = toDateOnly(purchaseYmd)
  const shelf = Number(row.shelfLifeDays || 0) || 0
  if (!row.expirationEnabled || shelf <= 0 || !pd) return ""
  return addDaysToYmd(pd, shelf)
}

function effectiveExpiryFromDraft(row: Row, draft: ExpiryLineDraft): string {
  const o = toDateOnly(draft.expiryOverride)
  if (draft.expiryType === "manual") return o
  const fromDraftPurchase = shelfExpiryFromPurchaseYmd(row, draft.purchaseDate)
  return o || fromDraftPurchase || row.computedExpiryDate || ""
}

function daysFromDraft(row: Row, draft: ExpiryLineDraft): number | null {
  const eff = effectiveExpiryFromDraft(row, draft)
  if (!eff) return null
  return daysUntil(eff)
}

type SortKey =
  | "days"
  | "purchaseDate"
  | "item"
  | "itemType"
  | "salesDivision"
  | "category"
  | "subcategory"
  | "lot"
  | "expiry"
  | "status"
  | "barcode"

const EXPIRY_STATUS_NAMES = {
  expired: "Expired",
  expiringSoon: "ExpiringSoon",
  ok: "OK",
  noExpiry: "NoExpiry",
} as const

const statusRank = (s: Row["status"]): number => {
  if (s === "expired") return 0
  if (s === "expiring-soon") return 1
  if (s === "ok") return 2
  return 3
}

const numberNoSpinnersSx = {
  "& input[type=number]": { MozAppearance: "textfield" },
  "& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button": {
    WebkitAppearance: "none",
    margin: 0,
  },
} as const

const EXPIRY_META_CELL_SX = {
  maxWidth: 160,
  whiteSpace: "nowrap" as const,
  overflow: "hidden",
  textOverflow: "ellipsis",
  verticalAlign: "middle" as const,
  textAlign: "left" as const,
}

const formatItemTypeLabel = (raw: string) => {
  const t = safeTrim(raw)
  if (!t) return ""
  return t.replace(/-/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase())
}

function taxonomyFromProduct(
  product: any | undefined,
  getCategoryName: (id?: string) => string,
  getSubcategoryName: (id?: string) => string,
  getSalesDivisionName: (id?: string) => string,
): Pick<Row, "itemTypeDisplay" | "salesDivision" | "category" | "subcategory"> {
  if (!product) {
    return { itemTypeDisplay: "", salesDivision: "", category: "", subcategory: "" }
  }
  const rawType = String(product?.type || "")
  const itemTypeDisplay = formatItemTypeLabel(rawType) || rawType
  const category = String(product?.categoryName || "") || getCategoryName(product?.categoryId) || ""
  const subcategory = String(product?.subcategoryName || "") || getSubcategoryName(product?.subcategoryId) || ""
  const salesDivision = String(product?.salesDivisionName || "") || getSalesDivisionName(product?.salesDivisionId) || ""
  return { itemTypeDisplay, salesDivision, category, subcategory }
}

/** Prefer lists that actually contain `items[]` lines (history can be summaries or empty shells while `purchases` holds rows). */
function mergePurchaseSourcesForExpiry(history: unknown, direct: unknown): any[] {
  const a = Array.isArray(history) ? history : []
  const b = Array.isArray(direct) ? direct : []
  const lineCount = (arr: any[]) =>
    arr.reduce((sum, p) => sum + (Array.isArray(p?.items) ? p.items.length : 0), 0)
  const la = lineCount(a)
  const lb = lineCount(b)
  if (la === 0 && lb > 0) return b
  if (lb === 0 && la > 0) return a
  if (la === 0 && lb === 0) return (b.length ? b : a) as any[]

  const byId = new Map<string, any>()
  const ingest = (p: any, bucket: number, idx: number) => {
    let id = String(p?.id ?? p?.purchaseId ?? "").trim()
    if (!id) id = `__noid_${bucket}_${idx}`
    const cur = byId.get(id)
    const score = (x: any) => (Array.isArray(x?.items) ? x.items.length : 0)
    const sp = score(p)
    const sc = cur ? score(cur) : -1
    // Prefer strictly more line items; on a tie prefer bucket 1 (`state.purchases` from refresh after saves)
    // over bucket 0 (`purchaseHistory`), which is not re-fetched on savePurchase and can stay stale.
    if (!cur) byId.set(id, p)
    else if (sp > sc) byId.set(id, p)
    else if (sp === sc && bucket === 1) byId.set(id, p)
  }
  a.forEach((p, i) => ingest(p, 0, i))
  b.forEach((p, i) => ingest(p, 1, i))
  return [...byId.values()]
}

function buildSkuToProductIdMap(products: any[]): Map<string, string> {
  const m = new Map<string, string>()
  for (const p of products) {
    const sku = String(p?.sku || p?.SKU || "").trim().toLowerCase()
    const id = String(p?.id ?? "").trim()
    if (sku && id) m.set(sku, id)
  }
  return m
}

/** Match purchase line to catalog product when explicit ids are missing. */
function resolveLineProductId(item: any, skuToProductId: Map<string, string>): string {
  let id = String(item?.productId || item?.itemID || item?.itemId || item?.product_id || "").trim()
  if (id) return id
  const sku = String(item?.sku || item?.SKU || "").trim().toLowerCase()
  if (sku && skuToProductId.has(sku)) return skuToProductId.get(sku) as string
  return ""
}

/** Purchases without `id` need a key that survives merge/re-fetch reorder (index-only keys break bulk saves). */
function stablePurchaseId(purchase: any, indexInList: number): string {
  const raw = String(purchase?.id ?? purchase?.purchaseId ?? "").trim()
  if (raw) return raw
  const sup = String(purchase?.supplierId ?? purchase?.supplier ?? "").trim()
  const d = toDateOnly(
    purchase?.dateUK || purchase?.deliveryDate || purchase?.orderDate || purchase?.date || purchase?.createdAt,
  )
  const inv = String(purchase?.invoiceNumber ?? purchase?.invoice ?? purchase?.invoiceNo ?? "").trim()
  const cre = String(purchase?.createdAt ?? "").trim()
  if (sup || d || inv || cre) return `__anon__${sup}__${d}__${inv}__${cre}`
  return `__idx_${indexInList}`
}

const statusChip = (status: Row["status"]) => {
  if (status === "expired") return <Chip label="Expired" color="error" size="small" />
  if (status === "expiring-soon") return <Chip label="Expiring Soon" color="warning" size="small" />
  if (status === "ok") return <Chip label="OK" color="success" size="small" />
  return <Chip label="No Expiry" size="small" />
}

const ExpirationTrackingManagement: React.FC = () => {
  const { state, savePurchase, saveProduct } = useStock()
  const purchases = useMemo(
    () => mergePurchaseSourcesForExpiry(state.purchaseHistory, state.purchases),
    [state.purchaseHistory, state.purchases],
  )
  const products = (state.products || []) as any[]
  const categories = (state.categories || []) as any[]
  const subcategories = (state.subcategories || []) as any[]
  const salesDivisions = (state.salesDivisions || []) as any[]

  const getCategoryName = useCallback(
    (categoryId: string | undefined) => {
      if (!categoryId) return ""
      const c = categories.find((x) => x?.id === categoryId)
      return String(c?.name || categoryId)
    },
    [categories],
  )

  const getSubcategoryName = useCallback(
    (subcategoryId: string | undefined) => {
      if (!subcategoryId) return ""
      const sc = subcategories.find((x) => x?.id === subcategoryId)
      return String(sc?.name || subcategoryId)
    },
    [subcategories],
  )

  const getSalesDivisionName = useCallback(
    (salesDivisionId: string | undefined) => {
      if (!salesDivisionId) return ""
      const sd = salesDivisions.find((x) => x?.id === salesDivisionId)
      return String(sd?.name || salesDivisionId)
    },
    [salesDivisions],
  )

  const [search, setSearch] = useState("")
  const deferredSearch = useDeferredValue(search)
  const [showExpired, setShowExpired] = useState(true)
  const [showExpiringSoon, setShowExpiringSoon] = useState(true)
  const [showOk, setShowOk] = useState(true)
  const [showNoExpiry, setShowNoExpiry] = useState(true)
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [sortBy, setSortBy] = useState<SortKey>("days")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")
  const [selected, setSelected] = useState<Record<string, boolean>>({})
  const [snack, setSnack] = useState<{ open: boolean; message: string; severity: "success" | "error" | "info" }>(
    { open: false, message: "", severity: "success" },
  )
  const [expandedByRowKey, setExpandedByRowKey] = useState<Record<string, boolean>>({})
  const [editingByRowKey, setEditingByRowKey] = useState<Record<string, boolean>>({})
  const [draftByRowKey, setDraftByRowKey] = useState<Record<string, ExpiryLineDraft>>({})
  const [savingRowKey, setSavingRowKey] = useState<string | null>(null)
  const [addExpiryOpen, setAddExpiryOpen] = useState(false)
  const [addExpiryApplying, setAddExpiryApplying] = useState(false)
  const addExpiryFormRef = useRef<CRUDModalFormRef | null>(null)
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false)
  const [printPreviewLabels, setPrintPreviewLabels] = useState<ExpiryLabelPrintRow[]>([])
  const [aiSuggestions, setAiSuggestions] = useState<ExpiryAiSuggestion[]>([])
  const [aiPanelOpen, setAiPanelOpen] = useState(false)
  const location = useLocation()

  const handleExpiryStatusFilterChange = useCallback((values: string[]) => {
    const list = Array.isArray(values) ? values : []
    // MUI multi-select can emit [] on remount / prop churn — empty must not hide every status.
    if (list.length === 0) {
      setShowExpired(true)
      setShowExpiringSoon(true)
      setShowOk(true)
      setShowNoExpiry(true)
      return
    }
    const set = new Set(list)
    setShowExpired(set.has(EXPIRY_STATUS_NAMES.expired))
    setShowExpiringSoon(set.has(EXPIRY_STATUS_NAMES.expiringSoon))
    setShowOk(set.has(EXPIRY_STATUS_NAMES.ok))
    setShowNoExpiry(set.has(EXPIRY_STATUS_NAMES.noExpiry))
  }, [])

  const sortOptions = useMemo(
    () =>
      [
        { value: "days", label: "Days" },
        { value: "purchaseDate", label: "Purchase Date" },
        { value: "item", label: "Item" },
        { value: "itemType", label: "Item Type" },
        { value: "salesDivision", label: "Sales Division" },
        { value: "category", label: "Category" },
        { value: "subcategory", label: "Subcategory" },
        { value: "lot", label: "Lot" },
        { value: "expiry", label: "Expiry" },
        { value: "status", label: "Status" },
        { value: "barcode", label: "Barcode" },
      ] as { value: SortKey; label: string }[],
    [],
  )

  const handleSortChange = useCallback((value: string, direction: "asc" | "desc") => {
    const allowed: SortKey[] = [
      "days",
      "purchaseDate",
      "item",
      "itemType",
      "salesDivision",
      "category",
      "subcategory",
      "lot",
      "expiry",
      "status",
      "barcode",
    ]
    setSortBy((allowed.includes(value as SortKey) ? value : "days") as SortKey)
    setSortDirection(direction)
  }, [])

  const expirationDataHeaderFilters = useMemo(
    () => [
      {
        label: "ExpiryStatus",
        options: [
          { id: "expired", name: EXPIRY_STATUS_NAMES.expired },
          { id: "expiring-soon", name: EXPIRY_STATUS_NAMES.expiringSoon },
          { id: "ok", name: EXPIRY_STATUS_NAMES.ok },
          { id: "no-expiry", name: EXPIRY_STATUS_NAMES.noExpiry },
        ],
        selectedValues: [
          ...(showExpired ? [EXPIRY_STATUS_NAMES.expired] : []),
          ...(showExpiringSoon ? [EXPIRY_STATUS_NAMES.expiringSoon] : []),
          ...(showOk ? [EXPIRY_STATUS_NAMES.ok] : []),
          ...(showNoExpiry ? [EXPIRY_STATUS_NAMES.noExpiry] : []),
        ],
        onSelectionChange: handleExpiryStatusFilterChange,
      },
    ],
    [showExpired, showExpiringSoon, showOk, showNoExpiry, handleExpiryStatusFilterChange],
  )

  const productById = useMemo(() => new Map(products.map((p) => [String(p?.id || ""), p])), [products])
  const skuToProductId = useMemo(() => buildSkuToProductIdMap(products), [products])

  const rows: Row[] = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase()

    const all: Row[] = []
    const productIdsWithPurchaseLines = new Set<string>()

    for (let pi = 0; pi < purchases.length; pi++) {
      const purchase = purchases[pi]
      const purchaseId = stablePurchaseId(purchase, pi)
      const purchaseDate = toDateOnly(purchase?.dateUK || purchase?.deliveryDate || purchase?.orderDate || purchase?.date || purchase?.createdAt)
      const items = Array.isArray(purchase?.items) ? purchase.items : []

      items.forEach((item: any, itemIndex: number) => {
        const productId = resolveLineProductId(item, skuToProductId)
        const product = productId ? productById.get(productId) : undefined
        const { itemTypeDisplay, salesDivision, category, subcategory } = taxonomyFromProduct(
          product,
          getCategoryName,
          getSubcategoryName,
          getSalesDivisionName,
        )
        const productName = String(item?.productName || item?.name || product?.name || "Item")
        const barcode = String(product?.barcode || "")
        const lotCode = String(item?.lotCode || "")
        const labelQty = Number(item?.labelQty || 1) || 1

        const enabled = Boolean(product?.expiration?.enabled)
        const shelfLifeDays = Number(product?.expiration?.shelfLifeDays || 0) || 0
        const warnDays = Number(product?.expiration?.warnDays || 0) || 0

        const computedExpiryDate =
          enabled && shelfLifeDays > 0 && purchaseDate ? addDaysToYmd(purchaseDate, shelfLifeDays) : ""
        const overrideExpiryDate = toDateOnly(item?.expiryDate)
        const expiryType = normalizeExpiryType(item?.expiryType)
        const effectiveExpiryDate =
          expiryType === "manual" ? overrideExpiryDate : overrideExpiryDate || computedExpiryDate

        const days = enabled && effectiveExpiryDate ? daysUntil(effectiveExpiryDate) : null
        let status: Row["status"] = "no-expiry"
        if (enabled && effectiveExpiryDate && days !== null) {
          if (days < 0) status = "expired"
          else if (warnDays > 0 && days <= warnDays) status = "expiring-soon"
          else status = "ok"
        }

        const rowKey = productId ? `${purchaseId}:${productId}:${itemIndex}` : `${purchaseId}:item:${itemIndex}`
        const hay =
          `${productName} ${productId} ${purchaseId} ${purchaseDate} ${barcode} ${lotCode} ${effectiveExpiryDate} ${expiryType} ${itemTypeDisplay} ${salesDivision} ${category} ${subcategory}`.toLowerCase()
        if (q && !hay.includes(q)) return

        if (productId) productIdsWithPurchaseLines.add(productId)

        all.push({
          rowKey,
          purchaseId,
          purchaseDate,
          supplierId: String(purchase?.supplierId || purchase?.supplier || ""),
          productId,
          productName,
          itemTypeDisplay,
          salesDivision,
          category,
          subcategory,
          barcode,
          lotCode,
          computedExpiryDate,
          effectiveExpiryDate,
          expiryType,
          warnDays,
          days,
          status,
          itemIndex,
          labelQty,
          expirationEnabled: enabled,
          shelfLifeDays,
        })
      })
    }

    for (const product of products) {
      const productId = String(product?.id ?? "").trim()
      if (!productId || productIdsWithPurchaseLines.has(productId)) continue

      const productName = String(product?.name || "Item")
      const { itemTypeDisplay, salesDivision, category, subcategory } = taxonomyFromProduct(
        product,
        getCategoryName,
        getSubcategoryName,
        getSalesDivisionName,
      )
      const barcode = String(product?.barcode || "")
      const exp = (product as any)?.expiration || {}
      const enabled = Boolean(exp?.enabled)
      const shelfLifeDays = Number(exp?.shelfLifeDays || 0) || 0
      const warnDays = Number(exp?.warnDays || 0) || 0
      const templateExpiry = toDateOnly(exp?.expiryDate)
      const computedExpiryDate = ""
      const expiryType: ExpiryMode = templateExpiry ? "manual" : "purchase"
      const effectiveExpiryDate = templateExpiry
      const days = enabled && effectiveExpiryDate ? daysUntil(effectiveExpiryDate) : null
      let status: Row["status"] = "no-expiry"
      if (enabled && effectiveExpiryDate && days !== null) {
        if (days < 0) status = "expired"
        else if (warnDays > 0 && days <= warnDays) status = "expiring-soon"
        else status = "ok"
      }

      const rowKey = `catalog:${productId}`
      const hay = `${productName} ${productId} ${barcode} ${itemTypeDisplay} ${salesDivision} ${category} ${subcategory}`.toLowerCase()
      if (q && !hay.includes(q)) continue

      all.push({
        rowKey,
        purchaseId: "",
        purchaseDate: "",
        supplierId: "",
        productId,
        productName,
        itemTypeDisplay,
        salesDivision,
        category,
        subcategory,
        barcode,
        lotCode: "",
        computedExpiryDate,
        effectiveExpiryDate,
        expiryType: "purchase",
        warnDays,
        days,
        status,
        itemIndex: 0,
        labelQty: 1,
        expirationEnabled: enabled,
        shelfLifeDays,
        catalogOnly: true,
      })
    }

    const filtered = all.filter((r) => {
      const none = !showExpired && !showExpiringSoon && !showOk && !showNoExpiry
      if (none) return true
      if (r.status === "expired") return showExpired
      if (r.status === "expiring-soon") return showExpiringSoon
      if (r.status === "ok") return showOk
      if (r.status === "no-expiry") return showNoExpiry
      return false
    })

    const dir = sortDirection === "asc" ? 1 : -1
    const cmpStr = (a: string, b: string) => dir * String(a || "").localeCompare(String(b || ""), undefined, { sensitivity: "base" })
    const cmpNum = (a: number, b: number) => dir * (a - b)

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "purchaseDate":
          return cmpStr(a.purchaseDate, b.purchaseDate)
        case "item":
          return cmpStr(a.productName, b.productName)
        case "itemType":
          return cmpStr(a.itemTypeDisplay, b.itemTypeDisplay)
        case "salesDivision":
          return cmpStr(a.salesDivision, b.salesDivision)
        case "category":
          return cmpStr(a.category, b.category)
        case "subcategory":
          return cmpStr(a.subcategory, b.subcategory)
        case "lot":
          return cmpStr(a.lotCode, b.lotCode)
        case "expiry":
          return cmpStr(a.effectiveExpiryDate, b.effectiveExpiryDate)
        case "status":
          return cmpNum(statusRank(a.status), statusRank(b.status))
        case "barcode":
          return cmpStr(a.barcode, b.barcode)
        case "days":
        default: {
          const aDays = a.days ?? 999999
          const bDays = b.days ?? 999999
          return cmpNum(aDays, bDays)
        }
      }
    })
  }, [
    purchases,
    productById,
    skuToProductId,
    products,
    getCategoryName,
    getSubcategoryName,
    getSalesDivisionName,
    deferredSearch,
    showExpired,
    showExpiringSoon,
    showOk,
    showNoExpiry,
    sortBy,
    sortDirection,
  ])

  const headLabelSx = { fontWeight: 800 as const, verticalAlign: "middle" as const, lineHeight: 1.2 }
  const colSpan = 11

  const someSelected = rows.some((r) => selected[r.rowKey])
  const selectedCount = rows.reduce((sum, r) => sum + (selected[r.rowKey] ? 1 : 0), 0)

  const handleRowChecked = useCallback((rowKey: string, value: boolean) => {
    setSelected((prev) => ({ ...prev, [rowKey]: value }))
  }, [])

  const resolvePurchaseIndex = useCallback(
    (purchaseId: string): number => {
      let pi = purchases.findIndex(
        (p) => String(p?.id || "").trim() === purchaseId || String(p?.purchaseId || "").trim() === purchaseId,
      )
      if (pi < 0) pi = purchases.findIndex((p, i) => stablePurchaseId(p, i) === purchaseId)
      return pi
    },
    [purchases],
  )

  /** One save per purchase document — avoids parallel `savePurchase` calls clobbering sibling lines on the same PO. */
  const bulkUpdatePurchaseItemFields = useCallback(
    async (
      entries: Array<{ row: Row; lineChanges: Record<string, any>; purchaseLevelPatch?: Record<string, string> }>,
    ) => {
      if (entries.length === 0) return
      const byPurchaseId = new Map<string, typeof entries>()
      for (const e of entries) {
        const { row } = e
        if (row.catalogOnly || !row.purchaseId) continue
        const k = row.purchaseId
        if (!byPurchaseId.has(k)) byPurchaseId.set(k, [])
        byPurchaseId.get(k)!.push(e)
      }
      for (const [, group] of byPurchaseId) {
        const pid = group[0].row.purchaseId
        const pi = resolvePurchaseIndex(pid)
        if (pi < 0) {
          throw new Error("Could not find a purchase record for one of the selected rows. Try refreshing the page.")
        }
        const purchase = purchases[pi]
        const items = Array.isArray(purchase.items) ? [...purchase.items] : []
        let mergedPurchasePatch: Record<string, string> | undefined
        for (const { row, lineChanges, purchaseLevelPatch } of group) {
          const current = items[row.itemIndex] || {}
          items[row.itemIndex] = { ...current, ...lineChanges }
          if (purchaseLevelPatch) {
            mergedPurchasePatch = { ...(mergedPurchasePatch || {}), ...purchaseLevelPatch }
          }
        }
        const nextPurchase = { ...purchase, items, ...(mergedPurchasePatch || {}) }
        await savePurchase(nextPurchase as any)
      }
    },
    [purchases, resolvePurchaseIndex, savePurchase],
  )

  const updatePurchaseItemField = useCallback(
    async (row: Row, lineChanges: Record<string, any>, purchaseLevelPatch?: Record<string, string>) => {
      if (row.catalogOnly || !row.purchaseId) return
      await bulkUpdatePurchaseItemFields([{ row, lineChanges, purchaseLevelPatch }])
    },
    [bulkUpdatePurchaseItemFields],
  )

  const updateDraft = useCallback((rowKey: string, patch: Partial<ExpiryLineDraft>) => {
    setDraftByRowKey((prev) => {
      const cur = prev[rowKey]
      if (!cur) return prev
      return { ...prev, [rowKey]: { ...cur, ...patch } }
    })
  }, [])

  const beginEdit = useCallback((rowKey: string) => {
    const r = rows.find((x) => x.rowKey === rowKey)
    if (!r) return
    const expiryOverride = toDateOnly(r.effectiveExpiryDate) || ""
    const draft: ExpiryLineDraft = {
      expiryType: r.expiryType,
      lotCode: r.lotCode || "",
      expiryOverride,
      labelQty: Math.max(1, Number(r.labelQty) || 1),
      purchaseDate: toDateOnly(r.purchaseDate) || "",
    }
    setDraftByRowKey((p) => ({ ...p, [rowKey]: draft }))
    setEditingByRowKey((p) => ({ ...p, [rowKey]: true }))
  }, [rows])

  const cancelEdit = useCallback((rowKey: string) => {
    setDraftByRowKey((p) => {
      const n = { ...p }
      delete n[rowKey]
      return n
    })
    setEditingByRowKey((p) => ({ ...p, [rowKey]: false }))
  }, [])

  const saveExpiryRow = useCallback(
    async (rowKey: string) => {
      const row = rows.find((x) => x.rowKey === rowKey)
      const draft = draftByRowKey[rowKey]
      if (!row || !draft) return
      setSavingRowKey(rowKey)
      try {
        if (row.catalogOnly) {
          const product = productById.get(row.productId) as Product | undefined
          if (!product?.id) {
            setSnack({ open: true, message: "Product not found.", severity: "error" })
            return
          }
          const prevExp = { ...((product as any).expiration || {}) }
          const ymd = toDateOnly(draft.expiryOverride)
          const nextExpiration =
            draft.expiryType === "manual"
              ? {
                  ...prevExp,
                  expiryDate: ymd || "",
                  enabled: Boolean(prevExp.enabled) || Boolean(ymd),
                }
              : {
                  ...prevExp,
                  expiryDate: "",
                  enabled: Boolean(prevExp.enabled),
                }
          await saveProduct({ ...product, expiration: nextExpiration, updatedAt: new Date().toISOString() } as Product, true)
        } else {
          const draftExpiry = toDateOnly(draft.expiryOverride)
          const lineChanges: Record<string, unknown> = {
            expiryType: draft.expiryType,
            lotCode: draft.lotCode || "",
            labelQty: draft.labelQty,
          }
          if (draft.expiryType === "manual") {
            lineChanges.expiryDate = draftExpiry || ""
          } else if (draftExpiry) {
            lineChanges.expiryDate = draftExpiry
          }

          const origDate = toDateOnly(row.purchaseDate)
          const newDate = toDateOnly(draft.purchaseDate)
          const purchaseLevelPatch =
            newDate && newDate !== origDate ? buildPurchaseDateFields(newDate) : undefined
          await updatePurchaseItemField(row, lineChanges as Record<string, any>, purchaseLevelPatch)
        }
        setEditingByRowKey((p) => ({ ...p, [rowKey]: false }))
        setDraftByRowKey((p) => {
          const n = { ...p }
          delete n[rowKey]
          return n
        })
        setSnack({ open: true, message: "Saved.", severity: "success" })
      } catch (e: any) {
        setSnack({ open: true, message: e?.message || "Save failed", severity: "error" })
      } finally {
        setSavingRowKey(null)
      }
    },
    [rows, draftByRowKey, productById, saveProduct, updatePurchaseItemField],
  )

  const rowForPrintOutput = (r: Row): Row => {
    if (!editingByRowKey[r.rowKey]) return r
    const d = draftByRowKey[r.rowKey]
    if (!d) return r
    const effectiveExpiryDate = effectiveExpiryFromDraft(r, d)
    const days = daysFromDraft(r, d)
    return {
      ...r,
      expiryType: d.expiryType,
      lotCode: d.lotCode,
      labelQty: d.labelQty,
      effectiveExpiryDate,
      days: days ?? r.days,
    }
  }

  const applyAddExpiryBulk = useCallback(
    async (formValues: AddExpiryBulkFormValues) => {
      const targets = rows.filter((r) => selected[r.rowKey])
      if (targets.length === 0) {
        setSnack({ open: true, message: "Select at least one row.", severity: "info" })
        return
      }
      setAddExpiryApplying(true)
      try {
        const expiryDate = computeTargetExpiryFromPreset(
          "",
          formValues.preset,
          formValues.customAmount,
          formValues.customUnit,
        )
        const purchaseRows = targets.filter((r) => !r.catalogOnly)
        const catalogRows = targets.filter((r) => r.catalogOnly)

        const linePatch = { expiryDate, expiryType: "manual" as const }
        await bulkUpdatePurchaseItemFields(purchaseRows.map((row) => ({ row, lineChanges: linePatch })))

        const catalogByProductId = new Map<string, (typeof catalogRows)[number]>()
        for (const row of catalogRows) {
          catalogByProductId.set(row.productId, row)
        }
        await Promise.all(
          [...catalogByProductId.values()].map(async (row) => {
            const product = productById.get(row.productId) as Product | undefined
            if (!product?.id) throw new Error("Product not found.")
            const prevExp = { ...((product as any).expiration || {}) }
            const nextExpiration = {
              ...prevExp,
              expiryDate: expiryDate || "",
              enabled: Boolean(prevExp.enabled) || Boolean(expiryDate),
            }
            await saveProduct(
              { ...product, expiration: nextExpiration, updatedAt: new Date().toISOString() } as Product,
              true,
            )
          }),
        )

        setAddExpiryOpen(false)
        removeWorkspaceFormDraft(location.pathname, {
          crudEntity: "expirationTrackingAddExpiry",
          crudMode: "create",
        })
        setSnack({ open: true, message: `Updated expiry on ${targets.length} row(s).`, severity: "success" })
      } catch (e: any) {
        setSnack({ open: true, message: e?.message || "Bulk update failed.", severity: "error" })
      } finally {
        setAddExpiryApplying(false)
      }
    },
    [rows, selected, bulkUpdatePurchaseItemFields, saveProduct, productById, location.pathname],
  )

  const printLabels = () => {
    const selectedRows = rows.filter((r) => selected[r.rowKey])
    if (selectedRows.length === 0) return

    const labels: ExpiryLabelPrintRow[] = []
    for (const r of selectedRows) {
      const out = rowForPrintOutput(r)
      const qty = Math.max(1, Number(out.labelQty || 1) || 1)
      for (let i = 0; i < qty; i++) {
        labels.push({ name: out.productName, expiry: out.effectiveExpiryDate, lot: out.lotCode, barcode: out.barcode })
      }
    }
    setPrintPreviewLabels(labels)
    setPrintPreviewOpen(true)
  }

  const runExpiryAiAnalysis = useCallback(() => {
    const countItems = (state.stockCounts || []).flatMap((count: any) => {
      const raw = count?.items
      if (Array.isArray(raw)) return raw
      if (raw && typeof raw === "object") return Object.values(raw)
      return []
    })
    const stockByProduct = new Map<string, number>()
    countItems.forEach((item: any) => {
      const productId = String(item?.productId || item?.itemId || item?.itemID || "").trim()
      const qty = Number(item?.quantity ?? item?.countedQuantity ?? item?.actualQuantity ?? item?.stock ?? 0)
      if (productId && Number.isFinite(qty)) stockByProduct.set(productId, (stockByProduct.get(productId) || 0) + qty)
    })

    const urgentRows = rows
      .filter((row) => row.status === "expired" || row.status === "expiring-soon" || (row.days !== null && row.days <= 7))
      .slice(0, 20)

    const suggestions = urgentRows.map((row): ExpiryAiSuggestion => {
      const stockEstimate = stockByProduct.get(row.productId) || Number(row.labelQty || 0) || 0
      const days = row.days ?? 999
      const severity = days < 0 ? "error" : days <= 3 ? "warning" : "info"
      const category = [row.salesDivision, row.category, row.subcategory].filter(Boolean).join(" / ")
      const action =
        days < 0
          ? "Remove from sale, verify wastage, and block use in recipes/promotions."
          : days <= 2
            ? "Use immediately in staff food, specials, prep batches, or short flash promotion."
            : "Plan recipe usage or a targeted promotion before expiry."
      return {
        productName: row.productName,
        severity,
        daysText: days < 0 ? `${Math.abs(days)} day(s) expired` : `${days} day(s) left`,
        stockEstimate,
        action,
        reason: `${category || "Stock item"} ${row.effectiveExpiryDate ? `expires ${formatDateUk(row.effectiveExpiryDate)}` : "has an expiry risk"}${stockEstimate ? ` with approx. ${stockEstimate} on hand/count records.` : "."}`,
      }
    })

    setAiSuggestions(suggestions)
    setAiPanelOpen(true)
    setSnack({
      open: true,
      message: suggestions.length ? `AI found ${suggestions.length} expiry action(s).` : "AI found no urgent expiry actions.",
      severity: suggestions.length ? "info" : "success",
    })
  }, [rows, state.stockCounts])

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
    <Box sx={{ width: "100%" }}>
      <Snackbar
        open={snack.open}
        autoHideDuration={4000}
        onClose={() => setSnack((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert severity={snack.severity} sx={{ width: "100%" }}>
          {snack.message}
        </Alert>
      </Snackbar>

      <DataHeader
        showDateControls={false}
        searchTerm={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search items, types, divisions, categories, lots, barcodes..."
        filters={expirationDataHeaderFilters}
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded((v) => !v)}
        sortOptions={sortOptions}
        sortValue={sortBy}
        sortDirection={sortDirection}
        onSortChange={handleSortChange}
        additionalButtons={[
          {
            label: "AI Analysis",
            icon: <AutoAwesomeIcon />,
            onClick: runExpiryAiAnalysis,
            variant: "contained",
            tooltip: "Analyse purchase orders, stock counts and expiry data for usage suggestions.",
          },
          {
            label: selectedCount > 0 ? `Add expiry (${selectedCount})` : "Add expiry",
            icon: <CalendarMonthIcon />,
            onClick: () => setAddExpiryOpen(true),
            variant: "outlined",
            disabled: !someSelected,
            tooltip: !someSelected ? "Select rows to set expiry from offsets applied to today." : undefined,
          },
          {
            label: selectedCount > 0 ? `Print labels (${selectedCount})` : "Print labels",
            icon: <PrintIcon />,
            onClick: printLabels,
            variant: "contained",
            disabled: !someSelected,
            tooltip: !someSelected ? "Select rows to preview and print labels." : undefined,
          },
        ]}
      />

      <Dialog open={aiPanelOpen} onClose={() => setAiPanelOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
          <Box>
            <Typography variant="h6">AI expiry usage analysis</Typography>
            <Typography variant="body2" color="text.secondary">
              Checks purchase orders, stock counts and expiry tracking to suggest recipes, promotions or staff food actions.
            </Typography>
          </Box>
          <IconButton onClick={() => setAiPanelOpen(false)} size="small">
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.5}>
            {aiSuggestions.length === 0 ? (
              <Alert severity="success">No urgent expiry risks found in the current filtered data.</Alert>
            ) : (
              aiSuggestions.map((suggestion, index) => (
                <Alert key={`${suggestion.productName}-${index}`} severity={suggestion.severity}>
                  <Typography variant="subtitle2">{suggestion.productName} — {suggestion.daysText}</Typography>
                  <Typography variant="body2">{suggestion.action}</Typography>
                  <Typography variant="caption" color="text.secondary">{suggestion.reason}</Typography>
                </Alert>
              ))
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAiPanelOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      <CRUDModal
        open={addExpiryOpen}
        onClose={() => {
          if (addExpiryApplying) return
          setAddExpiryOpen(false)
        }}
        workspaceFormShortcut={{
          crudEntity: "expirationTrackingAddExpiry",
          crudMode: "create",
        }}
        title="Add expiry to selected lines"
        icon={<CalendarMonthIcon sx={{ color: "inherit" }} />}
        mode="create"
        formRef={addExpiryFormRef}
        onSave={() => {}}
        saveButtonText={addExpiryApplying ? "Applying…" : "Apply to selected"}
        loading={addExpiryApplying}
        disabled={addExpiryApplying}
        maxWidth="sm"
        disableBackdropClick={addExpiryApplying}
        disableEscapeKeyDown={addExpiryApplying}
      >
        {addExpiryOpen ? <AddExpiryBulkForm ref={addExpiryFormRef} onApply={applyAddExpiryBulk} /> : null}
      </CRUDModal>

      <LabelPrintPreviewModal
        open={printPreviewOpen}
        onClose={() => {
          setPrintPreviewOpen(false)
          setPrintPreviewLabels([])
        }}
        variant="expiry"
        labels={printPreviewLabels}
      />

      <Paper sx={{ mt: 2 }}>
        <TableContainer>
          <Table size="small" stickyHeader sx={{ tableLayout: "fixed", width: "100%" }}>
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox" sx={{ ...headLabelSx, width: 48 }} />
                <TableCell align="left" sx={{ ...headLabelSx, minWidth: 140 }}>
                  Item
                </TableCell>
                <TableCell align="left" sx={{ ...headLabelSx, minWidth: 112 }}>
                  Item Type
                </TableCell>
                <TableCell align="left" sx={{ ...headLabelSx, minWidth: 120 }}>
                  Sales Division
                </TableCell>
                <TableCell align="left" sx={{ ...headLabelSx, minWidth: 120 }}>
                  Category
                </TableCell>
                <TableCell align="left" sx={{ ...headLabelSx, minWidth: 120 }}>
                  Subcategory
                </TableCell>
                <TableCell align="left" sx={{ ...headLabelSx, minWidth: 120 }}>
                  Status
                </TableCell>
                <TableCell align="left" sx={{ ...headLabelSx, minWidth: 132 }}>
                  Expiry type
                </TableCell>
                <TableCell align="left" sx={{ ...headLabelSx, minWidth: 148 }}>
                  Expiry
                </TableCell>
                <TableCell align="center" sx={{ ...headLabelSx, width: 148 }}>
                  Labels
                </TableCell>
                <TableCell align="right" sx={{ ...headLabelSx, minWidth: 128 }}>
                  Actions
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={colSpan} align="center" sx={{ py: 3 }}>
                    <Typography variant="body2" color="text.secondary" textAlign="center">
                      No rows match your search or filters.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((r) => {
                  const expanded = Boolean(expandedByRowKey[r.rowKey])
                  const editing = Boolean(editingByRowKey[r.rowKey])
                  const draft = draftByRowKey[r.rowKey]
                  const collapseLot = editing && draft ? draft.lotCode : r.lotCode
                  const collapsePurchaseDate = editing && draft ? draft.purchaseDate : toDateOnly(r.purchaseDate)
                  const collapseDays = editing && draft ? daysFromDraft(r, draft) : r.days
                  const effForDisplay =
                    editing && draft ? effectiveExpiryFromDraft(r, draft) : r.effectiveExpiryDate
                  const labelQtyVal = editing && draft ? draft.labelQty : Math.max(1, Number(r.labelQty) || 1)
                  const saving = savingRowKey === r.rowKey

                  return (
                    <React.Fragment key={r.rowKey}>
                      <TableRow hover selected={Boolean(selected[r.rowKey])} sx={{ "& > td": { verticalAlign: "middle" } }}>
                        <TableCell padding="checkbox" align="center">
                          <Checkbox
                            checked={Boolean(selected[r.rowKey])}
                            onChange={(e) => handleRowChecked(r.rowKey, e.target.checked)}
                          />
                        </TableCell>
                        <TableCell align="left">
                          <Typography variant="body2" sx={{ fontWeight: 700, textAlign: "left", lineHeight: 1.2 }}>
                            {r.productName}
                          </Typography>
                        </TableCell>
                        <TableCell align="left" sx={EXPIRY_META_CELL_SX}>
                          <Typography variant="body2" title={r.itemTypeDisplay || undefined}>
                            {r.itemTypeDisplay || "—"}
                          </Typography>
                        </TableCell>
                        <TableCell align="left" sx={EXPIRY_META_CELL_SX}>
                          <Typography variant="body2" title={r.salesDivision || undefined}>
                            {r.salesDivision || "—"}
                          </Typography>
                        </TableCell>
                        <TableCell align="left" sx={EXPIRY_META_CELL_SX}>
                          <Typography variant="body2" title={r.category || undefined}>
                            {r.category || "—"}
                          </Typography>
                        </TableCell>
                        <TableCell align="left" sx={EXPIRY_META_CELL_SX}>
                          <Typography variant="body2" title={r.subcategory || undefined}>
                            {r.subcategory || "—"}
                          </Typography>
                        </TableCell>
                        <TableCell align="left">{statusChip(r.status)}</TableCell>
                        <TableCell align="left" sx={{ minWidth: 132 }}>
                          {editing && draft ? (
                            <FormControl size="small" fullWidth>
                              <InputLabel id={`expiry-type-${r.rowKey}`}>Type</InputLabel>
                              <Select
                                labelId={`expiry-type-${r.rowKey}`}
                                label="Type"
                                value={draft.expiryType}
                                onChange={(e) =>
                                  updateDraft(r.rowKey, { expiryType: e.target.value as ExpiryMode })
                                }
                              >
                                <MenuItem value="purchase">By purchase</MenuItem>
                                <MenuItem value="manual">Manual</MenuItem>
                              </Select>
                            </FormControl>
                          ) : (
                            <Typography variant="body2">
                              {r.expiryType === "manual" ? "Manual" : "By purchase"}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="left" sx={{ minWidth: 148 }}>
                          {editing && draft ? (
                            <DatePicker
                              label="Expiry"
                              format="dd/MM/yyyy"
                              value={ymdToDate(toDateOnly(effForDisplay))}
                              onChange={(newValue) => {
                                if (!draft) return
                                const ymd = newValue ? format(newValue, "yyyy-MM-dd") : ""
                                updateDraft(r.rowKey, { expiryOverride: ymd })
                              }}
                              slotProps={{
                                textField: {
                                  size: "small",
                                  fullWidth: true,
                                  sx: { maxWidth: 220 },
                                },
                              }}
                            />
                          ) : (
                            <Typography variant="body2">{formatDateUk(effForDisplay)}</Typography>
                          )}
                        </TableCell>
                        <TableCell align="center">
                          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 0.5, width: "100%" }}>
                            <IconButton
                              size="small"
                              aria-label="Decrease label quantity"
                              disabled={!editing || Boolean(r.catalogOnly)}
                              onClick={() =>
                                draft && updateDraft(r.rowKey, { labelQty: Math.max(1, (Number(draft.labelQty) || 1) - 1) })
                              }
                            >
                              <RemoveIcon fontSize="small" />
                            </IconButton>
                            <TextField
                              size="small"
                              type="number"
                              value={labelQtyVal}
                              onChange={(e) =>
                                editing && draft && updateDraft(r.rowKey, { labelQty: Math.max(1, Number(e.target.value) || 1) })
                              }
                              inputProps={{ min: 1, step: 1, style: { textAlign: "center" } }}
                              sx={{ width: 56, ...numberNoSpinnersSx }}
                              disabled={!editing || Boolean(r.catalogOnly)}
                            />
                            <IconButton
                              size="small"
                              aria-label="Increase label quantity"
                              disabled={!editing || Boolean(r.catalogOnly)}
                              onClick={() =>
                                draft && updateDraft(r.rowKey, { labelQty: (Number(draft.labelQty) || 1) + 1 })
                              }
                            >
                              <AddIcon fontSize="small" />
                            </IconButton>
                          </Box>
                        </TableCell>
                        <TableCell align="right">
                          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 0.5, flexWrap: "wrap" }}>
                            {editing ? (
                              <>
                                <Tooltip title="Save">
                                  <span>
                                    <IconButton
                                      size="small"
                                      color="primary"
                                      aria-label="Save"
                                      disabled={saving}
                                      onClick={() => saveExpiryRow(r.rowKey)}
                                    >
                                      <SaveIcon fontSize="small" />
                                    </IconButton>
                                  </span>
                                </Tooltip>
                                <Tooltip title="Cancel">
                                  <IconButton size="small" aria-label="Cancel" disabled={saving} onClick={() => cancelEdit(r.rowKey)}>
                                    <CloseIcon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              </>
                            ) : (
                              <Tooltip title="Edit">
                                <span>
                                  <IconButton
                                    size="small"
                                    aria-label="Edit"
                                    onClick={() => beginEdit(r.rowKey)}
                                  >
                                    <EditIcon fontSize="small" />
                                  </IconButton>
                                </span>
                              </Tooltip>
                            )}
                            <Tooltip title={expanded ? "Collapse row" : "Expand row"}>
                              <IconButton
                                aria-label={expanded ? "Collapse row" : "Expand row"}
                                size="small"
                                onClick={() => setExpandedByRowKey((p) => ({ ...p, [r.rowKey]: !expanded }))}
                              >
                                {expanded ? <ExpandUpIcon fontSize="small" /> : <ExpandDownIcon fontSize="small" />}
                              </IconButton>
                            </Tooltip>
                          </Box>
                        </TableCell>
                      </TableRow>

                      <TableRow>
                        <TableCell sx={{ py: 0, borderBottom: expanded ? undefined : 0 }} colSpan={colSpan}>
                          <Collapse in={expanded} timeout="auto" unmountOnExit>
                            <Box sx={{ py: 2, px: { xs: 0, sm: 1 } }}>
                              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                                Purchase date (optional), lot & days
                              </Typography>
                              <Stack direction={{ xs: "column", sm: "row" }} spacing={2} flexWrap="wrap" useFlexGap>
                                <DatePicker
                                  label="Purchase date"
                                  format="dd/MM/yyyy"
                                  value={ymdToDate(collapsePurchaseDate)}
                                  onChange={(newValue) => {
                                    if (!editing || !draft) return
                                    updateDraft(r.rowKey, {
                                      purchaseDate: newValue ? format(newValue, "yyyy-MM-dd") : "",
                                    })
                                  }}
                                  disabled={!editing || r.catalogOnly}
                                  slotProps={{
                                    textField: {
                                      size: "small",
                                      sx: { minWidth: 160 },
                                    },
                                  }}
                                />
                                <TextField
                                  size="small"
                                  label="Lot"
                                  value={collapseLot}
                                  onChange={(e) => editing && draft && updateDraft(r.rowKey, { lotCode: e.target.value })}
                                  disabled={!editing || r.catalogOnly}
                                  sx={{ minWidth: 140, flex: "1 1 140px" }}
                                />
                                <Box sx={{ minWidth: 120 }}>
                                  <Typography variant="caption" color="text.secondary" display="block">
                                    Days remaining
                                  </Typography>
                                  <Typography variant="body2">{collapseDays === null ? "—" : collapseDays}</Typography>
                                </Box>
                              </Stack>
                              {!r.catalogOnly && (
                                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
                                  Purchase date is optional. Set expiry type and date in the row above; lot and labels
                                  here, then Save.
                                </Typography>
                              )}
                              {r.catalogOnly && (
                                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1.5 }}>
                                  Not on a purchase yet — Save updates this product's expiry template. Lot and
                                  label count apply after you receive stock.
                                </Typography>
                              )}
                            </Box>
                          </Collapse>
                        </TableCell>
                      </TableRow>
                    </React.Fragment>
                  )
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

    </Box>
    </LocalizationProvider>
  )
}

export default ExpirationTrackingManagement

