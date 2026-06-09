"use client"

import React, { Suspense, useState, useEffect, useRef, useCallback, useMemo } from "react"
import {
  Box,
  Typography,
  Button,
  MenuItem,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  type SelectChangeEvent,
} from "@mui/material"
import {
  BarChart as BarChartIcon,
  Dashboard as DashboardIcon,
  PieChart as PieChartIcon,
  TableChart as TableChartIcon,
  Inventory as InventoryIcon,
  ShoppingCart as ShoppingCartIcon,
  Assessment as AssessmentIcon,
  Category as CategoryIcon,
  Equalizer as EqualizerIcon,
  Settings as SettingsIcon,
  Calculate as CalculatorIcon,
  SwapHoriz as SwapHorizIcon,
} from "@mui/icons-material"
import { WidgetType, DataType } from "../types/WidgetTypes"
import useWidgetManager from "../hooks/useWidgetManager"
import useResponsiveWidgetCanvas from "../hooks/useResponsiveWidgetCanvas"
import WidgetContextMenu from "../components/reusable/WidgetContextMenu"
import DashboardHeader from "../components/reusable/DashboardHeader"
import SectionTabNav from "../components/reusable/SectionTabNav"
import { useStockReportContext } from "../../backend/context/AnalyticsContext"
import { useAnalytics } from "../../backend/context/AnalyticsContext"
import { useCompany } from "../../backend/context/CompanyContext"
import { useSettings } from "../../backend/context/SettingsContext"
import { areDependenciesReady } from "../../backend/utils/ContextDependencies"
import LocationPlaceholder from "../components/common/LocationPlaceholder"

import { format, subDays, startOfMonth, startOfYear } from "date-fns"
import { alpha, useTheme } from "@mui/material/styles"
import { useNavigate, useLocation } from "react-router-dom"
import { themeConfig } from "../../theme/AppTheme"
import usePersistentBoolean from "../hooks/usePersistentBoolean"
import { sectionPageShellSx } from "../constants/layoutChrome"
import { coerceFrequency, getSmartFrequencyOptions } from "../utils/smartFrequency"
import { hydrateWidgetCache } from "../utils/hydrateWidgetCache"
import BrandedAppLoader from "../components/global/BrandedAppLoader"
import DynamicWidget from "../components/reusable/DynamicWidget"
import { Rnd } from "react-rnd"

// Grid constants
export const GRID_CELL_SIZE = 20
export const GRID_COLS = 60

const StockTable = React.lazy(() => import("../components/stock/StockTable"))
const PurchaseOrdersTable = React.lazy(() => import("../components/stock/PurchaseOrdersTable"))
const StockCountTable = React.lazy(() => import("../components/stock/StockCountTable"))
const StockTransfersTable = React.lazy(() => import("../components/stock/StockTransfersTable"))
const ManagementGrid = React.lazy(() => import("../components/stock/ManagementGrid"))
const ParLevelsManagement = React.lazy(() => import("../components/stock/ParLevelsManagement"))
const ReportsGrid = React.lazy(() => import("../components/stock/ReportsGrid"))
const StockOrder = React.lazy(() => import("./stock/StockOrder"))
const StockSettings = React.lazy(() => import("../components/stock/StockSettings"))
const WidgetSettingsDialog = React.lazy(() => import("../components/reusable/WidgetSettingsDialog"))
const CustomDateRangeDialog = React.lazy(() => import("./stock/CustomDateRangeDialog"))

const StockInlineLoader = () => <BrandedAppLoader variant="inline" />

const stockTabFallback = null

// Available data types for stock dashboard - now powered by Analytics Context with POS data
const getStockDataTypes = (getAvailableDataTypes: any) => {
  return getAvailableDataTypes('stock').concat([
    // Stock-specific data types
    { value: DataType.STOCK_BY_CATEGORY, label: "Stock by Category", category: "Stock" },
    { value: DataType.STOCK_BY_SUPPLIER, label: "Stock by Supplier", category: "Stock" },
    { value: DataType.STOCK_BY_LOCATION, label: "Stock by Location", category: "Stock" },
    { value: DataType.TOP_SELLING_ITEMS, label: "Top Selling Items", category: "Stock" },
    { value: DataType.STOCK_TRENDS, label: "Stock Trends", category: "Stock" },
    { value: DataType.PURCHASE_HISTORY, label: "Purchase History", category: "Stock" },
    { value: DataType.SALES_HISTORY, label: "Sales History", category: "Stock" },
    { value: DataType.STOCK_COUNTS_HISTORY, label: "Stock Counts History", category: "Stock" },
    { value: DataType.PAR_LEVEL_STATUS, label: "Par Level Status", category: "Stock" },
    { value: DataType.PROFIT_ANALYSIS, label: "Profit Analysis", category: "Stock" },
    
    // POS data types (cross-module access)
    { value: DataType.SALES, label: "POS Sales", category: "POS" },
    { value: DataType.POS_TRANSACTIONS, label: "Total Transactions", category: "POS" },
    { value: DataType.SALES_BY_DAY, label: "Daily Sales", category: "POS" },
    { value: DataType.PAYMENT_METHOD_BREAKDOWN, label: "Payment Methods", category: "POS" },
    { value: DataType.SALES_BY_HOUR, label: "Hourly Sales", category: "POS" },
    { value: DataType.CUSTOMER_ANALYTICS, label: "Customer Analytics", category: "POS" },
  ])
}

// Stock cards should only offer a small, curated list of metrics.
const getStockCardDataTypes = () => [
  { value: DataType.TOTAL_ITEMS, label: "Items" },
  { value: DataType.NEW_STOCK_ITEMS, label: "New Stock Items" },
  { value: DataType.SALES, label: "Sales" },
  { value: DataType.PREVIOUS_STOCK_VALUE, label: "Previous Stock" },
  { value: DataType.PURCHASES, label: "Purchases" },
  { value: DataType.WASTAGE, label: "Wasteage" },
  { value: DataType.PROFIT, label: "Profit" },
  { value: DataType.COST_OF_SALES, label: "Cost of Sales" },
  { value: DataType.PREDICTED_STOCK_VALUE, label: "Predicted Stock" },
]

const normalizeStockFrequencyKey = (rawValue: any, frequency: string) => {
  const text = String(rawValue || "").trim()
  if (!text) return ""
  const parsed = new Date(text)
  if (Number.isFinite(parsed.getTime())) {
    return frequency === "hourly" ? format(parsed, "yyyy-MM-dd'T'HH:00:00") : format(parsed, "yyyy-MM-dd")
  }
  if (frequency === "hourly") {
    const normalized = text.includes("T") ? text : text.replace(" ", "T")
    const date = normalized.slice(0, 10)
    const hourMatch = normalized.match(/T(\d{1,2})/)
    const hour = (hourMatch?.[1] || "00").padStart(2, "0")
    return date ? `${date}T${hour}:00:00` : ""
  }
  return text.slice(0, 10)
}

