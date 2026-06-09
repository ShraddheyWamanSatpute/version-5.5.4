"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import type { WidgetSettings, DashboardState, DataSeries } from "../types/WidgetTypes"
import { WidgetType } from "../types/WidgetTypes"
import { v4 as uuidv4 } from "uuid"
import { DataType } from "../types/WidgetTypes"
import { useAnalytics } from "../../backend/context/AnalyticsContext"
import { themeConfig } from "../../theme/AppTheme"
import { useCompany } from "../../backend/context/CompanyContext"
import { useSettings } from "../../backend/context/SettingsContext"

// Grid configuration
export const GRID_SIZE = 20 // Size of each grid cell in pixels
export const MIN_WIDGET_WIDTH = 10 // Minimum widget width in grid units (200px)
export const MIN_WIDGET_HEIGHT = 7 // Minimum widget height in grid units (140px)

// Default colors for different data types
const BRAND = {
  navy: themeConfig.brandColors.navy,
  offWhite: themeConfig.brandColors.offWhite,
  divider: themeConfig.colors.divider,
  success: themeConfig.colors.success.main,
  warning: themeConfig.colors.warning.main,
  error: themeConfig.colors.error.main,
} as const

const COOL_DATA_FALLBACK_PALETTE = [
  "#19B9E6",
  "#44C3E4",
  "#5EC8D9",
  "#77D0D5",
  "#4ECFC1",
  "#8AD7D2",
  "#2DC7BC",
  "#1E88E5",
  "#20A0EA",
  "#1498DA",
  "#0E8E84",
  "#17B08E",
  "#12A873",
  "#178F67",
  "#0F5C8B",
  "#0C4E77",
  "#0A736B",
  "#0A5E53",
  "#0D8A79",
  "#138F89",
  "#0F7A66",
] as const

const LEGACY_AUTO_SERIES_PALETTE = [BRAND.navy, BRAND.success, BRAND.warning, BRAND.error] as const

const DEFAULT_DATA_COLORS: Record<string, string> = {
  stockCount: COOL_DATA_FALLBACK_PALETTE[10],
  purchases: COOL_DATA_FALLBACK_PALETTE[1],
  sales: COOL_DATA_FALLBACK_PALETTE[0],
  predictedStock: COOL_DATA_FALLBACK_PALETTE[3],
  costOfSales: COOL_DATA_FALLBACK_PALETTE[9],
  profit: COOL_DATA_FALLBACK_PALETTE[12],
  parLevels: COOL_DATA_FALLBACK_PALETTE[2],
  stockValue: COOL_DATA_FALLBACK_PALETTE[14],
  stockTurnover: COOL_DATA_FALLBACK_PALETTE[8],
  topItems: COOL_DATA_FALLBACK_PALETTE[15],
  totalItems: COOL_DATA_FALLBACK_PALETTE[6],
  profitMargin: COOL_DATA_FALLBACK_PALETTE[13],
  lowStockItems: COOL_DATA_FALLBACK_PALETTE[18],
  inventoryValue: COOL_DATA_FALLBACK_PALETTE[7],
  revenue: COOL_DATA_FALLBACK_PALETTE[0],
  payroll: COOL_DATA_FALLBACK_PALETTE[16],
  totalBookings: COOL_DATA_FALLBACK_PALETTE[4],
  bookings: COOL_DATA_FALLBACK_PALETTE[4],
  expenses: COOL_DATA_FALLBACK_PALETTE[11],
  departments: COOL_DATA_FALLBACK_PALETTE[5],
}

const isLegacyAutoSeriesColor = (input?: string) => {
  const c = String(input ?? "").trim().toLowerCase()
  return (
    c !== "" &&
    LEGACY_AUTO_SERIES_PALETTE.some((value) => String(value ?? "").trim().toLowerCase() === c)
  )
}

const getAutoDataColor = (dataType?: string, offset = 0) => {
  const key = String(dataType ?? "").trim()
  if (!key) return COOL_DATA_FALLBACK_PALETTE[offset % COOL_DATA_FALLBACK_PALETTE.length]
  if (DEFAULT_DATA_COLORS[key]) return DEFAULT_DATA_COLORS[key]
  const hash = Array.from(key).reduce((sum, ch, idx) => sum + ch.charCodeAt(0) * (idx + 1), 0)
  return COOL_DATA_FALLBACK_PALETTE[(hash + offset) % COOL_DATA_FALLBACK_PALETTE.length]
}

const normalizeSeriesColor = (input?: string) => {
  const c = String(input ?? "").trim().toLowerCase()
  if (!c) return BRAND.navy

  const isHex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(c)

  // Normalize any non-brand, non-semantic hex colors to navy (prevents legacy purples).
  if (isHex) {
    const allowed = new Set(
      [
        BRAND.navy,
        BRAND.offWhite,
        BRAND.success,
        BRAND.warning,
        BRAND.error,
        ...COOL_DATA_FALLBACK_PALETTE,
      ].map((v) => String(v).toLowerCase()),
    )
    if (!allowed.has(c)) return BRAND.navy
  }

  // Pink/white -> off-white
  if (["#d81b60", "#e91e63", "#fff", "#ffffff", "white"].includes(c)) {
    return BRAND.offWhite
  }

  return input as string
}

const getResolvedAutoSeriesColor = (dataType?: string, color?: string, index = 0) => {
  if (color && !isLegacyAutoSeriesColor(color)) return normalizeSeriesColor(color)
  return getAutoDataColor(dataType, index)
}

// Default widget surface is a soft cool grey so each tile reads as a card on
// the off-white page (#f8f9fa) without needing a divider border. Per-widget
// user overrides still win at the render layer.
const DEFAULT_WIDGET_BACKGROUND = "#e9ecef"

const makeWidgetColors = (series: string[]) => ({
  background: DEFAULT_WIDGET_BACKGROUND,
  border: BRAND.divider,
  text: BRAND.navy,
  series: series.map((s) => normalizeSeriesColor(s)),
})

const toTitleFromDataType = (dataType: DataType) => {
  const raw = String(dataType || "")
  // dataType values are camelCase strings (e.g. "stockValue") → "Stock Value"
  return raw.charAt(0).toUpperCase() + raw.slice(1).replace(/([A-Z])/g, " $1")
}

// Convert pixel values to grid units
const toFiniteNumber = (value: unknown, fallback: number) => {
  const n = typeof value === "number" ? value : Number(value)
  return Number.isFinite(n) ? n : fallback
}

// Convert pixel values to grid units (safe for legacy/partial layouts)
const convertPixelsToGridUnits = (pixels: unknown, fallback = 0) =>
  Math.round(toFiniteNumber(pixels, fallback) / GRID_SIZE)

// Convert grid units to pixels
const convertGridUnitsToPixels = (units: unknown, fallbackUnits = 0) =>
  toFiniteNumber(units, fallbackUnits) * GRID_SIZE

const normalizeWidgetType = (rawType: unknown, chartType?: unknown, displayType?: unknown): WidgetType => {
  const t = String(rawType ?? "").trim().toLowerCase()
  // Unified Card widget (legacy stat/dashboardCard/kpi all map to CARD)
  if (t === WidgetType.STAT.toLowerCase() || t === "kpi" || t === "metric" || t === "number") return WidgetType.CARD
  if (t === WidgetType.KPI_CARD.toLowerCase() || t === "dashboardcard" || t === "card") return WidgetType.CARD
  if (t === WidgetType.TABLE.toLowerCase() || t === "datagrid" || t === "grid") return WidgetType.TABLE
  if (t === WidgetType.CALCULATOR.toLowerCase()) return WidgetType.CALCULATOR
  if (t === WidgetType.BAR_CHART.toLowerCase() || t === "bar") return WidgetType.BAR_CHART
  if (t === WidgetType.LINE_CHART.toLowerCase() || t === "line") return WidgetType.LINE_CHART
  if (t === WidgetType.PIE_CHART.toLowerCase() || t === "pie") return WidgetType.PIE_CHART
  if (t === WidgetType.DONUT_CHART.toLowerCase() || t === "donut" || t === "doughnut") return WidgetType.DONUT_CHART
  if (t === WidgetType.AREA_CHART.toLowerCase() || t === "area") return WidgetType.AREA_CHART
  if (t === WidgetType.STACKED_BAR_CHART.toLowerCase()) return WidgetType.STACKED_BAR_CHART
  if (t === WidgetType.STACKED_AREA_CHART.toLowerCase()) return WidgetType.STACKED_AREA_CHART
  if (t === WidgetType.MULTIPLE_SERIES_LINE_CHART.toLowerCase()) return WidgetType.MULTIPLE_SERIES_LINE_CHART
  if (t === WidgetType.MULTIPLE_SERIES_BAR_CHART.toLowerCase()) return WidgetType.MULTIPLE_SERIES_BAR_CHART

  // Variants not natively rendered by DynamicWidget: degrade to bar chart
  // so legacy DB rows still display something.
  if (
    t === "radarchart" ||
    t === "scatterchart" ||
    t === "bubblechart" ||
    t === "heatmap" ||
    t === "gauge" ||
    t === "funnelchart" ||
    t === "waterfallchart" ||
    t === "candlestickchart" ||
    t === "calendarheatmap" ||
    t === "treemap" ||
    t === "sankeydiagram" ||
    t === "networkdiagram" ||
    t === "polarchart" ||
    t.endsWith("chart")
  ) {
    return WidgetType.BAR_CHART
  }

  if (t === WidgetType.CHART.toLowerCase() || t === "chart") {
    const c = String(chartType ?? displayType ?? "bar").trim().toLowerCase()
    if (c === "line") return WidgetType.LINE_CHART
    if (c === "pie") return WidgetType.PIE_CHART
    if (c === "donut" || c === "doughnut") return WidgetType.DONUT_CHART
    if (c === "area") return WidgetType.AREA_CHART
    return WidgetType.BAR_CHART
  }

  return (rawType as WidgetType) || WidgetType.CARD
}

