"use client"

import { themeConfig } from "../../../../theme/AppTheme";
import React, { useState, useEffect, forwardRef, useImperativeHandle } from 'react'
import {
  Box,
  Typography,
  TextField,
  Button,
  Grid,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Autocomplete,
  Alert,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Menu,
  Checkbox,
  Tooltip,
  Divider,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Snackbar,
  List,
  ListItem,
  ListItemText,
  Tabs,
  Tab,
} from "@mui/material"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { DatePicker } from "@mui/x-date-pickers/DatePicker"
import { format, parse } from "date-fns"
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  Print as PrintIcon,
} from "@mui/icons-material"
import { useStock } from "../../../../backend/context/StockContext"
import type { StockCount, StockCountItem, StockPreset } from "../../../../backend/interfaces/Stock"
import StepAdjuster from "../../reusable/StepAdjuster"
import { useStockSettings } from "../../../hooks/useStockSettings"
import * as StockFunctions from "../../../../backend/functions/Stock"
import { computeStockCountMetrics, syncStockCountItemQuantities } from "../../../utils/stockCountTotals"

// TabPanel component for location tabs
interface TabPanelProps {
  children?: React.ReactNode
  index: number
  value: number
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`location-tabpanel-${index}`}
      aria-labelledby={`location-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ pt: 1 }}>{children}</Box>}
    </div>
  )
}

interface StockCountFormProps {
  stockCount?: StockCount | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: StockCount) => void
}

export interface StockCountFormRef {
  submit: () => void
  saveAsPreset: () => void
  hasItems: () => boolean
}

const StockCountForm = forwardRef<StockCountFormRef, StockCountFormProps>(({
  stockCount,
  mode,
  onSave,
}, ref) => {
  const { 
    state: stockState, 
    fetchPresetsFromDB,
    savePresetToDB,
    fetchLocations,
    refreshProducts,
  } = useStock()
  const { products, measures } = stockState
  const { stockDecimalPlaces } = useStockSettings()

  const [searchTerm, setSearchTerm] = useState<string>("")
  const [groupBy, setGroupBy] = useState<string>("none")
  const [sortBy, setSortBy] = useState<string>("name")
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>("asc")

  // Stock Items page-like column visibility (extra product metadata columns)
  const [columnsMenuAnchorEl, setColumnsMenuAnchorEl] = useState<null | HTMLElement>(null)
  const [columnConfig, setColumnConfig] = useState<Record<string, { visible: boolean; label: string }>>({
    // Mirror Stock Items columns (all hidden by default here)
    sku: { visible: false, label: "SKU" },
    barcode: { visible: false, label: "Barcode" },
    category: { visible: false, label: "Category" },
    subCategory: { visible: false, label: "Sub Category" },
    salesDivision: { visible: false, label: "Sales Division" },
    type: { visible: false, label: "Type" },
    purchaseSupplier: { visible: false, label: "Supplier" },
    purchasePrice: { visible: false, label: "Purchase Price" },
    salesPrice: { visible: false, label: "Sales Price" },
    predictedStock: { visible: false, label: "Current Stock" },
    description: { visible: false, label: "Description" },
    status: { visible: false, label: "Status" },
  })

  const extraColumnKeys = Object.keys(columnConfig)
  const visibleExtraColumnKeys = extraColumnKeys.filter((k) => columnConfig[k]?.visible)

  // Scroll sizing: keep the table as the scroll container, not the full page.
  // Note: we intentionally avoid giving the items table its own vertical scroll.

  const toggleExtraColumn = (key: string) => {
    setColumnConfig((prev) => ({ ...prev, [key]: { ...prev[key], visible: !prev[key]?.visible } }))
  }

  const setExtraColumnsPreset = (mode: "showAll" | "hideAll" | "essential") => {
    // Essential for stock count: keep the current count columns only (no extra metadata)
    if (mode === "essential" || mode === "hideAll") {
      setColumnConfig((prev) => {
        const next = { ...prev }
        for (const k of Object.keys(next)) next[k] = { ...next[k], visible: false }
        return next
      })
      return
    }
    setColumnConfig((prev) => {
      const next = { ...prev }
      for (const k of Object.keys(next)) next[k] = { ...next[k], visible: true }
      return next
    })
  }

  const productsById = React.useMemo(() => {
    const map = new Map<string, any>()
    for (const p of products || []) {
      if (p?.id) map.set(String(p.id), p)
    }
    return map
  }, [products])

  // Lookups (match Stock Items page behavior)
  const suppliersById = React.useMemo(() => {
    const map = new Map<string, any>()
    for (const s of stockState.suppliers || []) {
      if (!s) continue
      if ((s as any).id) map.set(String((s as any).id), s)
      const legacy = (s as any).legacyId
      if (legacy) map.set(String(legacy), s)
    }
    return map
  }, [stockState.suppliers])

  const categoriesById = React.useMemo(() => {
    const map = new Map<string, any>()
    for (const c of stockState.categories || []) {
      if ((c as any)?.id) map.set(String((c as any).id), c)
    }
    return map
  }, [stockState.categories])

  const subCategoriesById = React.useMemo(() => {
    const map = new Map<string, any>()
    const list = (stockState.subCategories || stockState.subcategories || []) as any[]
    for (const c of list || []) {
      if (c?.id) map.set(String(c.id), c)
    }
    return map
  }, [stockState.subCategories, stockState.subcategories])

  const salesDivisionsById = React.useMemo(() => {
    const map = new Map<string, any>()
    for (const d of stockState.salesDivisions || []) {
      if ((d as any)?.id) map.set(String((d as any).id), d)
    }
    return map
  }, [stockState.salesDivisions])

  const getSupplierName = (supplierId: string | undefined) => {
    if (!supplierId) return ""
    const s = suppliersById.get(String(supplierId))
    return String(s?.name || "")
  }

  const getCategoryName = (categoryId: string | undefined) => {
    if (!categoryId) return ""
    const c = categoriesById.get(String(categoryId))
    return String(c?.name || "")
  }

  const getSubCategoryName = (subcategoryId: string | undefined) => {
    if (!subcategoryId) return ""
    const c = subCategoriesById.get(String(subcategoryId))
    return String(c?.name || "")
  }

  const getSalesDivisionName = (salesDivisionId: string | undefined) => {
    if (!salesDivisionId) return ""
    const d = salesDivisionsById.get(String(salesDivisionId))
    return String(d?.name || "")
  }

  const getProductSupplierId = (product: any): string | undefined => {
    if (!product) return undefined
    if (product.purchase?.defaultSupplier) return product.purchase.defaultSupplier
    if (product.purchase?.supplierId) return product.purchase.supplierId
    const defaultMeasureId = product.purchase?.defaultMeasure || product.purchase?.measure
    const matchingUnit = product.purchase?.units?.find((u: any) => u?.supplierId && u?.measure === defaultMeasureId)
    if (matchingUnit?.supplierId) return matchingUnit.supplierId
    const anyUnit = product.purchase?.units?.find((u: any) => u?.supplierId)
    if (anyUnit?.supplierId) return anyUnit.supplierId
    return undefined
  }

  const formatMoneyOrBlank = (val: unknown) => {
    const num = typeof val === "number" ? val : Number(val)
    if (!Number.isFinite(num) || num === 0) return "-"
    return `£${num.toFixed(2)}`
  }

  const findMeasureById = (measureId: string) => {
    const id = String(measureId || "")
    return measures?.find((m: any) => {
      const primaryId = String(m?.id ?? "")
      const legacyId = String(m?.measureID ?? m?.measureId ?? m?.legacyId ?? "")
      return primaryId === id || legacyId === id
    })
  }

  const getDefaultMeasureIdForProduct = (product: any): string => {
    const unitMeasureIds = Array.isArray(product?.purchase?.units)
      ? product.purchase.units.map((unit: any) => String(unit?.measure || "")).filter(Boolean)
      : []

    const candidates = [
      product?.purchase?.defaultMeasure,
      product?.purchase?.measure,
      product?.purchaseMeasure,
      product?.measureId,
      product?.sale?.defaultMeasure,
      product?.salesMeasure,
      unitMeasureIds[0],
    ].map((value) => String(value || "")).filter(Boolean)

    return candidates.find((measureId) => Boolean(findMeasureById(measureId))) || candidates[0] || ""
  }

  const buildStockCountItemFromProduct = (product: any, existing?: Partial<StockCountItem>): StockCountItem => {
    const measureId = String(existing?.measureId || getDefaultMeasureIdForProduct(product))
    const measure = findMeasureById(measureId)
    const previousQuantity = getPreviousStockQuantity(product?.id || "", measureId)
    const systemQuantity = computeCurrentStockBaseUnits(product) ?? (Number(product?.predictedStock ?? product?.currentStock ?? 0) || 0)
    const countedQuantity = Number(existing?.countedQuantity ?? existing?.countedTotal ?? 0) || 0

    return syncStockCountItemQuantities({
      ...(existing as any),
      id: String(product?.id || existing?.id || ""),
      productId: String(product?.id || existing?.productId || existing?.id || ""),
      name: String(product?.name || existing?.name || ""),
      productName: String(product?.name || existing?.productName || existing?.name || ""),
      measureId,
      unitName: String(measure?.name || existing?.unitName || measureId || "Unknown Unit"),
      countedQuantity,
      countedTotal: countedQuantity,
      locationTotals: existing?.locationTotals || {},
      previousQuantity,
      systemQuantity,
      salesDivisionId: String(product?.salesDivisionId || existing?.salesDivisionId || ""),
      categoryId: String(product?.categoryId || existing?.categoryId || ""),
      subcategoryId: String(product?.subcategoryId || existing?.subcategoryId || ""),
      type: String(product?.type || existing?.type || ""),
      sku: product?.sku || "",
      barcode: product?.barcode || "",
      categoryName: product?.categoryName || product?.category || getCategoryName(product?.categoryId) || "",
      subcategoryName: product?.subcategoryName || product?.subCategory || getSubCategoryName(product?.subcategoryId) || "",
      salesDivisionName: product?.salesDivisionName || product?.salesDivision || getSalesDivisionName(product?.salesDivisionId) || "",
      description: product?.description || "",
      status: product?.status || "",
      purchaseSupplier: getSupplierName(getProductSupplierId(product)) || "",
      purchasePrice: StockFunctions.getDefaultPurchasePrice(product),
      salesPrice: StockFunctions.getDefaultSalePrice(product),
    } as any)
  }

  const getCountedQuantityForItem = (item: StockCountItem, locationId?: string): number => {
    if (locationId && locationId !== "all") {
      const total = Number(item.locationTotals?.[locationId] ?? 0)
      return Number.isFinite(total) ? total : 0
    }
    return Number(syncStockCountItemQuantities(item).countedQuantity || 0)
  }

  const getStockCountLineMetrics = (item: StockCountItem, locationId?: string) => {
    const product = productsById.get(String(item.id || item.productId || ""))
    const measureId = String(item.measureId || product?.purchase?.defaultMeasure || product?.sale?.defaultMeasure || "")
    const countedQuantity = getCountedQuantityForItem(item, locationId)
    const baseUnit = StockFunctions.getBaseUnit(measureId, measures)
    const quantityOfBaseMeasure = StockFunctions.convertToBaseUnits(countedQuantity, measureId, measures)
    const baseQuantityPerMeasure = StockFunctions.convertToBaseUnits(1, measureId, measures)
    const costPerBase = product ? StockFunctions.getProductCost(product, products, measures, measureId) : 0
    const costPerMeasure = baseQuantityPerMeasure * costPerBase
    const totalCost = countedQuantity * costPerMeasure

    return {
      baseUnit,
      quantityOfBaseMeasure,
      costPerMeasure,
      costPerBase,
      totalCost,
    }
  }

  const renderStockCountLineMetricCells = (item: StockCountItem, locationId?: string) => {
    const metrics = getStockCountLineMetrics(item, locationId)
    return (
      <>
        <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
          <Typography variant="body2">{metrics.baseUnit || "—"}</Typography>
        </TableCell>
        <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
          <Typography variant="body2">{metrics.quantityOfBaseMeasure.toFixed(stockDecimalPlaces)}</Typography>
        </TableCell>
        <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
          <Typography variant="body2">{formatMoneyOrBlank(metrics.costPerMeasure)}</Typography>
        </TableCell>
        <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
          <Typography variant="body2">{formatMoneyOrBlank(metrics.costPerBase)}</Typography>
        </TableCell>
        <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
          <Typography variant="body2">{formatMoneyOrBlank(metrics.totalCost)}</Typography>
        </TableCell>
      </>
    )
  }

  const computeCurrentStockBaseUnits = (product: any): number | null => {
    if (!product?.id) return null
    const productId = String(product.id)
    const latestCount: any = stockState.latestCounts?.[productId]
    const previousStock = Number(latestCount?.baseQuantity || 0) || 0
    const countDate = latestCount?.date ? new Date(latestCount.date) : new Date(0)

    let totalPurchases = 0
    for (const purchase of stockState.purchaseHistory || []) {
      const purchaseDate = new Date((purchase as any)?.dateOrdered || (purchase as any)?.date || 0)
      if (purchaseDate < countDate) continue
      const items = (purchase as any)?.items
      if (!Array.isArray(items)) continue
      for (const it of items) {
        if (it?.itemID === productId || it?.productId === productId) {
          totalPurchases += StockFunctions.convertToBaseUnits(it.quantity || 0, it.measureId, stockState.measures)
        }
      }
    }

    let totalSales = 0
    for (const sale of stockState.salesHistory || []) {
      const saleDate = new Date((sale as any)?.date || (sale as any)?.timestamp || 0)
      if (saleDate < countDate) continue
      if ((sale as any)?.productId === productId || (sale as any)?.itemID === productId) {
        totalSales += StockFunctions.convertToBaseUnits((sale as any)?.quantity || 0, (sale as any)?.measureId, stockState.measures)
      }
    }

    const existing = Number(product.predictedStock ?? product.currentStock)
    if (Number.isFinite(existing) && existing !== 0) return existing
    return previousStock + totalPurchases - totalSales
  }

  const getProductMetaValue = (productId: string, key: string): string => {
    const p: any = productsById.get(String(productId))
    if (!p) return ""
    switch (key) {
      case "sku":
        return String(p.sku || p.id || "")
      case "barcode":
        return String(p.barcode || "")
      case "category":
        return String(p.categoryName || getCategoryName(p.categoryId) || "")
      case "subCategory":
        return String(p.subcategoryName || getSubCategoryName(p.subcategoryId) || "")
      case "salesDivision":
        return String(p.salesDivisionName || getSalesDivisionName(p.salesDivisionId) || "")
      case "type":
        return String(p.type || "")
      case "purchaseSupplier":
        return getSupplierName(getProductSupplierId(p)) || "No Supplier"
      case "purchasePrice":
        return formatMoneyOrBlank(StockFunctions.getDefaultPurchasePrice(p))
      case "salesPrice":
        return formatMoneyOrBlank(StockFunctions.getDefaultSalePrice(p))
      case "predictedStock": {
        const v = computeCurrentStockBaseUnits(p)
        return v == null ? "" : Number(v).toFixed(stockDecimalPlaces)
      }
      case "description":
        return String(p.description || "")
      case "status":
        // Stock Items page computes status; here we fall back to product status if present.
        return String(p.status || "")
      default:
        return ""
    }
  }
  
  // Locations and tabs state
  const [locations, setLocations] = useState<any[]>([])
  const [activeTab, setActiveTab] = useState<number>(0)
  
  // Presets state
  const [presets, setPresets] = useState<StockPreset[]>([])
  const [selectedPreset, setSelectedPreset] = useState<string>("")
  const [, setIsPresetSelected] = useState<boolean>(false)
  const [pendingPresetId, setPendingPresetId] = useState<string>("")
  
  // Dialog states
  const [showSavePresetDialog, setShowSavePresetDialog] = useState<boolean>(false)
  const [presetNameInput, setPresetNameInput] = useState<string>("")
  const [showMissingItemsDialog, setShowMissingItemsDialog] = useState<boolean>(false)
  const [missingItems, setMissingItems] = useState<any[]>([])
  
  // Notifications
  const [notification, setNotification] = useState<{
    open: boolean
    message: string
    severity: "success" | "error" | "info" | "warning"
  }>({
    open: false,
    message: "",
    severity: "info",
  })

  // Stock count state
  const [stockCountData, setStockCountData] = useState<StockCount>({
    date: new Date().toISOString().split("T")[0],
    dateUK: new Date().toISOString().split("T")[0],
    status: "Awaiting Submission",
    items: [],
    reference: "", // Add reference field
    description: "", // Add description field
    presetName: "",
    notes: "",
    locations: {}, // Location-based items structure
  })

  const [validationErrors, setValidationErrors] = useState<{
    items?: string
    date?: string
    reference?: string
  }>({})

  const isReadOnly = mode === 'view'

  const normalizeDateForDateInput = (raw: any): string => {
    if (!raw) return new Date().toISOString().split("T")[0]
    if (raw instanceof Date && !Number.isNaN(raw.getTime())) return raw.toISOString().split("T")[0]
    const s = String(raw).trim()
    if (!s) return new Date().toISOString().split("T")[0]
    // Already ISO-ish (yyyy-MM-dd or yyyy-MM-ddTHH:mm...)
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
    // UK format dd/MM/yyyy (from older saved counts / tables)
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s)
    if (m) return `${m[3]}-${m[2]}-${m[1]}`
    // Last resort: try Date parsing
    const d = new Date(s)
    if (!Number.isNaN(d.getTime())) return d.toISOString().split("T")[0]
    return new Date().toISOString().split("T")[0]
  }

  // Ensure products are loaded when form mounts
  useEffect(() => {
    if (products.length === 0) {
      refreshProducts().catch(err => console.warn('Failed to refresh products:', err))
    }
  }, [products.length, refreshProducts])

  // Load stock count data when editing - enrich items with product/measure data
  useEffect(() => {
    if (stockCount && mode !== 'create') {
      const normalizedDate = normalizeDateForDateInput((stockCount as any).date || (stockCount as any).dateUK || (stockCount as any).timestamp)
      const normalizedDateUK = normalizeDateForDateInput((stockCount as any).dateUK || (stockCount as any).date || (stockCount as any).timestamp)

      // Enrich items with product and measure names
      const enrichedItems = (stockCount.items || []).map(item => {
        const productId = item.id || item.productId || ""
        const product = products.find(p => p.id === productId)
        if (product) return buildStockCountItemFromProduct(product, item)
        const measure = findMeasureById(item.measureId || "")
        return syncStockCountItemQuantities({
          ...item,
          id: productId || item.id || "",
          productId: productId || item.productId || "",
          name: item.name || item.productName || "",
          productName: item.productName || item.name || "",
          measureId: item.measureId || "",
          unitName: measure?.name || item.unitName || "",
        })
      })
      
      setStockCountData({
        ...stockCount,
        // IMPORTANT: <input type="date"> must be yyyy-MM-dd (not dd/MM/yyyy)
        date: normalizedDate,
        dateUK: normalizedDateUK,
        items: enrichedItems,
      })
      if ((stockCount as any).presetId) {
        setSelectedPreset(String((stockCount as any).presetId))
        setIsPresetSelected(true)
      } else if (stockCount.presetName) {
        // Fallback: older data stored presetName only; dropdown uses ids so we can't guarantee a match.
        setIsPresetSelected(true)
      }
    }
  }, [stockCount, mode, products, measures])

  // Load presets
  useEffect(() => {
    const loadPresets = async () => {
      try {
        const presetsData = await fetchPresetsFromDB()
        setPresets(presetsData || [])
      } catch (error) {
        console.error("Error loading presets:", error)
      }
    }
    loadPresets()
  }, [fetchPresetsFromDB])

  // Load locations
  useEffect(() => {
    const loadLocations = async () => {
      try {
        const locationsData = await fetchLocations()
        setLocations(locationsData || [])
      } catch (error) {
        console.error("Error loading locations:", error)
      }
    }
    loadLocations()
  }, [fetchLocations])



  // Handle product selection
  const handleProductChange = (index: number, product: any) => {
    console.log('handleProductChange called:', { index, product })
    if (!product) return
    const existing = stockCountData.items[index]
    const nextItem = buildStockCountItemFromProduct(product, existing)

    console.log('Updating item with:', nextItem)
    updateItemInCurrentLocation(index, nextItem)
  }


  // Filter, sort, and group products based on search and options
  const getFilteredProducts = () => {
    let filtered = products || []
    console.log('getFilteredProducts - products:', products?.length, 'filtered:', filtered.length)

    // Apply search filter
    if (searchTerm) {
      const searchLower = searchTerm.toLowerCase()
      filtered = filtered.filter(product =>
        product.name.toLowerCase().includes(searchLower) ||
        product.description?.toLowerCase().includes(searchLower) ||
        product.sku?.toLowerCase().includes(searchLower)
      )
    }

    // Apply sorting
    filtered.sort((a, b) => {
      let aValue = ""
      let bValue = ""

      switch (sortBy) {
        case "name":
          aValue = a.name || ""
          bValue = b.name || ""
          break
        case "category":
          aValue = a.categoryName || a.category || ""
          bValue = b.categoryName || b.category || ""
          break
        case "subcategory":
          aValue = a.subcategoryName || a.subCategory || ""
          bValue = b.subcategoryName || b.subCategory || ""
          break
        case "salesDivision":
          aValue = a.salesDivisionName || a.salesDivision || ""
          bValue = b.salesDivisionName || b.salesDivision || ""
          break
        case "type":
          aValue = a.type || ""
          bValue = b.type || ""
          break
        default:
          aValue = a.name || ""
          bValue = b.name || ""
      }

      if (sortDirection === "asc") {
        return aValue.localeCompare(bValue)
      } else {
        return bValue.localeCompare(aValue)
      }
    })

    return filtered
  }

  // Group products based on the selected grouping option
  const getGroupedProducts = () => {
    const filteredProducts = getFilteredProducts()
    
    if (groupBy === "none") {
      return { "All Products": filteredProducts }
    }

    const grouped: Record<string, any[]> = {}
    
    filteredProducts.forEach(product => {
      let groupKey = "Uncategorized"
      
      switch (groupBy) {
        case "salesDivision":
          groupKey = product.salesDivisionName || product.salesDivision || "Uncategorized"
          break
        case "category":
          groupKey = product.categoryName || product.category || "Uncategorized"
          break
        case "subcategory":
          groupKey = product.subcategoryName || product.subCategory || "Uncategorized"
          break
      }
      
      if (!grouped[groupKey]) {
        grouped[groupKey] = []
      }
      grouped[groupKey].push(product)
    })
    
    // Sort groups by sales division first, then by category
    const sortedGroups: Record<string, any[]> = {}
    const groupEntries = Object.entries(grouped)
    
    // Sort groups alphabetically, but put "Uncategorized" at the end
    groupEntries.sort(([a], [b]) => {
      if (a === "Uncategorized") return 1
      if (b === "Uncategorized") return -1
      return a.localeCompare(b)
    })
    
    groupEntries.forEach(([key, value]) => {
      sortedGroups[key] = value
    })
    
    return sortedGroups
  }

  const escapeHtml = (val: unknown) => {
    const s = String(val ?? "")
    return s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;")
  }

  const handlePrint = () => {
    const items: StockCountItem[] = stockCountData.items || []
    const groupedProducts = getGroupedProducts()
    const filteredProducts = getFilteredProducts()
    const filteredProductIds = new Set(filteredProducts.map((p: any) => String(p.id)))

    const visibleCols = [
      { key: "product", label: "Product" },
      ...visibleExtraColumnKeys.map((k) => ({ key: k, label: columnConfig[k]?.label || k })),
      { key: "measure", label: "Measure" },
      { key: "previous", label: "Previous" },
      { key: "count", label: "Count" },
      { key: "baseUom", label: "Base UOM" },
      { key: "qtyBase", label: "Qty Base" },
      { key: "costPerMeasure", label: "Cost/Measure" },
      { key: "costPerBase", label: "Cost/Base" },
      { key: "totalCost", label: "Total Cost" },
    ]

    const filterSummary = [
      `Search: ${searchTerm || "-"}`,
      `Group: ${groupBy === "none" ? "None" : groupBy}`,
      `Sort: ${sortBy} (${sortDirection})`,
      `Columns: ${visibleExtraColumnKeys.length ? visibleExtraColumnKeys.map((k) => columnConfig[k]?.label || k).join(", ") : "Current only"}`,
      `Printed: ${new Date().toLocaleString()}`,
    ].join(" | ")

    const renderItemsTableHtml = () => {
      const colCount = visibleCols.length
      const thead = `<thead><tr>${visibleCols.map((c) => `<th>${escapeHtml(c.label)}</th>`).join("")}</tr></thead>`

      // Build items ordered by the currently filtered + sorted products list.
      const itemById = new Map<string, StockCountItem[]>()
      const blankItems: StockCountItem[] = []
      for (const it of items) {
        const id = String((it as any)?.id || "")
        if (!id) {
          if (!searchTerm) blankItems.push(it)
          continue
        }
        if (!filteredProductIds.has(id)) continue
        const arr = itemById.get(id) || []
        arr.push(it)
        itemById.set(id, arr)
      }

      const bodyRows: string[] = []
      for (const [groupName, groupProducts] of Object.entries(groupedProducts)) {
        const rowsForGroup: StockCountItem[] = []
        for (const p of groupProducts as any[]) {
          const pid = String(p?.id || "")
          const matches = itemById.get(pid)
          if (matches?.length) rowsForGroup.push(...matches)
        }

        // Match on-screen behavior: hide groups with no items when grouping is active.
        if (groupBy !== "none" && rowsForGroup.length === 0) continue

        if (groupBy !== "none") {
          bodyRows.push(`<tr class="group"><td colspan="${colCount}">${escapeHtml(groupName)}</td></tr>`)
        }

        for (const it of rowsForGroup) {
          const pid = String((it as any)?.id || "")
          const metrics = getStockCountLineMetrics(it, "all")
          const cells: string[] = []
          cells.push(`<td>${escapeHtml((it as any)?.name || "")}</td>`)
          for (const k of visibleExtraColumnKeys) {
            cells.push(`<td>${escapeHtml(pid ? getProductMetaValue(pid, k) : "")}</td>`)
          }
          cells.push(`<td>${escapeHtml((it as any)?.unitName || "")}</td>`)
          cells.push(`<td class="num">${escapeHtml(Number((it as any)?.previousQuantity || 0).toFixed(stockDecimalPlaces))}</td>`)
          cells.push(`<td class="blank"><div class="blankBox"></div></td>`)
          cells.push(`<td>${escapeHtml(metrics.baseUnit || "")}</td>`)
          cells.push(`<td class="num">${escapeHtml(metrics.quantityOfBaseMeasure.toFixed(stockDecimalPlaces))}</td>`)
          cells.push(`<td class="num">${escapeHtml(formatMoneyOrBlank(metrics.costPerMeasure))}</td>`)
          cells.push(`<td class="num">${escapeHtml(formatMoneyOrBlank(metrics.costPerBase))}</td>`)
          cells.push(`<td class="num">${escapeHtml(formatMoneyOrBlank(metrics.totalCost))}</td>`)
          bodyRows.push(`<tr>${cells.join("")}</tr>`)
        }
      }

      if (blankItems.length) {
        bodyRows.push(`<tr class="group"><td colspan="${colCount}">Manual / New items</td></tr>`)
        for (const it of blankItems) {
          const metrics = getStockCountLineMetrics(it, "all")
          const cells: string[] = []
          cells.push(`<td>${escapeHtml((it as any)?.name || "")}</td>`)
          for (const _k of visibleExtraColumnKeys) cells.push(`<td></td>`)
          cells.push(`<td>${escapeHtml((it as any)?.unitName || "")}</td>`)
          cells.push(`<td class="num">${escapeHtml(Number((it as any)?.previousQuantity || 0).toFixed(stockDecimalPlaces))}</td>`)
          cells.push(`<td class="blank"><div class="blankBox"></div></td>`)
          cells.push(`<td>${escapeHtml(metrics.baseUnit || "")}</td>`)
          cells.push(`<td class="num">${escapeHtml(metrics.quantityOfBaseMeasure.toFixed(stockDecimalPlaces))}</td>`)
          cells.push(`<td class="num">${escapeHtml(formatMoneyOrBlank(metrics.costPerMeasure))}</td>`)
          cells.push(`<td class="num">${escapeHtml(formatMoneyOrBlank(metrics.costPerBase))}</td>`)
          cells.push(`<td class="num">${escapeHtml(formatMoneyOrBlank(metrics.totalCost))}</td>`)
          bodyRows.push(`<tr>${cells.join("")}</tr>`)
        }
      }

      // If filters remove all rows, still show an empty table with headers.
      if (!bodyRows.length && filteredProducts.length === 0 && items.length) {
        bodyRows.push(`<tr><td colspan="${colCount}" style="text-align:center;color:#666;">No items match current filters</td></tr>`)
      }

      return `<table>${thead}<tbody>${bodyRows.join("")}</tbody></table>`
    }

    const sections = [
      ...locations.map((loc) => ({ title: loc?.name ? String(loc.name) : "Location" })),
      { title: "No Location" },
    ]

    const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Stock Count Print</title>
    <style>
      :root { --border:#d9d9d9; --muted:#666; --group:#0f1f2e; }
      * { box-sizing: border-box; }
      body { font-family: Arial, sans-serif; margin: 24px; color: #111; }
      .meta { margin: 0 0 14px; font-size: 12px; color: var(--muted); }
      .section { break-inside: avoid; page-break-inside: avoid; margin: 18px 0 28px; }
      h1 { font-size: 18px; margin: 0 0 6px; }
      h2 { font-size: 14px; margin: 0 0 10px; padding: 6px 10px; background: #f3f4f6; border: 1px solid var(--border); }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid var(--border); padding: 6px 8px; font-size: 11px; vertical-align: top; }
      th { background: #fafafa; text-align: left; white-space: nowrap; }
      td.num { text-align: right; white-space: nowrap; }
      tr.group td { background: var(--group); color: #fff; font-weight: bold; text-align: center; }
      td.blank { width: 110px; }
      .blankBox { height: 18px; border: 1px solid #111; }
      @media print {
        body { margin: 10mm; }
        .section { page-break-after: always; }
        .section:last-child { page-break-after: auto; }
      }
    </style>
  </head>
  <body>
    <h1>Stock Count</h1>
    <div class="meta">${escapeHtml(filterSummary)}</div>
    ${sections.map((s) => `<div class="section"><h2>${escapeHtml(s.title)}</h2>${renderItemsTableHtml()}</div>`).join("")}
    <script>window.addEventListener('load', () => { window.print(); });</script>
  </body>
</html>`

    const w = window.open("", "_blank", "noopener,noreferrer")
    if (!w) {
      showNotification("Popup blocked — allow popups to print.", "warning")
      return
    }
    w.document.open()
    w.document.write(html)
    w.document.close()
  }


  // Load all products for full count
  const loadAllProducts = () => {
    const items: StockCountItem[] = products.map(product => buildStockCountItemFromProduct(product))
    setStockCountData(prev => ({ ...prev, items }))
    setNotification({
      open: true,
      message: `Loaded ${items.length} products for full count`,
      severity: "success"
    })
  }

  const handleLoadPresetWithoutMissingItems = () => {
    const preset = presets.find((p) => p.id === pendingPresetId)
    if (!preset) {
      setShowMissingItemsDialog(false)
      return
    }
    buildItemsFromPreset(preset, "skipMissing")
  }

  const handleLoadPresetWithMissingPlaceholders = () => {
    const preset = presets.find((p) => p.id === pendingPresetId)
    if (!preset) {
      setShowMissingItemsDialog(false)
      return
    }
    buildItemsFromPreset(preset, "includeMissingPlaceholders")
  }

  const handleSubmit = (event?: React.FormEvent) => {
    if (event) {
      event.preventDefault()
    }
    
    // Enhanced validation
    const errors: any = {}
    
    if (!stockCountData.reference?.trim()) {
      errors.reference = 'Stock count reference is required'
    }

    // Check if there are items
    if (stockCountData.items.length === 0) {
      errors.items = "At least one item is required"
    }

    const items = stockCountData.items || []
    const hasRowWithoutProduct = items.some((item) => {
      const productId = String(item.id || item.productId || "").trim()
      return !productId
    })
    if (items.length > 0 && hasRowWithoutProduct) {
      errors.items = "Every row must include a product"
    }

    const totalCounted = items.reduce((sum, item) => {
      const productId = String(item.id || item.productId || "").trim()
      if (!productId) return sum
      const quantity = Number(item.countedQuantity ?? (item as any).quantity ?? 0)
      return sum + (Number.isFinite(quantity) ? quantity : 0)
    }, 0)
    if (items.length > 0 && totalCounted <= 0) {
      errors.items = errors.items
        ? `${errors.items}. Total counted quantity must be greater than 0`
        : "Total counted quantity must be greater than 0"
    }

    const validItems = items.filter((item) => {
      const productId = String(item.id || item.productId || "").trim()
      return !!productId
    })
    
    if (!stockCountData.date) {
      errors.date = "Date is required"
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors)
      return
    }

    const { items: normalizedItems, itemCount, totalValue } = computeStockCountMetrics(
      validItems,
      products,
      measures,
    )

    const submitData = {
      ...stockCountData,
      items: normalizedItems,
      itemCount,
      totalValue,
    }

    setValidationErrors({})
    onSave(submitData)
  }

  // Expose functions to parent component
  useImperativeHandle(ref, () => ({
    submit: () => handleSubmit(),
    saveAsPreset: () => setShowSavePresetDialog(true),
    hasItems: () => stockCountData.items.length > 0
  }))

  const handleInputChange = (field: keyof StockCount, value: any) => {
    setStockCountData(prev => ({
      ...prev,
      [field]: value
    }))
  }


  // Helper function to get previous stock quantity for a product
  const getPreviousStockQuantity = (productId: string, measureId: string) => {
    if (!productId || !measureId || !stockState.latestCounts) return 0
    
    const latestCount = stockState.latestCounts[productId]
    if (!latestCount) return 0
    
    // Get the base quantity from the latest count
    const baseQuantity = latestCount.baseQuantity || 0
    
    // Convert to the selected measure if needed
    if (measureId && measures) {
      const measure = measures.find(m => m.id === measureId)
      if (measure) {
        // Convert from base units to the selected measure
        const measureQuantity = Number(measure.quantity) || 1
        if (measureQuantity > 0) {
          let convertedQuantity = baseQuantity / measureQuantity
          
          // Handle base unit conversions
          const unit = String(measure.unit || '').toLowerCase().trim()
          if (unit === "kg") {
            convertedQuantity /= 1000
          } else if (unit === "l" || unit === "litre" || unit === "liter") {
            convertedQuantity /= 1000
          }
          
          return convertedQuantity
        }
      }
    }
    
    return baseQuantity
  }

  // Helper function to get available measures for a specific product
  const getAvailableMeasuresForProduct = (productId: string) => {
    if (!productId || !products || !measures) return []
    
    const product = products.find(p => p.id === productId)
    if (!product) return []

    let purchaseMeasureIds: string[] = []
    
    if (product.purchase?.units) {
      purchaseMeasureIds = product.purchase.units.map(unit => unit.measure).filter(Boolean)
    }

    const defaultCandidates = [
      product.purchase?.defaultMeasure,
      product.purchase?.measure,
      (product as any).purchaseMeasure,
      product.measureId,
    ].map((value) => String(value || "")).filter(Boolean)
    purchaseMeasureIds = Array.from(new Set([...defaultCandidates, ...purchaseMeasureIds]))
    
    const availableMeasures = purchaseMeasureIds
      .map((measureId) => findMeasureById(measureId))
      .filter((measure): measure is NonNullable<typeof measure> => Boolean(measure))
    
    return availableMeasures
  }

  // Helper functions for location-based stock counts
  const getCurrentLocationId = () => {
    if (activeTab === 0) return "all" // "All Locations" tab
    if (activeTab === locations.length + 1) return "no-location" // "No Location" tab
    return locations[activeTab - 1]?.id || ""
  }

  const getCurrentLocationItems = () => {
    // Return universal items list - same items across all locations
    return stockCountData.items || []
  }


  const addItemToCurrentLocation = () => {
    const newItem = {
      id: "",
      name: "",
      measureId: "",
      unitName: "",
      countedQuantity: 0,
      countedTotal: 0,
      locationTotals: {}, // Initialize location-specific totals
      previousQuantity: 0,
      salesDivisionId: "",
      categoryId: "",
      subcategoryId: "",
      type: "",
    }
    
    // Add to universal items list
    setStockCountData(prev => ({
      ...prev,
      items: [...prev.items, newItem]
    }))
  }

  const removeItemFromCurrentLocation = (index: number) => {
    const locationId = getCurrentLocationId()
    if (locationId === "all") {
      // For "All Locations" tab, we don't allow direct item removal
      return
    }
    
    // Remove from universal items list
    setStockCountData(prev => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== index)
    }))
  }

  const updateItemInCurrentLocation = (index: number, changes: Partial<StockCountItem>) => {
    const locationId = getCurrentLocationId()
    if (locationId === "all") {
      // For "All Locations" tab, we don't allow direct item updates
      return
    }
    
    // Update universal items list
    setStockCountData((prev) => {
      const updatedItems = [...prev.items]
      updatedItems[index] = syncStockCountItemQuantities({ ...updatedItems[index], ...changes })

      return {
        ...prev,
        items: updatedItems,
      }
    })
  }


  // Show notification
  const showNotification = (message: string, severity: "success" | "error" | "info" | "warning") => {
    setNotification({
      open: true,
      message,
      severity,
    })
  }

  // Save preset functionality
  const handleSavePreset = async () => {
    if (!presetNameInput.trim()) {
      showNotification("Please enter a preset name", "warning")
      return
    }

    if (stockCountData.items.length === 0) {
      showNotification("Please add items before saving preset", "warning")
      return
    }

    const validPresetItems = (stockCountData.items || []).filter((it) => String(it.id || "").trim() && String(it.measureId || "").trim())
    if (validPresetItems.length === 0) {
      showNotification("Preset needs at least one row with a product and measure", "warning")
      return
    }
    if (validPresetItems.length !== (stockCountData.items || []).length) {
      showNotification("Some rows are missing product/measure and will be skipped in the preset", "info")
    }

    const presetData = {
      name: presetNameInput.trim(),
      items: validPresetItems.map((item, index) => ({
        index,
        itemID: item.id,
        unitID: item.measureId,
      })),
    }

    try {
      await savePresetToDB(presetData)
      showNotification("Preset saved successfully!", "success")
      
      // Refresh presets
      const updatedPresets = await fetchPresetsFromDB()
      setPresets(updatedPresets || [])
      
      // Close dialog and reset
      setShowSavePresetDialog(false)
      setPresetNameInput("")
    } catch (error) {
      console.error("Error saving preset:", error)
      showNotification("Failed to save preset. Please try again.", "error")
    }
  }

  // Check for missing items when loading preset
  const checkForMissingItems = (presetItems: any[]) => {
    const missing: any[] = []
    
    presetItems.forEach(presetItem => {
      const product = products?.find(p => p.id === presetItem.itemID)
      const measure = measures?.find(m => m.id === presetItem.unitID)
      
      if (!product) {
        missing.push({
          type: 'product',
          id: presetItem.itemID,
          name: 'Unknown Product'
        })
      } else if (!measure) {
        missing.push({
          type: 'measure',
          id: presetItem.unitID,
          name: 'Unknown Measure'
        })
      } else {
        // Check if the measure is available for purchase on this product
        const availableMeasures = getAvailableMeasuresForProduct(product.id)
        const isMeasureAvailable = availableMeasures.some(m => m.id === presetItem.unitID)
        
        if (!isMeasureAvailable) {
          missing.push({
            type: 'measure_not_available',
            id: presetItem.unitID,
            name: `${measure.name} (not available for purchase on ${product.name})`
          })
        }
      }
    })
    
    return missing
  }

  const buildItemsFromPreset = (preset: StockPreset, mode: "skipMissing" | "includeMissingPlaceholders") => {
    const presetItems = (preset.items || []).map((it: any) => {
      const product = products?.find((p) => p.id === it.itemID)
      const measure = measures?.find((m) => m.id === it.unitID)

      const availableMeasures = product ? getAvailableMeasuresForProduct(product.id) : []
      const isMeasureAvailable = product && measure ? availableMeasures.some((m) => m.id === it.unitID) : false

      const productMissing = !product
      const measureMissing = !measure
      const measureNotAvailable = Boolean(product && measure && !isMeasureAvailable)

      if (mode === "skipMissing" && (productMissing || measureMissing || measureNotAvailable)) {
        return null
      }

      // Placeholders when missing: keep the row but allow user to pick valid values.
      const measureId = !measureMissing && !measureNotAvailable ? String(it.unitID || "") : ""
      const unitName = measureId ? (measures?.find((m) => m.id === measureId)?.name || "") : ""

      return {
        id: productMissing ? "" : String(it.itemID || ""),
        name: product?.name || "",
        measureId,
        unitName,
        countedQuantity: 0,
        countedTotal: 0,
        locationTotals: {},
        previousQuantity: 0,
        salesDivisionId: product?.salesDivisionId || "",
        categoryId: product?.categoryId || "",
        subcategoryId: product?.subcategoryId || "",
        type: product?.type || "",
      } as StockCountItem
    }).filter(Boolean) as StockCountItem[]

    setStockCountData((prev) => ({
      ...prev,
      items: presetItems,
      presetId: preset.id || "",
      presetName: preset.name,
    }))
    setIsPresetSelected(true)
    setSelectedPreset(preset.id || "")
    setPendingPresetId("")
    setShowMissingItemsDialog(false)
    showNotification(`Loaded preset: ${preset.name}`, "success")
  }

  // Load preset with missing items check
  const loadPresetWithCheck = async (presetId: string) => {
    if (!presetId) return

    try {
      const preset = presets.find(p => p.id === presetId)
      if (!preset || !preset.items) return

      // Check for missing items
      const missing = checkForMissingItems(preset.items)
      
      if (missing.length > 0) {
        setMissingItems(missing)
        setShowMissingItemsDialog(true)
        setPendingPresetId(presetId)
        return
      }

      buildItemsFromPreset(preset, "skipMissing")
    } catch (error) {
      console.error("Error loading preset:", error)
      showNotification("Failed to load preset", "error")
    }
  }

  const flatTableContainerSx = {
    width: "100%",
    minWidth: 0,
    overflowX: "auto" as const,
    bgcolor: "transparent",
    boxShadow: "none",
    border: "none",
    borderRadius: 0,
  }

  return (
    <Box sx={{ width: "100%", maxWidth: "1200px" }}>
        <form onSubmit={handleSubmit}>
          <Box sx={{ py: 1 }}>
            <Grid container spacing={1.5} alignItems="flex-start">

              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Reference"
                  value={stockCountData.reference || ""}
                  onChange={(e) => handleInputChange('reference', e.target.value)}
                  error={!!validationErrors.reference}
                  helperText={validationErrors.reference}
                  disabled={isReadOnly}
                  placeholder="e.g., SC-2024-001"
                />
              </Grid>

              <Grid item xs={12} sm={4}>
                <LocalizationProvider dateAdapter={AdapterDateFns}>
                  <DatePicker
                    label="Date"
                    format="dd/MM/yyyy"
                    value={
                      stockCountData.dateUK
                        ? parse(String(stockCountData.dateUK).slice(0, 10), "yyyy-MM-dd", new Date())
                        : null
                    }
                    onChange={(date) => {
                      if (!date || Number.isNaN(date.getTime())) return
                      // Use local calendar date (avoid UTC shift that can land on the previous day)
                      handleInputChange("dateUK" as any, format(date, "yyyy-MM-dd"))
                    }}
                    disabled={isReadOnly}
                    slotProps={{
                      textField: {
                        fullWidth: true,
                        InputLabelProps: { shrink: true },
                        error: !!validationErrors.date,
                        helperText: validationErrors.date,
                        required: true,
                      } as any,
                    }}
                  />
                </LocalizationProvider>
              </Grid>



              <Grid item xs={12} sm={4}>
                <FormControl fullWidth>
                  <InputLabel>Load from Preset</InputLabel>
                  <Select
                    value={selectedPreset}
                    label="Load from Preset"
                    onChange={(e) => {
                      setSelectedPreset(e.target.value)
                      loadPresetWithCheck(e.target.value)
                    }}
                    disabled={isReadOnly}
                  >
                    <MenuItem value="">None</MenuItem>
                    {presets.map((preset) => (
                      <MenuItem key={preset.id} value={preset.id}>
                        {preset.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>

              {/* Search, Filter, Sort, and Group Options */}
              <Grid item xs={12}>
                <Box
                  sx={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 1,
                    alignItems: "center",
                    mb: 2,
                  }}
                >
                  {/* Search Bar */}
                <TextField
                    label="Search Products"
                    placeholder="Search by name, SKU, or description..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    sx={{ minWidth: { xs: "100%", sm: 260 } }}
                  />

                  {/* Group By Dropdown */}
                  <FormControl sx={{ minWidth: '150px' }}>
                    <InputLabel>Group By</InputLabel>
                    <Select
                      value={groupBy}
                      onChange={(e) => setGroupBy(e.target.value)}
                      label="Group By"
                    >
                      <MenuItem value="none">No Grouping</MenuItem>
                      <MenuItem value="salesDivision">Sales Division</MenuItem>
                      <MenuItem value="category">Category</MenuItem>
                      <MenuItem value="subcategory">Subcategory</MenuItem>
                    </Select>
                  </FormControl>

                  {/* Sort By Dropdown */}
                  <FormControl sx={{ minWidth: '150px' }}>
                    <InputLabel>Sort By</InputLabel>
                    <Select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      label="Sort By"
                    >
                      <MenuItem value="name">Product Name</MenuItem>
                      <MenuItem value="category">Category</MenuItem>
                      <MenuItem value="subcategory">Subcategory</MenuItem>
                      <MenuItem value="salesDivision">Sales Division</MenuItem>
                      <MenuItem value="type">Product Type</MenuItem>
                    </Select>
                  </FormControl>

                  {/* Sort Direction */}
                  <FormControl sx={{ minWidth: '120px' }}>
                    <InputLabel>Direction</InputLabel>
                    <Select
                      value={sortDirection}
                      onChange={(e) => setSortDirection(e.target.value as "asc" | "desc")}
                      label="Direction"
                    >
                      <MenuItem value="asc">A → Z</MenuItem>
                      <MenuItem value="desc">Z → A</MenuItem>
                    </Select>
                  </FormControl>

                  <Box sx={{ ml: { sm: "auto" }, display: "flex", gap: 1, flexWrap: "wrap" }}>
                    <Button variant="text" startIcon={<PrintIcon />} onClick={handlePrint}>
                      Print
                    </Button>
                    <Button
                      variant="text"
                      onClick={() => {
                        setSearchTerm("")
                        setGroupBy("none")
                        setSortBy("name")
                        setSortDirection("asc")
                      }}
                    >
                      Clear All
                    </Button>
                  </Box>

                  {/* Columns (like Stock Items page) */}
                  <Button variant="text" onClick={(e) => setColumnsMenuAnchorEl(e.currentTarget)} sx={{ ml: 0.5 }}>
                    Columns
                  </Button>

                  <Menu
                    anchorEl={columnsMenuAnchorEl}
                    open={Boolean(columnsMenuAnchorEl)}
                    onClose={() => setColumnsMenuAnchorEl(null)}
                    anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
                    transformOrigin={{ vertical: "top", horizontal: "right" }}
                  >
                    <MenuItem onClick={() => setExtraColumnsPreset("showAll")}>Show all columns</MenuItem>
                    <MenuItem onClick={() => setExtraColumnsPreset("hideAll")}>Hide all columns</MenuItem>
                    <MenuItem onClick={() => setExtraColumnsPreset("essential")}>Current only (default)</MenuItem>
                    <Divider />
                    {extraColumnKeys.map((key) => (
                      <MenuItem
                        key={key}
                        onClick={() => toggleExtraColumn(key)}
                        dense
                      >
                        <Checkbox checked={Boolean(columnConfig[key]?.visible)} />
                        <ListItemText primary={columnConfig[key]?.label || key} />
                      </MenuItem>
                    ))}
                  </Menu>
                </Box>
              </Grid>

              {/* Location Tabs (last row of top controls) */}
              <Grid item xs={12}>
                <Tabs
                  value={activeTab}
                  onChange={(_, newValue) => setActiveTab(newValue)}
                  aria-label="location tabs"
                  variant="scrollable"
                  scrollButtons="auto"
                  sx={{
                    mt: 0.5,
                    position: "sticky",
                    top: 0,
                    zIndex: 2,
                    bgcolor: "background.default",
                    borderBottom: 1,
                    borderColor: "divider",
                  }}
                >
                  <Tab label="All Locations" />
                  {locations.map((location) => (
                    <Tab key={location.id} label={location.name} />
                  ))}
                  <Tab label="No Location" />
                </Tabs>
              </Grid>

              {/* Stock Items Table */}
              <Grid item xs={12}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                  {!isReadOnly && (
                    <>
                      {stockCountData.countType === "full" && (
                        <Button variant="text" startIcon={<AddIcon />} onClick={loadAllProducts} sx={{ mr: 1 }}>
                          Load All Products
                        </Button>
                      )}
                    </>
                  )}
                </Box>

                {validationErrors.items && (
                  <Alert severity="error" sx={{ mb: 2 }}>
                    {validationErrors.items}
                  </Alert>
                )}

                <Box sx={{ width: '100%' }}>
                  {/* All Locations Tab */}
                  <TabPanel value={activeTab} index={0}>
                <TableContainer sx={flatTableContainerSx}>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Product</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Measure</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Previous</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Total</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Base UOM</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Qty Base</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Cost/Measure</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Cost/Base</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Total Cost</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                            {(() => {
                              const allItems = getCurrentLocationItems()
                              const groupedItems = getGroupedProducts()
                              
                              return Object.entries(groupedItems).map(([groupName, groupProducts]) => {
                                // Only show groups that have items in the current stock count
                                const hasItemsInGroup = allItems.some(item => 
                                  groupProducts.some(p => p.id === item.id)
                                )
                                
                                if (!hasItemsInGroup && groupBy !== "none") return null
                                
                                return (
                                  <React.Fragment key={groupName}>
                                    {/* Group Header */}
                                    {groupBy !== "none" && (
                                      <TableRow>
                                        <TableCell 
                                          colSpan={9} 
                                          sx={{ 
                                            backgroundColor: themeConfig.brandColors.navy, 
                                            color: themeConfig.brandColors.offWhite,
                                            fontWeight: 'bold',
                                            textAlign: 'center',
                                            py: 1
                                          }}
                                        >
                                          {groupName}
                                        </TableCell>
                                      </TableRow>
                                    )}
                                    
                                    {/* Group Items */}
                                    {allItems.map((item, index) => {
                                      // Check if this item belongs to the current group
                                      const itemProduct = groupProducts.find(p => p.id === item.id)
                                      if (!itemProduct && groupBy !== "none") return null
                                      
                                      return (
                                        <TableRow key={`all-${item.id || 'new'}-${index}`}>
                                          <TableCell sx={{ textAlign: 'center' }}>
                                            <Typography variant="body2">{item.name || "N/A"}</Typography>
                                          </TableCell>
                                          <TableCell sx={{ textAlign: 'center' }}>
                                            <Typography variant="body2">{item.unitName || "N/A"}</Typography>
                                          </TableCell>
                                          <TableCell sx={{ textAlign: 'center' }}>
                                            <Typography variant="body2">{(item.previousQuantity || 0).toFixed(stockDecimalPlaces)}</Typography>
                                          </TableCell>
                                          <TableCell sx={{ textAlign: 'center' }}>
                                            <Typography variant="body2">
                                              {(() => {
                                                // Calculate total across all locations including "No Location"
                                                if (item.locationTotals) {
                                                  const totalAcrossLocations = Object.values(item.locationTotals).reduce((sum, total) => sum + (total || 0), 0)
                                                  return totalAcrossLocations.toFixed(stockDecimalPlaces)
                                                }
                                                return (item.countedTotal || 0).toFixed(stockDecimalPlaces)
                                              })()}
                                            </Typography>
                                          </TableCell>
                                          {renderStockCountLineMetricCells(item, "all")}
                                        </TableRow>
                                      )
                                    })}
                                  </React.Fragment>
                                )
                              })
                            })()}
                          </TableBody>
                        </Table>
                      </TableContainer>
                  </TabPanel>

                  {/* Individual Location Tabs */}
                  {locations.map((location, locationIndex) => (
                    <TabPanel key={location.id} value={activeTab} index={locationIndex + 1}>
                        <TableContainer sx={flatTableContainerSx}>
                          <Table 
                            size="small"
                            sx={{ 
                              tableLayout: 'auto', 
                              width: '100%',
                              minWidth: 900
                            }}
                          >
                            <TableHead>
                              <TableRow>
                                <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Product</TableCell>
                                {visibleExtraColumnKeys.map((key) => (
                                  <TableCell key={key} sx={{ textAlign: "center", whiteSpace: "nowrap" }}>
                                    {columnConfig[key]?.label || key}
                                  </TableCell>
                                ))}
                                <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Measure</TableCell>
                                <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Counting</TableCell>
                                <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Total</TableCell>
                                <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Base UOM</TableCell>
                                <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Qty Base</TableCell>
                                <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Cost/Measure</TableCell>
                                <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Cost/Base</TableCell>
                                <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Total Cost</TableCell>
                                {!isReadOnly && <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Actions</TableCell>}
                              </TableRow>
                            </TableHead>
                            <TableBody>
                              {(() => {
                                const items = getCurrentLocationItems()
                                const groupedItems = getGroupedProducts()
                                
                                return Object.entries(groupedItems).map(([groupName, groupProducts]) => {
                                  // Only show groups that have items in the current stock count
                                  const hasItemsInGroup = items.some(item => 
                                    groupProducts.some(p => p.id === item.id)
                                  )
                                  
                                  if (!hasItemsInGroup && groupBy !== "none") return null
                                  
                                  return (
                                    <React.Fragment key={groupName}>
                                      {/* Group Header */}
                                      {groupBy !== "none" && (
                                        <TableRow>
                                          <TableCell 
                                            colSpan={(isReadOnly ? 9 : 10) + visibleExtraColumnKeys.length}
                                            sx={{ 
                                              backgroundColor: themeConfig.brandColors.navy, 
                                              color: themeConfig.brandColors.offWhite,
                                              fontWeight: 'bold',
                                              textAlign: 'center',
                                              py: 1
                                            }}
                                          >
                                            {groupName}
                                          </TableCell>
                                        </TableRow>
                                      )}
                                      
                                      {/* Group Items */}
                                      {items.map((item, index) => {
                                        // Check if this item belongs to the current group
                                        const itemProduct = groupProducts.find(p => p.id === item.id)
                                        if (!itemProduct && groupBy !== "none") return null
                                        
                                        return (
                                          <TableRow
                                            key={`${location.id}-${item.id || 'new'}-${index}`}
                                            sx={{
                                              "& td": { py: 0.75, px: 1 },
                                            }}
                                          >
                                            <TableCell sx={{ 
                                              textAlign: 'center',
                                              width: 'auto',
                                              minWidth: 'fit-content',
                                              maxWidth: 'none',
                                              overflow: 'visible',
                                              padding: '6px'
                                            }}>
                            <Autocomplete
                              size="small"
                              options={getFilteredProducts()}
                              getOptionLabel={(option) => option.name || ""}
                              isOptionEqualToValue={(option, value) => option.id === value.id}
                                                value={item.id && item.name ? getFilteredProducts().find(p => p.id === item.id) || null : null}
                                                groupBy={(option) => {
                                                  if (groupBy === "none") return ""
                                                  
                                                  switch (groupBy) {
                                                    case "salesDivision":
                                                      return option.salesDivisionName || option.salesDivision || "Uncategorized"
                                                    case "category":
                                                      return option.categoryName || option.category || "Uncategorized"
                                                    case "subcategory":
                                                      return option.subcategoryName || option.subCategory || "Uncategorized"
                                                    default:
                                                      return ""
                                                  }
                                                }}
                                                onChange={(_, newValue) => {
                                                  console.log('Autocomplete onChange:', { index, newValue, currentItem: item })
                                                  handleProductChange(index, newValue)
                                                }}
                              disabled={isReadOnly}
                              renderInput={(params) => (
                                                  <TextField 
                                                    {...params} 
                                                    placeholder="Select product"
                                                    sx={{
                                                      '& .MuiInputBase-input': {
                                                        fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                                                      }
                                                    }}
                                                  />
                                                )}
                                                sx={{ 
                                                  width: '100%',
                                                  minWidth: { xs: "160px", sm: "220px" },
                                                  '& .MuiAutocomplete-inputRoot': {
                                                    fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                                                  }
                                                }}
                            />
                          </TableCell>
                                            {visibleExtraColumnKeys.map((key) => (
                                              <TableCell key={key} sx={{ textAlign: "center", whiteSpace: "nowrap" }}>
                                                <Typography variant="body2" noWrap>
                                                  {getProductMetaValue(item.id || "", key) || "—"}
                                                </Typography>
                                              </TableCell>
                                            ))}
                                            <TableCell sx={{ textAlign: 'center', whiteSpace: "nowrap" }}>
                            {!isReadOnly ? (
                                                <FormControl 
                                size="small"
                                                  sx={{ 
                                                    width: 'auto',
                                                    minWidth: 'fit-content',
                                                    maxWidth: '100%'
                                                  }}
                                                >
                                                  <Select
                                                    value={item.measureId || ""}
                                                    onChange={(e) => {
                                                      const selectedMeasure = getAvailableMeasuresForProduct(item.id).find(m => m.id === e.target.value)
                                                      const previousQuantity = getPreviousStockQuantity(item.id, e.target.value)
                                                      updateItemInCurrentLocation(index, {
                                                        measureId: e.target.value,
                                                        unitName: selectedMeasure?.name || "Unknown Unit",
                                                        previousQuantity: previousQuantity,
                                                      })
                                                    }}
                                                    displayEmpty
                                                    sx={{
                                                      '& .MuiSelect-select': {
                                                        fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                                                      }
                                                    }}
                                                  >
                                                    {getAvailableMeasuresForProduct(item.id).map((measure) => (
                                                      <MenuItem 
                                                        key={measure.id} 
                                                        value={measure.id}
                                                        sx={{
                                                          fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                                                        }}
                                                      >
                                                        {measure.name}
                                                      </MenuItem>
                                                    ))}
                                                  </Select>
                                                </FormControl>
                            ) : (
                              <Typography variant="body2">
                                {item.unitName || "N/A"}
                              </Typography>
                            )}
                          </TableCell>
                                            <TableCell sx={{ textAlign: 'center', whiteSpace: "nowrap" }}>
                                              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, justifyContent: 'center', flexWrap: "wrap" }}>
                            <StepAdjuster
                                                  value={0}
                                        onChange={(value) => {
                                          const locationId = getCurrentLocationId()
                                          const currentLocationTotal = item.locationTotals?.[locationId] || 0
                                          const newLocationTotal = currentLocationTotal + value
                                          
                                          updateItemInCurrentLocation(index, {
                                            locationTotals: {
                                              ...item.locationTotals,
                                              [locationId]: newLocationTotal
                                            }
                                          })
                                        }}
                                      />
                                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                        <TextField
                                          id={`counted-input-${location.id}-${index}`}
                                          size="small"
                                          type="number"
                                          placeholder="Qty"
                                          defaultValue=""
                                          inputProps={{
                                            inputMode: "decimal",
                                            step: "any",
                                          }}
                                          onWheel={(e) => {
                                            // Prevent mouse-wheel from accidentally changing numeric inputs while scrolling.
                                            ;(e.currentTarget as HTMLInputElement).blur()
                                          }}
                                          onKeyPress={(e) => {
                                            if (e.key === 'Enter') {
                                              const inputValue = parseFloat((e.target as HTMLInputElement).value) || 0
                                              const locationId = getCurrentLocationId()
                                              const currentLocationTotal = item.locationTotals?.[locationId] || 0
                                              const newLocationTotal = currentLocationTotal + inputValue
                                              
                                              updateItemInCurrentLocation(index, {
                                                locationTotals: {
                                                  ...item.locationTotals,
                                                  [locationId]: newLocationTotal
                                                }
                                              })
                                              ;(e.target as HTMLInputElement).value = ""
                                            }
                                          }}
                                          sx={{
                                            width: 86,
                                            '& .MuiInputBase-input': {
                                              textAlign: 'center',
                                              fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                                            },
                                            // Hide native number input spinners (up/down arrows)
                                            '& input[type=number]': {
                                              MozAppearance: 'textfield',
                                            },
                                            '& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button': {
                                              WebkitAppearance: 'none',
                                              margin: 0,
                                            },
                                          }}
                                        />
                                        <IconButton
                                          size="small"
                                          onClick={() => {
                                            const inputValue = parseFloat((document.querySelector(`#counted-input-${location.id}-${index}`) as HTMLInputElement)?.value) || 0
                                            const locationId = getCurrentLocationId()
                                            const currentLocationTotal = item.locationTotals?.[locationId] || 0
                                            const newLocationTotal = currentLocationTotal + inputValue
                                            
                                            updateItemInCurrentLocation(index, {
                                              locationTotals: {
                                                ...item.locationTotals,
                                                [locationId]: newLocationTotal
                                              }
                                            })
                                            ;(document.querySelector(`#counted-input-${location.id}-${index}`) as HTMLInputElement).value = ""
                                          }}
                                          sx={{ 
                                            p: 0.5,
                                            '& .MuiSvgIcon-root': {
                                              fontSize: '1rem'
                                            }
                                          }}
                                        >
                                          <AddIcon />
                                        </IconButton>
                                      </Box>
                                    </Box>
                          </TableCell>
                                            <TableCell sx={{ textAlign: 'center', whiteSpace: "nowrap" }}>
                                              {(() => {
                                                const locationId = getCurrentLocationId()
                                                const total = item.locationTotals?.[locationId] ?? 0
                                                return isReadOnly ? (
                                                  <Typography variant="body2">{Number(total || 0).toFixed(stockDecimalPlaces)}</Typography>
                                                ) : (
                                                  <TextField
                                                    size="small"
                                                    type="number"
                                                    value={Number.isFinite(Number(total)) ? String(total) : "0"}
                                                    inputProps={{
                                                      inputMode: "decimal",
                                                      step: "any",
                                                    }}
                                                    onWheel={(e) => {
                                                      ;(e.currentTarget as HTMLInputElement).blur()
                                                    }}
                                                    onChange={(e) => {
                                                      const raw = e.target.value
                                                      const next = raw === "" ? 0 : Number(raw)
                                                      updateItemInCurrentLocation(index, {
                                                        locationTotals: {
                                                          ...item.locationTotals,
                                                          [locationId]: Number.isFinite(next) ? next : 0,
                                                        },
                                                      })
                                                    }}
                                                    sx={{
                                                      width: 110,
                                                      '& .MuiInputBase-input': { textAlign: 'center' },
                                                      '& input[type=number]': { MozAppearance: 'textfield' },
                                                      '& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button': {
                                                        WebkitAppearance: 'none',
                                                        margin: 0,
                                                      },
                                                    }}
                                                  />
                                                )
                                              })()}
                                            </TableCell>
                                            {renderStockCountLineMetricCells(item, getCurrentLocationId())}
                          {!isReadOnly && (
                                    <TableCell sx={{ textAlign: 'center' }}>
                              <IconButton
                                color="error"
                                        onClick={() => removeItemFromCurrentLocation(index)}
                                size="small"
                              >
                                <DeleteIcon />
                              </IconButton>
                            </TableCell>
                          )}
                        </TableRow>
                                      )
                                    })}
                                  </React.Fragment>
                                )
                              })
                            })()}
                    </TableBody>
                  </Table>
                </TableContainer>

                        {!isReadOnly && (
                          <Box sx={{ display: "flex", justifyContent: "center", mt: 1.5 }}>
                            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                              <Button variant="text" startIcon={<AddIcon />} onClick={() => addItemToCurrentLocation()} size="small">
                                Add item
                              </Button>
                              <Button variant="text" onClick={() => Array.from({ length: 5 }).forEach(() => addItemToCurrentLocation())} size="small">
                                Add 5 items
                              </Button>
                              <Button variant="text" onClick={() => Array.from({ length: 10 }).forEach(() => addItemToCurrentLocation())} size="small">
                                Add 10 items
                              </Button>
                            </Box>
                          </Box>
                        )}
                    </TabPanel>
                  ))}

                  {/* No Location Tab */}
                  <TabPanel value={activeTab} index={locations.length + 1}>
                      <TableContainer sx={flatTableContainerSx}>
                        <Table 
                          size="small"
                          sx={{ 
                            tableLayout: 'auto', 
                            width: '100%',
                            minWidth: 900
                          }}
                        >
                          <TableHead>
                            <TableRow>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Product</TableCell>
                              {visibleExtraColumnKeys.map((key) => (
                                <TableCell key={key} sx={{ textAlign: "center", whiteSpace: "nowrap" }}>
                                  {columnConfig[key]?.label || key}
                                </TableCell>
                              ))}
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Measure</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Counting</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Total</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Base UOM</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Qty Base</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Cost/Measure</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Cost/Base</TableCell>
                              <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Total Cost</TableCell>
                              {!isReadOnly && <TableCell sx={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Actions</TableCell>}
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {(() => {
                              const items = getCurrentLocationItems()
                              const groupedItems = getGroupedProducts()
                              
                              return Object.entries(groupedItems).map(([groupName, groupProducts]) => {
                                // Only show groups that have items in the current stock count
                                const hasItemsInGroup = items.some(item => 
                                  groupProducts.some(p => p.id === item.id)
                                )
                                
                                if (!hasItemsInGroup && groupBy !== "none") return null
                                
                                return (
                                  <React.Fragment key={groupName}>
                                    {/* Group Header */}
                                    {groupBy !== "none" && (
                                      <TableRow>
                                        <TableCell 
                                          colSpan={(isReadOnly ? 9 : 10) + visibleExtraColumnKeys.length}
                                          sx={{ 
                                            backgroundColor: themeConfig.brandColors.navy, 
                                            color: themeConfig.brandColors.offWhite,
                                            fontWeight: 'bold',
                                            textAlign: 'center',
                                            py: 1
                                          }}
                                        >
                                          {groupName}
                                        </TableCell>
                                      </TableRow>
                                    )}
                                    
                                    {/* Group Items */}
                                    {items.map((item, index) => {
                                      // Check if this item belongs to the current group
                                      const itemProduct = groupProducts.find(p => p.id === item.id)
                                      if (!itemProduct && groupBy !== "none") return null
                                      
                                      return (
                                      <TableRow
                                        key={`no-location-${item.id || 'new'}-${index}`}
                                        sx={{ "& td": { py: 0.75, px: 1 } }}
                                      >
                                <TableCell sx={{ 
                                  textAlign: 'center',
                                  width: 'auto',
                                  minWidth: 'fit-content',
                                  maxWidth: 'none',
                                  overflow: 'visible',
                                  padding: '8px'
                                }}>
                                  <Autocomplete
                                    size="small"
                                    options={getFilteredProducts()}
                                    getOptionLabel={(option) => option.name || ""}
                                    isOptionEqualToValue={(option, value) => option.id === value.id}
                                    value={item.id && item.name ? getFilteredProducts().find(p => p.id === item.id) || null : null}
                                    groupBy={(option) => {
                                      if (groupBy === "none") return ""
                                      
                                      switch (groupBy) {
                                        case "salesDivision":
                                          return option.salesDivisionName || option.salesDivision || "Uncategorized"
                                        case "category":
                                          return option.categoryName || option.category || "Uncategorized"
                                        case "subcategory":
                                          return option.subcategoryName || option.subCategory || "Uncategorized"
                                        default:
                                          return ""
                                      }
                                    }}
                                    onChange={(_, newValue) => {
                                      console.log('Autocomplete onChange:', { index, newValue, currentItem: item })
                                      handleProductChange(index, newValue)
                                    }}
                  disabled={isReadOnly}
                                    renderInput={(params) => (
                                      <TextField 
                                        {...params} 
                                        placeholder="Select product"
                                        sx={{
                                          '& .MuiInputBase-input': {
                                            fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                                          }
                                        }}
                                      />
                                    )}
                                    sx={{ 
                                      width: '100%',
                                      minWidth: '200px',
                                      '& .MuiAutocomplete-inputRoot': {
                                        fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                                      }
                                    }}
                                  />
                                </TableCell>
                                {visibleExtraColumnKeys.map((key) => (
                                  <TableCell key={key} sx={{ textAlign: "center", whiteSpace: "nowrap" }}>
                                    <Typography variant="body2" noWrap>
                                      {getProductMetaValue(item.id || "", key) || "—"}
                                    </Typography>
                                  </TableCell>
                                ))}
                                <TableCell sx={{ textAlign: 'center' }}>
                                  {!isReadOnly ? (
                                    <FormControl 
                                      size="small" 
                                      sx={{ 
                                        width: 'auto',
                                        minWidth: 'fit-content',
                                        maxWidth: '100%'
                                      }}
                                    >
                  <Select
                                        value={item.measureId || ""}
                                        onChange={(e) => {
                                          const selectedMeasure = getAvailableMeasuresForProduct(item.id).find(m => m.id === e.target.value)
                                          const previousQuantity = getPreviousStockQuantity(item.id, e.target.value)
                                          updateItemInCurrentLocation(index, {
                                            measureId: e.target.value,
                                            unitName: selectedMeasure?.name || "Unknown Unit",
                                            previousQuantity: previousQuantity,
                                          })
                                        }}
                                        displayEmpty
                                        sx={{
                                          '& .MuiSelect-select': {
                                            fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                                          }
                                        }}
                                      >
                                        {getAvailableMeasuresForProduct(item.id).map((measure) => (
                                          <MenuItem 
                                            key={measure.id} 
                                            value={measure.id}
                                            sx={{
                                              fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                                            }}
                                          >
                                            {measure.name}
                                          </MenuItem>
                                        ))}
                  </Select>
                </FormControl>
                                  ) : (
                                    <Typography variant="body2">
                                      {item.unitName || "N/A"}
                </Typography>
                                  )}
                                </TableCell>
                                <TableCell sx={{ textAlign: 'center' }}>
                                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, justifyContent: 'center' }}>
                                    <StepAdjuster
                                      value={0}
                                      onChange={(value) => {
                                        const locationId = getCurrentLocationId()
                                        const currentLocationTotal = item.locationTotals?.[locationId] || 0
                                        const newLocationTotal = currentLocationTotal + value
                                        
                                        updateItemInCurrentLocation(index, {
                                          locationTotals: {
                                            ...item.locationTotals,
                                            [locationId]: newLocationTotal
                                          }
                                        })
                                      }}
                                    />
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                      <TextField
                                        id={`counted-input-no-location-${index}`}
                                        size="small"
                                        type="number"
                                        placeholder="Qty"
                                        defaultValue=""
                                        inputProps={{
                                          inputMode: "decimal",
                                          step: "any",
                                        }}
                                        onWheel={(e) => {
                                          ;(e.currentTarget as HTMLInputElement).blur()
                                        }}
                                        onKeyPress={(e) => {
                                          if (e.key === 'Enter') {
                                            const inputValue = parseFloat((e.target as HTMLInputElement).value) || 0
                                            const locationId = getCurrentLocationId()
                                            const currentLocationTotal = item.locationTotals?.[locationId] || 0
                                            const newLocationTotal = currentLocationTotal + inputValue
                                            
                                            updateItemInCurrentLocation(index, {
                                              locationTotals: {
                                                ...item.locationTotals,
                                                [locationId]: newLocationTotal
                                              }
                                            })
                                            ;(e.target as HTMLInputElement).value = ""
                                          }
                                        }}
                                        sx={{
                                          width: 86,
                                          '& .MuiInputBase-input': {
                                            textAlign: 'center',
                                            fontSize: { xs: '0.75rem', sm: '0.875rem', md: '0.875rem' }
                                          },
                                          '& input[type=number]': {
                                            MozAppearance: 'textfield',
                                          },
                                          '& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button': {
                                            WebkitAppearance: 'none',
                                            margin: 0,
                                          },
                                        }}
                                      />
                                      <IconButton
                                        size="small"
                          onClick={() => {
                                          const inputValue = parseFloat((document.querySelector(`#counted-input-no-location-${index}`) as HTMLInputElement)?.value) || 0
                                          const locationId = getCurrentLocationId()
                                          const currentLocationTotal = item.locationTotals?.[locationId] || 0
                                          const newLocationTotal = currentLocationTotal + inputValue
                                          
                                          updateItemInCurrentLocation(index, {
                                            locationTotals: {
                                              ...item.locationTotals,
                                              [locationId]: newLocationTotal
                                            }
                                          })
                                          ;(document.querySelector(`#counted-input-no-location-${index}`) as HTMLInputElement).value = ""
                                        }}
                                        sx={{ 
                                          p: 0.5,
                                          '& .MuiSvgIcon-root': {
                                            fontSize: '1rem'
                                          }
                                        }}
                                      >
                                        <AddIcon />
                                      </IconButton>
                                    </Box>
                                  </Box>
                                </TableCell>
                                            <TableCell sx={{ textAlign: 'center', whiteSpace: "nowrap" }}>
                                              {(() => {
                                                const locationId = getCurrentLocationId()
                                                const total = item.locationTotals?.[locationId] ?? 0
                                                return isReadOnly ? (
                                                  <Typography variant="body2">{Number(total || 0).toFixed(stockDecimalPlaces)}</Typography>
                                                ) : (
                                                  <TextField
                                                    size="small"
                                                    type="number"
                                                    value={Number.isFinite(Number(total)) ? String(total) : "0"}
                                                    inputProps={{
                                                      inputMode: "decimal",
                                                      step: "any",
                                                    }}
                                                    onWheel={(e) => {
                                                      ;(e.currentTarget as HTMLInputElement).blur()
                                                    }}
                                                    onChange={(e) => {
                                                      const raw = e.target.value
                                                      const next = raw === "" ? 0 : Number(raw)
                                                      updateItemInCurrentLocation(index, {
                                                        locationTotals: {
                                                          ...item.locationTotals,
                                                          [locationId]: Number.isFinite(next) ? next : 0,
                                                        },
                                                      })
                                                    }}
                                                    sx={{
                                                      width: 110,
                                                      '& .MuiInputBase-input': { textAlign: 'center' },
                                                      '& input[type=number]': { MozAppearance: 'textfield' },
                                                      '& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button': {
                                                        WebkitAppearance: 'none',
                                                        margin: 0,
                                                      },
                                                    }}
                                                  />
                                                )
                                              })()}
                                            </TableCell>
                                {renderStockCountLineMetricCells(item, getCurrentLocationId())}
                                {!isReadOnly && (
                                  <TableCell sx={{ textAlign: 'center' }}>
                                    <IconButton
                                      color="error"
                                      onClick={() => removeItemFromCurrentLocation(index)}
                                      size="small"
                                    >
                                      <DeleteIcon />
                                    </IconButton>
                                  </TableCell>
                                )}
                                      </TableRow>
                                    )
                                  })}
                                </React.Fragment>
                              )
                            })
                          })()}
                          </TableBody>
                        </Table>
                      </TableContainer>

                      {!isReadOnly && (
                        <Box sx={{ display: "flex", justifyContent: "center", mt: 1.5 }}>
                          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                            <Button variant="text" startIcon={<AddIcon />} onClick={() => addItemToCurrentLocation()} size="small">
                              Add item
                            </Button>
                            <Button variant="text" onClick={() => Array.from({ length: 5 }).forEach(() => addItemToCurrentLocation())} size="small">
                              Add 5 items
                            </Button>
                            <Button variant="text" onClick={() => Array.from({ length: 10 }).forEach(() => addItemToCurrentLocation())} size="small">
                              Add 10 items
                            </Button>
                          </Box>
                        </Box>
                      )}
                  </TabPanel>
                </Box>
                    </Grid>

              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Notes"
                  multiline
                  rows={3}
                  value={stockCountData.notes}
                  onChange={(e) => handleInputChange('notes', e.target.value)}
                  disabled={isReadOnly}
                />
                </Grid>
              </Grid>

          </Box>

        </form>

      {/* Save Preset Dialog */}
      <Dialog open={showSavePresetDialog} onClose={() => setShowSavePresetDialog(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Save as Preset</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            margin="dense"
            label="Preset Name"
            type="text"
            fullWidth
            variant="outlined"
            value={presetNameInput}
            onChange={(e) => setPresetNameInput(e.target.value)}
            placeholder="Enter a name for this preset..."
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => {
            setShowSavePresetDialog(false)
            setPresetNameInput("")
          }}>
            Cancel
          </Button>
          <Button onClick={handleSavePreset} variant="contained">
            Save Preset
          </Button>
        </DialogActions>
      </Dialog>

      {/* Missing Items Dialog */}
      <Dialog open={showMissingItemsDialog} onClose={() => setShowMissingItemsDialog(false)} maxWidth="md" fullWidth>
        <DialogTitle>Missing Items Found</DialogTitle>
        <DialogContent>
          <Typography variant="body1" gutterBottom>
            Some items from the preset could not be found in your current inventory:
          </Typography>
          <List>
            {missingItems.map((item, index) => (
              <ListItem key={index}>
                <ListItemText
                  primary={
                    item.type === 'product' ? `Product: ${item.name}` :
                    item.type === 'measure' ? `Measure: ${item.name}` :
                    item.type === 'measure_not_available' ? `Measure Issue: ${item.name}` :
                    `Unknown Issue: ${item.name}`
                  }
                  secondary={`ID: ${item.id}`}
                />
              </ListItem>
            ))}
          </List>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            You can load the preset skipping missing rows, or add placeholder rows and fix them manually.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowMissingItemsDialog(false)}>Cancel</Button>
          <Button 
            onClick={handleLoadPresetWithoutMissingItems}
            variant="outlined"
            color="warning"
          >
            Load without missing
          </Button>
          <Button
            onClick={handleLoadPresetWithMissingPlaceholders}
            variant="contained"
            color="primary"
            startIcon={<AddIcon />}
          >
            Add placeholder rows
          </Button>
        </DialogActions>
      </Dialog>

      {/* Notifications */}
      <Snackbar
        open={notification.open}
        autoHideDuration={6000}
        onClose={() => setNotification({ ...notification, open: false })}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert onClose={() => setNotification({ ...notification, open: false })} severity={notification.severity}>
          {notification.message}
        </Alert>
      </Snackbar>
    </Box>
  )
})

StockCountForm.displayName = 'StockCountForm'

export default StockCountForm
