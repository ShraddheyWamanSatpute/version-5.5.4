"use client"

import React, { Suspense, useState, useEffect, useCallback, useMemo, useRef } from "react"
import {
  Box,
  Typography,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from "@mui/material"
import { useGlobalDashboardContext, useAnalytics } from "../../backend/context/AnalyticsContext"
import { useNavigate } from "react-router-dom"

import { format, subDays } from "date-fns"
import { DatePicker, LocalizationProvider } from "@mui/x-date-pickers"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"

import { Rnd } from "react-rnd"

import useWidgetManager from "../hooks/useWidgetManager"
import useResponsiveWidgetCanvas from "../hooks/useResponsiveWidgetCanvas"
import WidgetContextMenu from "../components/reusable/WidgetContextMenu"
import DynamicWidget from "../components/reusable/DynamicWidget"
import { DataType, WidgetType } from "../types/WidgetTypes"
import DashboardHeader from "../components/reusable/DashboardHeader"
import LocationPlaceholder from "../components/common/LocationPlaceholder"
import BrandedAppLoader from "../components/global/BrandedAppLoader"
import { alpha, useTheme } from "@mui/material/styles"
import { themeConfig } from "../../theme/AppTheme"
import { sectionPageShellSx } from "../constants/layoutChrome"
import { coerceFrequency, getSmartFrequencyOptions } from "../utils/smartFrequency"
import { hydrateWidgetCache } from "../utils/hydrateWidgetCache"

// Lazy-load heavy dialog (matches StockDashboardFull / POS / HR patterns) so the
// section's first paint isn't blocked by the settings dialog bundle.
const WidgetSettingsDialog = React.lazy(() => import("../components/reusable/WidgetSettingsDialog"))

// Define the GRID_CELL_SIZE constant
const GRID_CELL_SIZE = 20

type GlobalDashboardCtx = ReturnType<typeof useGlobalDashboardContext>

const DashboardContent: React.FC<{ ctx: GlobalDashboardCtx }> = ({ ctx }) => {
  const navigate = useNavigate()
  const theme = useTheme()
  const isEditingRef = useRef(false)
  const { companyState, hasPermission, hrState, stockState, financeState, bookingsState, posState } = ctx
  const { bookings, tables: bookingTables } = bookingsState

  // Analytics context — mirrors the section dashboards (Stock/POS/HR/etc.) so
  // KPI cards source numbers from the same memoized bundles, instant cache
  // hydration paints valid data on first frame, and `getAvailableDataTypes`
  // drives the widget settings list so it never goes stale.
  const {
    getCompanyWidgets,
    getStockWidgets,
    getHRWidgets,
    getFinanceWidgets,
    getBookingsWidgets,
    getPOSWidgets,
    getCachedWidgets,
    getAvailableDataTypes,
  } = useAnalytics()

  // ========= Stable seeded RNG (matches StockDashboardFull) =========
  // Keeps demo numbers identical across tab navigation / re-renders so the
  // dashboard doesn't appear to "flicker" with new values on every paint.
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

  const seedPrefix = `${companyState?.companyID || "no-company"}|${companyState?.selectedSiteID || "no-site"}|${companyState?.selectedSubsiteID || "no-subsite"}`

  // Dashboard widget state
  const [isEditing, setIsEditing] = useState(false)
  const [showGrid, setShowGrid] = useState(false)
  const [selectedDateRange, setSelectedDateRange] = useState<string>("last7days")
  const [customDateDialogOpen, setCustomDateDialogOpen] = useState(false)
  const [clearWidgetsDialogOpen, setClearWidgetsDialogOpen] = useState(false)
  const [contextMenu, setContextMenu] = useState<{
    mouseX: number
    mouseY: number
    widgetId: string
  } | null>(null)
  const [settingsDialogOpen, setSettingsDialogOpen] = useState<boolean>(false)
  const [currentWidgetSettings, setCurrentWidgetSettings] = useState<any>(null)
  const [widgetDialogMode, setWidgetDialogMode] = useState<"create" | "edit">("edit")
  const [pendingCreatedWidgetId, setPendingCreatedWidgetId] = useState<string | null>(null)

  // Date range state
  const defaultDateRange = useMemo(
    () => ({
      startDate: subDays(new Date(), 6),
      endDate: new Date(),
    }),
    [],
  )
  const [dateRange, setDateRange] = useState<{ startDate: Date; endDate: Date }>(defaultDateRange)
  const [frequency, setFrequency] = useState<string>("daily")

  // Aggregated analytics bundle from every section. Hydrate from the session
  // cache so the first paint shows the previously-resolved KPI numbers instead
  // of flashing blank cards while the async fetch completes.
  const [analyticsBundle, setAnalyticsBundle] = useState<{
    company: any
    stock: any
    hr: any
    finance: any
    bookings: any
    pos: any
  }>(() => ({
    company: hydrateWidgetCache(getCachedWidgets, "company-widgets", defaultDateRange.startDate, defaultDateRange.endDate),
    stock: hydrateWidgetCache(getCachedWidgets, "stock-widgets", defaultDateRange.startDate, defaultDateRange.endDate),
    hr: hydrateWidgetCache(getCachedWidgets, "hr-widgets", defaultDateRange.startDate, defaultDateRange.endDate),
    finance: hydrateWidgetCache(getCachedWidgets, "finance-widgets", defaultDateRange.startDate, defaultDateRange.endDate),
    bookings: hydrateWidgetCache(getCachedWidgets, "bookings-widgets", defaultDateRange.startDate, defaultDateRange.endDate),
    pos: hydrateWidgetCache(getCachedWidgets, "pos-widgets", defaultDateRange.startDate, defaultDateRange.endDate),
  }))
  const [analyticsLoaded, setAnalyticsLoaded] = useState<boolean>(() => {
    // Treat the dashboard as ready as soon as ANY section has cached data so
    // we don't show a spinner forever when only a subset of bundles is
    // pre-warmed.
    return Boolean(
      hydrateWidgetCache(getCachedWidgets, "company-widgets", defaultDateRange.startDate, defaultDateRange.endDate) ||
        hydrateWidgetCache(getCachedWidgets, "stock-widgets", defaultDateRange.startDate, defaultDateRange.endDate) ||
        hydrateWidgetCache(getCachedWidgets, "hr-widgets", defaultDateRange.startDate, defaultDateRange.endDate) ||
        hydrateWidgetCache(getCachedWidgets, "finance-widgets", defaultDateRange.startDate, defaultDateRange.endDate) ||
        hydrateWidgetCache(getCachedWidgets, "bookings-widgets", defaultDateRange.startDate, defaultDateRange.endDate) ||
        hydrateWidgetCache(getCachedWidgets, "pos-widgets", defaultDateRange.startDate, defaultDateRange.endDate),
    )
  })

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

  // Widget management - using 'global' section to access all data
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
  } = useWidgetManager('global')

  // Calculate container height based on widget positions. Give edit mode an
  // extra bottom buffer so widgets can be dragged/resized downward before the
  // persisted dashboard height catches up — matches StockDashboardFull / POS.
  const containerHeight = calculateContainerHeight()
  const editingBottomBufferPx = isEditing ? GRID_CELL_SIZE * 60 : 0
  const effectiveContainerHeight = containerHeight + editingBottomBufferPx
  const { canvasViewportRef, canvasWidth, canvasScale, scaledHeight } = useResponsiveWidgetCanvas({
    widgets: dashboardState.widgets,
    containerHeight: effectiveContainerHeight,
    isEditing,
  })

  // Fetch every section's widget bundle in parallel and store the aggregated
  // result. Re-runs when the user changes the date range so KPI cards stay in
  // sync with the date selector, just like the section dashboards.
  useEffect(() => {
    if (!companyState?.companyID) return
    let active = true
    const dateRangeFormatted = {
      startDate: format(dateRange.startDate, "yyyy-MM-dd"),
      endDate: format(dateRange.endDate, "yyyy-MM-dd"),
    }
    ;(async () => {
      try {
        const [company, stock, hr, finance, bookingsBundle, pos] = await Promise.all([
          getCompanyWidgets().catch(() => null),
          getStockWidgets(dateRangeFormatted).catch(() => null),
          getHRWidgets(dateRangeFormatted).catch(() => null),
          getFinanceWidgets(dateRangeFormatted).catch(() => null),
          getBookingsWidgets(dateRangeFormatted).catch(() => null),
          getPOSWidgets(dateRangeFormatted).catch(() => null),
        ])
        if (!active) return
        setAnalyticsBundle({ company, stock, hr, finance, bookings: bookingsBundle, pos })
        setAnalyticsLoaded(true)
      } catch {
        if (active) setAnalyticsLoaded(true)
      }
    })()
    return () => {
      active = false
    }
  }, [
    companyState?.companyID,
    dateRange.startDate,
    dateRange.endDate,
    getCompanyWidgets,
    getStockWidgets,
    getHRWidgets,
    getFinanceWidgets,
    getBookingsWidgets,
    getPOSWidgets,
  ])

  // Memoize data snapshots from all contexts - MUST be defined before useEffect that uses it
  const allDataSnapshot = useMemo(() => ({
    // HR Data
    employees: hrState.employees || [],
    departments: hrState.departments || [],
    trainings: hrState.trainings || [],
    attendances: hrState.attendances || [],
    performanceReviews: hrState.performanceReviews || [],
    payrollRecords: hrState.payrollRecords || [],
    // Stock Data
    products: stockState.products || [],
    categories: stockState.categories || [],
    suppliers: stockState.suppliers || [],
    stockCounts: stockState.stockCounts || [],
    // Finance Data
    invoices: financeState.invoices || [],
    expenses: financeState.expenses || [],
    bankAccounts: financeState.bankAccounts || [],
    budgets: financeState.budgets || [],
    // Bookings Data
    bookings: bookings || [],
    tables: bookingTables || [],
    // POS Data
    bills: (posState as any)?.bills || [],
  }), [
    hrState.employees?.length,
    hrState.departments?.length,
    stockState.products?.length,
    financeState.invoices?.length,
    bookings?.length,
    bookingTables?.length,
    (posState as any)?.bills?.length,
  ])

  // Get data for widget based on its type - pulling from all sections.
  // Prefers Analytics widget KPIs (the same ones every section dashboard uses)
  // and falls back to in-memory context arrays so the cards still light up if
  // a bundle hasn't resolved yet.
  const getWidgetData = useCallback((widget: any) => {
    if (!widget || !widget.dataType) return { history: [] }

    const dataType = widget.dataType
    const stockKpis = (analyticsBundle.stock as any)?.kpis || {}
    const hrKpis = (analyticsBundle.hr as any)?.kpis || {}
    const financeKpis = (analyticsBundle.finance as any)?.kpis || {}
    const bookingsKpis = (analyticsBundle.bookings as any)?.kpis || {}
    const posKpis = (analyticsBundle.pos as any)?.kpis || {}

    // Prefer analytics KPI numbers (same bundle the section dashboards use),
    // then fall back to in-memory context arrays so the dashboard still
    // renders during cold loads.
    const totalEmployees =
      Number(hrKpis.totalEmployees ?? 0) || allDataSnapshot.employees.length
    const totalProducts =
      Number(stockKpis.totalItems ?? 0) || allDataSnapshot.products.length
    const totalBookings =
      Number(bookingsKpis.totalBookings ?? 0) || allDataSnapshot.bookings.length
    const totalRevenue =
      Number(financeKpis.revenue ?? 0) ||
      allDataSnapshot.invoices
        .filter((inv: any) => inv.status === "paid")
        .reduce((sum: number, inv: any) => sum + (inv.totalAmount || 0), 0)
    const totalExpenses =
      Number(financeKpis.expenses ?? 0) ||
      allDataSnapshot.expenses.reduce((sum: number, exp: any) => sum + (exp.amount || 0), 0)
    const profit = Number(financeKpis.profit ?? 0) || totalRevenue - totalExpenses

    // Stable, seeded historical data — matches StockDashboardFull's pattern so
    // the demo numbers don't flicker between renders. The second arg accepts
    // either a series key or a legacy variation factor; both contribute to the
    // RNG seed so the resulting numbers stay deterministic.
    const generateHistoricalData = (baseValue: number, seriesKey: string | number = "default") => {
      const startDate = new Date(dateRange.startDate)
      const endDate = new Date(dateRange.endDate)
      const daysDiff = Math.max(
        1,
        Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)),
      )

      const rand = rngFor(
        `global-hist|${seedPrefix}|${seriesKey}|${format(dateRange.startDate, "yyyy-MM-dd")}|${format(dateRange.endDate, "yyyy-MM-dd")}|${frequency}`,
      )

      let dataPoints: number
      let dateIncrement: number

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
        case "quarterly":
          dataPoints = Math.min(Math.ceil(daysDiff / 90), 8)
          dateIncrement = 90
          break
        case "yearly":
          dataPoints = Math.min(Math.ceil(daysDiff / 365), 5)
          dateIncrement = 365
          break
        default:
          dataPoints = Math.min(daysDiff, 30)
          dateIncrement = 1
      }

      const timeKeyFor = (d: Date) =>
        frequency === "hourly" ? format(d, "yyyy-MM-dd'T'HH:00:00") : format(d, "yyyy-MM-dd")

      return Array.from({ length: Math.max(1, dataPoints) }).map((_, i) => {
        const currentDate = new Date(startDate.getTime() + i * dateIncrement * 24 * 60 * 60 * 1000)
        const wave = 0.92 + 0.16 * Math.sin((i / Math.max(1, dataPoints - 1)) * Math.PI * 2)
        const jitter = 0.88 + rand() * 0.24
        return {
          date: timeKeyFor(currentDate),
          value: Math.max(0, Math.round(baseValue * wave * jitter)),
        }
      })
    }
    // Silence unused-vars complaint for the optional posKpis bundle (kept for
    // future POS-specific KPIs surfaced through the global dashboard).
    void posKpis

    const stockWidgetBundle = (analyticsBundle.stock as any) || {}
    const analyticsLowStockList: Array<{
      name: string
      current: number
      required: number
      status: string
    }> = Array.isArray(stockWidgetBundle.lowStockItems) ? stockWidgetBundle.lowStockItems : []

    const productQty = (p: any) =>
      Number(p?.currentStock ?? p?.predictedStock ?? p?.quantity ?? p?.stockLevel ?? 0) || 0
    const productPar = (p: any) => Number(p?.parLevel ?? p?.purchase?.reorderLevel ?? 10) || 10
    const productCost = (p: any) =>
      Number(
        p?.effectiveCost ??
          p?.purchase?.price ??
          p?.purchasePrice ??
          p?.costPrice ??
          p?.cost ??
          0,
      ) || 0
    const isLowStockProduct = (p: any) => productQty(p) < productPar(p)

    const resolveProductCategory = (p: any) => {
      const direct = String(p?.categoryName ?? p?.category ?? "").trim()
      if (direct && direct !== String(p?.categoryId ?? "")) return direct
      const catId = p?.categoryId
      if (!catId) return "—"
      const found = allDataSnapshot.categories.find((c: any) => String(c?.id) === String(catId))
      return found?.name ? String(found.name) : "—"
    }

    const buildLowStockTableRowsFromProducts = () =>
      allDataSnapshot.products
        .filter(isLowStockProduct)
        .sort((a: any, b: any) => productQty(a) - productQty(b))
        .slice(0, 50)
        .map((p: any) => {
          const qty = productQty(p)
          const par = productPar(p)
          return {
            Item: String(p?.name ?? p?.productName ?? "Unknown"),
            Category: resolveProductCategory(p),
            Stock: qty,
            Par: par,
            Status: qty <= 0 ? "Out of stock" : "Low stock",
          }
        })

    const buildLowStockTableRowsFromAnalytics = () =>
      analyticsLowStockList.map((item) => ({
        Item: String(item.name || "Unknown"),
        Category: "—",
        Stock: Number(item.current) || 0,
        Par: Number(item.required) || 10,
        Status: String(item.status || "Low stock"),
      }))

    const getLowStockTableRows = () => {
      const fromProducts = buildLowStockTableRowsFromProducts()
      if (fromProducts.length > 0) return fromProducts
      if (analyticsLowStockList.length > 0) return buildLowStockTableRowsFromAnalytics()
      return []
    }

    const computeStockValue = () =>
      Number(stockKpis.totalStockValue ?? stockKpis.totalInventoryValue ?? 0) ||
      allDataSnapshot.products.reduce((sum: number, p: any) => sum + productCost(p) * productQty(p), 0)

    const computeLowStockCount = () => {
      const fromKpi = Number(stockKpis.lowStockCount ?? 0)
      if (fromKpi > 0) return fromKpi
      const fromProducts = allDataSnapshot.products.filter(isLowStockProduct).length
      if (fromProducts > 0) return fromProducts
      return analyticsLowStockList.length
    }

    // Handle stat and dashboard card widgets — include comparison chips and
    // breakdownChartData so DynamicWidget renders the same card chrome
    // (fonts, vs-previous-period, coloured segment bar) as section dashboards.
    if (widget.type === WidgetType.CARD || widget.type === WidgetType.DASHBOARD_CARD || widget.type === WidgetType.STAT) {
      const buildComparisonFromHistory = (
        history: any[],
        dt: DataType,
        mode: "price" | "quantity" | "percentage" | "score",
      ) => {
        try {
          if (!Array.isArray(history) || history.length < 2) return undefined
          const last = history[history.length - 1]
          const prev = history[history.length - 2]
          const read = (row: any): number => {
            const bucket = row?.[dt]
            if (typeof bucket === "number") return Number(bucket) || 0
            if (bucket && typeof bucket === "object") {
              if (mode === "price") return Number(bucket.price ?? bucket.value ?? bucket.cost ?? bucket.quantity ?? 0) || 0
              if (mode === "percentage") return Number(bucket.percentage ?? bucket.rate ?? bucket.value ?? 0) || 0
              if (mode === "score") return Number(bucket.score ?? bucket.value ?? 0) || 0
              return Number(bucket.quantity ?? bucket.count ?? bucket.value ?? 0) || 0
            }
            return 0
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

      const buildNetTaxBreakdown = (grossAmount: number) => {
        const gross = Number(grossAmount) || 0
        if (!(gross > 0)) return null
        const vatRate = 0.2
        const net = gross / (1 + vatRate)
        const tax = Math.max(0, gross - net)
        return {
          breakdownChartData: {
            labels: ["Net", "Tax"],
            datasets: [
              {
                label: "Net/Tax",
                data: [net, tax],
                backgroundColor: [themeConfig.colors.success.main, themeConfig.colors.warning.main],
              },
            ],
          },
          breakdownMeta: { displayMode: "price" as const },
        }
      }

      switch (dataType) {
        // HR Metrics
        case DataType.TOTAL_ITEMS: {
          const parseDateMs = (raw: any): number | null => {
            if (!raw) return null
            const ms = raw instanceof Date ? raw.getTime() : new Date(raw).getTime()
            return Number.isFinite(ms) ? ms : null
          }
          const rangeStart = dateRange.startDate.getTime()
          const rangeEnd = dateRange.endDate.getTime()
          const newStaff = allDataSnapshot.employees.filter((e: any) => {
            const hiredMs =
              parseDateMs(e?.hireDate) ??
              parseDateMs(e?.hiredDate) ??
              parseDateMs(e?.startDate) ??
              parseDateMs(e?.createdAt)
            return hiredMs !== null && hiredMs >= rangeStart && hiredMs <= rangeEnd
          }).length
          const existingStaff = Math.max(0, totalEmployees - newStaff)
          const history = generateHistoricalData(totalEmployees).map((item) => ({
            date: item.date,
            [DataType.TOTAL_ITEMS]: { quantity: item.value },
          }))
          return {
            totalItems: totalEmployees,
            comparison: buildComparisonFromHistory(history, DataType.TOTAL_ITEMS, "quantity"),
            breakdownChartData: {
              labels: ["New", "Existing"],
              datasets: [
                {
                  label: "Staff",
                  data: [newStaff, existingStaff],
                  backgroundColor: [themeConfig.colors.success.main, themeConfig.brandColors.navy],
                },
              ],
            },
            breakdownMeta: { displayMode: "quantity" },
            history,
          }
        }
        case DataType.ATTENDANCE: {
          const attendanceRate =
            Number(hrKpis.averageAttendance ?? 0) ||
            (allDataSnapshot.attendances.length
              ? Math.round(
                  (allDataSnapshot.attendances.filter((record: any) => record.status === "present")
                    .length /
                    allDataSnapshot.attendances.length) *
                    100,
                )
              : 0)
          const present = allDataSnapshot.attendances.filter((r: any) => r.status === "present").length
          const absent = allDataSnapshot.attendances.filter((r: any) => r.status === "absent").length
          const late = allDataSnapshot.attendances.filter((r: any) => r.status === "late").length
          const history = generateHistoricalData(attendanceRate, "attendance").map((item) => ({
            date: item.date,
            [DataType.ATTENDANCE]: { rate: item.value },
          }))
          return {
            attendanceRate,
            comparison: buildComparisonFromHistory(history, DataType.ATTENDANCE, "percentage"),
            breakdownChartData: {
              labels: ["Present", "Absent", "Late"],
              datasets: [
                {
                  label: "Attendance",
                  data: [present, absent, late],
                  backgroundColor: [
                    themeConfig.colors.success.main,
                    themeConfig.colors.error.main,
                    themeConfig.colors.warning.main,
                  ],
                },
              ],
            },
            breakdownMeta: { displayMode: "quantity" },
            history,
          }
        }
        // Stock Metrics
        case DataType.STOCK_COUNT: {
          const noStock = allDataSnapshot.products.filter((p: any) => productQty(p) <= 0).length
          const lowStock = allDataSnapshot.products.filter((p: any) => {
            const qty = productQty(p)
            return qty > 0 && qty <= 5
          }).length
          const inStock = Math.max(0, totalProducts - noStock - lowStock)
          const history = generateHistoricalData(totalProducts).map((item) => ({
            date: item.date,
            [DataType.STOCK_COUNT]: { quantity: item.value },
          }))
          return {
            stockCount: totalProducts,
            comparison: buildComparisonFromHistory(history, DataType.STOCK_COUNT, "quantity"),
            breakdownChartData: {
              labels: ["In stock", "Low stock", "No stock"],
              datasets: [
                {
                  label: "Products",
                  data: [inStock, lowStock, noStock],
                  backgroundColor: [
                    themeConfig.colors.success.main,
                    themeConfig.colors.warning.main,
                    alpha(themeConfig.brandColors.navy, 0.4),
                  ],
                },
              ],
            },
            breakdownMeta: { displayMode: "quantity" },
            history,
          }
        }
        case DataType.STOCK_VALUE: {
          const stockValue = computeStockValue()
          const valueOf = (p: any) => productCost(p) * productQty(p)
          const healthyValue = allDataSnapshot.products
            .filter((p: any) => productQty(p) >= productPar(p))
            .reduce((sum: number, p: any) => sum + valueOf(p), 0)
          const lowValue = allDataSnapshot.products
            .filter(isLowStockProduct)
            .reduce((sum: number, p: any) => sum + valueOf(p), 0)
          const history = generateHistoricalData(Math.max(1, stockValue / 100), "stockValue").map((item) => ({
            date: item.date,
            [DataType.STOCK_VALUE]: { price: item.value * 100 },
          }))
          return {
            stockValue,
            comparison: buildComparisonFromHistory(history, DataType.STOCK_VALUE, "price"),
            breakdownChartData: {
              labels: ["Healthy", "Low stock"],
              datasets: [
                {
                  label: "Stock Value",
                  data: [healthyValue, lowValue],
                  backgroundColor: [themeConfig.colors.success.main, themeConfig.colors.warning.main],
                },
              ],
            },
            breakdownMeta: { displayMode: "price" },
            history,
          }
        }
        // Finance Metrics
        case DataType.REVENUE: {
          const history = generateHistoricalData(Math.max(1, totalRevenue / 100), 0.1).map((item) => ({
            date: item.date,
            [DataType.REVENUE]: { price: item.value * 100 },
          }))
          return {
            revenue: totalRevenue,
            comparison: buildComparisonFromHistory(history, DataType.REVENUE, "price"),
            ...(buildNetTaxBreakdown(totalRevenue) || {}),
            history,
          }
        }
        case DataType.EXPENSES: {
          const history = generateHistoricalData(Math.max(1, totalExpenses / 100), 0.1).map((item) => ({
            date: item.date,
            [DataType.EXPENSES]: { price: item.value * 100 },
          }))
          return {
            expenses: totalExpenses,
            comparison: buildComparisonFromHistory(history, DataType.EXPENSES, "price"),
            ...(buildNetTaxBreakdown(totalExpenses) || {}),
            history,
          }
        }
        case DataType.PROFIT: {
          const history = generateHistoricalData(Math.max(1, Math.abs(profit) / 100), 0.15).map((item) => ({
            date: item.date,
            [DataType.PROFIT]: { price: item.value * 100 },
          }))
          return {
            profit,
            comparison: buildComparisonFromHistory(history, DataType.PROFIT, "price"),
            ...(buildNetTaxBreakdown(Math.max(0, profit)) || {}),
            history,
          }
        }
        // Bookings Metrics
        case DataType.TOTAL_BOOKINGS: {
          const countsByStatus = new Map<string, number>()
          for (const b of allDataSnapshot.bookings) {
            const key = String(b?.status || "unknown").trim().toLowerCase() || "unknown"
            countsByStatus.set(key, (countsByStatus.get(key) || 0) + 1)
          }
          const statusLabel = (key: string) => {
            if (key === "no-show" || key === "noshow") return "No Show"
            return key.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase())
          }
          const statusColors: Record<string, string> = {
            confirmed: themeConfig.colors.success.main,
            pending: themeConfig.colors.warning.main,
            seated: theme.palette.info.main,
            completed: alpha(themeConfig.brandColors.navy, 0.8),
            cancelled: themeConfig.colors.error.main,
            "no-show": themeConfig.colors.error.main,
            noshow: themeConfig.colors.error.main,
          }
          const ranked = Array.from(countsByStatus.entries())
            .map(([key, count]) => ({ key, count }))
            .filter((x) => x.count > 0)
            .sort((a, b) => b.count - a.count)
            .slice(0, 4)
          const history = generateHistoricalData(totalBookings).map((item) => ({
            date: item.date,
            [DataType.TOTAL_BOOKINGS]: { quantity: item.value },
          }))
          return {
            totalBookings,
            comparison: buildComparisonFromHistory(history, DataType.TOTAL_BOOKINGS, "quantity"),
            breakdownChartData: {
              labels: ranked.map((r) => statusLabel(r.key)),
              datasets: [
                {
                  label: "Booking Status",
                  data: ranked.map((r) => r.count),
                  backgroundColor: ranked.map(
                    (r, i) =>
                      statusColors[r.key] ||
                      [themeConfig.brandColors.navy, themeConfig.colors.success.main, themeConfig.colors.warning.main, themeConfig.colors.error.main][
                        i % 4
                      ],
                  ),
                },
              ],
            },
            breakdownMeta: { displayMode: "quantity" },
            history,
          }
        }
        case DataType.OCCUPANCY_RATE: {
          const occupancyRate =
            Number(bookingsKpis.occupancyRate ?? 0) ||
            (allDataSnapshot.tables.length
              ? Math.round((totalBookings / (allDataSnapshot.tables.length * 30)) * 100)
              : 0)
          const booked = Math.min(100, Math.max(0, occupancyRate))
          const available = Math.max(0, 100 - booked)
          const history = generateHistoricalData(occupancyRate, "occupancyRate").map((item) => ({
            date: item.date,
            [DataType.OCCUPANCY_RATE]: { rate: item.value },
          }))
          return {
            occupancyRate,
            comparison: buildComparisonFromHistory(history, DataType.OCCUPANCY_RATE, "percentage"),
            breakdownChartData: {
              labels: ["Booked", "Available"],
              datasets: [
                {
                  label: "Occupancy",
                  data: [booked, available],
                  backgroundColor: [themeConfig.brandColors.navy, alpha(themeConfig.brandColors.navy, 0.25)],
                },
              ],
            },
            breakdownMeta: { displayMode: "percentage" },
            history,
          }
        }
        case DataType.LOW_STOCK_ITEMS: {
          const lowStockItems = computeLowStockCount()
          const noStock = allDataSnapshot.products.filter((p: any) => productQty(p) <= 0).length
          const inStock = Math.max(0, totalProducts - lowStockItems - noStock)
          const history = generateHistoricalData(lowStockItems, "lowStockItems").map((item) => ({
            date: item.date,
            [DataType.LOW_STOCK_ITEMS]: { quantity: item.value },
          }))
          return {
            lowStockItems,
            comparison: buildComparisonFromHistory(history, DataType.LOW_STOCK_ITEMS, "quantity"),
            breakdownChartData: {
              labels: ["In stock", "Low stock", "No stock"],
              datasets: [
                {
                  label: "Stock",
                  data: [inStock, lowStockItems, noStock],
                  backgroundColor: [
                    themeConfig.colors.success.main,
                    themeConfig.colors.warning.main,
                    alpha(themeConfig.brandColors.navy, 0.4),
                  ],
                },
              ],
            },
            breakdownMeta: { displayMode: "quantity" },
            history,
          }
        }
        case DataType.POS_TRANSACTIONS: {
          const bills = allDataSnapshot.bills || []
          const totalTransactions =
            Number(posKpis.totalTransactions ?? 0) || bills.length || 0
          const cardCount = bills.filter((b: any) => {
            const m = String(b?.paymentMethod || b?.paymentType || "").toLowerCase()
            return m.includes("card")
          }).length
          const cashCount = bills.filter((b: any) => {
            const m = String(b?.paymentMethod || b?.paymentType || "").toLowerCase()
            return m.includes("cash")
          }).length
          const otherCount = Math.max(0, totalTransactions - cardCount - cashCount)
          const history = generateHistoricalData(totalTransactions, "posTransactions").map((item) => ({
            date: item.date,
            [DataType.POS_TRANSACTIONS]: { quantity: item.value },
          }))
          return {
            totalTransactions,
            comparison: buildComparisonFromHistory(history, DataType.POS_TRANSACTIONS, "quantity"),
            breakdownChartData: {
              labels: ["Card", "Cash", "Other"],
              datasets: [
                {
                  label: "Payments",
                  data: [cardCount, cashCount, otherCount],
                  backgroundColor: [
                    themeConfig.brandColors.navy,
                    themeConfig.colors.success.main,
                    themeConfig.colors.warning.main,
                  ],
                },
              ],
            },
            breakdownMeta: { displayMode: "quantity" },
            history,
          }
        }
        case DataType.PAYROLL: {
          const totalPayroll =
            Number(hrKpis.payrollTotal ?? 0) ||
            allDataSnapshot.payrollRecords?.reduce(
              (sum: number, record: any) => sum + (record?.grossPay || 0),
              0,
            ) ||
            0
          const history = generateHistoricalData(Math.max(1, totalPayroll), "payroll").map((item) => ({
            date: item.date,
            [DataType.PAYROLL]: { price: item.value },
          }))
          return {
            payrollCost: totalPayroll,
            comparison: buildComparisonFromHistory(history, DataType.PAYROLL, "price"),
            ...(buildNetTaxBreakdown(totalPayroll) || {}),
            history,
          }
        }
        default:
          return { history: [] }
      }
    }

    // For charts, provide the history data
    switch (dataType) {
      case DataType.TOTAL_ITEMS:
        return {
          history: generateHistoricalData(totalEmployees).map((item) => ({
            date: item.date,
            totalItems: { quantity: item.value },
          })),
        }
      case DataType.STOCK_COUNT:
        return {
          history: generateHistoricalData(totalProducts).map((item) => ({
            date: item.date,
            stockCount: { quantity: item.value },
          })),
        }
      case DataType.REVENUE:
        return {
          history: generateHistoricalData(totalRevenue / 100, 0.1).map((item) => ({
            date: item.date,
            revenue: { price: item.value * 100 },
          })),
        }
      case DataType.PROFIT:
        return {
          history: generateHistoricalData(profit / 100, 0.15).map((item) => ({
            date: item.date,
            profit: { price: item.value * 100 },
          })),
        }
      case DataType.TOTAL_BOOKINGS:
        return {
          history: generateHistoricalData(totalBookings).map((item) => ({
            date: item.date,
            totalBookings: { quantity: item.value },
          })),
        }
      case DataType.STOCK_VALUE: {
        const stockValue = computeStockValue()
        return {
          stockValue,
          history: generateHistoricalData(Math.max(1, stockValue / 100), "stockValue").map((item) => ({
            date: item.date,
            stockValue: { price: item.value * 100 },
          })),
        }
      }
      case DataType.LOW_STOCK_ITEMS: {
        const lowStockCount = computeLowStockCount()
        return {
          lowStockItems: lowStockCount,
          data: getLowStockTableRows(),
          history: generateHistoricalData(lowStockCount, "lowStockItems").map((item) => ({
            date: item.date,
            lowStockItems: { quantity: item.value },
          })),
        }
      }
      case DataType.DEPARTMENTS:
      case DataType.EMPLOYEES_BY_DEPARTMENT:
        return {
          data: allDataSnapshot.departments.map((dept: any) => ({
            department: dept.name,
            employees: allDataSnapshot.employees.filter((emp: any) => 
              emp.departmentId === dept.id || emp.department === dept.name || emp.department === dept.id
            ).length,
            value: allDataSnapshot.employees.filter((emp: any) => 
              emp.departmentId === dept.id || emp.department === dept.name || emp.department === dept.id
            ).length
          })),
          history: generateHistoricalData(totalEmployees).map((item) => ({
            date: item.date,
            departments: { employees: item.value },
          })),
        }
      default:
        return { history: [] }
    }
  }, [allDataSnapshot, dateRange, frequency, analyticsBundle, seedPrefix])

  // Toggle edit mode
  const toggleEditMode = () => {
    const next = !isEditing
    setIsEditing(next)
    isEditingRef.current = next
    setUndoEnabled(next)
    clearUndoHistory()
    if (isEditing) {
      setSelectedWidgetId(null)
    }
  }

  // Handle widget context menu
  const handleWidgetContextMenu = (e: React.MouseEvent, widgetId: string) => {
    e.preventDefault()
    setContextMenu(
      contextMenu === null
        ? {
            mouseX: e.clientX + 2,
            mouseY: e.clientY - 6,
            widgetId,
          }
        : null,
    )
  }

  // Handle open widget settings
  const handleOpenWidgetSettings = (widgetId: string) => {
    const widget = getWidgetSettings(widgetId)
    setWidgetDialogMode("edit")
    setPendingCreatedWidgetId(null)
    setCurrentWidgetSettings(widget)
    setSettingsDialogOpen(true)
    setContextMenu(null)
  }

  // Handle save widget settings
  const handleSaveWidgetSettings = (updatedSettings: any) => {
    updateWidgetSettings(updatedSettings)
    setWidgetDialogMode("edit")
    setPendingCreatedWidgetId(null)
    setSettingsDialogOpen(false)
    setCurrentWidgetSettings(null)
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
    const newWidget = addWidget("stat" as any, DataType.TOTAL_ITEMS)
    setSelectedWidgetId(newWidget.id)
    setCurrentWidgetSettings(newWidget)
    setWidgetDialogMode("create")
    setPendingCreatedWidgetId(newWidget.id)
    setSettingsDialogOpen(true)
  }

  // Handle clear widgets
  const handleClearWidgets = () => {
    setClearWidgetsDialogOpen(true)
  }

  const confirmClearWidgets = () => {
    clearAllWidgets()
    setClearWidgetsDialogOpen(false)
  }

  // Handle date range change
  const handleDateRangeChange = (range: string) => {
    setSelectedDateRange(range)
    const now = new Date()
    switch (range) {
      case "today":
        setDateRange({ startDate: now, endDate: now })
        break
      case "yesterday":
        const yesterday = subDays(now, 1)
        setDateRange({ startDate: yesterday, endDate: yesterday })
        break
      case "last7days":
        setDateRange({ startDate: subDays(now, 7), endDate: now })
        break
      case "last30days":
        setDateRange({ startDate: subDays(now, 30), endDate: now })
        break
      case "last90days":
        setDateRange({ startDate: subDays(now, 90), endDate: now })
        break
      case "thisMonth":
        setDateRange({ startDate: new Date(now.getFullYear(), now.getMonth(), 1), endDate: now })
        break
      case "lastMonth":
        const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
        const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0)
        setDateRange({ startDate: lastMonth, endDate: lastMonthEnd })
        break
      case "thisYear":
        setDateRange({ startDate: new Date(now.getFullYear(), 0, 1), endDate: now })
        break
      case "custom":
        setCustomDateDialogOpen(true)
        break
    }
  }

  const handleCustomDateApply = () => {
    setCustomDateDialogOpen(false)
    setSelectedDateRange("custom")
  }

  const handleFrequencyChange = (newFrequency: string) => {
    setFrequency(String(newFrequency || "").toLowerCase())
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
      case "last90days":
        return "Monthly"
      case "thisMonth":
        return "Monthly"
      case "lastMonth":
        return "Monthly"
      case "thisYear":
        return "Yearly"
      case "custom":
        return `${format(dateRange.startDate, "MMM d")} - ${format(dateRange.endDate, "MMM d, yyyy")}`
      default:
        return "Weekly"
    }
  }

  // Available data types — source from AnalyticsContext (same registry every
  // section dashboard uses) so adding a new metric there automatically shows
  // up here. Cards expose a small curated subset, matching section patterns.
  const availableDataTypes = useMemo(() => {
    return (getAvailableDataTypes?.() || []).map((dt) => ({
      value: dt.value,
      label: dt.label,
      category: dt.category,
    }))
  }, [getAvailableDataTypes])

  const cardDataTypes = useMemo(
    () => [
      { value: DataType.REVENUE, label: "Revenue" },
      { value: DataType.PROFIT, label: "Profit" },
      { value: DataType.EXPENSES, label: "Expenses" },
      { value: DataType.STOCK_VALUE, label: "Stock Value" },
      { value: DataType.LOW_STOCK_ITEMS, label: "Low Stock Items" },
      { value: DataType.TOTAL_ITEMS, label: "Total Items" },
      { value: DataType.TOTAL_BOOKINGS, label: "Total Bookings" },
      { value: DataType.OCCUPANCY_RATE, label: "Occupancy Rate" },
      { value: DataType.POS_TRANSACTIONS, label: "POS Transactions" },
      { value: DataType.ATTENDANCE, label: "Attendance" },
      { value: DataType.PAYROLL, label: "Payroll" },
    ],
    [],
  )

  // Render the dashboard content
  const renderDashboard = () => {
    return (
      <Box sx={{ width: "100%" }}>
        {/* Dashboard Header */}
        <DashboardHeader
          title="Global Business Dashboard"
          subtitle="Overview of All Sections"
          canEdit={hasPermission("dashboard", "dashboard", "edit")}
          isEditing={isEditing}
          onToggleEdit={toggleEditMode}
          onClearWidgets={handleClearWidgets}
          onRevert={undo}
          canUndo={canUndo}
          onCancel={async () => {
            await revertDashboard()
            setIsEditing(false)
            setUndoEnabled(false)
            clearUndoHistory()
          }}
          onRestoreDefaults={() => resetDashboard()}
          showGrid={showGrid}
          onToggleGrid={setShowGrid}
          menuItems={[
            {
              label: "Add Widget",
              onClick: handleCreateWidget,
              permission: hasPermission("dashboard", "dashboard", "edit"),
            },
            {
              label: "HR Dashboard",
              onClick: () => navigate("/HR"),
              permission: hasPermission("hr", "dashboard", "view"),
            },
            {
              label: "Stock Dashboard",
              onClick: () => navigate("/Stock"),
              permission: hasPermission("stock", "dashboard", "view"),
            },
            {
              label: "Finance Dashboard",
              onClick: () => navigate("/Finance"),
              permission: hasPermission("finance", "dashboard", "view"),
            },
            {
              label: "Bookings Dashboard",
              onClick: () => navigate("/Bookings"),
              permission: hasPermission("bookings", "dashboard", "view"),
            },
          ]}
          dateRange={{
            value: selectedDateRange,
            label: getDateRangeLabel(),
            onChange: handleDateRangeChange,
          }}
          frequency={{
            value: frequency,
            options: smartFrequencyKeys,
            onChange: handleFrequencyChange,
          }}
        />

        {/* Widgets Container */}
      <Box
        ref={canvasViewportRef}
        sx={{
          width: "100%",
          mb: 4,
          overflowX: "hidden",
          overflowY: "hidden",
        }}
      >
        <Box
          sx={{
            position: "relative",
            height: `${Math.max(scaledHeight, 400)}px`,
            overflow: isEditing ? "visible" : "hidden",
          }}
        >
          <Box
            sx={{
              position: "relative",
              width: `${canvasWidth}px`,
              minHeight: `${Math.max(effectiveContainerHeight, 400)}px`,
              pt: 2,
              px: 2,
              pb: 0,
              // Use the theme background so dark mode + brand themes stay
              // consistent with the section dashboards.
              backgroundColor: theme.palette.background.default,
              backgroundImage: showGrid
                ? `linear-gradient(${alpha(themeConfig.brandColors.navy, 0.05)} 1px, transparent 1px), 
                 linear-gradient(90deg, ${alpha(themeConfig.brandColors.navy, 0.05)} 1px, transparent 1px)`
                : "none",
              backgroundSize: `${GRID_CELL_SIZE}px ${GRID_CELL_SIZE}px`,
              backgroundPosition: "0 0",
              overflow: "visible",
              transform: canvasScale === 1 ? "none" : `scale(${canvasScale})`,
              transformOrigin: "top left",
            }}
          >
          <Suspense fallback={null}>
          {dashboardState.widgets.length === 0 ? (
            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                minHeight: 400,
                p: 4,
                textAlign: "center",
              }}
            >
              <Typography variant="h6" color="text.secondary" gutterBottom>
                No widgets yet
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                Click "Add Widget" in the header to get started, or reset to load default widgets
                </Typography>
              </Box>
          ) : (
            dashboardState.widgets.filter(w => w.visible !== false).map((widget) => (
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
              bounds="parent"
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
                overflow: "visible",
                zIndex: selectedWidgetId === widget.id ? 1000 : 1,
              }}
              onMouseDown={() => isEditing && setSelectedWidgetId(widget.id)}
              onContextMenu={(e: React.MouseEvent<Element, MouseEvent>) => handleWidgetContextMenu(e, widget.id)}
              dragGrid={[GRID_CELL_SIZE, GRID_CELL_SIZE]}
              resizeGrid={[GRID_CELL_SIZE, GRID_CELL_SIZE]}
              scale={canvasScale}
            >
              <Box sx={{ height: "100%", width: "100%", overflow: "hidden" }}>
                <DynamicWidget
                  widget={widget}
                  data={getWidgetData(widget)}
                  onSettingsOpen={handleOpenWidgetSettings}
                  onRemove={removeWidget}
                  isEditing={isEditing}
                  startDate={dateRange.startDate}
                  endDate={dateRange.endDate}
                  frequency={frequency}
                />
              </Box>
            </Rnd>
            ))
          )}
          </Suspense>
          </Box>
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

        {/* Widget Settings Dialog (lazy-loaded) */}
        <Suspense fallback={null}>
          {settingsDialogOpen && (
            <WidgetSettingsDialog
              open={settingsDialogOpen}
              onClose={handleCloseWidgetDialog}
              widget={currentWidgetSettings}
              onSave={handleSaveWidgetSettings}
              availableDataTypes={availableDataTypes}
              cardDataTypes={cardDataTypes}
              seriesDataTypes={availableDataTypes}
              mode={widgetDialogMode}
            />
          )}
        </Suspense>

        {/* Custom Date Range Dialog */}
        <Dialog open={customDateDialogOpen} onClose={() => setCustomDateDialogOpen(false)}>
          <DialogTitle>Select Custom Date Range</DialogTitle>
          <DialogContent>
            <LocalizationProvider dateAdapter={AdapterDateFns}>
              <Box sx={{ display: "flex", flexDirection: "column", gap: 2, mt: 2, minWidth: 300 }}>
                <DatePicker
                  label="Start Date"
                  value={dateRange.startDate}
                  onChange={(newValue) => {
                    if (newValue) {
                      setDateRange((prev) => ({ ...prev, startDate: newValue }))
                    }
                  }}
                  slotProps={{ textField: { fullWidth: true } }}
                />
                <DatePicker
                  label="End Date"
                  value={dateRange.endDate}
                  onChange={(newValue) => {
                    if (newValue) {
                      setDateRange((prev) => ({ ...prev, endDate: newValue }))
                    }
                  }}
                  slotProps={{ textField: { fullWidth: true } }}
                      />
                    </Box>
            </LocalizationProvider>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setCustomDateDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleCustomDateApply} variant="contained" color="primary">
              Apply
                </Button>
          </DialogActions>
        </Dialog>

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
      </Box>
    )
  }

  // Ensure we always render something visible — use the same BrandedAppLoader
  // every section dashboard shows, so cold-loads look uniform across the app.
  if (!dashboardState) {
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

  // Show the branded inline loader on a truly cold dashboard — no widgets yet
  // AND no analytics bundle yet — to mirror StockDashboardFull / POS / HR.
  if (!analyticsLoaded && dashboardState.widgets.length === 0) {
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

  return (
    <Box
      sx={{
        ...sectionPageShellSx,
        overflow: "auto",
        // Force brand background so pages can't drift to defaults
        backgroundColor: themeConfig.brandColors.offWhite,
      }}
    >
      {renderDashboard()}
    </Box>
  )
}

const Dashboard: React.FC = () => {
  const ctx = useGlobalDashboardContext()
  const { companyState } = ctx

  // Gate the heavy dashboard/hooks behind location selection to avoid hook-order issues.
  if (!companyState?.companyID) {
    return <LocationPlaceholder />
  }

  return <DashboardContent ctx={ctx} />
}

export default Dashboard