// Normalize legacy widget layout fields so drag/resize math never receives NaN/undefined.
const normalizeWidgetLayout = (widget: WidgetSettings): WidgetSettings => {
  const normalized: any = { ...widget }

  normalized.type = normalizeWidgetType(normalized.type, normalized.chartType, normalized.displayType)
  const normalizedId = String(normalized.id || "")

  const setSeries = (series: DataSeries[]) => {
    normalized.dataSeries = series.map((item, index) => ({
      ...item,
      color: getResolvedAutoSeriesColor(item.dataType as string, item.color, index),
      dataOption: typeof (item as any)?.dataOption === "string" ? (item as any).dataOption : "",
      visible: item.visible !== false,
    }))
    normalized.colors = makeWidgetColors(
      normalized.dataSeries.map((item: DataSeries, index: number) =>
        getResolvedAutoSeriesColor(item.dataType as string, item.color, index),
      ),
    )
  }

  // Force specific widget behaviors even for older saved layouts.
  // HR: Time Off Requests should always be a horizontal stacked bar chart.
  if (normalizedId === "hr-timeoff") {
    normalized.type = WidgetType.STACKED_BAR_CHART
    normalized.barOrientation = "horizontal"
  }
  if (normalizedId === "hr-role-mix") {
    normalized.type = WidgetType.DONUT_CHART
    normalized.title = "Roles"
    normalized.dataType = DataType.TOTAL_ITEMS
    normalized.displayMode = "quantity"
    normalized.dataConfigMode = "breakdown"
    normalized.breakdownBy = "role"
    const roleColor = normalizeSeriesColor(normalized.dataSeries?.[0]?.color || normalized.colors?.series?.[0] || BRAND.navy)
    normalized.dataSeries = [
      {
        dataType: DataType.TOTAL_ITEMS,
        displayMode: "quantity",
        dataOption: "",
        color: roleColor,
        visible: true,
        label: "Roles",
      },
    ]
    normalized.colors = makeWidgetColors([roleColor])
  }
  if (normalizedId === "hr-total-labour") {
    normalized.type = WidgetType.TABLE
    normalized.title = "Total Labour"
    normalized.dataType = DataType.PAYROLL
    normalized.displayMode = "price"
    normalized.dataConfigMode = "breakdown"
    normalized.breakdownBy = "department"
  }

  // HR: keep requested widget titles even for older saved layouts.
  if (normalizedId === "hr-headcount") normalized.title = "Staff"
  if (normalizedId === "hr-attendance-trend") normalized.title = "Attendance"
  if (normalizedId === "hr-role-mix") normalized.title = "Roles"
  if (normalizedId === "hr-total-labour") normalized.title = "Total Labour"

  // Stock: Margin card should be GP (gross profit) for consistency.
  if (normalizedId === "stock-margin") {
    normalized.title = "Profit"
    normalized.dataType = DataType.PROFIT
    normalized.displayMode = "price"
    setSeries([
      {
        dataType: DataType.PROFIT,
        displayMode: "price",
        color: normalized.dataSeries?.[0]?.color || BRAND.success,
        visible: true,
        label: "Profit",
      },
    ])
  }

  if (normalizedId === "stock-total-items") {
    normalized.title = "Items"
    normalized.dataType = DataType.TOTAL_ITEMS
    normalized.displayMode = "quantity"
    setSeries([
      {
        dataType: DataType.TOTAL_ITEMS,
        displayMode: "quantity",
        color: normalized.dataSeries?.[0]?.color || BRAND.success,
        visible: true,
        label: "Items",
      },
    ])
  }
  if (normalizedId === "stock-inventory-by-division") {
    normalized.title = "Stock Value by Sales Division"
    normalized.dataType = DataType.STOCK_VALUE
    normalized.displayMode = "price"
    normalized.dataConfigMode = "breakdown"
    normalized.breakdownBy = "salesDivision"
    setSeries([
      {
        dataType: DataType.STOCK_VALUE,
        displayMode: "price",
        color: normalized.dataSeries?.[0]?.color || BRAND.navy,
        visible: true,
        label: "Stock Value",
      },
    ])
  }

  if (normalizedId === "stock-sales-cost-wastage") {
    normalized.type = WidgetType.LINE_CHART
    normalized.title = "Sales"
    normalized.dataType = DataType.SALES
    normalized.displayMode = "price"
    normalized.dataConfigMode = "series"
    normalized.breakdownBy = undefined
    setSeries([
      { dataType: DataType.SALES, displayMode: "price", color: BRAND.success, visible: true, label: "Sales", dataOption: "gross" },
      { dataType: DataType.COST_OF_SALES, displayMode: "price", color: BRAND.navy, visible: true, label: "Cost of Sales" },
      { dataType: DataType.WASTAGE, displayMode: "price", color: BRAND.error, visible: true, label: "Wastage" },
    ])
  }

  // Stock: Purchases by Supplier must be a breakdown table grouped by supplier.
  if (normalizedId === "stock-purchases-by-supplier") {
    normalized.type = WidgetType.TABLE
    normalized.title = "Purchases"
    normalized.dataType = DataType.PURCHASES
    normalized.displayMode = "price"
    normalized.dataConfigMode = "breakdown"
    normalized.breakdownBy = "supplier"
    setSeries([
      {
        dataType: DataType.PURCHASES,
        dataOption: "gross",
        displayMode: "price",
        color: normalized.dataSeries?.[0]?.color || BRAND.navy,
        visible: true,
        label: "Purchases",
      },
    ])
  }

  if (normalizedId === "stock-category-mix") {
    normalized.title = "Categories"
  }

  if (normalizedId === "bookings-table") {
    normalized.type = WidgetType.TABLE
    normalized.title = "Bookings"
    normalized.dataType = DataType.TOTAL_BOOKINGS
    normalized.displayMode = "quantity"
    normalized.dataConfigMode = "series"
    normalized.breakdownBy = undefined
    setSeries([
      { dataType: DataType.TOTAL_BOOKINGS, displayMode: "quantity", color: BRAND.success, visible: true, label: "Confirmed", dataOption: "confirmed" as any },
      { dataType: DataType.TOTAL_BOOKINGS, displayMode: "quantity", color: BRAND.warning, visible: true, label: "Cancelled", dataOption: "cancelled" as any },
      { dataType: DataType.TOTAL_BOOKINGS, displayMode: "quantity", color: BRAND.error, visible: true, label: "No Show", dataOption: "noShow" as any },
    ])
  }

  if (normalizedId === "pos-profit") {
    normalized.type = WidgetType.CARD
    normalized.title = "Profit"
    normalized.dataType = DataType.PROFIT
    normalized.displayMode = "price"
    setSeries([{ dataType: DataType.PROFIT, displayMode: "price", color: BRAND.success, visible: true, label: "Profit" }])
  }

  if (normalizedId === "pos-transactions") {
    normalized.type = WidgetType.CARD
    normalized.title = "Transactions"
    normalized.dataType = DataType.POS_TRANSACTIONS
    normalized.displayMode = "quantity"
    setSeries([{ dataType: DataType.POS_TRANSACTIONS, displayMode: "quantity", color: normalized.dataSeries?.[0]?.color || BRAND.navy, visible: true, label: "Transactions" }])
  }

  if (normalizedId === "pos-items") {
    normalized.type = WidgetType.CARD
    normalized.title = "Items"
    normalized.dataType = DataType.TOTAL_ITEMS
    normalized.displayMode = "quantity"
    setSeries([{ dataType: DataType.TOTAL_ITEMS, displayMode: "quantity", color: BRAND.navy, visible: true, label: "Items" }])
  }

  if (normalizedId === "pos-bills") {
    normalized.type = WidgetType.CARD
    normalized.title = "Bills"
    // "Bills" card shows the count of bills in range (with Open/Closed split
    // below), not a £ revenue figure — so the title and the breakdown story
    // match. The custom POS data builder special-cases widget.id === "pos-bills"
    // inside the POS_TRANSACTIONS branch.
    normalized.dataType = DataType.POS_TRANSACTIONS
    normalized.displayMode = "quantity"
    setSeries([{ dataType: DataType.POS_TRANSACTIONS, displayMode: "quantity", color: BRAND.navy, visible: true, label: "Bills" }])
  }

  if (normalizedId === "pos-sales-by-category") {
    normalized.type = WidgetType.DONUT_CHART
    normalized.title = "Sales by Category"
    normalized.dataType = DataType.CATEGORIES
    normalized.displayMode = "price"
    normalized.dataConfigMode = "series"
    normalized.breakdownBy = undefined
    setSeries([{ dataType: DataType.CATEGORIES, displayMode: "price", color: normalized.dataSeries?.[0]?.color || BRAND.success, visible: true, label: "Categories" }])
  }

  if (normalizedId === "pos-bills-table") {
    normalized.type = WidgetType.TABLE
    normalized.title = "Bills"
    normalized.dataType = DataType.POS_TRANSACTIONS
    normalized.displayMode = "price"
  }

  if (normalizedId === "pos-reviews") {
    normalized.type = WidgetType.TABLE
    normalized.title = "Reviews"
    normalized.dataType = DataType.CUSTOMER_ANALYTICS
    normalized.displayMode = "quantity"
  }

  // Prefer existing grid positions if present; otherwise derive from pixel values.
  const gridX = toFiniteNumber(normalized.gridX, convertPixelsToGridUnits(normalized.x, 0))
  const gridY = toFiniteNumber(normalized.gridY, convertPixelsToGridUnits(normalized.y, 0))
  const gridWidth = toFiniteNumber(normalized.gridWidth, convertPixelsToGridUnits(normalized.width, 10))
  const gridHeight = toFiniteNumber(normalized.gridHeight, convertPixelsToGridUnits(normalized.height, 6))

  normalized.gridX = gridX
  normalized.gridY = gridY
  normalized.gridWidth = gridWidth
  normalized.gridHeight = gridHeight

  // Ensure pixel values exist (StockDashboard uses x/y/width/height in pixels)
  normalized.x = toFiniteNumber(normalized.x, convertGridUnitsToPixels(gridX, 0))
  normalized.y = toFiniteNumber(normalized.y, convertGridUnitsToPixels(gridY, 0))
  normalized.width = toFiniteNumber(normalized.width, convertGridUnitsToPixels(gridWidth, 10))
  normalized.height = toFiniteNumber(normalized.height, convertGridUnitsToPixels(gridHeight, 6))

  // Ensure resize constraints exist (wider size range: smaller minimums).
  normalized.minW = Math.max(1, toFiniteNumber(normalized.minW, 1))
  normalized.minH = Math.max(1, toFiniteNumber(normalized.minH, 1))

  // If older saved layouts have large min sizes, shrink them so users can resize much smaller.
  // Keep a floor of 1 grid cell to avoid zero-size widgets.
  const computedMinW = Math.max(1, Math.floor(gridWidth * 0.2))
  const computedMinH = Math.max(1, Math.floor(gridHeight * 0.2))
  normalized.minW = Math.max(1, Math.min(normalized.minW, computedMinW))
  normalized.minH = Math.max(1, Math.min(normalized.minH, computedMinH))

  // If this is a Card widget and `dataType` is missing, infer it from the first series.
  if (
    (normalized.type === WidgetType.CARD ||
      normalized.type === WidgetType.STAT ||
      normalized.type === WidgetType.DASHBOARD_CARD) &&
    !normalized.dataType &&
    Array.isArray(normalized.dataSeries) &&
    normalized.dataSeries[0]?.dataType
  ) {
    normalized.dataType = normalized.dataSeries[0].dataType
  }

  return normalized as WidgetSettings
}

// Migrate legacy "dashboard card" layouts (from AnalyticsContext v1) into WidgetSettings.
// Legacy widgets were stored as objects with `position: {x,y,w,h}` in grid-units and loose dataType strings.
const migrateLegacyDashboardLayout = (section: string, legacyLayout: any[]): DashboardState | null => {
  if (!Array.isArray(legacyLayout) || legacyLayout.length === 0) return null

  const dataTypeValues = new Set<string>(Object.values(DataType) as unknown as string[])

  const legacyKeyToDataType: Record<string, DataType> = {
    // HR (legacy analytics keys)
    totalEmployees: DataType.TOTAL_ITEMS,
    activeEmployees: DataType.TOTAL_ITEMS,
    pendingTimeOff: DataType.TIME_OFF_REQUESTS,
    trainingsCompleted: DataType.TRAINING,
    totalDepartments: DataType.DEPARTMENTS,
    averageAttendance: DataType.ATTENDANCE,
    turnoverRate: DataType.TURNOVER_ANALYSIS,
    trainingCompletionRate: DataType.TRAINING_PROGRESS,
    performanceScore: DataType.PERFORMANCE,
    recruitmentActive: DataType.RECRUITMENT,
    payrollTotal: DataType.PAYROLL,
    employeesByDepartment: DataType.EMPLOYEES_BY_DEPARTMENT,
    attendanceTrends: DataType.ATTENDANCE_TRENDS,
    performanceMetrics: DataType.PERFORMANCE_METRICS,
    trainingProgress: DataType.TRAINING_PROGRESS,
    payrollBreakdown: DataType.PAYROLL_BREAKDOWN,
    timeOffRequests: DataType.TIME_OFF_REQUESTS,
    recruitmentFunnel: DataType.RECRUITMENT_FUNNEL,
    turnoverAnalysis: DataType.TURNOVER_ANALYSIS,

    // Stock (legacy analytics keys)
    totalStockValue: DataType.STOCK_VALUE,
    lowStockCount: DataType.LOW_STOCK_ITEMS,
    stockByCategory: DataType.STOCK_BY_CATEGORY,
    stockTrends: DataType.STOCK_TRENDS,

    // Finance (legacy analytics keys)
    cashBalance: DataType.CASH_BALANCE,
    revenue: DataType.REVENUE,
    expenses: DataType.EXPENSES,
    profit: DataType.PROFIT,

    // Bookings (legacy analytics keys)
    totalBookings: DataType.TOTAL_BOOKINGS,
    confirmedBookings: DataType.TOTAL_BOOKINGS,
    cancelledBookings: DataType.CANCELLATION_ANALYSIS,
    noShowBookings: DataType.NO_SHOW_ANALYSIS,
    occupancyRate: DataType.OCCUPANCY_RATE,
    totalRevenue: DataType.REVENUE,

    // POS (legacy analytics keys)
    totalSales: DataType.SALES,
    totalTransactions: DataType.POS_TRANSACTIONS,
    averageTransactionValue: DataType.SALES,
    dailySales: DataType.SALES_BY_DAY,
    weeklySales: DataType.SALES_BY_WEEKDAY,
    monthlySales: DataType.SALES_BY_DAY,
  }

  const normalizeLegacyDataTypeAny = (raw: any): DataType | undefined => {
    const v = String(raw ?? "").trim()
    if (!v) return undefined
    if (dataTypeValues.has(v)) return v as DataType

    // Common older synonyms
    if (v === "itemsSummary") return DataType.TOTAL_ITEMS
    if (v === "sales") return DataType.REVENUE
    if (v === "expense" || v === "expenses") return DataType.EXPENSES
    if (v === "budget" || v === "budgetVariance" || v === "budgetvariance") return DataType.BUDGET_VARIANCE
    if (v === "invoice" || v === "invoices") return DataType.TOTAL_ITEMS
    if (v === "timeOff" || v === "timeOffRequests" || v === "holidays" || v === "holidayRequests") return DataType.TIME_OFF_REQUESTS
    if (v === "cancellations" || v === "cancelledBookings" || v === "bookingCancellations") return DataType.CANCELLATION_ANALYSIS
    if (v === "noShows" || v === "noShowBookings" || v === "noshows" || v === "bookingNoShows") return DataType.NO_SHOW_ANALYSIS

    if (v in legacyKeyToDataType) return legacyKeyToDataType[v]
    return undefined
  }

  const inferDisplayModeFromLegacy = (dt: DataType, config?: any): DataSeries["displayMode"] => {
    const fmt = String(config?.format || "").toLowerCase()
    if (fmt === "currency" || fmt === "money" || fmt === "gbp" || fmt === "price") return "price"
    if (fmt === "percentage" || fmt === "percent" || fmt === "%") return "percentage"
    if (fmt === "score" || fmt === "rating") return "score"

    // Fallback: infer from DataType (keeps consistency with widget creator)
    switch (dt) {
      case DataType.PROFIT_MARGIN:
      case DataType.ATTENDANCE:
      case DataType.OCCUPANCY_RATE:
      case DataType.TRAINING_PROGRESS:
      case DataType.ATTENDANCE_TRENDS:
        return "percentage"
      case DataType.PERFORMANCE:
      case DataType.PERFORMANCE_METRICS:
        return "score"
      case DataType.STOCK_VALUE:
      case DataType.INVENTORY_VALUE:
      case DataType.PROFIT:
      case DataType.COST_OF_SALES:
      case DataType.PAYROLL:
      case DataType.REVENUE:
      case DataType.EXPENSES:
      case DataType.CASH_FLOW_ANALYSIS:
      case DataType.EXPENSE_BREAKDOWN:
      case DataType.OUTSTANDING_INVOICES:
      case DataType.BUDGET_VARIANCE:
        return "price"
      default:
        return "quantity"
    }
  }

  const migratedWidgets: WidgetSettings[] = legacyLayout
    .map((lw: any) => {
      if (!lw || typeof lw !== "object") return null

      const pos = lw.position || { x: lw.x, y: lw.y, w: lw.w, h: lw.h }
      const gridX = toFiniteNumber(pos?.x, 0)
      const gridY = toFiniteNumber(pos?.y, 0)
      const gridWidth = Math.max(2, toFiniteNumber(pos?.w, 10))
      const gridHeight = Math.max(2, toFiniteNumber(pos?.h, 6))

      const type = normalizeWidgetType(lw.type, lw.chartType, lw.displayType)
      const dt = normalizeLegacyDataTypeAny(lw.dataType) || normalizeLegacyDataTypeAny(lw.dataKey) || DataType.TOTAL_ITEMS
      const displayMode = inferDisplayModeFromLegacy(dt, lw.config)
      const color = getAutoDataColor(dt)

      const widget: WidgetSettings = {
        id: String(lw.id || uuidv4()),
        type,
        title: String(lw.title || toTitleFromDataType(dt)),
        gridX,
        gridY,
        gridWidth,
        gridHeight,
        x: convertGridUnitsToPixels(gridX, 0),
        y: convertGridUnitsToPixels(gridY, 0),
        width: convertGridUnitsToPixels(gridWidth, 10),
        height: convertGridUnitsToPixels(gridHeight, 6),
        minW: 1,
        minH: 1,
        dataType: dt,
        displayMode,
        dataConfigMode: "series",
        dataSeries: [
          {
            dataType: dt,
            displayMode,
            dataOption: "",
            color,
            visible: true,
            label: toTitleFromDataType(dt),
          },
        ],
        colors: makeWidgetColors([color]),
        visible: lw.visible !== false,
      }

      return normalizeWidgetLayout(widget)
    })
    .filter(Boolean) as WidgetSettings[]

  if (migratedWidgets.length === 0) return null
  return { widgets: migratedWidgets }
}