const StockDashboard = () => {
  // Get core contexts first to check readiness
  const { state: settingsState } = useSettings()
  const { state: companyState, hasPermission } = useCompany()
  
  // Wait for core contexts (Settings and Company) to be ready before proceeding
  // This prevents premature rendering and context access errors
  const coreContextsReady = areDependenciesReady(settingsState, companyState)
  
  // Theme context is provided app-wide; local darkMode not needed here
  const { stock } = useStockReportContext()
  const { state: stockState, canViewStock, canEditStock } = stock
  
  // Analytics context for all dashboard data (stock + POS)
  const {
    getStockWidgets,
    getAvailableDataTypes,
    getCachedWidgets,
  } = useAnalytics()
  
  const navigate = useNavigate()
  const location = useLocation()
  const isEditingRef = useRef(false)
  const theme = useTheme()

  // ========= Stable (seeded) RNG =========
  // Prevents "changing data" on tab navigation (re-renders).
  const hashSeed = (input: string) => {
    let h = 2166136261
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
    return h >>> 0
  }

  const mulberry32 = (seed: number) => {
    return () => {
      let t = (seed += 0x6D2B79F5)
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  const rngFor = (seedKey: string) => mulberry32(hashSeed(seedKey))

  const seedPrefix = `${companyState.companyID || "no-company"}|${companyState.selectedSiteID || "no-site"}|${companyState.selectedSubsiteID || "no-subsite"}`

  const suppliersById = useMemo(() => {
    const map = new Map<string, any>()
    for (const s of stockState.suppliers || []) {
      if (!s) continue
      if ((s as any).id) map.set(String((s as any).id), s)
      const legacy = (s as any).legacyId
      if (legacy) map.set(String(legacy), s)
    }
    return map
  }, [stockState.suppliers])

  const categoriesById = useMemo(() => {
    // Include Categories, Subcategories AND SalesDivisions so a product that
    // happens to set `categoryId` to a subcategory/division id (or comes from
    // demo data before the lookup tables have loaded) still resolves to a
    // human-readable name instead of leaking the raw id string into the chart
    // legend.
    const map = new Map<string, string>()
    const collect = (rows: any[] | undefined) => {
      for (const c of rows || []) {
        if (!c?.id) continue
        const id = String(c.id)
        if (map.has(id)) continue
        const name = String(c.name || "").trim()
        if (name) map.set(id, name)
      }
    }
    collect(stockState.categories)
    collect(stockState.subcategories)
    collect((stockState as any).salesDivisions)
    return map
  }, [stockState.categories, stockState.subcategories, (stockState as any).salesDivisions])

  const getProductSupplierId = useCallback((product: any): string | undefined => {
    if (!product) return undefined
    // Prefer purchase default supplier
    if (product.purchase?.defaultSupplier) return product.purchase.defaultSupplier
    // Legacy shapes
    if (product.purchase?.supplierId) return product.purchase.supplierId
    if (product.supplierId) return product.supplierId
    // Units fallback
    const defaultMeasureId = product.purchase?.defaultMeasure || product.purchase?.measure
    const matchingUnit = product.purchase?.units?.find(
      (u: any) => u?.supplierId && u?.measure === defaultMeasureId
    )
    if (matchingUnit?.supplierId) return matchingUnit.supplierId
    const anyUnit = product.purchase?.units?.find((u: any) => u?.supplierId)
    if (anyUnit?.supplierId) return anyUnit.supplierId
    return undefined
  }, [])

  const resolveSupplierName = useCallback((product: any): string => {
    const id = getProductSupplierId(product)
    if (id) {
      const supplier = suppliersById.get(String(id))
      return supplier?.name || String(id)
    }
    return product?.supplier || product?.supplierName || "Unknown Supplier"
  }, [getProductSupplierId, suppliersById])

  const resolveCategoryName = useCallback((product: any): string => {
    const explicit = product?.category || product?.categoryName
    if (explicit) return String(explicit)
    const id = product?.categoryId
    if (id && categoriesById.has(String(id))) return categoriesById.get(String(id)) as string
    // Last-ditch: try subcategoryName / salesDivisionName so the chart still
    // shows a real label rather than the raw id string of a missing category.
    const subFallback = product?.subcategoryName || product?.salesDivisionName
    if (subFallback) return String(subFallback)
    return "Uncategorized"
  }, [categoriesById])

  // All useState hooks must be called before any conditional returns
  const [activeTab, setActiveTab] = useState<number>(0)
  const [isTabsExpanded, setIsTabsExpanded] = usePersistentBoolean("app:ui:section-tabs-expanded", true)
  const [isEditing, setIsEditing] = useState<boolean>(false)
  const [showGrid, setShowGrid] = useState<boolean>(false)
  const defaultDateRange = useMemo(
    () => ({
      startDate: subDays(new Date(), 6),
      endDate: new Date(),
    }),
    [],
  )
  const [dateRange, setDateRange] = useState<{ startDate: Date; endDate: Date }>(defaultDateRange)
  const [frequency, setFrequency] = useState<string>("daily")
  const toFrequencyKey = useCallback((rawValue: any) => normalizeStockFrequencyKey(rawValue, frequency), [frequency])
  const smartFrequencyKeys = useMemo(
    () => getSmartFrequencyOptions(dateRange.startDate, dateRange.endDate),
    [dateRange.endDate, dateRange.startDate],
  )
  const smartFrequencySignature = smartFrequencyKeys.join("|")

  useEffect(() => {
    setFrequency((prev) => {
      const next = coerceFrequency(prev, smartFrequencyKeys)
      return next === prev ? prev : next
    })
  }, [smartFrequencySignature])

  const [selectedDateRange, setSelectedDateRange] = useState<string>("last7days")
  const [customDateDialogOpen, setCustomDateDialogOpen] = useState<boolean>(false)
  const [clearWidgetsDialogOpen, setClearWidgetsDialogOpen] = useState<boolean>(false)
  
  // Analytics data state (stock + POS)
  // const [posAnalyticsData] = useState<any>(null) // Removed unused variable

  // Widget management
  const {
    dashboardState,
    selectedWidgetId,
    setSelectedWidgetId,
    updateWidgetPosition,
    updateWidgetSize,
    updateWidgetSettings,
    removeWidget,
    addWidget,
    getWidgetSettings,
    calculateContainerHeight,
    clearAllWidgets,
    revertDashboard,
    resetDashboard,
    setUndoEnabled,
    clearUndoHistory,
    undo,
    canUndo,
  } = useWidgetManager('stock')

  // Calculate container height based on widget positions
  const containerHeight = calculateContainerHeight()
  // Give edit mode extra bottom room so widgets can be dragged/resized downward
  // before the persisted dashboard height catches up.
  const editingBottomBufferPx = isEditing ? GRID_CELL_SIZE * 60 : 0
  const effectiveContainerHeight = containerHeight + editingBottomBufferPx
  const { canvasViewportRef, canvasWidth, canvasScale, scaledHeight } = useResponsiveWidgetCanvas({
    widgets: dashboardState.widgets,
    containerHeight: effectiveContainerHeight,
    isEditing,
  })

  // Throttle drag updates to animation frames so we can grow the canvas while dragging
  // without spamming state updates.
  // Default dashboard setup is now handled by useWidgetManager with section-specific layouts

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{
    mouseX: number
    mouseY: number
    widgetId: string
  } | null>(null)

  // Settings dialog state
  const [settingsDialogOpen, setSettingsDialogOpen] = useState<boolean>(false)
  const [currentWidgetSettings, setCurrentWidgetSettings] = useState<any>(null)
  const [widgetDialogMode, setWidgetDialogMode] = useState<"create" | "edit">("edit")
  const [pendingCreatedWidgetId, setPendingCreatedWidgetId] = useState<string | null>(null)

  // Dashboard data from Analytics Context — hydrate from the session cache on
  // first paint so repeat navigation never shows empty cards for a frame.
  const [analyticsData, setAnalyticsData] = useState<any>(() =>
    hydrateWidgetCache(getCachedWidgets, "stock-widgets", defaultDateRange.startDate, defaultDateRange.endDate),
  )
  
  const stockDataReady = useMemo(() => {
    return Boolean(
      stockState.initialized ||
      stockState.products.length ||
      stockState.measures.length ||
      stockState.suppliers.length ||
      stockState.categories.length ||
      stockState.purchaseOrders.length ||
      stockState.stockCounts.length,
    )
  }, [
    stockState.categories.length,
    stockState.initialized,
    stockState.measures.length,
    stockState.products.length,
    stockState.purchaseOrders.length,
    stockState.stockCounts.length,
    stockState.suppliers.length,
  ])

  // Wait for permissions to be loaded before showing access restricted message
  const permissionsLoaded = Boolean(companyState.permissions?.roles || companyState.permissions?.defaultPermissions)

  // Define available tabs with permission checks - use useMemo to recalculate when permissions change
  const availableTabs = useMemo(() => {
    const canViewManagement =
      hasPermission("stock", "categories", "view") ||
      hasPermission("stock", "suppliers", "view")

    const base = [
      {
        label: "Items",
        slug: "items",
        icon: <InventoryIcon />,
        component: <StockTable />,
        permission: !permissionsLoaded || hasPermission("stock", "items", "view"),
      },
      {
        label: "Purchases",
        slug: "purchase-orders",
        icon: <ShoppingCartIcon />,
        component: <PurchaseOrdersTable />,
        permission: !permissionsLoaded || hasPermission("stock", "orders", "view"),
      },
      {
        label: "Stock Counts",
        slug: "stock-counts",
        icon: <AssessmentIcon />,
        component: <StockCountTable />,
        permission: !permissionsLoaded || hasPermission("stock", "counts", "view"),
      },
      {
        label: "Transfers",
        slug: "transfers",
        icon: <SwapHorizIcon />,
        component: <StockTransfersTable />,
        permission: !permissionsLoaded || hasPermission("stock", "counts", "view"),
      },
      {
        label: "Par Levels",
        slug: "par-levels",
        icon: <EqualizerIcon />,
        component: <ParLevelsManagement />,
        // No dedicated permission key; map to counts visibility
        permission: !permissionsLoaded || hasPermission("stock", "counts", "view"),
      },
      {
        label: "Management",
        slug: "management",
        icon: <CategoryIcon />,
        component: <ManagementGrid />,
        permission: !permissionsLoaded || canViewManagement,
      },
      {
        label: "Reports",
        slug: "reports",
        icon: <BarChartIcon />,
        component: <ReportsGrid />,
        permission: !permissionsLoaded || hasPermission("stock", "reports", "view"),
      },
      {
        label: "Settings",
        slug: "settings",
        icon: <SettingsIcon />,
        component: <StockSettings />,
        // No dedicated key; map to dashboard view for visibility (edit handled inside)
        permission: !permissionsLoaded || hasPermission("stock", "dashboard", "view"),
      },
    ]

    // Stock Ordering: shopping-style ordering screen (one order per supplier)
    // Insert right after Purchase Orders for discoverability.
    base.splice(2, 0, {
      label: "Order",
      slug: "order",
      icon: <ShoppingCartIcon />,
      component: <StockOrder />,
      // Reuse orders permission (same domain area)
      permission: !permissionsLoaded || hasPermission("stock", "orders", "view"),
    })

    return base
  }, [hasPermission, permissionsLoaded])

  // Filter tabs based on permissions; dashboard first (HR-style section nav)
  const navigationTabs = useMemo(() => {
    const dashboardTab = {
      label: "Dashboard",
      slug: "dashboard",
      icon: <DashboardIcon />,
      component: null as React.ReactElement | null,
      permission: !permissionsLoaded || hasPermission("stock", "dashboard", "view"),
    }
    return [dashboardTab, ...availableTabs].filter((tab) => tab.permission)
  }, [availableTabs, hasPermission, permissionsLoaded])

  const fetchDashboardData = async (startDate: Date, endDate: Date, dataFrequency: string) => {
    // In demo mode (and some legacy flows) StockContext may not populate companyID/siteID even when CompanyContext is scoped.
    // AnalyticsContext.getStockWidgets() derives basePath from CompanyContext, so only require that scope.
    if (!companyState.companyID || !companyState.selectedSiteID) return

    try {
      // Trigger analytics data refresh with new date range and frequency
      const dateRangeFormatted = {
        startDate: format(startDate, 'yyyy-MM-dd'),
        endDate: format(endDate, 'yyyy-MM-dd')
      }
      
       const stockData = await getStockWidgets(dateRangeFormatted)
       setAnalyticsData(stockData)
      
      // Update current date range and frequency for future widget updates
      setDateRange({ startDate, endDate })
      setFrequency(dataFrequency)
    } catch (error) {
      console.error("Error fetching dashboard data:", error)
    }
  }


  // Ensure activeTab stays in bounds when navigationTabs change (e.g., permissions/site changes)
  useEffect(() => {
    if (activeTab >= navigationTabs.length) {
      setActiveTab(0)
    }
  }, [navigationTabs.length, activeTab])

  useEffect(() => {
    if (!navigationTabs.length) {
      return
    }

    const pathWithoutTrailingSlash = location.pathname.replace(/\/+$/, "")
    const pathLower = pathWithoutTrailingSlash.toLowerCase()
    if (!pathLower.startsWith("/stock")) {
      return
    }
    const pathSegments = pathWithoutTrailingSlash.split("/").filter(Boolean)
    const stockIndex = pathSegments.findIndex((segment) => segment.toLowerCase() === "stock")
    const tabSegment = stockIndex !== -1 ? pathSegments[stockIndex + 1] : undefined

    const slugToPascalPath = (slug: string) => {
      return slug.split("-").map(word => word.charAt(0).toUpperCase() + word.slice(1)).join("")
    }
    const stockPathForSlug = (slug: string) =>
      slug === "dashboard" ? "/Stock/Dashboard" : `/Stock/${slugToPascalPath(slug)}`

    const dashboardIndex = navigationTabs.findIndex((tab) => tab.slug === "dashboard")
    const defaultSlug = navigationTabs[0]?.slug

    if (!tabSegment) {
      const defaultPath = defaultSlug ? stockPathForSlug(defaultSlug) : "/Stock/Dashboard"
      if (pathLower !== defaultPath.toLowerCase()) {
        navigate(defaultPath, { replace: true })
      }
      if (activeTab !== 0) {
        setActiveTab(0)
      }
      return
    }

    const tabSegLower = tabSegment.toLowerCase()
    if (tabSegLower === "dashboard") {
      const nextIndex = dashboardIndex >= 0 ? dashboardIndex : 0
      if (activeTab !== nextIndex) {
        setActiveTab(nextIndex)
      }
      return
    }

    const matchedIndex = navigationTabs.findIndex((tab) => {
      const pascalSlug = slugToPascalPath(tab.slug)
      return tab.slug.toLowerCase() === tabSegLower || pascalSlug.toLowerCase() === tabSegLower
    })
    if (matchedIndex === -1) {
      const defaultPath = defaultSlug ? stockPathForSlug(defaultSlug) : "/Stock/Dashboard"
      if (pathLower !== defaultPath.toLowerCase()) {
        navigate(defaultPath, { replace: true })
      }
      if (activeTab !== 0) {
        setActiveTab(0)
      }
      return
    }

    if (matchedIndex !== activeTab) {
      setActiveTab(matchedIndex)
    }
  }, [activeTab, location.pathname, navigate, navigationTabs])

  // Trigger re-render when StockContext data changes (for fallback mode)
  useEffect(() => {
    // Force re-render of widgets when stock data changes and we're using fallback
    if (!analyticsData && stockState.products.length > 0) {
      // This will cause widgets to re-render with new data
    }
  }, [stockState.products, stockState.stockCounts, stockState.purchaseOrders, analyticsData])

  useEffect(() => {
    if (!companyState.companyID || !companyState.selectedSiteID) {
      return
    }
    if (!stockDataReady && stockState.loading) {
      return
    }

    let active = true
    ;(async () => {
      try {
        await fetchDashboardData(dateRange.startDate, dateRange.endDate, frequency)
      } catch {
        // fetchDashboardData already logs failures
      } finally {
        if (!active) return
      }
    })()

    return () => {
      active = false
    }
  }, [
    dateRange.endDate,
    dateRange.startDate,
    frequency,
    stockDataReady,
    companyState.companyID,
    stockState.loading,
    companyState.selectedSiteID,
  ])

  // Toggle edit mode
  const toggleEditMode = () => {
    const next = !isEditing
    setIsEditing(next)
    isEditingRef.current = next
    setUndoEnabled(next)
    clearUndoHistory()
  }

  // Handle revert (now behaves like multi-step undo)
  const handleRevert = () => {
    undo()
  }

  const handleCancel = async () => {
    await revertDashboard()
    setIsEditing(false)
    isEditingRef.current = false
    setUndoEnabled(false)
    clearUndoHistory()
  }

  const handleRestoreDefaults = () => {
    resetDashboard()
    // stay in edit mode so user can tweak then save
  }

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setActiveTab(newValue)

    const selectedTab = navigationTabs[newValue]
    if (!selectedTab?.slug) {
      return
    }

    const slugToPascalPath = (slug: string) => {
      return slug.split("-").map(word => word.charAt(0).toUpperCase() + word.slice(1)).join("")
    }
    const targetPath =
      selectedTab.slug === "dashboard"
        ? "/Stock/Dashboard"
        : `/Stock/${slugToPascalPath(selectedTab.slug)}`
    const currentPath = location.pathname.replace(/\/+$/, "")
    if (currentPath.toLowerCase() !== targetPath.toLowerCase()) {
      navigate(targetPath)
    }
  }

  const toggleTabsExpanded = () => {
    setIsTabsExpanded(!isTabsExpanded)
  }

  const getDateRangeLabel = () => {
    switch (selectedDateRange) {
      case "today":
        return "Daily"
      case "yesterday":
        return "Daily"
      case "last7days":
        return "Weekly"
      case "last30days":
        return "Monthly"
      case "thisMonth":
        return "Monthly"
      case "lastMonth":
        return "Monthly"
      case "thisYear":
        return "Yearly"
      case "lastYear":
        return "Yearly"
      case "custom":
        return `${format(dateRange.startDate, "MMM d, yyyy")} - ${format(dateRange.endDate, "MMM d, yyyy")}`
      default:
        return "Weekly"
    }
  }

  const handleDateRangeChange = (range: string) => {
    setSelectedDateRange(range)
    // Close date range menu if it was open

    if (range === "custom") {
      // Custom range is handled inline by the shared header date selector.
      return
    }

    const today = new Date()
    let start = new Date()
    let end = new Date()

    switch (range) {
      case "today":
        start = new Date(today)
        end = new Date(today)
        break
      case "yesterday":
        start = subDays(today, 1)
        end = subDays(today, 1)
        break
      case "last7days":
        start = subDays(today, 6)
        end = today
        break
      case "last30days":
        start = subDays(today, 29)
        end = today
        break
      case "thisMonth":
        start = startOfMonth(today)
        end = today
        break
      case "lastMonth":
        const lastMonthEnd = subDays(startOfMonth(today), 1)
        start = startOfMonth(lastMonthEnd)
        end = lastMonthEnd
        break
      case "thisYear":
        start = startOfYear(today)
        end = today
        break
      case "lastYear":
        const lastYearEnd = subDays(startOfYear(today), 1)
        start = startOfYear(lastYearEnd)
        end = lastYearEnd
        break
      default:
        break
    }

    setDateRange({ startDate: start, endDate: end })
    // Widget data will automatically update due to useCallback dependencies
  }

  const handleFrequencyChange = (newFrequency: string) => {
    setFrequency(String(newFrequency || "").toLowerCase())
    // Widget data will automatically update due to useCallback dependencies
  }

  const handleCustomDateApply = () => {
    setCustomDateDialogOpen(false)
    // Widget data will automatically update due to useCallback dependencies
  }

  // Handle widget context menu
  const handleWidgetContextMenu = (event: React.MouseEvent, widgetId: string) => {
    if (!isEditing) return

    event.preventDefault()
    setContextMenu({
      mouseX: event.clientX,
      mouseY: event.clientY,
      widgetId,
    })
  }

  // Handle widget settings dialog
  const handleOpenWidgetSettings = (widgetId: string) => {
    const settings = getWidgetSettings(widgetId)
    if (settings) {
      setWidgetDialogMode("edit")
      setPendingCreatedWidgetId(null)
      setCurrentWidgetSettings(settings)
      setSettingsDialogOpen(true)
    }
  }

  // Handle widget settings save
  const handleSaveWidgetSettings = (settings: any) => {
    updateWidgetSettings(settings)
    setWidgetDialogMode("edit")
    setPendingCreatedWidgetId(null)
    setCurrentWidgetSettings(null)
    setSettingsDialogOpen(false)
  }

  const handleCloseWidgetDialog = () => {
    setSettingsDialogOpen(false)
    if (widgetDialogMode === "create" && pendingCreatedWidgetId) {
      removeWidget(pendingCreatedWidgetId)
    }
    setWidgetDialogMode("edit")
    setPendingCreatedWidgetId(null)
    setCurrentWidgetSettings(null)
  }

  const handleCreateWidget = () => {
    const newWidget = addWidget("stat", DataType.PREVIOUS_STOCK_VALUE)
    setSelectedWidgetId(newWidget.id)
    setCurrentWidgetSettings(newWidget)
    setWidgetDialogMode("create")
    setPendingCreatedWidgetId(newWidget.id)
    setSettingsDialogOpen(true)
  }

  // Memoized stock metrics calculation with proper GBP calculations
  const stockMetrics = useMemo(() => {
    const analyticsKpis = (analyticsData as any)?.kpis || {}
    // Prefer AnalyticsContext widget KPIs when available (computed from dated sales/purchases + stock calculations).
    const analyticsTotalItems = Number(analyticsKpis?.totalItems ?? 0) || 0
    const analyticsLowStock = Number(analyticsKpis?.lowStockCount ?? 0) || 0
    const analyticsStockValue = Number(analyticsKpis?.totalStockValue ?? analyticsKpis?.totalInventoryValue ?? 0) || 0
    const analyticsSalesValue = Number(analyticsKpis?.totalSalesValue ?? analyticsKpis?.totalSales ?? 0) || 0
    const analyticsPurchaseValue = Number(analyticsKpis?.totalPurchaseValue ?? analyticsKpis?.totalPurchases ?? 0) || 0
    const analyticsProfitMargin = Number(analyticsKpis?.profitMargin ?? 0) || 0

    const totalItems = analyticsTotalItems > 0 ? analyticsTotalItems : stockState.products.length
    const lowStockCount =
      analyticsLowStock > 0
        ? analyticsLowStock
        : stockState.products.filter((p: any) => (p.predictedStock || 0) < (p.parLevel || 10)).length
    
    // Calculate total sales value (what we could sell for)
    const totalSalesValue =
      analyticsSalesValue > 0
        ? analyticsSalesValue
        : stockState.products.reduce((total: number, product: any) => {
            const salePrice =
              Number(product?.sale?.price ?? product?.salePrice ?? product?.salesPrice ?? product?.price ?? product?.sellingPrice ?? 0) || 0
            const quantity = Number(product?.currentStock ?? product?.predictedStock ?? product?.stockLevel ?? 0) || 0
            return total + (salePrice * quantity)
          }, 0)
    
    // Calculate profit margin based on cost vs sale price
    const totalCostValue =
      analyticsPurchaseValue > 0
        ? analyticsPurchaseValue
        : stockState.products.reduce((total: number, product: any) => {
            const costPrice =
              Number(
                product?.effectiveCost ??
                  product?.purchase?.price ??
                  product?.purchasePrice ??
                  product?.costPrice ??
                  product?.cost ??
                  0,
              ) || 0
            const quantity = Number(product?.currentStock ?? product?.predictedStock ?? product?.stockLevel ?? 0) || 0
            return total + (costPrice * quantity)
          }, 0)
    
    const computedMargin = totalSalesValue > 0 ? ((totalSalesValue - totalCostValue) / totalSalesValue) * 100 : 0
    const profitMargin = analyticsProfitMargin > 0 ? analyticsProfitMargin : computedMargin
    const totalProfit = totalSalesValue - totalCostValue
    
    const categories = [...new Set(stockState.products.map((p: any) => 
      resolveCategoryName(p)
    ).filter(Boolean))]
    const suppliers = [...new Set(stockState.products.map((p: any) => 
      resolveSupplierName(p)
    ).filter(Boolean))]
    
    
    return {
      totalItems,
      lowStockCount,
      // Stock value: prefer analytics KPI (uses effective cost + current stock) when present.
      stockValue: analyticsStockValue > 0 ? analyticsStockValue : totalCostValue,
      totalSalesValue,
      totalCostValue,
      categories,
      suppliers,
      profitMargin: Math.round(profitMargin * 10) / 10, // Round to 1 decimal
      totalProfit: Math.round(totalProfit * 100) / 100 // Round to 2 decimals for currency
    }
  }, [analyticsData, stockState.products, resolveCategoryName, resolveSupplierName])

  /** Labels + colors for chart breakdown mode (taxonomy rows carry `color`; strings in stockMetrics do not). */
  const stockBreakdownBucketLists = useMemo(() => {
    const palette = [
      "#19B9E6",
      "#1E88E5",
      "#44C3E4",
      "#0F5C8B",
      "#20A0EA",
      "#0C4E77",
    ]
    const legacyPalette = [
      themeConfig.brandColors.navy,
      themeConfig.colors.success.main,
      themeConfig.colors.warning.main,
      themeConfig.colors.error.main,
    ].map((value) => String(value || "").trim().toLowerCase())
    const stockBlueColor = (raw: any, i: number) => {
      const c = String(raw ?? "").trim()
      if (!c) return palette[i % palette.length]
      if (legacyPalette.includes(c.toLowerCase())) return palette[i % palette.length]
      return c
    }
    const rowColor = (row: any, i: number) => {
      return stockBlueColor(row?.color ?? row?.colour, i)
    }
    const colorFromEntity = (row: any, i: number) => {
      return stockBlueColor(row?.color ?? row?.colour, i)
    }
    const mapRows = (rows: any[] | undefined) => {
      const mapped = (rows || []).map((row, i) => ({
        key: String(row?.id ?? row?.legacyId ?? row?.name ?? i),
        label: String(row?.name ?? row?.title ?? row?.label ?? row?.id ?? `Series ${i + 1}`),
        color: rowColor(row, i),
      }))
      // In multi-site / demo views, the same taxonomy (e.g. "Spirits", "Manager")
      // exists once per venue, which inflates the donut/breakdown slice count and
      // shows duplicate labels. Collapse to one entry per normalized label,
      // keeping the first occurrence's color.
      const seen = new Set<string>()
      const out: typeof mapped = []
      for (const row of mapped) {
        const norm = row.label.trim().toLowerCase()
        if (!norm || seen.has(norm)) continue
        seen.add(norm)
        out.push(row)
      }
      return out
    }

    const categoryRows = mapRows(stockState.categories)
    let category = categoryRows
    if (!category.length) {
      const names = [...new Set((stockState.products || []).map((p: any) => resolveCategoryName(p)).filter(Boolean))]
      category = names.map((name, i) => {
        const row = (stockState.categories || []).find((c: any) => String(c?.name) === String(name))
        return {
          key: String(name),
          label: String(name),
          color: colorFromEntity(row, i),
        }
      })
    }

    let subcategory = mapRows(stockState.subcategories)
    if (!subcategory.length) {
      const labelFor = (p: any) =>
        String(p?.subcategoryName || p?.subCategory || "").trim() ||
        (() => {
          const id = p?.subcategoryId
          if (!id) return ""
          const sc = (stockState.subcategories || []).find((x: any) => String(x?.id) === String(id))
          return sc ? String(sc.name || id) : ""
        })()
      const names = [...new Set((stockState.products || []).map(labelFor).filter(Boolean))]
      subcategory = names.map((name, i) => {
        const row = (stockState.subcategories || []).find((c: any) => String(c?.name) === String(name))
        return {
          key: String(name),
          label: String(name),
          color: colorFromEntity(row, i),
        }
      })
    }

    let salesDivision = mapRows(stockState.salesDivisions)
    if (!salesDivision.length) {
      const labelFor = (p: any) =>
        String(p?.salesDivisionName || p?.salesDivision || "").trim() ||
        (() => {
          const id = p?.salesDivisionId
          if (!id) return ""
          const d = (stockState.salesDivisions || []).find((x: any) => String(x?.id) === String(id))
          return d ? String(d.name || id) : ""
        })()
      const names = [...new Set((stockState.products || []).map(labelFor).filter(Boolean))]
      salesDivision = names.map((name, i) => {
        const row = (stockState.salesDivisions || []).find((c: any) => String(c?.name) === String(name))
        return {
          key: String(name),
          label: String(name),
          color: colorFromEntity(row, i),
        }
      })
    }

    let course = mapRows(stockState.courses)
    if (!course.length) {
      const labelFor = (p: any) =>
        String(p?.courseName || p?.course || "").trim() ||
        (() => {
          const id = p?.courseId
          if (!id) return ""
          const c = (stockState.courses || []).find((x: any) => String(x?.id) === String(id))
          return c ? String(c.name || id) : ""
        })()
      const names = [...new Set((stockState.products || []).map(labelFor).filter(Boolean))]
      course = names.map((name, i) => {
        const row = (stockState.courses || []).find((c: any) => String(c?.name) === String(name))
        return {
          key: String(name),
          label: String(name),
          color: colorFromEntity(row, i),
        }
      })
    }

    let supplier = mapRows(stockState.suppliers)
    if (!supplier.length) {
      const names = [...new Set((stockState.products || []).map((p: any) => resolveSupplierName(p)).filter(Boolean))]
      supplier = names.map((name, i) => {
        const row = (stockState.suppliers || []).find((s: any) => String(s?.name) === String(name))
        return {
          key: String(name),
          label: String(name),
          color: colorFromEntity(row, i),
        }
      })
    }

    const locKeys = [
      ...new Set(
        (stockState.products || []).map((p: any) =>
          String(p?.location || p?.locationName || p?.locationId || "Unknown Location"),
        ),
      ),
    ]
    const location = locKeys.map((label, i) => ({
      key: label,
      label,
      color: palette[i % palette.length],
    }))

    return { category, subcategory, salesDivision, course, supplier, location }
  }, [
    stockState.categories,
    stockState.subcategories,
    stockState.salesDivisions,
    stockState.courses,
    stockState.suppliers,
    stockState.products,
    resolveCategoryName,
    resolveSupplierName,
  ])

  // Improved data function that generates realistic data from StockContext
  const getStockContextData = useCallback((widget: any, dataType: DataType) => {
    // Use memoized metrics
    const { totalItems, lowStockCount, stockValue, totalSalesValue, totalCostValue, categories, suppliers, profitMargin, totalProfit } = stockMetrics
    
    // Generate realistic historical data based on date range and frequency (stable)
    const generateHistoricalData = (baseValue: number, seriesKey: string) => {
      const rand = rngFor(
        `stock-hist|${seedPrefix}|${seriesKey}|${format(dateRange.startDate, "yyyy-MM-dd")}|${format(dateRange.endDate, "yyyy-MM-dd")}|${frequency}`,
      )
      const startDate = dateRange.startDate
      const endDate = dateRange.endDate
      const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))
      
      // Determine data points based on frequency
      let dataPoints = daysDiff
      let dateIncrement = 1 // days
      
      switch (frequency) {
        case 'hourly':
          dataPoints = Math.min(daysDiff * 24, 168) // Max 1 week
          dateIncrement = 1 / 24 // hours
          break
        case 'daily':
          dataPoints = Math.min(daysDiff, 90) // Max 90 days
          dateIncrement = 1 // days
          break
        case 'weekly':
          dataPoints = Math.min(Math.ceil(daysDiff / 7), 52) // Max 52 weeks
          dateIncrement = 7 // days
          break
        case 'monthly':
          dataPoints = Math.min(Math.ceil(daysDiff / 30), 24) // Max 24 months
          dateIncrement = 30 // days
          break
        case 'quarterly':
          dataPoints = Math.min(Math.ceil(daysDiff / 90), 8) // Max 8 quarters
          dateIncrement = 90 // days
          break
        case 'yearly':
          dataPoints = Math.min(Math.ceil(daysDiff / 365), 5) // Max 5 years
          dateIncrement = 365 // days
          break
        default:
          dataPoints = Math.min(daysDiff, 30) // Default to 30 days max
      }
      
      const timeKeyFor = (d: Date) => {
        if (frequency === "hourly") return format(d, "yyyy-MM-dd'T'HH:00:00")
        return format(d, "yyyy-MM-dd")
      }

      return Array.from({ length: dataPoints }).map((_, i) => {
        const currentDate = new Date(startDate.getTime() + i * dateIncrement * 24 * 60 * 60 * 1000)
        const date = timeKeyFor(currentDate)
        const variation = 0.9 + rand() * 0.2 // ±10% variation (stable)
        return {
          date,
          value: Math.round(baseValue * variation),
          stockValue: Math.round(stockValue * variation),
          itemCount: Math.round(totalItems * variation)
        }
      })
    }

    const actualSalesHistory = Array.isArray((analyticsData as any)?.salesHistory) ? ((analyticsData as any).salesHistory as any[]) : []
    const actualSalesRows = actualSalesHistory
      .map((s: any) => {
        const date = toFrequencyKey(s?.date || s?.label)
        const amount = Number(s?.amount ?? s?.value ?? s?.total ?? 0) || 0
        const quantity = Number(s?.items ?? s?.quantity ?? s?.qty ?? 1) || 1
        const profit = Number(s?.profit ?? amount * 0.3) || 0
        if (!date) return null
        return {
          date,
          amount,
          items: quantity,
          profit,
          [DataType.SALES]: { price: amount, quantity, percentage: 0, score: amount, value: amount, options: {} },
          [DataType.SALES_HISTORY]: { price: amount, quantity, percentage: 0, score: amount, value: amount, options: {} },
        }
      })
      .filter(Boolean) as any[]

    const actualStockCountHistory = Array.isArray((analyticsData as any)?.stockCounts) ? ((analyticsData as any).stockCounts as any[]) : []
    const actualStockCountRows = actualStockCountHistory
      .map((count: any) => {
        const date = toFrequencyKey(count?.date || count?.label)
        const counted = Number(count?.counted ?? count?.items ?? count?.quantity ?? count?.value ?? 0) || 0
        const accuracy = Number(count?.accuracy ?? 0) || 0
        const variance = Number(count?.variance ?? 0) || 0
        if (!date) return null
        return {
          date,
          counted,
          variance,
          accuracy,
          stockCountBucket: { quantity: counted, price: counted, percentage: accuracy, score: accuracy, value: counted, options: {} },
          [DataType.STOCK_COUNT]: { quantity: counted, price: counted, percentage: accuracy, score: accuracy, value: counted, options: {} },
          [DataType.STOCK_COUNTS_HISTORY]: { quantity: counted, price: counted, percentage: accuracy, score: accuracy, value: counted, options: {} },
        }
      })
      .filter(Boolean) as any[]

    // For cards (unified: CARD; legacy: STAT/DASHBOARD_CARD), provide the specific value
    if (widget.type === WidgetType.CARD || widget.type === WidgetType.DASHBOARD_CARD || widget.type === WidgetType.STAT) {
      const buildComparisonFromHistory = (history: any[], dt: DataType, mode: "price" | "quantity" | "percentage" | "score") => {
        try {
          if (!Array.isArray(history) || history.length < 2) return undefined
          const last = history[history.length - 1]
          const prev = history[history.length - 2]

          const read = (row: any): number => {
            const bucket = row?.[dt]
            if (typeof bucket === "number") return Number(bucket) || 0
            if (bucket && typeof bucket === "object") {
              if (mode === "price") return Number(bucket.price ?? bucket.value ?? bucket.quantity ?? 0) || 0
              if (mode === "percentage") return Number(bucket.percentage ?? bucket.rate ?? bucket.value ?? 0) || 0
              if (mode === "score") return Number(bucket.score ?? bucket.value ?? 0) || 0
              return Number(bucket.quantity ?? bucket.count ?? bucket.value ?? 0) || 0
            }

            // Fallback for the stock dashboard's generated rows.
            if (dt === DataType.TOTAL_ITEMS) return Number(row?.itemCount ?? row?.value ?? 0) || 0
            if (dt === DataType.STOCK_VALUE || dt === DataType.INVENTORY_VALUE) return Number(row?.stockValue ?? row?.value ?? 0) || 0
            if (dt === DataType.SALES) return Number(row?.amount ?? row?.stockValue ?? row?.value ?? 0) || 0
            if (dt === DataType.COST_OF_SALES) return Number(row?.stockValue ?? row?.value ?? 0) || 0
            if (dt === DataType.PROFIT) return Number(row?.profit ?? row?.stockValue ?? row?.value ?? 0) || 0
            return Number(row?.value ?? 0) || 0
          }

          const current = read(last)
          const previous = read(prev)
          const variance = current - previous
          const percentage = previous !== 0 ? (variance / previous) * 100 : null
          return { label: "vs previous period", variance, percentage, displayMode: mode, dataType: dt }
        } catch {
          return undefined
        }
      }

      switch (dataType) {
        case DataType.PREVIOUS_STOCK_VALUE:
          {
            const history = generateHistoricalData(stockValue, "previousStockValue")
            return {
            previousStockValue: stockValue,
            comparison: buildComparisonFromHistory(history as any[], DataType.PREVIOUS_STOCK_VALUE, "price"),
            history,
            }
          }
        case DataType.PREDICTED_STOCK_VALUE:
          {
            const history = generateHistoricalData(stockValue, "predictedStockValue")
            return {
            predictedStockValue: stockValue,
            comparison: buildComparisonFromHistory(history as any[], DataType.PREDICTED_STOCK_VALUE, "price"),
            history,
            }
          }
        case DataType.PURCHASES: {
          const purchasesValue = (stockState.purchaseOrders || []).reduce((sum: number, po: any) => {
            const v = po?.totalValue ?? po?.totalAmount ?? po?.total ?? po?.subtotal ?? po?.amount ?? 0
            return sum + (Number(v) || 0)
          }, 0)
          const history = generateHistoricalData(purchasesValue, "purchasesValue")
          return { purchasesValue, comparison: buildComparisonFromHistory(history as any[], DataType.PURCHASES, "price"), history }
        }
        case DataType.PROFIT:
          {
            const history = generateHistoricalData(totalProfit, "profit")
            return {
            profit: totalProfit,
            profitMargin,
            comparison: buildComparisonFromHistory(history as any[], DataType.PROFIT, "price"),
            history,
            // Breakdown bar: Net / Tax (total + % are shown in the main value area on the card).
            breakdownChartData: {
              labels: ["Net", "Tax"],
              datasets: [
                {
                  data: [
                    Math.max(0, totalProfit * 0.8),
                    Math.max(0, totalProfit * 0.2),
                  ],
                  backgroundColor: [
                    "#19B9E6",
                    "#0F5C8B",
                  ],
                },
              ],
            },
            }
          }
        case DataType.NO_STOCK_ITEMS: {
          const noStockItems = (stockState.products || []).filter((p: any) => (p?.predictedStock || 0) <= 0).length
          const history = generateHistoricalData(noStockItems, "noStockItems")
          return { noStockItems, comparison: buildComparisonFromHistory(history as any[], DataType.NO_STOCK_ITEMS, "quantity"), history }
        }
        case DataType.NEW_STOCK_ITEMS: {
          const newStockItems = (stockState.products || []).filter((p: any) => {
            const raw = p?.createdAt ?? p?.created ?? p?.createdOn ?? p?.dateCreated
            if (!raw) return false
            const d = raw instanceof Date ? raw : new Date(raw)
            return Number.isFinite(d.getTime()) ? d >= dateRange.startDate && d <= dateRange.endDate : false
          }).length
          const history = generateHistoricalData(newStockItems, "newStockItems")
          return { newStockItems, comparison: buildComparisonFromHistory(history as any[], DataType.NEW_STOCK_ITEMS, "quantity"), history }
        }
        case DataType.WASTAGE: {
          const wastage = (stockState.products || []).reduce((sum: number, p: any) => sum + (Number(p?.wastage) || 0), 0)
          const history = generateHistoricalData(wastage, "wastage")
          return { wastage, comparison: buildComparisonFromHistory(history as any[], DataType.WASTAGE, "price"), history }
        }
        case DataType.TOTAL_ITEMS:
          {
            const noStock = (stockState.products || []).filter((p: any) => (Number(p?.currentStock ?? p?.predictedStock ?? 0) || 0) <= 0).length
            const lowStock = (stockState.products || []).filter((p: any) => {
              const qty = Number(p?.currentStock ?? p?.predictedStock ?? 0) || 0
              const par = Number(p?.parLevel ?? p?.purchase?.reorderLevel ?? 0) || 0
              return qty > 0 && par > 0 && qty < par
            }).length
            const inStock = Math.max(0, totalItems - noStock - lowStock)
            const history = generateHistoricalData(totalItems, "totalItems")
            return {
              totalItems: totalItems,
              comparison: buildComparisonFromHistory(history as any[], DataType.TOTAL_ITEMS, "quantity"),
              history,
              // Breakdown bar: In stock / Low stock / No stock
              breakdownChartData: {
                labels: ["In stock", "Low stock", "No stock"],
                datasets: [
                  {
                    data: [inStock, lowStock, noStock],
                    backgroundColor: [themeConfig.colors.success.main, themeConfig.colors.warning.main, alpha(themeConfig.brandColors.navy, 0.4)],
                  },
                ],
              },
            }
          }
        case DataType.PROFIT_MARGIN:
          {
            const history = generateHistoricalData(profitMargin, "profitMargin")
            return {
            profitMargin: profitMargin,
            comparison: buildComparisonFromHistory(history as any[], DataType.PROFIT_MARGIN, "percentage"),
            history,
            }
          }
        case DataType.LOW_STOCK_ITEMS:
          {
            const history = generateHistoricalData(lowStockCount, "lowStockCount")
            return {
            lowStockItems: lowStockCount,
            comparison: buildComparisonFromHistory(history as any[], DataType.LOW_STOCK_ITEMS, "quantity"),
            history,
            }
          }
        case DataType.STOCK_VALUE:
        case DataType.INVENTORY_VALUE:
          {
            const history = generateHistoricalData(stockValue, "stockValue")
            return {
            totalValue: stockValue,
            inventoryValue: stockValue,
            comparison: buildComparisonFromHistory(history as any[], DataType.STOCK_VALUE, "price"),
            history,
            }
          }
        case DataType.STOCK_PROFIT:
          {
            const history = generateHistoricalData(totalProfit, "totalProfit")
            return {
            totalProfit: totalProfit,
            comparison: buildComparisonFromHistory(history as any[], DataType.STOCK_PROFIT, "price"),
            history,
            }
          }
        case DataType.SALES:
          {
            const history = actualSalesRows.length ? actualSalesRows : generateHistoricalData(totalSalesValue, "totalSalesValue")
            return {
            totalSalesValue: totalSalesValue,
            comparison: buildComparisonFromHistory(history as any[], DataType.SALES, "price"),
            history,
            }
          }
        case DataType.COST_OF_SALES:
          {
            const history = generateHistoricalData(totalCostValue, "totalCostValue")
            return {
            totalCostValue: totalCostValue,
            comparison: buildComparisonFromHistory(history as any[], DataType.COST_OF_SALES, "price"),
            history,
            }
          }
        default:
          {
            const history = generateHistoricalData(totalItems, "default")
            return {
            value: totalItems,
            comparison: buildComparisonFromHistory(history as any[], DataType.TOTAL_ITEMS, "quantity"),
            history,
            }
          }
      }
    }

    // For charts, provide the appropriate data
    switch (dataType) {
      case DataType.STOCK_COUNT:
        if (actualStockCountRows.length) {
          return { history: actualStockCountRows }
        }
        return { 
          history: generateHistoricalData(totalItems, "stockCount").map(d => ({
            date: d.date,
            stockCount: { quantity: d.itemCount, price: d.stockValue }
          }))
        }
      case DataType.STOCK_TRENDS:
        return { 
          history: generateHistoricalData(totalItems, "stockTrends").map(d => ({
            date: d.date,
            stockTrends: { 
              price: d.stockValue, 
              quantity: d.itemCount 
            },
            stockValue: d.stockValue,
            itemCount: d.itemCount,
            transactions: Math.round(d.value * 0.1)
          }))
        }
      case DataType.PURCHASES:
        return { 
          history: generateHistoricalData(stockState.purchaseOrders.length, "purchases").map(d => ({
            date: d.date,
            purchases: { quantity: d.value, price: d.stockValue }
          }))
        }
      case DataType.SALES:
        if (actualSalesRows.length) {
          return { history: actualSalesRows }
        }
        return { 
          history: generateHistoricalData(Math.round(totalItems * 0.1), "sales").map(d => ({
            date: d.date,
            sales: { quantity: d.value, price: d.stockValue }
          }))
        }
      case DataType.STOCK_BY_CATEGORY:
        const categoryData = categories.map((category) => {
          // Calculate actual values for this category
          const categoryProducts = stockState.products.filter((p: any) => 
            resolveCategoryName(p) === category
          )
          
          const categoryValue = categoryProducts.reduce((total: number, product: any) => {
            const costPrice = product.purchasePrice || product.costPrice || product.price || 0
            const quantity = product.predictedStock || 0
            return total + (costPrice * quantity)
          }, 0)
          
          const categoryCount = categoryProducts.length
          const catRow = (stockState.categories || []).find((c: any) => String(c?.name) === String(category))
          const colorRaw = String((catRow as any)?.color ?? (catRow as any)?.colour ?? "").trim()

          return {
            category,
            value: Math.round(categoryValue * 100) / 100, // Round to 2 decimals
            count: categoryCount,
            ...(colorRaw ? { color: colorRaw } : {}),
          }
        })
        
        return { 
          data: categoryData,
          history: generateHistoricalData(totalItems, "stockByCategory").map(d => ({
            date: d.date,
            stockByCategory: { 
              price: d.stockValue, 
              quantity: d.itemCount 
            }
          }))
        }
      case DataType.STOCK_BY_SUPPLIER:
        const supplierData = suppliers.map((supplier) => {
          // Calculate actual values for this supplier
          const supplierProducts = stockState.products.filter((p: any) => 
            resolveSupplierName(p) === supplier
          )
          
          const supplierValue = supplierProducts.reduce((total: number, product: any) => {
            const costPrice = product.purchasePrice || product.costPrice || product.price || 0
            const quantity = product.predictedStock || 0
            return total + (costPrice * quantity)
          }, 0)
          
          const supplierCount = supplierProducts.length
          const supRow = (stockState.suppliers || []).find((s: any) => String(s?.name) === String(supplier))
          const supColor = String((supRow as any)?.color ?? (supRow as any)?.colour ?? "").trim()

          return {
            supplier,
            value: Math.round(supplierValue * 100) / 100, // Round to 2 decimals
            count: supplierCount,
            ...(supColor ? { color: supColor } : {}),
          }
        })
        
        return { 
          data: supplierData,
          history: generateHistoricalData(totalItems, "stockBySupplier").map(d => ({
            date: d.date,
            stockBySupplier: { 
              price: d.stockValue, 
              quantity: d.itemCount 
            }
          }))
        }
      case DataType.TOP_SELLING_ITEMS:
        return { 
          data: stockState.products.slice(0, 5).map((product: any, index: number) => ({
            name: product.name || `Item ${index + 1}`,
            value: product.price || 0,
            quantity: product.predictedStock || 0
          }))
        }
      case DataType.STOCK_BY_LOCATION:
        const locations = [...new Set(stockState.products.map((p: any) => 
          p.location || p.locationName || p.locationId || 'Unknown Location'
        ).filter(Boolean))]
        
        const locationData = locations.map((location) => {
          const locationProducts = stockState.products.filter((p: any) => 
            (p.location || p.locationName || p.locationId) === location
          )
          
          const locationValue = locationProducts.reduce((total: number, product: any) => {
            const costPrice = product.purchasePrice || product.costPrice || product.price || 0
            const quantity = product.predictedStock || 0
            return total + (costPrice * quantity)
          }, 0)
          
          return {
            location,
            value: Math.round(locationValue * 100) / 100,
            count: locationProducts.length
          }
        })
        
        return { 
          data: locationData,
          history: generateHistoricalData(totalItems, "stockByLocation").map(d => ({
            date: d.date,
            stockByLocation: { 
              price: d.stockValue, 
              quantity: d.itemCount 
            }
          }))
        }
      case DataType.PURCHASE_HISTORY:
        return { 
          history: stockState.purchaseOrders.map((order: any, index: number) => ({
            date: new Date(Date.now() - index * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
            amount: order.total || order.amount || 0,
            items: order.items?.length || 0,
            supplier: order.supplier || 'Unknown Supplier'
          }))
        }
      case DataType.SALES_HISTORY:
        if (actualSalesRows.length) {
          return { history: actualSalesRows }
        }
        return { 
          history: generateHistoricalData(Math.round(totalItems * 0.1), "salesHistory").map(d => ({
            date: d.date,
            amount: d.stockValue,
            items: d.value,
            profit: d.stockValue * 0.3
          }))
        }
      case DataType.STOCK_COUNTS_HISTORY:
        if (actualStockCountRows.length) {
          return { history: actualStockCountRows }
        }
        const randAcc = rngFor(
          `stock-count-acc|${seedPrefix}|${format(dateRange.startDate, "yyyy-MM-dd")}|${format(dateRange.endDate, "yyyy-MM-dd")}|${frequency}`,
        )
        return { 
          history: generateHistoricalData(totalItems, "stockCountsHistory").map(d => ({
            date: d.date,
            counted: d.itemCount,
            variance: Math.round(d.itemCount * 0.05),
            accuracy: Math.round((1 - randAcc() * 0.1) * 100)
          }))
        }
      case DataType.PAR_LEVEL_STATUS:
        return { 
          data: stockState.products.slice(0, 10).map((product: any) => ({
            item: product.name || 'Unknown Item',
            current: product.predictedStock || 0,
            parLevel: product.parLevel || 10,
            status: (product.predictedStock || 0) < (product.parLevel || 10) ? 'Low' : 'OK'
          }))
        }
      case DataType.PROFIT_ANALYSIS:
        return { 
          data: stockState.products.slice(0, 10).map((product: any) => ({
            item: product.name || 'Unknown Item',
            cost: product.purchasePrice || product.costPrice || 0,
            price: product.price || 0,
            margin: product.price && product.purchasePrice ? 
              ((product.price - product.purchasePrice) / product.price) * 100 : 0,
            volume: product.predictedStock || 0
          }))
        }
      default:
        return { 
          history: generateHistoricalData(totalItems, "defaultHistory").map(d => ({
            date: d.date,
            value: d.value
          }))
        }
    }
  }, [
    dateRange,
    frequency,
    stockMetrics,
    stockState.purchaseOrders,
    stockState.categories,
    stockState.suppliers,
    stockState.products,
    analyticsData,
    resolveCategoryName,
    resolveSupplierName,
    seedPrefix,
    toFrequencyKey,
  ])

  // Widget data builder:
  // - Cards/stats use the existing StockContext-derived payloads
  // - Charts/tables use a consistent `history[]` structure keyed by series dataType (+ dataOption)
  const getWidgetDataForWidget = (widget: any) => {
    if (!widget) return { history: [] }

    const isChartOrTable =
      widget.type === WidgetType.BAR_CHART ||
      widget.type === WidgetType.LINE_CHART ||
      widget.type === WidgetType.PIE_CHART ||
      widget.type === WidgetType.TABLE ||
      widget.type === WidgetType.MULTIPLE_SERIES_LINE_CHART

    if (!isChartOrTable) {
      const dt = widget.dataType as DataType | undefined
      if (!dt) return { history: [] }
      return getStockContextData(widget, dt)
    }

    const seriesList = Array.isArray(widget.dataSeries) ? widget.dataSeries.filter((s: any) => s?.visible !== false) : []
    const effectiveSeries =
      seriesList.length > 0
        ? seriesList
        : widget.dataType
          ? [{ dataType: widget.dataType, displayMode: widget.displayMode || "quantity", label: "Series 1", color: themeConfig.brandColors.navy, visible: true }]
          : []

    const seriesDataTypes = new Set(effectiveSeries.map((series: any) => series?.dataType as DataType))
    const wantsActualSales =
      seriesDataTypes.has(DataType.SALES) ||
      seriesDataTypes.has(DataType.SALES_HISTORY) ||
      widget.dataType === DataType.SALES ||
      widget.dataType === DataType.SALES_HISTORY
    const wantsActualStockCounts =
      seriesDataTypes.has(DataType.STOCK_COUNT) ||
      seriesDataTypes.has(DataType.STOCK_COUNTS_HISTORY) ||
      widget.dataType === DataType.STOCK_COUNT ||
      widget.dataType === DataType.STOCK_COUNTS_HISTORY

    if (wantsActualSales || wantsActualStockCounts) {
      const salesHistory = Array.isArray((analyticsData as any)?.salesHistory) ? ((analyticsData as any).salesHistory as any[]) : []
      const stockCounts = Array.isArray((analyticsData as any)?.stockCounts) ? ((analyticsData as any).stockCounts as any[]) : []
      const salesByDate = new Map<string, { amount: number; quantity: number; profit: number }>()
      const countsByDate = new Map<string, { counted: number; variance: number; accuracy: number }>()

      for (const sale of salesHistory) {
        const date = String(sale?.date || sale?.label || "").slice(0, 10)
        if (!date) continue
        const prev = salesByDate.get(date) || { amount: 0, quantity: 0, profit: 0 }
        salesByDate.set(date, {
          amount: prev.amount + (Number(sale?.amount ?? sale?.value ?? sale?.total ?? 0) || 0),
          quantity: prev.quantity + (Number(sale?.items ?? sale?.quantity ?? sale?.qty ?? 1) || 1),
          profit: prev.profit + (Number(sale?.profit ?? 0) || 0),
        })
      }

      for (const count of stockCounts) {
        const date = String(count?.date || count?.label || "").slice(0, 10)
        if (!date) continue
        const prev = countsByDate.get(date) || { counted: 0, variance: 0, accuracy: 0 }
        const counted = Number(count?.counted ?? count?.items ?? count?.quantity ?? count?.value ?? 0) || 0
        const accuracy = Number(count?.accuracy ?? 0) || 0
        countsByDate.set(date, {
          counted: prev.counted + counted,
          variance: prev.variance + (Number(count?.variance ?? 0) || 0),
          accuracy: accuracy || prev.accuracy,
        })
      }

      const actualDates = Array.from(new Set([...salesByDate.keys(), ...countsByDate.keys()])).sort()
      if (actualDates.length > 0) {
        const history = actualDates.map((date) => {
          const sale = salesByDate.get(date)
          const count = countsByDate.get(date)
          const row: any = { date }
          if (sale) {
            row.amount = sale.amount
            row.items = sale.quantity
            row.profit = sale.profit
            row[DataType.SALES] = { price: sale.amount, quantity: sale.quantity, percentage: 0, score: sale.amount, value: sale.amount, options: {} }
            row[DataType.SALES_HISTORY] = { price: sale.amount, quantity: sale.quantity, percentage: 0, score: sale.amount, value: sale.amount, options: {} }
          }
          if (count) {
            row.counted = count.counted
            row.variance = count.variance
            row.accuracy = count.accuracy
            row.stockCount = { price: count.counted, quantity: count.counted, percentage: count.accuracy, score: count.accuracy, value: count.counted, options: {} }
            row[DataType.STOCK_COUNT] = { price: count.counted, quantity: count.counted, percentage: count.accuracy, score: count.accuracy, value: count.counted, options: {} }
            row[DataType.STOCK_COUNTS_HISTORY] = { price: count.counted, quantity: count.counted, percentage: count.accuracy, score: count.accuracy, value: count.counted, options: {} }
          }
          return row
        })
        return { history }
      }
    }

    // Inventory Value by Sales Division (categorical bar): return `data[]` so bars use distinct labels/colors.
    if (widget.type === WidgetType.BAR_CHART && String((widget as any)?.breakdownBy || "") === "salesDivision") {
      const dt0 = (effectiveSeries[0]?.dataType || widget.dataType || DataType.INVENTORY_VALUE) as DataType
      if (dt0 === DataType.INVENTORY_VALUE || dt0 === DataType.STOCK_VALUE) {
        const divisions = (stockBreakdownBucketLists as any)?.salesDivision || []
        const nameForProduct = (p: any) => {
          const explicit = String(p?.salesDivisionName || p?.salesDivision || "").trim()
          if (explicit) return explicit
          const id = p?.salesDivisionId
          if (id) {
            const d = (stockState.salesDivisions || []).find((x: any) => String(x?.id) === String(id))
            if (d) return String(d.name || id)
            return String(id)
          }
          return "Unassigned"
        }
        const costForProduct = (p: any) => Number(p?.effectiveCost ?? p?.purchase?.price ?? p?.purchasePrice ?? p?.costPrice ?? p?.cost ?? 0) || 0

        // Prefer latest stock count (works in demo where products may not have currentStock populated).
        const counts = (stockState.stockCounts || []) as any[]
        const latest = counts
          .slice()
          .sort((a: any, b: any) => Date.parse(String(b?.date || b?.dateUK || b?.createdAt || 0)) - Date.parse(String(a?.date || a?.dateUK || a?.createdAt || 0)))[0]

        const totals = new Map<string, number>()
        if (latest && Array.isArray(latest.items) && latest.items.length > 0) {
          for (const it of latest.items as any[]) {
            const pid = String(it?.productId || it?.id || "").trim()
            if (!pid) continue
            const p = (stockState.products || []).find((row: any) => String(row?.id || "") === pid)
            if (!p) continue
            const qty = Number(it?.countedTotal ?? it?.countedQuantity ?? 0) || 0
            const v = Math.max(0, costForProduct(p) * qty)
            const key = nameForProduct(p)
            totals.set(key, (totals.get(key) || 0) + v)
          }
        } else {
          // Fallback to product quantities if no counts are available.
          for (const p of stockState.products || []) {
            const qty = Number((p as any)?.currentStock ?? (p as any)?.predictedStock ?? (p as any)?.stock ?? (p as any)?.quantity ?? 0) || 0
            const v = Math.max(0, costForProduct(p) * qty)
            const key = nameForProduct(p)
            totals.set(key, (totals.get(key) || 0) + v)
          }
        }
        const rows = Array.from(totals.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([label, value]) => {
            const match = divisions.find((d: any) => String(d?.label) === String(label) || String(d?.key) === String(label))
            return {
              salesDivision: label,
              // Provide both `price` and `value` so the bar chart can read it in price/quantity modes.
              price: value,
              value,
              ...(match?.color ? { color: match.color } : {}),
            }
          })
        return { data: rows }
      }
    }

    const baseFor = (dt: DataType): number => {
      const { totalItems, stockValue, totalSalesValue, totalCostValue, totalProfit, profitMargin, lowStockCount } = stockMetrics
      switch (dt) {
        case DataType.TOTAL_ITEMS:
          return totalItems || 0
        case DataType.STOCK_VALUE:
        case DataType.INVENTORY_VALUE:
          return stockValue || 0
        case DataType.SALES:
          return totalSalesValue || 0
        case DataType.PURCHASES:
        case DataType.COST_OF_SALES:
          return totalCostValue || 0
        case DataType.PROFIT:
        case DataType.STOCK_PROFIT:
          return totalProfit || 0
        case DataType.PROFIT_MARGIN:
          return profitMargin || 0
        case DataType.LOW_STOCK_ITEMS:
          return lowStockCount || 0
        case DataType.WASTAGE: {
          const wastage = (stockState.products || []).reduce((sum: number, p: any) => sum + (Number(p?.wastage) || 0), 0)
          return wastage || 0
        }
        default:
          return Number((getStockContextData(widget, dt) as any)?.value ?? 0) || 0
      }
    }

    const valueForSeries = (s: any): number => {
      const dt = s.dataType as DataType
      const opt = typeof s.dataOption === "string" ? s.dataOption : ""
      const {
        totalItems,
        stockValue,
        totalSalesValue,
        totalCostValue,
        totalProfit,
        profitMargin,
        lowStockCount,
      } = stockMetrics

      if (dt === DataType.SALES) {
        if (opt === "net") return (totalSalesValue || 0) * 0.8
        return totalSalesValue || 0
      }
      if (dt === DataType.PURCHASES || dt === DataType.COST_OF_SALES) {
        if (opt === "net") return (totalCostValue || 0) * 0.8
        return totalCostValue || 0
      }
      if (dt === DataType.PROFIT || dt === DataType.STOCK_PROFIT) {
        if (opt === "percentage") return profitMargin || 0
        return totalProfit || 0
      }
      if (dt === DataType.PROFIT_MARGIN) {
        return profitMargin || 0
      }
      if (dt === DataType.LOW_STOCK_ITEMS) {
        return lowStockCount || 0
      }
      if (dt === DataType.TOTAL_ITEMS) {
        return totalItems || 0
      }
      if (dt === DataType.STOCK_VALUE || dt === DataType.INVENTORY_VALUE) {
        return stockValue || 0
      }
      if (dt === DataType.WASTAGE) {
        return (stockState.products || []).reduce((sum: number, p: any) => sum + (Number(p?.wastage) || 0), 0)
      }
      return baseFor(dt)
    }

    const randFor = (key: string) => rngFor(`widget-series|${seedPrefix}|${widget.id}|${key}|${format(dateRange.startDate, "yyyy-MM-dd")}|${format(dateRange.endDate, "yyyy-MM-dd")}|${frequency}`)
    const startDate = dateRange.startDate
    const endDate = dateRange.endDate
    const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))
    let dataPoints = Math.min(daysDiff, 30)
    let dateIncrement = 1
    switch (frequency) {
      case "hourly":
        dataPoints = Math.min(daysDiff * 24, 168)
        dateIncrement = 1 / 24
        break
      case "daily":
        dataPoints = Math.min(daysDiff, 90)
        dateIncrement = 1
        break
      case "weekly":
        dataPoints = Math.min(Math.ceil(daysDiff / 7), 52)
        dateIncrement = 7
        break
      case "monthly":
        dataPoints = Math.min(Math.ceil(daysDiff / 30), 24)
        dateIncrement = 30
        break
      case "yearly":
        dataPoints = Math.min(Math.ceil(daysDiff / 365), 5)
        dateIncrement = 365
        break
    }

    const timeKeyFor = (d: Date) => {
      if (frequency === "hourly") return format(d, "yyyy-MM-dd'T'HH:00:00")
      return format(d, "yyyy-MM-dd")
    }

    const dates = Array.from({ length: Math.max(1, dataPoints) }).map((_, i) => {
      const currentDate = new Date(startDate.getTime() + i * dateIncrement * 24 * 60 * 60 * 1000)
      return timeKeyFor(currentDate)
    })

    // Breakdown mode: create multiple datasets from a single metric.
    if ((widget as any)?.dataConfigMode === "breakdown" && (widget as any)?.breakdownBy) {
      const dt0 = (effectiveSeries[0]?.dataType || widget.dataType || DataType.TOTAL_ITEMS) as DataType
      const mode0 = (effectiveSeries[0]?.displayMode || widget.displayMode || "quantity") as any
      const by = String((widget as any).breakdownBy)
      const listKey =
        by === "category"
          ? "category"
          : by === "subcategory"
            ? "subcategory"
            : by === "salesDivision"
              ? "salesDivision"
              : by === "course"
                ? "course"
                : by === "supplier"
                  ? "supplier"
                  : by === "location"
                    ? "location"
                    : null
      let buckets: { key: string; label: string; color: string }[] =
        listKey && (stockBreakdownBucketLists as any)[listKey] ? [...(stockBreakdownBucketLists as any)[listKey]] : []
      if (!buckets.length) {
        const ph = ["#19B9E6", "#1E88E5", "#0F5C8B"]
        buckets = ["A", "B", "C"].map((k, i) => ({ key: k, label: k, color: ph[i % ph.length] }))
      }

      // Special: purchases by supplier table stays as a matrix: dates on one axis, suppliers on the other.
      const wantsPurchasesBySupplierTable =
        widget.type === WidgetType.TABLE && by === "supplier" && (dt0 === DataType.PURCHASES || dt0 === DataType.PURCHASE_HISTORY)
      if (wantsPurchasesBySupplierTable) {
        const purchaseDateKey = (po: any) => {
          const raw = po?.dateOrdered ?? po?.orderDate ?? po?.date ?? po?.createdAt ?? po?.created_at ?? ""
          if (typeof raw === "number") {
            const parsed = new Date(raw < 10000000000 ? raw * 1000 : raw)
            return Number.isFinite(parsed.getTime()) ? format(parsed, "yyyy-MM-dd") : ""
          }
          const text = String(raw || "").trim()
          const parsed = text ? new Date(text) : null
          return parsed && Number.isFinite(parsed.getTime()) ? format(parsed, "yyyy-MM-dd") : text.slice(0, 10)
        }

        const supplierByKey = new Map(buckets.map((bucket: any) => [String(bucket.key), bucket.label]))
        const totalsBySupplierDate = new Map<string, Map<string, number>>()
        for (const po of (stockState.purchaseOrders || []) as any[]) {
          const supplierId = String(po?.supplierId || po?.supplierID || "").trim()
          const supplierName = String(po?.supplierName || po?.supplier || supplierByKey.get(supplierId) || supplierId || "Unknown Supplier")
          const date = purchaseDateKey(po)
          if (!date) continue
          const amt = Number(po?.totalValue ?? po?.totalAmount ?? po?.total ?? po?.subtotal ?? po?.amount ?? 0) || 0
          const byDate = totalsBySupplierDate.get(supplierName) || new Map<string, number>()
          byDate.set(date, (byDate.get(date) || 0) + amt)
          totalsBySupplierDate.set(supplierName, byDate)
        }

        const labels = Array.from(new Set([...dates, ...Array.from(totalsBySupplierDate.values()).flatMap((byDate) => Array.from(byDate.keys()))]))
          .sort()
          .filter((date) => !dateRange || (date >= format(dateRange.startDate, "yyyy-MM-dd") && date <= format(dateRange.endDate, "yyyy-MM-dd")))
        const supplierTotals = Array.from(totalsBySupplierDate.entries()).map(([supplier, byDate]) => ({
          supplier,
          total: Array.from(byDate.values()).reduce((sum, value) => sum + value, 0),
          byDate,
        }))
        const datasets = supplierTotals
          .sort((a, b) => b.total - a.total)
          .map(({ supplier, byDate }, idx) => ({
            label: supplier,
            data: labels.map((date) => byDate.get(date) || 0),
            borderColor: buckets[idx]?.color || widget.colors?.series?.[idx] || themeConfig.brandColors.navy,
            backgroundColor: buckets[idx]?.color || widget.colors?.series?.[idx] || themeConfig.brandColors.navy,
          }))
        const baseValue = baseFor(dt0)
        return {
          [dt0]: { price: baseValue, quantity: baseValue, percentage: baseValue, score: baseValue, value: baseValue, options: {} },
          breakdownChartData: { labels, datasets },
          breakdownMeta: { displayMode: mode0 },
        }
      }

      const labels = dates.map((d) => d)
      const datasets = buckets.map((b: any, idx: number) => {
        const r = randFor(`breakdown|${String((widget as any).breakdownBy)}|${b.key}|${String(dt0)}`)
        const base = baseFor(dt0)
        return {
          label: b.label,
          data: labels.map((_d: string, i: number) => {
            const wave = 0.92 + 0.16 * Math.sin((i / Math.max(1, labels.length - 1)) * Math.PI * 2)
            const jitter = 0.88 + r() * 0.24
            return Math.max(0, base * wave * jitter * (0.4 + (idx + 1) / (buckets.length + 2)))
          }),
          borderColor: b.color || themeConfig.brandColors.navy,
          backgroundColor: b.color || themeConfig.brandColors.navy,
        }
      })

      // Pie charts want category labels.
      const pieLabels = buckets.map((b: any) => b.label)
      const pieDataset = buckets.map((b: any, idx: number) => {
        const r = randFor(`breakdown-pie|${String((widget as any).breakdownBy)}|${b.key}|${String(dt0)}`)
        return Math.max(0, baseFor(dt0) * (0.6 + r() * 0.8) * (0.4 + (idx + 1) / (buckets.length + 2)))
      })

      const baseValue = baseFor(dt0)
      return {
        [dt0]: { price: baseValue, quantity: baseValue, percentage: baseValue, score: baseValue, value: baseValue, options: {} },
        breakdownChartData:
          widget.type === WidgetType.PIE_CHART
            ? { labels: pieLabels, datasets: [{ label: String(dt0), data: pieDataset, backgroundColor: buckets.map((b: any, i: number) => b.color || widget.colors?.series?.[i] || themeConfig.brandColors.navy) }] }
            : { labels, datasets },
        breakdownMeta: { displayMode: mode0 },
      }
    }

    // Stock demo: prefer real sales/purchases history for the "Sales vs Cost of Sales vs Wastage" widget.
    if (String(widget?.id || "") === "stock-sales-cost-wastage" && (widget.type === WidgetType.LINE_CHART || widget.type === WidgetType.MULTIPLE_SERIES_LINE_CHART)) {
      const salesHistory = Array.isArray((analyticsData as any)?.salesHistory) ? ((analyticsData as any).salesHistory as any[]) : []
      const purchaseHistory = Array.isArray((analyticsData as any)?.purchaseHistory) ? ((analyticsData as any).purchaseHistory as any[]) : []

      if (salesHistory.length > 0) {
        const salesByDate = new Map<string, number>()
        for (const s of salesHistory) {
          const d = toFrequencyKey(s?.date || s?.label)
          if (!d) continue
          const amt = Number(s?.amount ?? s?.value ?? 0) || 0
          salesByDate.set(d, (salesByDate.get(d) || 0) + amt)
        }

        const costByDate = new Map<string, number>()
        for (const p of purchaseHistory) {
          const d = toFrequencyKey(p?.date || p?.dateOrdered || p?.orderDate || p?.createdAt || p?.created_at)
          if (!d) continue
          const amt = Number(p?.amount ?? p?.totalValue ?? p?.value ?? 0) || 0
          costByDate.set(d, (costByDate.get(d) || 0) + amt)
        }

        // Keep chart aligned to selected frequency window, not just where sales exist.
        const seriesDates: string[] = (frequency === "hourly" ? dates : Array.from(salesByDate.keys())).slice().sort()
        const wastageTotal = (stockState.products || []).reduce((sum: number, p: any) => sum + (Number(p?.wastage) || 0), 0)
        const wastagePerPoint = wastageTotal > 0 ? wastageTotal / Math.max(1, seriesDates.length) : 0

        const history = seriesDates.map((d: string, idx: number) => {
          const salesAmt = salesByDate.get(d) || 0
          const costAmt = costByDate.get(d) ?? salesAmt * 0.6
          const wasteAmt = wastagePerPoint * (0.9 + (idx % 5) * 0.03)
          return {
            date: d,
            [DataType.SALES]: { price: salesAmt, quantity: salesAmt, percentage: 0, score: 0, options: {} },
            [DataType.COST_OF_SALES]: { price: costAmt, quantity: costAmt, percentage: 0, score: 0, options: {} },
            [DataType.WASTAGE]: { price: wasteAmt, quantity: wasteAmt, percentage: 0, score: 0, options: {} },
          }
        })

        return { history }
      }
    }

    // Series mode: build a `history[]` bucket per date with per-series keys.
    const history = dates.map((date, i) => {
      const row: any = { date }
      for (const s of effectiveSeries) {
        const dt = s.dataType as DataType
        const optKey = typeof s.dataOption === "string" ? s.dataOption : undefined
        const r = randFor(`series|${String(dt)}|${String(optKey || "base")}`)
        const base = valueForSeries(s)
        const wave = 0.92 + 0.16 * Math.sin((i / Math.max(1, dates.length - 1)) * Math.PI * 2)
        const jitter = 0.88 + r() * 0.24
        const v = base * wave * jitter

        row[dt] = row[dt] || { price: 0, quantity: 0, percentage: 0, score: 0, options: {} }
        const bucket = { price: v, quantity: v, percentage: v, score: v }
        if (optKey) {
          row[dt].options[optKey] = bucket
          if (!row[dt].price && !row[dt].quantity && !row[dt].percentage && !row[dt].score) {
            Object.assign(row[dt], bucket)
          }
        } else {
          Object.assign(row[dt], bucket)
        }
      }
      return row
    })

    return { history }
  }

  const handleClearWidgets = () => {
    setClearWidgetsDialogOpen(true)
  }

  const confirmClearWidgets = () => {
    clearAllWidgets()
    setClearWidgetsDialogOpen(false)
  }

  // Show location placeholder if no company is selected
  // Check companyState directly (source of truth) as stockState might not be synced yet
  if (!coreContextsReady && !companyState.companyID) {
    return (
      <Box
        sx={{
          ...sectionPageShellSx,
          bgcolor: "background.default",
          display: "flex",
          alignItems: "flex-start",
          p: 3,
        }}
      >
        <BrandedAppLoader variant="inline" />
      </Box>
    )
  }

  if (!companyState.companyID) {
    return <LocationPlaceholder />
  }

  const showStockSectionLoader =
    !coreContextsReady ||
    (!permissionsLoaded && navigationTabs.length === 0) ||
    (!analyticsData && (stockState.loading || !stockDataReady))

  if (showStockSectionLoader) {
    return (
      <Box
        sx={{
          ...sectionPageShellSx,
          bgcolor: "background.default",
          display: "flex",
          alignItems: "flex-start",
          p: 3,
        }}
      >
        <BrandedAppLoader variant="inline" />
      </Box>
    )
  }

  // Show message if no tabs are visible due to permissions (only after permissions are loaded)
  if (permissionsLoaded && navigationTabs.length === 0) {
    return (
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          bgcolor: "background.default",
          p: 3,
        }}
      >
        <Typography variant="h5" gutterBottom>
          Access Restricted
        </Typography>
        <Typography variant="body1" color="text.secondary" textAlign="center">
          You don't have permission to access any stock management features. Please contact your administrator.
        </Typography>
      </Box>
    )
  }

  // Dashboard content to be collapsed with tabs
  const dashboardContent = (
    <Box sx={{ width: "100%" }}>
      <DashboardHeader
        title="Stock Dashboard"
        subtitle="Stock Dashboard"
        canEdit={canEditStock()}
        isEditing={isEditing}
        onToggleEdit={toggleEditMode}
        onClearWidgets={handleClearWidgets}
        onRevert={handleRevert}
        canUndo={canUndo}
        onCancel={handleCancel}
        onRestoreDefaults={handleRestoreDefaults}
        showGrid={showGrid}
        onToggleGrid={setShowGrid}
        menuItems={[
          {
            label: "Widget",
            onClick: handleCreateWidget,
            permission: canEditStock(),
          },
          {
            label: "Product",
            onClick: () => navigate("/Stock/Items?crudEntity=product&crudMode=create"),
            permission: canEditStock(),
          },
          {
            label: "Stock Count",
            onClick: () => navigate("/Stock/StockCounts?crudEntity=stockCount&crudMode=create"),
            permission: canEditStock(),
          },
          {
            label: "Purchase",
            onClick: () => navigate("/Stock/PurchaseOrders?crudEntity=purchaseOrder&crudMode=create"),
            permission: canEditStock(),
          },
          {
            label: "Par Level",
            onClick: () => navigate("/Stock/ParLevels?crudEntity=parLevel&crudMode=create"),
            permission: canEditStock(),
          },
        ]}
        dateRange={{
          value: selectedDateRange,
          label: getDateRangeLabel(),
          onChange: handleDateRangeChange,
        }}
        dateWindow={{
          startDate: dateRange.startDate,
          endDate: dateRange.endDate,
          onNavigateRangeChange: (startDate, endDate) => {
            setDateRange({ startDate, endDate })
          },
          onCustomRangeChange: (startDate, endDate) => {
            setSelectedDateRange("custom")
            setDateRange({ startDate, endDate })
          },
        }}
        frequency={{
          value: frequency,
          options: smartFrequencyKeys,
          onChange: handleFrequencyChange,
        }}
      />

      <Box
        ref={canvasViewportRef}
        sx={{
          width: "100%",
          mb: 1.5,
          overflowX: "hidden",
          overflowY: "hidden",
        }}
      >
        <Box
          sx={{
            position: "relative",
            height: `${scaledHeight}px`,
            overflow: isEditing ? "visible" : "hidden",
          }}
        >
          <Box
            sx={{
              position: "relative",
              width: `${canvasWidth}px`,
              minHeight: `${effectiveContainerHeight}px`,
              pt: 2,
              px: 2,
              pb: 0,
              backgroundColor: theme.palette.background.default,
              backgroundImage: showGrid
                ? `linear-gradient(${alpha(themeConfig.brandColors.navy, 0.05)} 1px, transparent 1px), 
                 linear-gradient(90deg, ${alpha(themeConfig.brandColors.navy, 0.05)} 1px, transparent 1px)`
                : "none",
              backgroundSize: `${GRID_CELL_SIZE}px ${GRID_CELL_SIZE}px`,
              backgroundPosition: "0 0",
              transform: canvasScale === 1 ? "none" : `scale(${canvasScale})`,
              transformOrigin: "top left",
            }}
          >
          <Suspense fallback={null}>
            {dashboardState.widgets.length === 0 && (
              <Box sx={{ textAlign: "center", py: 4 }}>
                <Typography variant="h6" color="text.secondary" sx={{ mb: 2 }}>
                  No widgets found. Click "Add Widget" to get started.
                </Typography>
              </Box>
            )}
            {dashboardState.widgets.map((widget) => {
              return (
                <Rnd
                  key={widget.id}
                  default={{
                    x: widget.x,
                    y: widget.y,
                    width: widget.width,
                    height: widget.height,
                  }}
                  size={{ width: widget.width, height: widget.height }}
                  position={{ x: widget.x, y: widget.y }}
                  minWidth={widget.minW * GRID_CELL_SIZE}
                  minHeight={widget.minH * GRID_CELL_SIZE}
                  disableDragging={!isEditing}
                  enableResizing={isEditing}
                  bounds={isEditing ? undefined : "parent"}
                  onDragStop={(_e, d) => {
                    updateWidgetPosition(widget.id, { x: d.x, y: d.y })
                  }}
                  onResizeStop={(_e, _direction, ref, _delta, position) => {
                    updateWidgetSize(widget.id, {
                      width: ref.offsetWidth,
                      height: ref.offsetHeight,
                    })
                    updateWidgetPosition(widget.id, {
                      x: position.x,
                      y: position.y,
                    })
                  }}
                  style={{
                    border: selectedWidgetId === widget.id ? `2px solid ${themeConfig.brandColors.navy}` : "none",
                    borderRadius: "8px",
                    overflow: isEditing ? "visible" : "hidden",
                    zIndex: isEditing && selectedWidgetId === widget.id ? 1000 : 1,
                  }}
                  onDragStart={() => isEditing && setSelectedWidgetId(widget.id)}
                  onMouseDown={() => isEditing && setSelectedWidgetId(widget.id)}
                  onContextMenu={(e: React.MouseEvent<Element, MouseEvent>) => handleWidgetContextMenu(e, widget.id)}
                  dragGrid={[GRID_CELL_SIZE, GRID_CELL_SIZE]}
                  resizeGrid={[GRID_CELL_SIZE, GRID_CELL_SIZE]}
                  scale={canvasScale}
                >
                  <Box sx={{ height: "100%", width: "100%", overflow: isEditing ? "visible" : "hidden" }}>
                    <DynamicWidget
                      widget={widget}
                      data={getWidgetDataForWidget(widget)}
                      onSettingsOpen={handleOpenWidgetSettings}
                      onRemove={removeWidget}
                      isEditing={isEditing}
                    />
                  </Box>
                </Rnd>
              )
            })}
          </Suspense>
          </Box>
        </Box>
      </Box>
    </Box>
  )

  const activeNavigationTab = navigationTabs[activeTab]
  const isDashboardTab = activeNavigationTab?.slug === "dashboard"

  return (
    <>
      <Box
        sx={{
          ...sectionPageShellSx,
          mt: isTabsExpanded ? 0 : -2,
          transition: "margin 0.3s ease",
        }}
      >
        <SectionTabNav
          tabs={navigationTabs}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          isExpanded={isTabsExpanded}
          onToggleExpanded={toggleTabsExpanded}
        />

        <Box sx={{ flexGrow: 1, overflow: "auto", width: "100%" }}>
          {isDashboardTab ? (
            dashboardContent
          ) : (
            <Suspense fallback={stockTabFallback}>
              {activeNavigationTab?.component}
            </Suspense>
          )}
        </Box>
      </Box>

      {/* Widget Context Menu */}
      <WidgetContextMenu
        open={contextMenu !== null}
        position={contextMenu ? { x: contextMenu.mouseX, y: contextMenu.mouseY } : { x: 0, y: 0 }}
        onClose={() => setContextMenu(null)}
        widgetId={contextMenu?.widgetId || ""}
        onSettingsOpen={handleOpenWidgetSettings}
        onRemove={() => {
          if (contextMenu) {
            removeWidget(contextMenu.widgetId)
            setContextMenu(null)
          }
        }}
      />

      {/* Widget Settings Dialog */}
      {settingsDialogOpen && (
        <Suspense fallback={null}>
          <WidgetSettingsDialog
            open={settingsDialogOpen}
            onClose={handleCloseWidgetDialog}
            widget={currentWidgetSettings}
            onSave={handleSaveWidgetSettings}
            availableDataTypes={getStockDataTypes(getAvailableDataTypes)}
            cardDataTypes={getStockCardDataTypes() as any}
            seriesDataTypes={getStockDataTypes(getAvailableDataTypes)}
            mode={widgetDialogMode}
          />
        </Suspense>
      )}

      {customDateDialogOpen && (
        <Suspense fallback={null}>
          <CustomDateRangeDialog
            open={customDateDialogOpen}
            startDate={dateRange.startDate}
            endDate={dateRange.endDate}
            onClose={() => setCustomDateDialogOpen(false)}
            onApply={handleCustomDateApply}
            onStartDateChange={(startDate) => setDateRange((prev) => ({ ...prev, startDate }))}
            onEndDateChange={(endDate) => setDateRange((prev) => ({ ...prev, endDate }))}
          />
        </Suspense>
      )}
      {/* Clear Widgets Confirmation Dialog */}
      <Dialog open={clearWidgetsDialogOpen} onClose={() => setClearWidgetsDialogOpen(false)}>
        <DialogTitle>Clear All Widgets</DialogTitle>
        <DialogContent>
          <Typography>
            Are you sure you want to remove all widgets from the dashboard? This action cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setClearWidgetsDialogOpen(false)}>Cancel</Button>
          <Button onClick={confirmClearWidgets} variant="contained" color="error">
            Clear All Widgets
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}

export default StockDashboard