const createDefaultWidget = ({
  id,
  type,
  title,
  gridX,
  gridY,
  gridWidth,
  gridHeight,
  dataType,
  displayMode,
  label,
  color,
  series,
  icon,
  breakdownBy,
  cardComparisonTarget,
}: {
  id: string
  type: WidgetType
  title: string
  gridX: number
  gridY: number
  gridWidth: number
  gridHeight: number
  dataType: DataType
  displayMode: DataSeries["displayMode"]
  label?: string
  color?: string
  series?: DataSeries[]
  icon?: string
  breakdownBy?: WidgetSettings["breakdownBy"]
  cardComparisonTarget?: WidgetSettings["cardComparisonTarget"]
}): WidgetSettings => {
  const primaryColor = getResolvedAutoSeriesColor(dataType as string, color, 0)
  const normalizedSeries =
    series && series.length > 0
      ? series.map((item, index) => ({
          ...item,
          color: getResolvedAutoSeriesColor(item.dataType as string, item.color, index),
        }))
      : [
          {
            dataType,
            displayMode,
            color: primaryColor,
            visible: true,
            label: label || toTitleFromDataType(dataType),
          },
        ]

  const widget: WidgetSettings = {
    id,
    type,
    title,
    x: convertGridUnitsToPixels(gridX),
    y: convertGridUnitsToPixels(gridY),
    width: convertGridUnitsToPixels(gridWidth),
    height: convertGridUnitsToPixels(gridHeight),
    // Allow widgets to be much smaller (and still snap to grid).
    minW: Math.max(1, Math.floor(gridWidth * 0.2)),
    minH: Math.max(1, Math.floor(gridHeight * 0.2)),
    gridX,
    gridY,
    gridWidth,
    gridHeight,
    dataType,
    displayMode,
    dataConfigMode: breakdownBy ? "breakdown" : "series",
    ...(breakdownBy ? { breakdownBy } : {}),
    dataSeries: normalizedSeries,
    colors: makeWidgetColors(
      normalizedSeries.map((item, index) => getResolvedAutoSeriesColor(item.dataType as string, item.color, index)),
    ),
    visible: true,
    ...(icon ? { icon } : {}),
    ...(cardComparisonTarget ? { cardComparisonTarget } : {}),
  }

  return normalizeWidgetLayout(widget)
}

// Section-specific default layouts
const getDefaultLayoutForSection = (section: string): DashboardState => {
  switch (section) {
    case 'global':
      // Card row mirrors the Finance dashboard's proven proportions (wide,
      // gridHeight 6) so the title/value fonts fit cleanly and the breakdown
      // bar has room. Cards stay wider-than-tall (~17w x 6h) to avoid the
      // cramped near-square look; charts/tables drop below the card row.
      return {
        widgets: [
          createDefaultWidget({ id: "global-revenue", type: WidgetType.CARD, title: "Revenue", gridX: 0, gridY: 0, gridWidth: 17, gridHeight: 6, minW: 1, minH: 1, dataType: DataType.REVENUE, displayMode: "price", color: BRAND.success, icon: "mdi:cash-multiple" }),
          createDefaultWidget({ id: "global-profit", type: WidgetType.CARD, title: "Profit", gridX: 19, gridY: 0, gridWidth: 17, gridHeight: 6, minW: 1, minH: 1, dataType: DataType.PROFIT, displayMode: "price", color: BRAND.success, icon: "mdi:trending-up" }),
          createDefaultWidget({ id: "global-bookings", type: WidgetType.CARD, title: "Bookings", gridX: 38, gridY: 0, gridWidth: 17, gridHeight: 6, minW: 1, minH: 1, dataType: DataType.TOTAL_BOOKINGS, displayMode: "quantity", color: BRAND.warning, icon: "mdi:calendar-check" }),
          createDefaultWidget({ id: "global-payroll", type: WidgetType.CARD, title: "Payroll Cost", gridX: 57, gridY: 0, gridWidth: 17, gridHeight: 6, minW: 1, minH: 1, dataType: DataType.PAYROLL, displayMode: "price", color: BRAND.error, icon: "mdi:account-cash" }),
          createDefaultWidget({ id: "global-stock-value", type: WidgetType.CARD, title: "Stock Value", gridX: 76, gridY: 0, gridWidth: 16, gridHeight: 6, minW: 1, minH: 1, dataType: DataType.STOCK_VALUE, displayMode: "price", color: BRAND.navy, icon: "mdi:package-variant-closed" }),
          createDefaultWidget({ id: "global-revenue-trend", type: WidgetType.LINE_CHART, title: "Revenue Trend", gridX: 0, gridY: 8, gridWidth: 46, gridHeight: 13, dataType: DataType.REVENUE, displayMode: "price", color: BRAND.navy }),
          createDefaultWidget({ id: "global-profit-trend", type: WidgetType.AREA_CHART, title: "Profit Momentum", gridX: 47, gridY: 8, gridWidth: 45, gridHeight: 13, dataType: DataType.PROFIT, displayMode: "price", color: BRAND.success }),
          createDefaultWidget({ id: "global-departments", type: WidgetType.DONUT_CHART, title: "Employees by Department", gridX: 0, gridY: 22, gridWidth: 28, gridHeight: 13, dataType: DataType.DEPARTMENTS, displayMode: "quantity", color: BRAND.navy }),
          createDefaultWidget({ id: "global-booking-demand", type: WidgetType.BAR_CHART, title: "Booking Demand", gridX: 29, gridY: 22, gridWidth: 28, gridHeight: 13, dataType: DataType.TOTAL_BOOKINGS, displayMode: "quantity", color: BRAND.warning }),
          createDefaultWidget({ id: "global-stock-health", type: WidgetType.TABLE, title: "Low Stock Watch", gridX: 58, gridY: 22, gridWidth: 34, gridHeight: 13, dataType: DataType.LOW_STOCK_ITEMS, displayMode: "quantity", color: BRAND.warning }),
        ]
      }
    case 'stock':
      return {
        widgets: [
          // Default layout copied from live dashboard dump (Harbour demo).
          // We override minW/minH to match the saved layout exactly.
          (() => {
            const w = createDefaultWidget({
              id: "stock-sales-cost-wastage",
              type: WidgetType.LINE_CHART,
              title: "Sales",
              gridX: 0,
              gridY: 0,
              gridWidth: 25,
              gridHeight: 13,
              dataType: DataType.SALES,
              displayMode: "price",
              series: [
                { dataType: DataType.SALES, displayMode: "price", color: BRAND.success, visible: true, label: "Sales", dataOption: "gross" as any },
                { dataType: DataType.COST_OF_SALES, displayMode: "price", color: BRAND.navy, visible: true, label: "Cost of Sales" },
                { dataType: DataType.WASTAGE, displayMode: "price", color: BRAND.error, visible: true, label: "Wastage" },
              ],
            })
            ;(w as any).minW = 5
            ;(w as any).minH = 2
            return w
          })(),

          (() => {
            const w = createDefaultWidget({
              id: "stock-category-mix",
              type: WidgetType.DONUT_CHART,
              title: "Categories",
              gridX: 26,
              gridY: 0,
              gridWidth: 20,
              gridHeight: 13,
              dataType: DataType.STOCK_BY_CATEGORY,
              displayMode: "quantity",
              breakdownBy: "category",
            })
            ;(w as any).minW = 4
            ;(w as any).minH = 2
            return w
          })(),

          (() => {
            const w = createDefaultWidget({
              id: "stock-total-items",
              type: WidgetType.CARD,
              title: "Items",
              gridX: 47,
              gridY: 0,
              gridWidth: 21,
              gridHeight: 6,
              dataType: DataType.TOTAL_ITEMS,
              displayMode: "quantity",
              color: BRAND.success,
              icon: "mdi:barcode-scan",
            })
            ;(w as any).minW = 2
            ;(w as any).minH = 1
            return w
          })(),

          (() => {
            const w = createDefaultWidget({
              id: "stock-margin",
              type: WidgetType.CARD,
              title: "Profit",
              gridX: 47,
              gridY: 7,
              gridWidth: 21,
              gridHeight: 6,
              dataType: DataType.PROFIT,
              displayMode: "price",
              color: BRAND.success,
              icon: "mdi:percent-outline",
            })
            ;(w as any).minW = 2
            ;(w as any).minH = 1
            return w
          })(),

          (() => {
            const w = createDefaultWidget({
              id: "stock-inventory-by-division",
              type: WidgetType.BAR_CHART,
              title: "Stock Value by Sales Division",
              gridX: 69,
              gridY: 0,
              gridWidth: 23,
              gridHeight: 13,
              dataType: DataType.STOCK_VALUE,
              displayMode: "price",
              breakdownBy: "salesDivision",
            })
            ;(w as any).minW = 4
            ;(w as any).minH = 2
            return w
          })(),

          (() => {
            const w = createDefaultWidget({
              id: "stock-purchases-by-supplier",
              type: WidgetType.TABLE,
              title: "Purchases",
              gridX: 0,
              gridY: 15,
              gridWidth: 92,
              gridHeight: 12,
              dataType: DataType.PURCHASES,
              displayMode: "price",
              breakdownBy: "supplier",
            })
            ;(w as any).minW = 3
            ;(w as any).minH = 2
            return w
          })(),
        ]
      }
    case 'hr':
      return {
        widgets: [
          // Default layout copied from live dashboard dump (Harbour demo).
          (() => {
            const w = createDefaultWidget({
              id: "hr-timeoff",
              type: WidgetType.STACKED_BAR_CHART,
              title: "Time Off Requests",
              gridX: 0,
              gridY: 0,
              gridWidth: 23,
              gridHeight: 15,
              dataType: DataType.TIME_OFF_REQUESTS,
              displayMode: "quantity",
              series: [
                { dataType: DataType.TIME_OFF_REQUESTS, displayMode: "quantity", color: BRAND.warning, visible: true, label: "Pending", dataOption: "pending" as any },
                { dataType: DataType.TIME_OFF_REQUESTS, displayMode: "quantity", color: BRAND.success, visible: true, label: "Approved", dataOption: "approved" as any },
              ],
            })
            ;(w as any).barOrientation = "horizontal"
            ;(w as any).minW = 2
            ;(w as any).minH = 2
            return w
          })(),

          (() => {
            const w = createDefaultWidget({
              id: "hr-performance",
              type: WidgetType.CARD,
              title: "Performance",
              gridX: 24,
              gridY: 0,
              gridWidth: 17,
              gridHeight: 7,
              dataType: DataType.PERFORMANCE,
              displayMode: "score",
              color: BRAND.warning,
              icon: "mdi:star-four-points-outline",
            })
            ;(w as any).minW = 3
            ;(w as any).minH = 1
            return w
          })(),

          (() => {
            const w = createDefaultWidget({
              id: "hr-attendance-trend",
              type: WidgetType.LINE_CHART,
              title: "Attendance",
              gridX: 42,
              gridY: 0,
              gridWidth: 19,
              gridHeight: 15,
              dataType: DataType.ATTENDANCE_TRENDS,
              displayMode: "percentage",
              color: BRAND.success,
            })
            ;(w as any).minW = 3
            ;(w as any).minH = 1
            return w
          })(),

          (() => {
            const w = createDefaultWidget({
              id: "hr-training",
              type: WidgetType.CARD,
              title: "Training Progress",
              gridX: 62,
              gridY: 0,
              gridWidth: 8,
              gridHeight: 15,
              dataType: DataType.TRAINING,
              displayMode: "percentage",
              color: BRAND.navy,
              icon: "mdi:school-outline",
            })
            ;(w as any).minW = 1
            ;(w as any).minH = 1
            return w
          })(),

          (() => {
            const w = createDefaultWidget({
              id: "hr-role-mix",
              type: WidgetType.DONUT_CHART,
              title: "Roles",
              gridX: 71,
              gridY: 0,
              gridWidth: 20,
              gridHeight: 15,
              dataType: DataType.TOTAL_ITEMS,
              displayMode: "quantity",
              breakdownBy: "role",
              color: BRAND.success,
            })
            ;(w as any).minW = 3
            ;(w as any).minH = 2
            return w
          })(),

          (() => {
            const w = createDefaultWidget({
              id: "hr-headcount",
              type: WidgetType.CARD,
              title: "Staff",
              gridX: 24,
              gridY: 8,
              gridWidth: 17,
              gridHeight: 7,
              dataType: DataType.TOTAL_ITEMS,
              displayMode: "quantity",
              color: BRAND.success,
              icon: "mdi:account-group-outline",
            })
            ;(w as any).minW = 1
            ;(w as any).minH = 1
            return w
          })(),

          (() => {
            const w = createDefaultWidget({
              id: "hr-total-labour",
              type: WidgetType.TABLE,
              title: "Total Labour",
              gridX: 0,
              gridY: 16,
              gridWidth: 91,
              gridHeight: 30,
              dataType: DataType.PAYROLL,
              displayMode: "price",
              color: BRAND.error,
              breakdownBy: "department",
            })
            ;(w as any).minW = 2
            ;(w as any).minH = 3
            return w
          })(),
        ]
      }
    case 'bookings':
      return {
        widgets: [
          createDefaultWidget({ id: "bookings-total", type: WidgetType.CARD, title: "Bookings", gridX: 47, gridY: 0, gridWidth: 45, gridHeight: 9, minW: 1, minH: 1, dataType: DataType.TOTAL_BOOKINGS, displayMode: "quantity", icon: "mdi:calendar-month-outline" }),
          createDefaultWidget({ id: "bookings-waitlist", type: WidgetType.CARD, title: "Waitlist", gridX: 36, gridY: 22, gridWidth: 10, gridHeight: 9, minW: 1, minH: 1, dataType: DataType.WAITLIST_ANALYTICS, displayMode: "quantity", color: BRAND.warning, icon: "mdi:account-clock-outline" }),
          createDefaultWidget({ id: "bookings-noshow", type: WidgetType.CARD, title: "No Shows", gridX: 36, gridY: 32, gridWidth: 10, gridHeight: 9, minW: 1, minH: 1, dataType: DataType.NO_SHOW_ANALYSIS, displayMode: "quantity", color: BRAND.error, icon: "mdi:account-off-outline" }),
          createDefaultWidget({
            id: "bookings-trend",
            type: WidgetType.MULTIPLE_SERIES_LINE_CHART,
            title: "Bookings",
            gridX: 0,
            gridY: 0,
            gridWidth: 46,
            gridHeight: 21,
            minW: 6,
            minH: 2,
            dataType: DataType.TOTAL_BOOKINGS,
            displayMode: "quantity",
            series: [
              { dataType: DataType.TOTAL_BOOKINGS, displayMode: "quantity", color: BRAND.success, visible: true, label: "Confirmed", dataOption: "confirmed" as any },
              { dataType: DataType.TOTAL_BOOKINGS, displayMode: "quantity", color: BRAND.warning, visible: true, label: "Cancelled", dataOption: "cancelled" as any },
              { dataType: DataType.TOTAL_BOOKINGS, displayMode: "quantity", color: BRAND.error, visible: true, label: "No Show", dataOption: "noShow" as any },
            ],
          }),
          createDefaultWidget({
            id: "bookings-types",
            type: WidgetType.DONUT_CHART,
            title: "Booking Types",
            gridX: 0,
            gridY: 22,
            gridWidth: 35,
            gridHeight: 19,
            minW: 2,
            minH: 2,
            dataType: DataType.BOOKINGS_BY_TYPE,
            displayMode: "quantity",
          }),
          createDefaultWidget({
            id: "bookings-table",
            type: WidgetType.TABLE,
            title: "Bookings",
            gridX: 47,
            gridY: 10,
            gridWidth: 45,
            gridHeight: 32,
            minW: 3,
            minH: 2,
            dataType: DataType.TOTAL_BOOKINGS,
            displayMode: "quantity",
            dataConfigMode: "series",
            series: [
              { dataType: DataType.TOTAL_BOOKINGS, displayMode: "quantity", color: BRAND.success, visible: true, label: "Confirmed", dataOption: "confirmed" as any },
              { dataType: DataType.TOTAL_BOOKINGS, displayMode: "quantity", color: BRAND.warning, visible: true, label: "Cancelled", dataOption: "cancelled" as any },
              { dataType: DataType.TOTAL_BOOKINGS, displayMode: "quantity", color: BRAND.error, visible: true, label: "No Show", dataOption: "noShow" as any },
            ],
          }),
        ]
      }
    case 'pos':
      // Top-row cards use gridHeight: 9 to match the Bookings dashboard.
      // CARD value font scales with `containerSize.height` (capped at h * 0.26),
      // so a 5-row card capped the value at ~20px which read as too small.
      // Charts shift to gridY: 10 and bottom tables to gridY: 33 to keep the
      // dashboard tidy below the now-taller card row.
      return {
        widgets: [
          createDefaultWidget({ id: "pos-transactions", type: WidgetType.CARD, title: "Transactions", gridX: 25, gridY: 0, gridWidth: 22, gridHeight: 9, minW: 1, minH: 1, dataType: DataType.POS_TRANSACTIONS, displayMode: "quantity", icon: "mdi:receipt-text-outline" }),
          createDefaultWidget({ id: "pos-profit", type: WidgetType.CARD, title: "Profit", gridX: 0, gridY: 0, gridWidth: 24, gridHeight: 9, minW: 1, minH: 1, dataType: DataType.PROFIT, displayMode: "price", color: BRAND.success, icon: "mdi:chart-line" }),
          createDefaultWidget({ id: "pos-bills", type: WidgetType.CARD, title: "Bills", gridX: 48, gridY: 0, gridWidth: 22, gridHeight: 9, minW: 1, minH: 1, dataType: DataType.POS_TRANSACTIONS, displayMode: "quantity", color: BRAND.navy, icon: "mdi:receipt" }),
          createDefaultWidget({ id: "pos-items", type: WidgetType.CARD, title: "Items", gridX: 71, gridY: 0, gridWidth: 21, gridHeight: 9, minW: 1, minH: 1, dataType: DataType.TOTAL_ITEMS, displayMode: "quantity", color: BRAND.navy, icon: "mdi:food-outline" }),
          createDefaultWidget({ id: "pos-sales-trend", type: WidgetType.LINE_CHART, title: "Sales", gridX: 0, gridY: 10, gridWidth: 36, gridHeight: 22, minW: 3, minH: 2, dataType: DataType.SALES_BY_DAY, displayMode: "price", color: BRAND.success }),
          createDefaultWidget({ id: "pos-sales-by-category", type: WidgetType.DONUT_CHART, title: "Sales by Category", gridX: 37, gridY: 10, gridWidth: 18, gridHeight: 22, minW: 2, minH: 1, dataType: DataType.CATEGORIES, displayMode: "price" }),
          createDefaultWidget({ id: "pos-top-items", type: WidgetType.BAR_CHART, title: "Top Selling Items", gridX: 56, gridY: 10, gridWidth: 36, gridHeight: 22, minW: 3, minH: 1, dataType: DataType.TOP_SELLING_ITEMS, displayMode: "quantity", color: BRAND.navy }),
          createDefaultWidget({ id: "pos-reviews", type: WidgetType.TABLE, title: "Reviews", gridX: 0, gridY: 33, gridWidth: 47, gridHeight: 20, minW: 4, minH: 2, dataType: DataType.CUSTOMER_ANALYTICS, displayMode: "quantity" }),
          createDefaultWidget({ id: "pos-bills-table", type: WidgetType.TABLE, title: "Bills", gridX: 48, gridY: 33, gridWidth: 44, gridHeight: 20, minW: 4, minH: 2, dataType: DataType.POS_TRANSACTIONS, displayMode: "price" }),
        ]
      }
    case "supply":
      return {
        widgets: [
          {
            id: "supply-clients",
            type: WidgetType.STAT,
            title: "Total Clients",
            x: 0,
            y: 0,
            width: 220,
            height: 100,
            minW: 1,
            minH: 1,
            gridX: 0,
            gridY: 0,
            gridWidth: 11,
            gridHeight: 5,
            dataType: DataType.SUPPLY_CLIENTS,
            displayMode: "quantity",
            dataSeries: [
              { dataType: DataType.SUPPLY_CLIENTS, displayMode: "quantity", color: BRAND.navy, visible: true, label: "Clients" },
            ],
            colors: makeWidgetColors([BRAND.navy]),
            visible: true,
          },
          {
            id: "supply-orders",
            type: WidgetType.STAT,
            title: "Total Orders",
            x: 240,
            y: 0,
            width: 220,
            height: 100,
            minW: 1,
            minH: 1,
            gridX: 12,
            gridY: 0,
            gridWidth: 11,
            gridHeight: 5,
            dataType: DataType.SUPPLY_ORDERS,
            displayMode: "quantity",
            dataSeries: [
              { dataType: DataType.SUPPLY_ORDERS, displayMode: "quantity", color: BRAND.success, visible: true, label: "Orders" },
            ],
            colors: makeWidgetColors([BRAND.success]),
            visible: true,
          },
          {
            id: "supply-deliveries",
            type: WidgetType.STAT,
            title: "Total Deliveries",
            x: 480,
            y: 0,
            width: 220,
            height: 100,
            minW: 1,
            minH: 1,
            gridX: 24,
            gridY: 0,
            gridWidth: 11,
            gridHeight: 5,
            dataType: DataType.SUPPLY_DELIVERIES,
            displayMode: "quantity",
            dataSeries: [
              { dataType: DataType.SUPPLY_DELIVERIES, displayMode: "quantity", color: BRAND.warning, visible: true, label: "Deliveries" },
            ],
            colors: makeWidgetColors([BRAND.warning]),
            visible: true,
          },
          {
            id: "supply-draft-orders",
            type: WidgetType.STAT,
            title: "Draft Orders",
            x: 720,
            y: 0,
            width: 240,
            height: 100,
            minW: 1,
            minH: 1,
            gridX: 36,
            gridY: 0,
            gridWidth: 12,
            gridHeight: 5,
            dataType: DataType.SUPPLY_ORDERS_DRAFT,
            displayMode: "quantity",
            dataSeries: [
              { dataType: DataType.SUPPLY_ORDERS_DRAFT, displayMode: "quantity", color: BRAND.error, visible: true, label: "Draft" },
            ],
            colors: makeWidgetColors([BRAND.error]),
            visible: true,
          },
          {
            id: "supply-orders-trend",
            type: WidgetType.LINE_CHART,
            title: "Orders Trend",
            x: 0,
            y: 140,
            width: 460,
            height: 240,
            minW: 2,
            minH: 2,
            gridX: 0,
            gridY: 7,
            gridWidth: 23,
            gridHeight: 12,
            dataType: DataType.SUPPLY_ORDERS,
            displayMode: "quantity",
            dataSeries: [
              { dataType: DataType.SUPPLY_ORDERS, displayMode: "quantity", color: BRAND.navy, visible: true, label: "Orders" },
            ],
            colors: makeWidgetColors([BRAND.navy]),
            visible: true,
          },
          {
            id: "supply-deliveries-trend",
            type: WidgetType.LINE_CHART,
            title: "Deliveries Trend",
            x: 500,
            y: 140,
            width: 460,
            height: 240,
            minW: 2,
            minH: 2,
            gridX: 25,
            gridY: 7,
            gridWidth: 23,
            gridHeight: 12,
            dataType: DataType.SUPPLY_DELIVERIES,
            displayMode: "quantity",
            dataSeries: [
              { dataType: DataType.SUPPLY_DELIVERIES, displayMode: "quantity", color: BRAND.success, visible: true, label: "Deliveries" },
            ],
            colors: makeWidgetColors([BRAND.success]),
            visible: true,
          },
        ],
      }
    case 'finance':
      return {
        widgets: [
          // Cards: keep Revenue, Expenses, Profit only
          createDefaultWidget({
            id: "finance-revenue",
            type: WidgetType.CARD,
            title: "Revenue",
            gridX: 34,
            gridY: 0,
            gridWidth: 25,
            gridHeight: 6,
            minW: 1,
            minH: 1,
            dataType: DataType.REVENUE,
            displayMode: "price",
            color: BRAND.navy,
            icon: "mdi:cash-plus",
            cardComparisonTarget: "forecast",
          }),
          createDefaultWidget({
            id: "finance-expenses",
            type: WidgetType.CARD,
            title: "Expenses",
            gridX: 34,
            gridY: 7,
            gridWidth: 25,
            gridHeight: 6,
            minW: 1,
            minH: 1,
            dataType: DataType.EXPENSES,
            displayMode: "price",
            color: BRAND.error,
            icon: "mdi:cash-minus",
            cardComparisonTarget: "budget",
          }),
          createDefaultWidget({
            id: "finance-profit",
            type: WidgetType.CARD,
            title: "Profit",
            gridX: 34,
            gridY: 14,
            gridWidth: 25,
            gridHeight: 6,
            minW: 1,
            minH: 1,
            dataType: DataType.PROFIT,
            displayMode: "price",
            color: BRAND.success,
            icon: "mdi:chart-areaspline",
            cardComparisonTarget: "budget",
          }),

          // Line: Budget (Budget + Costs)
          createDefaultWidget({
            id: "finance-budget-line",
            type: WidgetType.MULTIPLE_SERIES_LINE_CHART,
            title: "Budget",
            gridX: 60,
            gridY: 0,
            gridWidth: 32,
            gridHeight: 20,
            minW: 4,
            minH: 2,
            dataType: DataType.BUDGET_VS_ACTUAL,
            displayMode: "price",
            dataConfigMode: "series",
            series: [
              { dataType: DataType.BUDGET_VS_ACTUAL, displayMode: "price", color: BRAND.navy, visible: true, label: "Budget" },
              { dataType: DataType.COST_OF_SALES, displayMode: "price", color: BRAND.error, visible: true, label: "Costs" },
            ],
          }),

          // Line: Sales (Sales + Profit + Forecast)
          createDefaultWidget({
            id: "finance-sales-line",
            type: WidgetType.MULTIPLE_SERIES_LINE_CHART,
            title: "Sales",
            gridX: 0,
            gridY: 0,
            gridWidth: 33,
            gridHeight: 20,
            minW: 4,
            minH: 2,
            dataType: DataType.REVENUE,
            displayMode: "price",
            dataConfigMode: "series",
            series: [
              { dataType: DataType.REVENUE, displayMode: "price", color: BRAND.success, visible: true, label: "Sales" },
              { dataType: DataType.PROFIT, displayMode: "price", color: BRAND.navy, visible: true, label: "Profit" },
              { dataType: DataType.REVENUE, displayMode: "price", color: BRAND.warning, visible: true, label: "Forecast", dataOption: "forecast" as any },
            ],
          }),

          // Tables: Revenue + Costs
          createDefaultWidget({
            id: "finance-revenue-table",
            type: WidgetType.TABLE,
            title: "Revenue",
            gridX: 0,
            gridY: 21,
            gridWidth: 46,
            gridHeight: 29,
            minW: 4,
            minH: 2,
            dataType: DataType.REVENUE_BY_CUSTOMER,
            displayMode: "price",
            color: BRAND.success,
          }),
          createDefaultWidget({
            id: "finance-costs-table",
            type: WidgetType.TABLE,
            title: "Costs",
            gridX: 47,
            gridY: 21,
            gridWidth: 45,
            gridHeight: 29,
            minW: 4,
            minH: 2,
            dataType: DataType.EXPENSES_BY_CATEGORY,
            displayMode: "price",
            color: BRAND.error,
          }),
        ]
      }
    default:
      return { widgets: [] }
  }
}

// Fix the initial dashboard state to use enum values
const INITIAL_DASHBOARD_STATE: DashboardState = {
  widgets: [
    {
      id: "performance-chart",
      type: WidgetType.LINE_CHART,
      title: "Stock Performance",
      x: 0,
      y: 0,
      width: 600,
      height: 300,
      minW: 4,
      minH: 3,
      gridX: 0,
      gridY: 0,
      gridWidth: 30, // 600px / 20px = 30 grid units
      gridHeight: 15, // 300px / 20px = 15 grid units
      dataType: DataType.STOCK_COUNT,
      displayMode: "quantity",
      dataSeries: [
        {
          dataType: DataType.STOCK_COUNT,
          displayMode: "quantity",
          color: BRAND.success,
          visible: true,
          label: "Stock Count",
        },
      ],
      colors: makeWidgetColors([BRAND.success, BRAND.navy, BRAND.error]),
      visible: true,
    },
    {
      id: "category-chart",
      type: WidgetType.BAR_CHART,
      title: "Category Distribution",
      x: 620,
      y: 0,
      width: 600,
      height: 300,
      minW: 4,
      minH: 3,
      gridX: 31, // (620px / 20px) = 31 grid units
      gridY: 0,
      gridWidth: 30, // 600px / 20px = 30 grid units
      gridHeight: 15, // 300px / 20px = 15 grid units
      dataType: DataType.STOCK_COUNT,
      displayMode: "quantity",
      dataSeries: [
        {
          dataType: DataType.STOCK_COUNT,
          displayMode: "quantity",
          color: BRAND.success,
          visible: true,
          label: "Stock Count",
        },
      ],
      colors: makeWidgetColors([BRAND.success, BRAND.navy, BRAND.error, BRAND.warning, BRAND.navy]),
      visible: true,
    },
    {
      id: "stock-value",
      type: WidgetType.STAT,
      title: "Total Stock Value",
      x: 0,
      y: 320,
      width: 300,
      height: 150,
      minW: 2,
      minH: 1,
      gridX: 0,
      gridY: 16, // (320px / 20px) = 16 grid units
      gridWidth: 15, // 300px / 20px = 15 grid units
      gridHeight: 8, // 150px / 20px = 7.5 grid units (rounded to 8)
      dataType: DataType.STOCK_VALUE,
      displayMode: "price",
      dataSeries: [
        {
          dataType: DataType.STOCK_VALUE,
          displayMode: "price",
          color: BRAND.navy,
          visible: true,
          label: "Stock Value",
        },
      ],
      colors: makeWidgetColors([BRAND.navy]),
      visible: true,
    },
    {
      id: "stock-count",
      type: WidgetType.STAT,
      title: "Total Items",
      x: 320,
      y: 320,
      width: 300,
      height: 150,
      minW: 2,
      minH: 1,
      gridX: 16, // (320px / 20px) = 16 grid units
      gridY: 16, // (320px / 20px) = 16 grid units
      gridWidth: 15, // 300px / 20px = 15 grid units
      gridHeight: 8, // 150px / 20px = 7.5 grid units (rounded to 8)
      dataType: DataType.STOCK_COUNT,
      displayMode: "quantity",
      dataSeries: [
        {
          dataType: DataType.STOCK_COUNT,
          displayMode: "quantity",
          color: BRAND.success,
          visible: true,
          label: "Stock Count",
        },
      ],
      colors: makeWidgetColors([BRAND.success]),
      visible: true,
    },
    {
      id: "profit-chart",
      type: WidgetType.PIE_CHART,
      title: "Profit Distribution",
      x: 640,
      y: 320,
      width: 300,
      height: 300,
      minW: 3,
      minH: 3,
      gridX: 32, // (640px / 20px) = 32 grid units
      gridY: 16, // (320px / 20px) = 16 grid units
      gridWidth: 15, // 300px / 20px = 15 grid units
      gridHeight: 15, // 300px / 20px = 15 grid units
      dataType: DataType.PROFIT,
      displayMode: "price",
      dataSeries: [
        {
          dataType: DataType.PROFIT,
          displayMode: "price",
          color: BRAND.success,
          visible: true,
          label: "Profit",
        },
      ],
      colors: makeWidgetColors([BRAND.success, BRAND.error]),
      visible: true,
    },
  ],
}

// Session-scope cache of resolved dashboard layouts, keyed by
// `${scopeKey}::${section}`. We populate this after the first successful
// load (DB or localStorage) and read from it on every subsequent mount so
// navigation between sections never shows the "default layout flashes for
// a frame before the saved layout swaps in" effect. The cache lives at
// module scope so it persists across React tree remounts (e.g. when the
// user switches sections and the page component unmounts/remounts).
const layoutCache = new Map<string, DashboardState>()

// Synchronous read of any persisted layout. Used by `useState` initializer
// so the first render already paints the saved layout if there is one,
// instead of painting the section default and then re-rendering once the
// async load finishes. Returns `null` if nothing is persisted yet.
const readPersistedLayoutSync = (scopeKey: string, section: string): DashboardState | null => {
  const cached = layoutCache.get(`${scopeKey}::${section}`)
  if (cached) return cached
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(`dashboardState_${scopeKey}_${section}`)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || !Array.isArray(parsed.widgets) || parsed.widgets.length === 0) return null
    return parsed as DashboardState
  } catch {
    return null
  }
}

const useWidgetManager = (section: string = 'stock') => {
  // Persistence scope (user + company + site + subsite) must be available
  // BEFORE the `useState` initializer below so we can synchronously hydrate
  // the saved layout instead of flashing the section default first.
  const { state: companyState } = useCompany()
  const { state: settingsState } = useSettings()
  const scopeKey = [
    settingsState.auth?.uid || "anon",
    companyState.companyID || "no-company",
    companyState.selectedSiteID || "no-site",
    companyState.selectedSubsiteID || "no-subsite",
  ].join("::")

  const [dashboardState, setDashboardState] = useState<DashboardState>(() => {
    const persisted = readPersistedLayoutSync(scopeKey, section)
    return persisted || getDefaultLayoutForSection(section)
  })
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null)
  const [, setContainerHeight] = useState<number>(600)
  // If we already painted a persisted layout on the very first render, treat
  // the load as complete: subsequent edits should be saved immediately and we
  // skip the redundant async DB round-trip below.
  const [isInitialLoadComplete, setIsInitialLoadComplete] = useState<boolean>(() =>
    Boolean(readPersistedLayoutSync(scopeKey, section)),
  )
  const savedStateSnapshotRef = useRef<DashboardState | null>(null) // Store snapshot for instant revert
  const undoHistoryRef = useRef<WidgetSettings[][]>([])
  const undoEnabledRef = useRef(false)
  const isUndoingRef = useRef(false)
  const [, bumpUndoTick] = useState(0)

  const deepCloneWidgets = (widgets: WidgetSettings[]) =>
    JSON.parse(JSON.stringify(widgets || [])) as WidgetSettings[]

  const clearUndoHistory = useCallback(() => {
    undoHistoryRef.current = []
    bumpUndoTick((n) => n + 1)
  }, [])

  const setUndoEnabled = useCallback((enabled: boolean) => {
    undoEnabledRef.current = !!enabled
    if (!enabled) {
      undoHistoryRef.current = []
      bumpUndoTick((n) => n + 1)
    }
  }, [])

  const pushUndoSnapshot = useCallback((prevWidgets: WidgetSettings[]) => {
    if (!undoEnabledRef.current) return
    if (isUndoingRef.current) return
    const snap = deepCloneWidgets(prevWidgets)
    const stack = undoHistoryRef.current
    stack.push(snap)
    if (stack.length > 50) stack.splice(0, stack.length - 50)
    bumpUndoTick((n) => n + 1)
  }, [])

  const setDashboardStateTracked = useCallback(
    (updater: (prev: DashboardState) => DashboardState) => {
      setDashboardState((prev) => {
        pushUndoSnapshot(prev.widgets)
        return updater(prev)
      })
    },
    [pushUndoSnapshot],
  )

  const undo = useCallback(() => {
    const stack = undoHistoryRef.current
    if (!stack.length) return
    const prevWidgets = stack.pop() || []
    bumpUndoTick((n) => n + 1)

    isUndoingRef.current = true
    try {
      setDashboardState((prev) => {
        const next = { ...prev, widgets: prevWidgets }
        updateContainerHeight(prevWidgets)
        return next
      })
      setSelectedWidgetId(null)
    } finally {
      isUndoingRef.current = false
    }
  }, [])

  // `companyState`, `settingsState`, and `scopeKey` are computed at the top
  // of this hook so the `useState` initializer can hydrate from the persisted
  // layout cache synchronously.

  // Call useAnalytics unconditionally at top level (React hooks rule)
  // The hook itself handles the case when provider is not available
  const analytics = useAnalytics()
  
  // Get analytics functions if available, otherwise use null
  const saveDashboardLayout = analytics?.saveDashboardLayout || null
  const loadDashboardLayout = analytics?.loadDashboardLayout || null

  // Stabilize analytics function references to avoid useEffect loops.
  // Some providers re-create function references on every render.
  const loadDashboardLayoutRef = useRef<typeof loadDashboardLayout>(null)
  const saveDashboardLayoutRef = useRef<typeof saveDashboardLayout>(null)

  useEffect(() => {
    loadDashboardLayoutRef.current = loadDashboardLayout
  }, [loadDashboardLayout])

  useEffect(() => {
    saveDashboardLayoutRef.current = saveDashboardLayout
  }, [saveDashboardLayout])
  
  // silent

  // Load dashboard state from database first, then localStorage fallback
  useEffect(() => {
    const cacheKey = `${scopeKey}::${section}`

    // FAST PATH: this (user, company, site, subsite, section) tuple was already
    // loaded earlier in the session. Paint the cached layout instantly and skip
    // the async DB round-trip entirely. The save effect keeps the cache fresh
    // so we never serve stale data back to the user.
    const cached = layoutCache.get(cacheKey)
    if (cached) {
      skipNextSaveRef.current = true
      setDashboardState(cached)
      savedStateSnapshotRef.current = JSON.parse(JSON.stringify(cached))
      updateContainerHeight(cached.widgets)
      setIsInitialLoadComplete(true)
      return
    }

    // No module cache yet, but a localStorage entry might exist. If it does,
    // paint it immediately so the user never sees the section default flash
    // before the async DB load returns the same saved layout.
    const persisted = readPersistedLayoutSync(scopeKey, section)
    if (persisted) {
      skipNextSaveRef.current = true
      setDashboardState(persisted)
      savedStateSnapshotRef.current = JSON.parse(JSON.stringify(persisted))
      updateContainerHeight(persisted.widgets)
      setIsInitialLoadComplete(true)
    } else {
      // Nothing persisted yet — keep the existing default in state and gate
      // saves until the async DB load resolves.
      setIsInitialLoadComplete(false)
    }

    const loadDashboard = async () => {
      const shouldResetToLatestDefaults = (sec: string, widgets: WidgetSettings[]): boolean => {
        if (!Array.isArray(widgets) || widgets.length === 0) return true
        const ids = new Set(widgets.map((w) => String((w as any)?.id || "")).filter(Boolean))

        // HR: force-migrate older saved layouts to the new requested defaults.
        if (sec === "hr") {
          const oldMarkers = ["hr-attendance", "hr-payroll", "hr-departments", "hr-payroll-breakdown", "hr-performance-trend"]
          const newMarkers = ["hr-role-mix", "hr-total-labour"]
          const looksOld = oldMarkers.some((m) => ids.has(m))
          const hasNew = newMarkers.some((m) => ids.has(m))
          if (looksOld && !hasNew) return true
        }

        // Stock/other sections: don't force-reset by default.
        if (sec === "stock") {
          const oldMarkers = ["stock-total-value", "stock-low-stock", "stock-profit-margin", "stock-by-category", "stock-trends"]
          const newMarkers = ["stock-margin", "stock-inventory-by-division", "stock-sales-cost-wastage", "stock-purchases-by-supplier"]
          const looksOld = oldMarkers.some((m) => ids.has(m))
          const hasNew = newMarkers.some((m) => ids.has(m))
          if (looksOld && !hasNew) return true
        }

        // Bookings: force-migrate older saved layouts to the new requested defaults.
        if (sec === "bookings") {
          const oldMarkers = [
            "bookings-occupancy",
            "bookings-cancel",
            "bookings-dayparts",
            "bookings-status",
            "bookings-source",
            "bookings-utilization",
          ]
          const newMarkers = ["bookings-trend", "bookings-types", "bookings-table", "bookings-noshow"]
          const looksOld = oldMarkers.some((m) => ids.has(m))
          const hasNew = newMarkers.some((m) => ids.has(m))
          if (looksOld && !hasNew) return true
        }

        // Finance: force-migrate older saved layouts to the new requested defaults.
        if (sec === "finance") {
          const oldMarkers = ["finance-budget", "finance-sales", "finance-costs", "finance-revenue-trend", "finance-expenses-table"]
          const newMarkers = ["finance-budget-line", "finance-sales-line", "finance-revenue-table", "finance-costs-table"]
          const looksOld = oldMarkers.some((m) => ids.has(m))
          const hasNew = newMarkers.some((m) => ids.has(m))
          if (looksOld && !hasNew) return true
        }

        // POS: previous default put top-row cards at gridHeight 5, which caps
        // the CARD value font around ~20px. Reset only when the saved layout
        // still matches that old default (cards untouched at height 5 with the
        // original positions) so we don't clobber user customizations.
        if (sec === "pos") {
          const cardIds = ["pos-profit", "pos-transactions", "pos-bills", "pos-items"]
          const oldDefaultCardHeight = 5
          const looksLikeOldPosDefault = cardIds.every((id) => {
            const w = widgets.find((entry: any) => String(entry?.id || "") === id)
            return Boolean(w) && Number((w as any)?.gridHeight) === oldDefaultCardHeight && Number((w as any)?.gridY) === 0
          })
          if (looksLikeOldPosDefault) return true
        }

        return false
      }

      // Try to load from database first (if analytics is available)
      const loadFn = loadDashboardLayoutRef.current
      if (loadFn) {
        try {
          // silent
          const dbLayout = await loadFn(section)
          
          // loadDashboardLayout returns the layout array directly
          // Handle both array return and object with layout property (for backward compatibility)
          let layoutArray: WidgetSettings[] = []
          if (Array.isArray(dbLayout)) {
            layoutArray = dbLayout
          } else if (dbLayout && typeof dbLayout === 'object' && 'layout' in dbLayout && Array.isArray((dbLayout as any).layout)) {
            layoutArray = (dbLayout as any).layout
          } else if (dbLayout && typeof dbLayout === 'object') {
            // Try to extract layout from any structure
            // silent
            layoutArray = []
          }
          
          // IMPORTANT: `AnalyticsContext.loadDashboardLayout()` previously saved "dashboard card" layouts
          // (objects with `position: {x,y,w,h}`) which are NOT compatible with WidgetSettings-based dashboards.
          // If we detect that shape, ignore it and migrate back to the widget-manager default layout.
          const looksLikeWidgetSettingsLayout =
            Array.isArray(layoutArray) &&
            layoutArray.some(
              (w: any) =>
                w &&
                typeof w === "object" &&
                ("width" in w || "height" in w || "gridWidth" in w || "gridHeight" in w || "minW" in w || "minH" in w),
            )

          if (layoutArray && layoutArray.length > 0 && !looksLikeWidgetSettingsLayout) {
            const migrated = migrateLegacyDashboardLayout(section, layoutArray as any[])
            const nextState = migrated || getDefaultLayoutForSection(section)
            setDashboardState(nextState)
            savedStateSnapshotRef.current = JSON.parse(JSON.stringify(nextState))
            updateContainerHeight(nextState.widgets)
            setIsInitialLoadComplete(true)
            setSelectedWidgetId(null)

            // Best-effort: overwrite incompatible DB layout with migrated/default so it doesn't keep coming back.
            const saveFn = saveDashboardLayoutRef.current
            if (saveFn) {
              try {
                await saveFn(section, nextState.widgets)
              } catch {
                // ignore
              }
            }
            return
          }

          if (layoutArray && layoutArray.length > 0) {
            // silent
            
            // Ensure all widgets have grid positions and dataSeries
            // NOTE: Don't return early after fixing grid coords; some older saved widgets are missing BOTH grid coords and dataSeries.
            const updatedWidgets = layoutArray.map((widget: WidgetSettings) => {
              let normalized: any = normalizeWidgetLayout(widget)

              const normalizeLegacyDataType = (dt: any): any => {
                const v = String(dt || "")
                if (v === "itemsSummary") return DataType.TOTAL_ITEMS
                if (v === "timeOff" || v === "timeOffRequests" || v === "holidays" || v === "holidayRequests")
                  return DataType.TIME_OFF_REQUESTS
                if (v === "cancellations" || v === "cancelledBookings" || v === "bookingCancellations")
                  return DataType.CANCELLATION_ANALYSIS
                if (v === "noShows" || v === "noShowBookings" || v === "noshows" || v === "bookingNoShows")
                  return DataType.NO_SHOW_ANALYSIS
                if (v === "sales") return DataType.REVENUE
                if (v === "expense" || v === "expenses") return DataType.EXPENSES
                if (v === "budget" || v === "budgetVariance" || v === "budgetvariance") return DataType.BUDGET_VARIANCE
                if (v === "invoice" || v === "invoices") return DataType.TOTAL_ITEMS
                return dt
              }

              // Migrate legacy/invalid data types early to avoid MUI Select warnings and builder issues.
              normalized.dataType = normalizeLegacyDataType(normalized.dataType)

              if (!Array.isArray(normalized.dataSeries)) {
                const dataType = (normalizeLegacyDataType(normalized.dataType) || DataType.TOTAL_ITEMS) as DataType
                const displayMode = normalized.displayMode || "quantity"
                const color = getAutoDataColor(dataType)

                normalized.dataSeries = [
                  {
                    dataType,
                    displayMode,
                    color,
                    visible: true,
                    dataOption: "",
                    label:
                      dataType
                        .toString()
                        .charAt(0)
                        .toUpperCase() +
                      dataType
                        .toString()
                        .slice(1)
                        .replace(/([A-Z])/g, " $1"),
                  },
                ]
              }

              // Ensure series are also migrated/safe for storage (RTDB rejects `undefined` values).
              if (Array.isArray(normalized.dataSeries)) {
                normalized.dataSeries = normalized.dataSeries.map((s: any) => ({
                  ...s,
                  dataType: normalizeLegacyDataType(s?.dataType),
                  dataOption: typeof s?.dataOption === "string" ? s.dataOption : "",
                }))
              }

              // Card widgets must have a `dataType` for non-chart data builders.
              if (
                (normalized.type === WidgetType.CARD ||
                  normalized.type === WidgetType.STAT ||
                  normalized.type === WidgetType.DASHBOARD_CARD) &&
                !normalized.dataType &&
                Array.isArray(normalized.dataSeries) &&
                normalized.dataSeries[0]?.dataType
              ) {
                normalized.dataType = normalized.dataSeries[0].dataType
              }

              return normalized as WidgetSettings
            })

            const normalizedWidgets = updatedWidgets as WidgetSettings[]
            if (shouldResetToLatestDefaults(section, normalizedWidgets)) {
              const nextState = getDefaultLayoutForSection(section)
              setDashboardState(nextState)
              savedStateSnapshotRef.current = JSON.parse(JSON.stringify(nextState))
              updateContainerHeight(nextState.widgets)
              setIsInitialLoadComplete(true)
              setSelectedWidgetId(null)

              // Best-effort: overwrite old DB layout so it doesn't keep coming back.
              const saveFn = saveDashboardLayoutRef.current
              if (saveFn) {
                try {
                  await saveFn(section, nextState.widgets)
                } catch {
                  // ignore
                }
              }
              return
            }

            const loadedState = { widgets: normalizedWidgets }
            setDashboardState(loadedState)
            savedStateSnapshotRef.current = JSON.parse(JSON.stringify(loadedState)) // Deep clone for snapshot
            updateContainerHeight(normalizedWidgets)
            setIsInitialLoadComplete(true)
            return
          }
        } catch (error) {
          // silent
        }
      }

      // Fallback to localStorage
      const storageKey = `dashboardState_${scopeKey}_${section}`
      const savedState = localStorage.getItem(storageKey)
      // silent
      
      if (savedState) {
        try {
          const parsedState = JSON.parse(savedState)
          const widgetCount = parsedState.widgets?.length || 0
          // silent
          
          // If saved state has no widgets, use default layout instead
          if (widgetCount === 0) {
            // silent
            const defaultState = getDefaultLayoutForSection(section)
            setDashboardState(defaultState)
            savedStateSnapshotRef.current = JSON.parse(JSON.stringify(defaultState))
            updateContainerHeight(defaultState.widgets)
            setIsInitialLoadComplete(true)
            return
          }

          const updatedWidgets = parsedState.widgets.map((widget: WidgetSettings) => {
            let normalized: any = normalizeWidgetLayout(widget)

            const normalizeLegacyDataType = (dt: any): any => {
              const v = String(dt || "")
              if (v === "itemsSummary") return DataType.TOTAL_ITEMS
              if (v === "timeOff" || v === "timeOffRequests" || v === "holidays" || v === "holidayRequests")
                return DataType.TIME_OFF_REQUESTS
              if (v === "cancellations" || v === "cancelledBookings" || v === "bookingCancellations")
                return DataType.CANCELLATION_ANALYSIS
              if (v === "noShows" || v === "noShowBookings" || v === "noshows" || v === "bookingNoShows")
                return DataType.NO_SHOW_ANALYSIS
              if (v === "sales") return DataType.REVENUE
              if (v === "expense" || v === "expenses") return DataType.EXPENSES
              if (v === "budget" || v === "budgetVariance" || v === "budgetvariance") return DataType.BUDGET_VARIANCE
              if (v === "invoice" || v === "invoices") return DataType.TOTAL_ITEMS
              return dt
            }

            normalized.dataType = normalizeLegacyDataType(normalized.dataType)

            if (!Array.isArray(normalized.dataSeries)) {
              const dataType = normalizeLegacyDataType(normalized.dataType) || "stockCount"
              const displayMode = normalized.displayMode || "quantity"
              const color = getAutoDataColor(dataType)

              normalized.dataSeries = [
                {
                  dataType,
                  displayMode,
                  color,
                  visible: true,
                  dataOption: "",
                  label:
                    dataType.charAt(0).toUpperCase() +
                    dataType.slice(1).replace(/([A-Z])/g, " $1"),
                },
              ]
            }

            if (Array.isArray(normalized.dataSeries)) {
              normalized.dataSeries = normalized.dataSeries.map((s: any) => ({
                ...s,
                dataType: normalizeLegacyDataType(s?.dataType),
                dataOption: typeof s?.dataOption === "string" ? s.dataOption : "",
              }))
            }

            // Card widgets must have a `dataType` for non-chart data builders.
            if (
              (normalized.type === WidgetType.CARD ||
                normalized.type === WidgetType.STAT ||
                normalized.type === WidgetType.DASHBOARD_CARD) &&
              !normalized.dataType &&
              Array.isArray(normalized.dataSeries) &&
              normalized.dataSeries[0]?.dataType
            ) {
              normalized.dataType = normalized.dataSeries[0].dataType
            }

            return normalized
          })

          if (shouldResetToLatestDefaults(section, updatedWidgets as WidgetSettings[])) {
            const defaultState = getDefaultLayoutForSection(section)
            setDashboardState(defaultState)
            savedStateSnapshotRef.current = JSON.parse(JSON.stringify(defaultState))
            updateContainerHeight(defaultState.widgets)
            setIsInitialLoadComplete(true)
            setSelectedWidgetId(null)
            return
          }

          const loadedState = { ...parsedState, widgets: updatedWidgets }
          setDashboardState(loadedState)
          savedStateSnapshotRef.current = JSON.parse(JSON.stringify(loadedState)) // Deep clone for snapshot
          // silent
          updateContainerHeight(updatedWidgets)
          setIsInitialLoadComplete(true)
        } catch (error) {
          // silent
          const defaultState = getDefaultLayoutForSection(section)
          setDashboardState(defaultState)
          savedStateSnapshotRef.current = JSON.parse(JSON.stringify(defaultState)) // Deep clone for snapshot
          updateContainerHeight(defaultState.widgets)
          setIsInitialLoadComplete(true)
        }
      } else {
        const defaultState = getDefaultLayoutForSection(section)
        setDashboardState(defaultState)
        savedStateSnapshotRef.current = JSON.parse(JSON.stringify(defaultState)) // Deep clone for snapshot
        // silent
        updateContainerHeight(defaultState.widgets)
        setIsInitialLoadComplete(true)
      }
    }

    loadDashboard()
  }, [section, scopeKey])

  // Track the serialized form of the last layout we persisted (to either DB
  // or localStorage). Used to skip no-op saves — without this the effect
  // below fires once just to re-write the exact layout we just loaded back
  // to the DB, doubling the perceived "load" time of every dashboard.
  const lastPersistedSnapshotRef = useRef<string>("")
  // Set by the load effect immediately before it calls `setDashboardState`
  // with a freshly-loaded layout. The save effect uses it to skip the very
  // first write that fires when `isInitialLoadComplete` flips to true.
  const skipNextSaveRef = useRef<boolean>(false)

  // Save dashboard state to database and localStorage whenever it changes.
  // Debounced + dedup'd to avoid hammering storage during drag/resize bursts
  // and to skip the redundant write that fires immediately after every load.
  useEffect(() => {
    if (!isInitialLoadComplete) {
      return
    }

    const widgetsToSave = dashboardState.widgets.map((widget) => {
      const widgetCopy = { ...normalizeWidgetLayout(widget) }
      if (widgetCopy.gridX === undefined) widgetCopy.gridX = convertPixelsToGridUnits(widgetCopy.x, 0)
      if (widgetCopy.gridY === undefined) widgetCopy.gridY = convertPixelsToGridUnits(widgetCopy.y, 0)
      if (widgetCopy.gridWidth === undefined) widgetCopy.gridWidth = convertPixelsToGridUnits(widgetCopy.width, 10)
      if (widgetCopy.gridHeight === undefined) widgetCopy.gridHeight = convertPixelsToGridUnits(widgetCopy.height, 6)
      return widgetCopy
    })
    const stateToSave: DashboardState = { ...dashboardState, widgets: widgetsToSave }
    const snapshot = JSON.stringify(stateToSave)

    // Update the in-memory cache regardless of whether anything actually
    // needs persisting — this is how subsequent mounts get the layout
    // painted synchronously on the first frame.
    layoutCache.set(`${scopeKey}::${section}`, stateToSave)

    // First fire after a load: we already have this layout on disk/in the
    // DB, so there is nothing to write. Just seed the dedup tracker so
    // subsequent edits do trigger persistence.
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false
      lastPersistedSnapshotRef.current = snapshot
      return
    }

    if (snapshot === lastPersistedSnapshotRef.current) {
      // Layout is identical to what's already on disk / in the DB. Don't
      // burn another roundtrip just because React fired the effect after
      // `isInitialLoadComplete` flipped or the user navigated back to us.
      return
    }

    // localStorage write is cheap, synchronous and survives navigation —
    // do it immediately so an edit made right before clicking a sidebar
    // entry is never lost. We still write it even though we're about to
    // debounce the DB call.
    try {
      localStorage.setItem(`dashboardState_${scopeKey}_${section}`, snapshot)
    } catch {
      // Storage quota / private mode — ignore.
    }
    lastPersistedSnapshotRef.current = snapshot

    // Debounce the DB write only. A drag/resize burst can emit hundreds of
    // state updates in a second; without this, every micro-move would
    // queue another `analytics.saveDashboardLayout` round-trip.
    const handle = window.setTimeout(() => {
      const saveFn = saveDashboardLayoutRef.current
      if (saveFn) {
        void saveFn(section, widgetsToSave).catch(() => {
          // Continue with localStorage only if database save fails.
        })
      }
    }, 500)

    return () => window.clearTimeout(handle)
  }, [dashboardState, section, scopeKey, isInitialLoadComplete])

  // Calculate the required container height based on widget positions
  const updateContainerHeight = (widgets: WidgetSettings[]) => {
    if (!widgets.length) {
      setContainerHeight(600)
      return
    }

      const maxY = Math.max(
        ...widgets.map((widget) => {
          const gridY = widget.gridY || 0
          const gridHeight = widget.gridHeight || 2
          return gridY + gridHeight
        }),
      )

    setContainerHeight(convertGridUnitsToPixels(maxY))
  }

  const updateWidgetSettings = useCallback((updatedSettings: WidgetSettings) => {
    setDashboardStateTracked((prevState: DashboardState) => {
      const nextSettings: any = normalizeWidgetLayout(updatedSettings)

      // Ensure Card widgets keep `dataType` in sync with their primary series.
      if (
        (nextSettings.type === WidgetType.CARD ||
          nextSettings.type === WidgetType.STAT ||
          nextSettings.type === WidgetType.DASHBOARD_CARD) &&
        !nextSettings.dataType &&
        Array.isArray(nextSettings.dataSeries) &&
        nextSettings.dataSeries[0]?.dataType
      ) {
        nextSettings.dataType = nextSettings.dataSeries[0].dataType
      }

      const updatedWidgets = prevState.widgets.map((widget) =>
        widget.id === nextSettings.id ? (nextSettings as WidgetSettings) : widget,
      )

      // Update container height if needed
      updateContainerHeight(updatedWidgets)

      return {
        ...prevState,
        widgets: updatedWidgets,
      }
    })
  }, [])

  const removeWidget = useCallback(
    (id: string) => {
      setDashboardStateTracked((prevState: DashboardState) => {
        const updatedWidgets = prevState.widgets.filter((widget) => widget.id !== id)

        // Update container height if needed
        updateContainerHeight(updatedWidgets)

        return {
          ...prevState,
          widgets: updatedWidgets,
        }
      })

      if (selectedWidgetId === id) {
        setSelectedWidgetId(null)
      }
    },
    [selectedWidgetId],
  )

  // Fix the addWidget function to handle DataType enum
  const addWidget = useCallback(
    (
      type: "stat" | "barChart" | "lineChart" | "pieChart" | "chart" | "table" | "dashboardCard" | "calculator",
      dataType: DataType,
    ) => {
      // Find a suitable position for the new widget
      const existingWidgets = dashboardState.widgets

      // Find the lowest y position in grid units
      let maxGridY = 0
      if (existingWidgets.length > 0) {
        maxGridY = Math.max(...existingWidgets.map((w) => (w.gridY || 0) + (w.gridHeight || 2)))
      }

      // Default sizes based on widget type
      let gridWidth = 15 // 300px
      let gridHeight = 8 // 160px
      let minW = 1
      let minH = 1

      if (type === "barChart" || type === "lineChart") {
        gridWidth = 30 // 600px
        gridHeight = 15 // 300px
        minW = 2
        minH = 2
      } else if (type === "pieChart") {
        gridWidth = 15 // 300px
        gridHeight = 15 // 300px
        minW = 2
        minH = 2
      } else if (type === "table") {
        gridWidth = 30 // 600px
        gridHeight = 20 // 400px
        minW = 3
        minH = 3
      } else if (type === "dashboardCard") {
        gridWidth = 15 // 300px
        gridHeight = 8 // 160px
        minW = 2
        minH = 1
      } else if (type === "calculator") {
        gridWidth = 18 // 360px (portrait calculator ratio)
        gridHeight = 24 // 480px
        minW = 2
        minH = 2
      }

      // Convert to pixels
      const x = 0
      const y = convertGridUnitsToPixels(maxGridY + 1) // Add 1 grid unit of spacing
      const width = convertGridUnitsToPixels(gridWidth)
      const height = convertGridUnitsToPixels(gridHeight)

      const inferDisplayMode = (dt: DataType): DataSeries["displayMode"] => {
        switch (dt) {
          case DataType.PROFIT_MARGIN:
          case DataType.ATTENDANCE:
          case DataType.OCCUPANCY_RATE:
          case DataType.TRAINING_PROGRESS:
          case DataType.ATTENDANCE_TRENDS:
            return "percentage"
          case DataType.PERFORMANCE:
          case DataType.PERFORMANCE_METRICS:
            return "score"
          case DataType.STOCK_VALUE:
          case DataType.INVENTORY_VALUE:
          case DataType.PROFIT:
          case DataType.COST_OF_SALES:
          case DataType.PAYROLL:
          case DataType.REVENUE:
          case DataType.EXPENSES:
          case DataType.CASH_FLOW_ANALYSIS:
          case DataType.EXPENSE_BREAKDOWN:
          case DataType.OUTSTANDING_INVOICES:
          case DataType.BUDGET_VARIANCE:
            return "price"
          default:
            return "quantity"
        }
      }

      const getDefaultDataOption = (dt: DataType): string | undefined => {
        switch (dt) {
          case DataType.SALES:
          case DataType.PURCHASES:
          case DataType.REVENUE:
            return "gross"
          case DataType.PROFIT:
          case DataType.PROFIT_MARGIN:
            return "value"
          default:
            return undefined
        }
      }

      // Determine display mode based on data type + option.
      const dataOption = getDefaultDataOption(dataType)
      const displayMode: DataSeries["displayMode"] =
        dataOption === "percentage" ? "percentage" : dataOption === "value" || dataOption === "gross" || dataOption === "net" ? "price" : inferDisplayMode(dataType)

      // Create the data series
      const dataSeries: DataSeries[] = [
        {
          dataType,
          dataOption,
          displayMode,
          color: getAutoDataColor(dataType),
          visible: true,
          label: dataType.charAt(0).toUpperCase() + dataType.slice(1).replace(/([A-Z])/g, " $1"),
        },
      ]

      // Map string type to WidgetType enum
      let widgetType: WidgetType
      const typeStr = type as string
      switch (typeStr) {
        case "stat":
          widgetType = WidgetType.CARD
          break
        case "barChart":
          widgetType = WidgetType.BAR_CHART
          break
        case "lineChart":
          widgetType = WidgetType.LINE_CHART
          break
        case "pieChart":
          widgetType = WidgetType.PIE_CHART
          break
        case "chart":
          widgetType = WidgetType.CHART
          break
        case "table":
          widgetType = WidgetType.TABLE
          break
        case "dashboardCard":
          widgetType = WidgetType.CARD
          break
        case "calculator":
          widgetType = WidgetType.CALCULATOR
          break
        default:
          widgetType = WidgetType.CARD
      }

      const newWidget: WidgetSettings = {
        id: uuidv4(),
        type: widgetType,
        title:
          widgetType === WidgetType.CARD
            ? toTitleFromDataType(dataType)
            : `New ${type.charAt(0).toUpperCase() + type.slice(1)}`,
        x,
        y,
        width,
        height,
        minW,
        minH,
        gridX: 0,
        gridY: maxGridY + 1,
        gridWidth,
        gridHeight,
        dataType,
        displayMode,
        dataConfigMode: "series",
        cardComparisonTarget: "none",
        dataSeries,
        colors: {
          ...makeWidgetColors([getAutoDataColor(dataType)]),
        },
        visible: true,
      }

      setDashboardStateTracked((prevState: DashboardState) => {
        const updatedWidgets = [...prevState.widgets, newWidget]

        // Update container height
        updateContainerHeight(updatedWidgets)

        return {
          ...prevState,
          widgets: updatedWidgets,
        }
      })

      return newWidget
    },
    [dashboardState.widgets],
  )

  // Fix the addDashboardCard function to handle DataType enum
  const addDashboardCard = useCallback(
    (cardData: any) => {
      // Convert dashboard card to widget
      const { title, dataType } = cardData

      // Find a suitable position
      const existingWidgets = dashboardState.widgets

      // Find the lowest y position in grid units
      let maxGridY = 0
      if (existingWidgets.length > 0) {
        maxGridY = Math.max(...existingWidgets.map((w) => (w.gridY || 0) + (w.gridHeight || 2)))
      }

      // Default sizes for dashboard card
      const gridWidth = 15 // 300px
      const gridHeight = 8 // 160px

      // Convert to pixels
      const x = 0
      const y = convertGridUnitsToPixels(maxGridY + 1) // Add 1 grid unit of spacing
      const width = convertGridUnitsToPixels(gridWidth)
      const height = convertGridUnitsToPixels(gridHeight)

      // Determine display mode based on data type
      const displayMode: "price" | "quantity" = [
        DataType.INVENTORY_VALUE,
        DataType.PROFIT_MARGIN,
        DataType.STOCK_VALUE,
        DataType.PREVIOUS_STOCK_VALUE,
        DataType.PREDICTED_STOCK_VALUE,
        DataType.PROFIT,
        DataType.WASTAGE,
      ].includes(dataType)
        ? "price"
        : "quantity"

      // Create the data series
      const dataSeries: DataSeries[] = [
        {
          dataType,
          displayMode,
          color: getAutoDataColor(dataType),
          visible: true,
          label: title,
        },
      ]

      const newWidget: WidgetSettings = {
        id: uuidv4(),
        type: WidgetType.CARD,
        title,
        x,
        y,
        width,
        height,
        minW: 3,
        minH: 2,
        gridX: 0,
        gridY: maxGridY + 1,
        gridWidth,
        gridHeight,
        dataType,
        displayMode,
        dataConfigMode: "series",
        dataSeries,
        colors: {
          ...makeWidgetColors([getAutoDataColor(dataType)]),
        },
        visible: true,
        icon: getIconFromDataType(dataType),
      }

      setDashboardStateTracked((prevState: DashboardState) => {
        const updatedWidgets = [...prevState.widgets, newWidget]

        // Update container height
        updateContainerHeight(updatedWidgets)

        return {
          ...prevState,
          widgets: updatedWidgets,
        }
      })

      return newWidget
    },
    [dashboardState.widgets],
  )

  const getWidgetSettings = useCallback(
    (id: string): WidgetSettings | null => {
      return dashboardState.widgets.find((widget) => widget.id === id) || null
    },
    [dashboardState.widgets],
  )

  // Reset to the section default layout (and let the normal save effect persist it).
  const resetDashboard = useCallback(() => {
    const defaultState = getDefaultLayoutForSection(section)
    setDashboardState(defaultState)
    savedStateSnapshotRef.current = JSON.parse(JSON.stringify(defaultState))
    setSelectedWidgetId(null)
    updateContainerHeight(defaultState.widgets)
    setIsInitialLoadComplete(true)
  }, [section])

  // Revert to last saved layout (instant revert from snapshot)
  const revertDashboard = useCallback(async () => {
    // silent
    setIsInitialLoadComplete(false) // Prevent saving during reload
    
    // Instant revert from snapshot if available
    if (savedStateSnapshotRef.current) {
      const snapshot = JSON.parse(JSON.stringify(savedStateSnapshotRef.current)) // Deep clone
      setDashboardState(snapshot)
      updateContainerHeight(snapshot.widgets)
      setIsInitialLoadComplete(true)
      setSelectedWidgetId(null)
      // silent
      return
    }
    
    // Fallback: Try to load from database
    const loadFn = loadDashboardLayoutRef.current
    const saveFn = saveDashboardLayoutRef.current
    if (loadFn) {
      try {
        const dbLayout = await loadFn(section)
        const layoutArray = Array.isArray(dbLayout)
          ? dbLayout
          : dbLayout && typeof dbLayout === "object" && "layout" in dbLayout && Array.isArray((dbLayout as any).layout)
            ? (dbLayout as any).layout
            : (dbLayout || [])

        const looksLikeWidgetSettingsLayout =
          Array.isArray(layoutArray) &&
          layoutArray.some(
            (w: any) =>
              w &&
              typeof w === "object" &&
              ("width" in w || "height" in w || "gridWidth" in w || "gridHeight" in w || "minW" in w || "minH" in w),
          )
        
        if (layoutArray && layoutArray.length > 0 && !looksLikeWidgetSettingsLayout) {
          const migrated = migrateLegacyDashboardLayout(section, layoutArray as any[])
          const nextState = migrated || getDefaultLayoutForSection(section)
          setDashboardState(nextState)
          savedStateSnapshotRef.current = JSON.parse(JSON.stringify(nextState))
          updateContainerHeight(nextState.widgets)
          setIsInitialLoadComplete(true)
          setSelectedWidgetId(null)

          // Best-effort: overwrite incompatible DB layout (migrated/default)
          if (saveFn) {
            try {
              await saveFn(section, nextState.widgets)
            } catch {
              // ignore
            }
          }
          return
        }

        if (layoutArray && layoutArray.length > 0) {
          const updatedWidgets = layoutArray.map((widget: WidgetSettings) => {
            const normalized: any = normalizeWidgetLayout(widget)
            if (!Array.isArray(normalized.dataSeries)) {
              const dataType = (normalized.dataType || DataType.TOTAL_ITEMS) as DataType
              const displayMode = normalized.displayMode || "quantity"
              const color = getAutoDataColor(dataType)
              normalized.dataSeries = [
                {
                  dataType,
                  displayMode,
                  color,
                  visible: true,
                  label:
                    dataType
                      .toString()
                      .charAt(0)
                      .toUpperCase() +
                    dataType
                      .toString()
                      .slice(1)
                      .replace(/([A-Z])/g, " $1"),
                },
              ]
            }
            return normalized as WidgetSettings
          })
          
          setDashboardState({ widgets: updatedWidgets as WidgetSettings[] })
          updateContainerHeight(updatedWidgets)
          setIsInitialLoadComplete(true)
          setSelectedWidgetId(null)
          // silent
          return
        }
      } catch (error) {
        // silent
      }
    }
    
    // Fallback to localStorage (scoped by user/company/site/subsite)
    const storageKey = `dashboardState_${scopeKey}_${section}`
    const savedState = localStorage.getItem(storageKey)
    
    if (savedState) {
      try {
        const parsedState = JSON.parse(savedState)
        const updatedWidgets =
          parsedState.widgets?.map((widget: WidgetSettings) => {
            const normalized: any = normalizeWidgetLayout(widget)
            if (!Array.isArray(normalized.dataSeries)) {
              const dataType = (normalized.dataType || DataType.TOTAL_ITEMS) as DataType
              const displayMode = normalized.displayMode || "quantity"
              const color = getAutoDataColor(dataType)
              normalized.dataSeries = [
                {
                  dataType,
                  displayMode,
                  color,
                  visible: true,
                  label:
                    dataType
                      .toString()
                      .charAt(0)
                      .toUpperCase() +
                    dataType
                      .toString()
                      .slice(1)
                      .replace(/([A-Z])/g, " $1"),
                },
              ]
            }
            return normalized as WidgetSettings
          }) || []
        
        setDashboardState({ ...parsedState, widgets: updatedWidgets as WidgetSettings[] })
        updateContainerHeight(updatedWidgets)
        setIsInitialLoadComplete(true)
        setSelectedWidgetId(null)
        // silent
      } catch (error) {
        // silent
        // Fall back to default
        setDashboardState(getDefaultLayoutForSection(section))
        updateContainerHeight(getDefaultLayoutForSection(section).widgets)
        setIsInitialLoadComplete(true)
      }
    } else {
      // No saved state, revert to default
      setDashboardState(getDefaultLayoutForSection(section))
      updateContainerHeight(getDefaultLayoutForSection(section).widgets)
      setIsInitialLoadComplete(true)
      // silent
    }
  }, [section])

  // Fix the addDataSeriesToWidget function to handle DataType enum
  const addDataSeriesToWidget = useCallback((widgetId: string, dataType: DataType) => {
    setDashboardStateTracked((prevState: DashboardState) => {
      const updatedWidgets = prevState.widgets.map((widget) => {
        if (widget.id === widgetId) {
          if (widget.dataSeries.length >= 4) {
            return widget // Limit to 4 series
          }

          if (widget.dataSeries.some((series) => series.dataType === dataType)) {
            return widget // Avoid duplicate series
          }

          // Determine display mode based on data type
          const displayMode: "price" | "quantity" = [
            DataType.STOCK_VALUE,
            DataType.PROFIT,
            DataType.COST_OF_SALES,
            DataType.INVENTORY_VALUE,
            DataType.PROFIT_MARGIN,
          ].includes(dataType)
            ? "price"
            : "quantity"

          return {
            ...widget,
            dataSeries: [
              ...widget.dataSeries,
              {
                dataType,
                displayMode,
                color: getAutoDataColor(dataType),
                visible: true,
                label: dataType.charAt(0).toUpperCase() + dataType.slice(1).replace(/([A-Z])/g, " $1"),
              },
            ],
          }
        }

        return widget
      })

      return {
        ...prevState,
        widgets: updatedWidgets,
      }
    })
  }, [])

  const removeDataSeriesFromWidget = useCallback((widgetId: string, dataTypeIndex: number) => {
    setDashboardStateTracked((prevState: DashboardState) => {
      const updatedWidgets = prevState.widgets.map((widget) => {
        if (widget.id === widgetId) {
          // Don't remove if it's the last data series
          if (widget.dataSeries.length <= 1) {
            return widget
          }

          // Remove the data series at the specified index
          const newDataSeries = [...widget.dataSeries]
          newDataSeries.splice(dataTypeIndex, 1)

          return {
            ...widget,
            dataSeries: newDataSeries,
            // Update the primary dataType to the first series
            dataType: newDataSeries[0].dataType,
            displayMode: newDataSeries[0].displayMode,
          }
        }
        return widget
      })

      return {
        ...prevState,
        widgets: updatedWidgets,
      }
    })
  }, [])

  // Snap position to grid
  const snapToGrid = useCallback((position: { x: number; y: number }) => {
    return {
      x: Math.round(position.x / GRID_SIZE) * GRID_SIZE,
      y: Math.round(position.y / GRID_SIZE) * GRID_SIZE,
    }
  }, [])

  // Snap size to grid
  const snapSizeToGrid = useCallback((size: { width: number; height: number }) => {
    return {
      width: Math.max(1, Math.round(size.width / GRID_SIZE)) * GRID_SIZE,
      height: Math.max(1, Math.round(size.height / GRID_SIZE)) * GRID_SIZE,
    }
  }, [])

  // Convert position to grid coordinates
  const positionToGrid = useCallback((position: { x: number; y: number }) => {
    return {
      col: Math.round(position.x / GRID_SIZE),
      row: Math.round(position.y / GRID_SIZE),
    }
  }, [])

  // Convert grid coordinates to position
  const gridToPosition = useCallback((grid: { row: number; col: number }) => {
    return {
      x: grid.col * GRID_SIZE,
      y: grid.row * GRID_SIZE,
    }
  }, [])

  // Check if a widget position would overlap with existing widgets
  const checkWidgetOverlap = useCallback(
    (id: string, position: { x: number; y: number }, size: { width: number; height: number }) => {
      const gridPos = positionToGrid(position)
      const gridSize = {
        cols: Math.round(size.width / GRID_SIZE),
        rows: Math.round(size.height / GRID_SIZE),
      }

      // Check for overlap with other widgets
      for (const widget of dashboardState.widgets) {
        if (widget.id === id) continue // Skip the current widget

        const widgetGridX = widget.gridX || 0
        const widgetGridY = widget.gridY || 0
        const widgetGridWidth = widget.gridWidth || Math.round(widget.width / GRID_SIZE)
        const widgetGridHeight = widget.gridHeight || Math.round(widget.height / GRID_SIZE)

        // Check if rectangles overlap
        if (
          gridPos.col < widgetGridX + widgetGridWidth &&
          gridPos.col + gridSize.cols > widgetGridX &&
          gridPos.row < widgetGridY + widgetGridHeight &&
          gridPos.row + gridSize.rows > widgetGridY
        ) {
          return true // Overlap detected
        }
      }

      return false // No overlap
    },
    [dashboardState.widgets, positionToGrid],
  )

  // Find a valid position for a widget that doesn't overlap
  const findValidPosition = useCallback(
    (id: string, position: { x: number; y: number }, size: { width: number; height: number }) => {
      const currentPos = { ...position }

      // Try to find a position without overlap
      let attempts = 0
      const maxAttempts = 100 // Prevent infinite loops

      while (checkWidgetOverlap(id, currentPos, size) && attempts < maxAttempts) {
        attempts++

        // Try moving right by one grid cell
        currentPos.x += GRID_SIZE

        // If we hit the right edge, move down and reset x
        if (currentPos.x > GRID_SIZE * 50) {
          // Assuming max width is 50 grid cells
          currentPos.x = 0
          currentPos.y += GRID_SIZE
        }
      }

      return currentPos
    },
    [checkWidgetOverlap],
  )

  const updateWidgetPosition = useCallback(
    (id: string, position: { x: number; y: number }) => {
      const widget = getWidgetSettings(id)
      if (!widget) return

      const snappedPosition = snapToGrid(position)

      // Find a position that doesn't overlap with other widgets
      const size = { width: widget.width, height: widget.height }
      const validPosition = findValidPosition(id, snappedPosition, size)

      const gridPosition = positionToGrid(validPosition)

      setDashboardStateTracked((prevState: DashboardState) => {
        const updatedWidgets = prevState.widgets.map((widget) =>
          widget.id === id
            ? {
                ...widget,
                x: validPosition.x,
                y: validPosition.y,
                gridX: gridPosition.col,
                gridY: gridPosition.row,
              }
            : widget,
        )

        // Update container height if needed
        updateContainerHeight(updatedWidgets)

        return {
          ...prevState,
          widgets: updatedWidgets,
        }
      })
    },
    [snapToGrid, positionToGrid, getWidgetSettings, findValidPosition],
  )

  const updateWidgetSize = useCallback(
    (id: string, size: { width: number; height: number }) => {
      const widget = getWidgetSettings(id)
      if (!widget) return

      // Ensure minimum size constraints are met
      const minWidth = widget.minW * GRID_SIZE
      const minHeight = widget.minH * GRID_SIZE

      const constrainedSize = {
        width: Math.max(size.width, minWidth),
        height: Math.max(size.height, minHeight),
      }

      const snappedSize = snapSizeToGrid(constrainedSize)
      const gridSize = {
        cols: Math.round(snappedSize.width / GRID_SIZE),
        rows: Math.round(snappedSize.height / GRID_SIZE),
      }

      setDashboardStateTracked((prevState: DashboardState) => {
        const updatedWidgets = prevState.widgets.map((widget) =>
          widget.id === id
            ? {
                ...widget,
                width: snappedSize.width,
                height: snappedSize.height,
                gridWidth: gridSize.cols,
                gridHeight: gridSize.rows,
              }
            : widget,
        )

        // Update container height if needed
        updateContainerHeight(updatedWidgets)

        return {
          ...prevState,
          widgets: updatedWidgets,
        }
      })
    },
    [snapSizeToGrid, getWidgetSettings],
  )

  // Fix the updateWidgetDataTypes function to handle DataType enum
  const updateWidgetDataTypes = useCallback((id: string, dataTypes: DataType[]) => {
    setDashboardStateTracked((prevState: DashboardState) => {
      const updatedWidgets = prevState.widgets.map((widget) => {
        if (widget.id === id) {
          // Create a new widget without the dataTypes property
          const updatedWidget: WidgetSettings = {
            ...widget,
            // Update the primary dataType to the first in the array
            dataType: dataTypes[0],
            // Update the title based on the widget type and data types
            title: dataTypes.length === 1 ? `${widget.type} - ${dataTypes[0]}` : `${widget.type} - Multiple Data`,
          }
          return updatedWidget
        }
        return widget
      })

      return {
        ...prevState,
        widgets: updatedWidgets,
      }
    })
  }, [])

  const calculateContainerHeight = useCallback(() => {
    if (dashboardState.widgets.length === 0) return 600 // Default height

    const maxBottom = Math.max(
      ...dashboardState.widgets.map((widget) => {
        const pixelBottom = toFiniteNumber((widget as any).y, NaN) + toFiniteNumber((widget as any).height, NaN)
        if (Number.isFinite(pixelBottom) && pixelBottom > 0) {
          return pixelBottom
        }

        const gridY = toFiniteNumber((widget as any).gridY, 0)
        const gridHeight = toFiniteNumber((widget as any).gridHeight, 2)
        return (gridY + gridHeight) * GRID_SIZE
      }),
    )

    return Math.max(Math.ceil(maxBottom), GRID_SIZE)
  }, [dashboardState.widgets])

  // Fix the createWidget function to handle DataType enum
  const createWidget = useCallback(
    (
      type: "stat" | "barChart" | "lineChart" | "pieChart" | "chart" | "table" | "dashboardCard",
      initialDataType: DataType,
    ) => {
      // Find a suitable position for the new widget
      const existingWidgets = dashboardState.widgets

      // Find the lowest y position in grid units
      let maxGridY = 0
      if (existingWidgets.length > 0) {
        maxGridY = Math.max(...existingWidgets.map((w) => (w.gridY || 0) + (w.gridHeight || 2)))
      }

      // Default sizes based on widget type
      let gridWidth = 15 // 300px
      let gridHeight = 8 // 160px
      let minW = 2
      let minH = 1

      if (type === "barChart" || type === "lineChart") {
        gridWidth = 30 // 600px
        gridHeight = 15 // 300px
        minW = 4
        minH = 3
      } else if (type === "pieChart") {
        gridWidth = 15 // 300px
        gridHeight = 15 // 300px
        minW = 3
        minH = 3
      } else if (type === "table") {
        gridWidth = 30 // 600px
        gridHeight = 20 // 400px
        minW = 6
        minH = 4
      } else if (type === "dashboardCard") {
        gridWidth = 15 // 300px
        gridHeight = 8 // 160px
        minW = 3
        minH = 2
      }

      // Convert to pixels
      const x = 0
      const y = convertGridUnitsToPixels(maxGridY + 1) // Add 1 grid unit of spacing
      const width = convertGridUnitsToPixels(gridWidth)
      const height = convertGridUnitsToPixels(gridHeight)

      // Determine display mode based on data type
      const displayMode: "price" | "quantity" = [
        DataType.STOCK_VALUE,
        DataType.PREVIOUS_STOCK_VALUE,
        DataType.PREDICTED_STOCK_VALUE,
        DataType.PROFIT,
        DataType.COST_OF_SALES,
        DataType.INVENTORY_VALUE,
        DataType.PROFIT_MARGIN,
        DataType.WASTAGE,
      ].includes(initialDataType)
        ? "price"
        : "quantity"

      // Create the data series
      const dataSeries: DataSeries[] = [
        {
          dataType: initialDataType,
          displayMode,
          color: getAutoDataColor(initialDataType),
          visible: true,
          label: initialDataType.charAt(0).toUpperCase() + initialDataType.slice(1).replace(/([A-Z])/g, " $1"),
        },
      ]

      // Map string type to WidgetType enum
      let widgetType: WidgetType
      const typeStr = type as string
      switch (typeStr) {
        case "stat":
          widgetType = WidgetType.CARD
          break
        case "barChart":
          widgetType = WidgetType.BAR_CHART
          break
        case "lineChart":
          widgetType = WidgetType.LINE_CHART
          break
        case "pieChart":
          widgetType = WidgetType.PIE_CHART
          break
        case "chart":
          widgetType = WidgetType.CHART
          break
        case "table":
          widgetType = WidgetType.TABLE
          break
        case "dashboardCard":
          widgetType = WidgetType.CARD
          break
        case "calculator":
          widgetType = WidgetType.CALCULATOR
          break
        default:
          widgetType = WidgetType.CARD
      }

      const newWidget: WidgetSettings = {
        id: uuidv4(),
        type: widgetType,
        title:
          widgetType === WidgetType.CARD
            ? toTitleFromDataType(initialDataType)
            : `New ${type.charAt(0).toUpperCase() + type.slice(1)}`,
        x,
        y,
        width,
        height,
        minW,
        minH,
        gridX: 0,
        gridY: maxGridY + 1,
        gridWidth,
        gridHeight,
        dataType: initialDataType,
        displayMode,
        dataConfigMode: "series",
        dataSeries,
        colors: {
          ...makeWidgetColors([getAutoDataColor(initialDataType)]),
        },
        visible: true,
      }

      setDashboardStateTracked((prevState: DashboardState) => {
        const updatedWidgets = [...prevState.widgets, newWidget]

        // Update container height
        updateContainerHeight(updatedWidgets)

        return {
          ...prevState,
          widgets: updatedWidgets,
        }
      })

      return newWidget
    },
    [dashboardState.widgets],
  )

  // Add helper functions for card types and icons
  const getCardTypeFromDataType = (dataType: DataType): "sales" | "inventory" | "alerts" | "performance" => {
    switch (dataType) {
      case DataType.SALES:
      case DataType.PROFIT:
      case DataType.PROFIT_MARGIN:
        return "sales"
      case DataType.STOCK_COUNT:
      case DataType.STOCK_VALUE:
      case DataType.INVENTORY_VALUE:
      case DataType.TOTAL_ITEMS:
        return "inventory"
      case DataType.LOW_STOCK_ITEMS:
      case DataType.STOCK_REORDER:
        return "alerts"
      default:
        return "performance"
    }
  }

  const getIconFromDataType = (dataType: DataType): string => {
    switch (dataType) {
      case DataType.SALES:
      case DataType.PROFIT:
      case DataType.PROFIT_MARGIN:
        return "mdi:cash-register"
      case DataType.STOCK_COUNT:
      case DataType.STOCK_VALUE:
      case DataType.INVENTORY_VALUE:
      case DataType.TOTAL_ITEMS:
        return "mdi:package-variant-closed"
      case DataType.LOW_STOCK_ITEMS:
      case DataType.STOCK_REORDER:
        return "mdi:alert-circle-outline"
      default:
        return "mdi:chart-line"
    }
  }

  const clearAllWidgets = () => {
    setDashboardStateTracked((prev) => {
      const next = { ...prev, widgets: [] as WidgetSettings[] }
      savedStateSnapshotRef.current = JSON.parse(JSON.stringify(next))
      updateContainerHeight([])
      return next
    })
    setSelectedWidgetId(null)
    setIsInitialLoadComplete(true)
  }

  return {
    dashboardState,
    selectedWidgetId,
    setSelectedWidgetId,
    updateWidgetPosition,
    updateWidgetSize,
    updateWidgetSettings,
    removeWidget,
    addWidget,
    addDashboardCard,
    getWidgetSettings,
    resetDashboard,
    revertDashboard,
    // Undo stack (used in edit mode)
    setUndoEnabled,
    clearUndoHistory,
    undo,
    canUndo: undoHistoryRef.current.length > 0,
    addDataSeriesToWidget,
    removeDataSeriesFromWidget,
    createWidget,
    updateWidgetDataTypes,
    calculateContainerHeight,
    snapToGrid,
    snapSizeToGrid,
    gridToPosition,
    positionToGrid,
    checkWidgetOverlap,
    findValidPosition,
    clearAllWidgets,
  }
}

export { useWidgetManager }
export default useWidgetManager
