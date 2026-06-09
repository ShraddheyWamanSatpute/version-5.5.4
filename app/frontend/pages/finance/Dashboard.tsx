"use client"

import React, { useState, useEffect, useCallback } from "react"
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
  Alert, 
} from "@mui/material"
import { 
  Dashboard as DashboardIcon,
  TableChart as TableChartIcon,
  BarChart as BarChartIcon,
  PieChart as PieChartIcon,
} from "@mui/icons-material"
import { Rnd } from "react-rnd"
import { addDays, addHours, addMonths, addQuarters, addWeeks, addYears, format, startOfDay, startOfHour, startOfISOWeek, startOfMonth, startOfQuarter, startOfYear, subDays } from "date-fns"
import { DatePicker, LocalizationProvider } from "@mui/x-date-pickers"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"

import { useFinanceReportContext } from "../../../backend/context/AnalyticsContext"
import useWidgetManager from "../../hooks/useWidgetManager"
import useResponsiveWidgetCanvas from "../../hooks/useResponsiveWidgetCanvas"
import WidgetContextMenu from "../../components/reusable/WidgetContextMenu"
import WidgetSettingsDialog from "../../components/reusable/WidgetSettingsDialog"
import DynamicWidget from "../../components/reusable/DynamicWidget"
import { DataType, WidgetType } from "../../types/WidgetTypes"
import DashboardHeader from "../../components/reusable/DashboardHeader"
import LocationPlaceholder from "../../components/common/LocationPlaceholder"
import { alpha, useTheme } from "@mui/material/styles"
import { themeConfig } from "../../../theme/AppTheme"
import { coerceFrequency, getSmartFrequencyOptions } from "../../utils/smartFrequency"

const GRID_CELL_SIZE = 20

const FinanceDashboard: React.FC = () => {
  const theme = useTheme()
  const { finance, financeState, companyState, hasPermission } = useFinanceReportContext()
  const { refreshAll } = finance

  // Track if component has been initialized
  const isInitialized = React.useRef(false)

  // Memoize finance data snapshot
  const financeDataSnapshot = React.useMemo(
    () => ({
      invoices: financeState.invoices || [],
      bills: financeState.bills || [],
      expenses: financeState.expenses || [],
      bankAccounts: financeState.bankAccounts || [],
      contacts: financeState.contacts || [],
      transactions: financeState.transactions || [],
      budgets: financeState.budgets || [],
      dailyForecasts: financeState.dailyForecasts || [],
      accounts: financeState.accounts || [],
    }),
    [
      financeState.invoices?.length,
      financeState.bills?.length,
      financeState.expenses?.length,
      financeState.bankAccounts?.length,
      financeState.contacts?.length,
      financeState.transactions?.length,
      financeState.budgets?.length,
      financeState.dailyForecasts?.length,
      financeState.accounts?.length,
    ]
  )

  // Dashboard widget state
  const [isEditing, setIsEditing] = useState(false)
  const [showGrid, setShowGrid] = useState(false)
  const [selectedDateRange, setSelectedDateRange] = useState<string>("last30days")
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
  const [dateRange, setDateRange] = useState<{ startDate: Date; endDate: Date }>({
    startDate: subDays(new Date(), 30),
    endDate: addDays(new Date(), 30),
  })
  const [frequency, setFrequency] = useState<string>("daily")

  const smartFrequencyKeys = React.useMemo(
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
  } = useWidgetManager("finance")

  // Calculate container height
  const containerHeight = calculateContainerHeight()
  const editingBottomBufferPx = isEditing ? GRID_CELL_SIZE * 60 : 0
  const effectiveContainerHeight = containerHeight + editingBottomBufferPx
  const { canvasViewportRef, canvasWidth, canvasScale, scaledHeight } = useResponsiveWidgetCanvas({
    widgets: dashboardState.widgets,
    containerHeight: effectiveContainerHeight,
    isEditing,
  })

  // Dev helper: dump current dashboard layout for defaults.
  const dumpWidgetsRef = React.useRef<any[]>([])
  const dumpReadyOnceRef = React.useRef(false)
  dumpWidgetsRef.current = dashboardState.widgets || []
  useEffect(() => {
    if (dumpReadyOnceRef.current) return
    dumpReadyOnceRef.current = true
    try {
      const w = window as any
      w.__dumpFinanceLayout = () => {
        const layout = (dumpWidgetsRef.current || []).map((widget: any) => ({
          id: widget.id,
          type: widget.type,
          title: widget.title,
          dataType: widget.dataType,
          displayMode: widget.displayMode,
          dataConfigMode: widget.dataConfigMode,
          breakdownBy: widget.breakdownBy,
          barOrientation: widget.barOrientation,
          series: widget.series,
          colors: widget.colors,
          icon: widget.icon,
          gridX: widget.gridX,
          gridY: widget.gridY,
          gridWidth: widget.gridWidth,
          gridHeight: widget.gridHeight,
          minW: widget.minW,
          minH: widget.minH,
        }))
        // eslint-disable-next-line no-console
        console.log("FINANCE_DASHBOARD_LAYOUT =", layout)
        return layout
      }
      // eslint-disable-next-line no-console
      console.log("Finance dashboard dump ready. Run window.__dumpFinanceLayout()")
    } catch {
      // ignore
    }
  }, [])

  // Throttle drag updates to animation frames so the canvas can grow while dragging.
  // Note: Finance data is loaded automatically by FinanceContext
  // Only refresh if data is missing (e.g., user navigated directly to this page)
  useEffect(() => {
    if (!isInitialized.current && companyState.companyID && financeState.basePath) {
      // Only refresh if we have a basePath but no data yet
      if (financeState.accounts.length === 0 && !financeState.loading) {
        refreshAll()
      }
      isInitialized.current = true
    }
  }, [companyState.companyID, financeState.basePath, financeState.accounts.length, financeState.loading, refreshAll])

  // Get data for widget based on its type
  const getWidgetData = useCallback(
    (widget: any) => {
      if (!widget || !widget.dataType) return { history: [] }

      const rawDataType = String(widget.dataType || "")
      const dataType =
        rawDataType === "sales"
          ? DataType.REVENUE
          : rawDataType === "expense" || rawDataType === "expenses"
            ? DataType.EXPENSES
            : rawDataType === "budget" || rawDataType === "budgetVariance" || rawDataType === "budgetvariance"
              ? DataType.BUDGET_VARIANCE
              : rawDataType === "invoice" || rawDataType === "invoices"
                ? DataType.TOTAL_ITEMS
                : widget.dataType

      // Calculate metrics from finance data
      const readAmount = (row: any) =>
        Number(row?.totalAmount ?? row?.amount ?? row?.total ?? row?.subtotal ?? row?.value ?? 0) || 0
      const readDateText = (row: any) =>
        String(row?.date ?? row?.paidDate ?? row?.issueDate ?? row?.invoiceDate ?? row?.createdAt ?? row?.created_at ?? "")
      const inSelectedRange = (row: any) => {
        const raw = readDateText(row)
        if (!raw) return true
        const d = new Date(raw)
        return !Number.isFinite(d.getTime()) || (d >= dateRange.startDate && d <= dateRange.endDate)
      }
      const isIncomeTransaction = (tx: any) => {
        const type = String(tx?.type ?? tx?.transactionType ?? tx?.category ?? "").toLowerCase()
        const amount = readAmount(tx)
        return amount > 0 && (type.includes("payment") || type.includes("income") || type.includes("sale") || type.includes("revenue") || type.includes("credit"))
      }
      const isExpenseTransaction = (tx: any) => {
        const type = String(tx?.type ?? tx?.transactionType ?? tx?.category ?? "").toLowerCase()
        const amount = readAmount(tx)
        return amount > 0 && (type.includes("expense") || type.includes("purchase") || type.includes("bill") || type.includes("cost") || type.includes("debit"))
      }

      const paidInvoices = financeDataSnapshot.invoices.filter((inv: any) => String(inv?.status || "").toLowerCase() === "paid" && inSelectedRange(inv))
      const revenueRows =
        paidInvoices.length > 0
          ? paidInvoices
          : financeDataSnapshot.invoices.filter((inv: any) => String(inv?.status || "").toLowerCase() !== "cancelled" && inSelectedRange(inv))
      const incomeTransactions = financeDataSnapshot.transactions.filter((tx: any) => isIncomeTransaction(tx) && inSelectedRange(tx))
      const expenseTransactions = financeDataSnapshot.transactions.filter((tx: any) => isExpenseTransaction(tx) && inSelectedRange(tx))

      const totalRevenueFromInvoices = revenueRows.reduce((sum: number, inv: any) => sum + readAmount(inv), 0)
      const totalRevenueFromTransactions = incomeTransactions.reduce((sum: number, tx: any) => sum + readAmount(tx), 0)
      const totalRevenue = totalRevenueFromInvoices || totalRevenueFromTransactions

      const expenseRows = financeDataSnapshot.expenses.filter((exp: any) => inSelectedRange(exp))
      const billRows = financeDataSnapshot.bills.filter((bill: any) => String(bill?.status || "").toLowerCase() !== "cancelled" && inSelectedRange(bill))
      const totalExpensesFromRows = [...expenseRows, ...billRows].reduce((sum, exp: any) => sum + readAmount(exp), 0)
      const totalExpensesFromTransactions = expenseTransactions.reduce((sum: number, tx: any) => sum + readAmount(tx), 0)
      const totalExpenses = totalExpensesFromRows || totalExpensesFromTransactions

      const outstandingInvoices = financeDataSnapshot.invoices
        .filter((inv) => inv.status !== "paid" && inv.status !== "cancelled")
        .reduce((sum, inv) => sum + readAmount(inv), 0)


      const totalBankBalance = financeDataSnapshot.bankAccounts.reduce((sum, acc) => sum + (Number(acc.balance) || 0), 0)

      const profit = (Number(totalRevenue) || 0) - (Number(totalExpenses) || 0)
      const profitMargin = totalRevenue > 0 ? Math.round((profit / totalRevenue) * 100) : 0

      // Budget variance
      const budgetedTotal = financeDataSnapshot.budgets.reduce((sum, b) => sum + (Number(b.budgeted) || 0), 0)
      const actualTotal = financeDataSnapshot.budgets.reduce((sum, b) => sum + (Number(b.actual) || 0), 0)
      const budgetVariance = budgetedTotal - actualTotal
      const dailyForecastTotal = financeDataSnapshot.dailyForecasts
        .filter((forecast) => {
          const forecastDate = new Date(forecast.date)
          return forecastDate >= dateRange.startDate && forecastDate <= dateRange.endDate
        })
        .reduce((sum, forecast) => sum + (Number(forecast.amount) || 0), 0)

      const buildTypedMetricBucket = (
        metricValue: number,
        displayMode: "price" | "quantity" | "percentage" | "score",
      ) => {
        const safeMetricValue = Number.isFinite(metricValue) ? metricValue : 0
        return {
        price: displayMode === "price" ? safeMetricValue : 0,
        quantity: displayMode === "quantity" ? safeMetricValue : 0,
        percentage: displayMode === "percentage" ? safeMetricValue : 0,
        score: displayMode === "score" ? safeMetricValue : 0,
        value: safeMetricValue,
        options: {},
      }}

      const bucketDateForFrequency = (value: Date) => {
        switch (frequency) {
          case "hourly":
            return startOfHour(value)
          case "weekly":
            return startOfISOWeek(value)
          case "monthly":
            return startOfMonth(value)
          case "quarterly":
            return startOfQuarter(value)
          case "yearly":
            return startOfYear(value)
          default:
            return startOfDay(value)
        }
      }

      const bucketKeyForFrequency = (value: Date) => {
        const bucket = bucketDateForFrequency(value)
        switch (frequency) {
          case "hourly":
            return format(bucket, "yyyy-MM-dd'T'HH:00:00")
          case "monthly":
            return format(bucket, "yyyy-MM-01")
          case "quarterly":
            return format(bucket, "yyyy-'Q'q")
          case "yearly":
            return format(bucket, "yyyy-01-01")
          default:
            return format(bucket, "yyyy-MM-dd")
        }
      }

      const nextBucketDate = (value: Date) => {
        switch (frequency) {
          case "hourly":
            return addHours(value, 1)
          case "weekly":
            return addWeeks(value, 1)
          case "monthly":
            return addMonths(value, 1)
          case "quarterly":
            return addQuarters(value, 1)
          case "yearly":
            return addYears(value, 1)
          default:
            return addDays(value, 1)
        }
      }

      const timelineBucketKeys = (() => {
        const keys: string[] = []
        let cursor = bucketDateForFrequency(new Date(dateRange.startDate))
        const end = new Date(dateRange.endDate)
        let guard = 0
        while (cursor <= end && guard < 1000) {
          keys.push(bucketKeyForFrequency(cursor))
          cursor = nextBucketDate(cursor)
          guard += 1
        }
        return keys.length > 0 ? keys : [bucketKeyForFrequency(new Date(dateRange.startDate))]
      })()

      const aggregateTimeline = (
        rows: any[],
        valueReader: (row: any) => number,
      ) => {
        const totals = new Map<string, number>()
        for (const row of rows) {
          const raw = readDateText(row)
          const parsed = raw ? new Date(raw) : null
          if (!parsed || !Number.isFinite(parsed.getTime())) continue
          const key = bucketKeyForFrequency(parsed)
          totals.set(key, (totals.get(key) || 0) + (Number(valueReader(row)) || 0))
        }
        return timelineBucketKeys.map((date) => ({
          date,
          value: totals.get(date) || 0,
        }))
      }

      const revenueTimeline = aggregateTimeline(revenueRows.length ? revenueRows : incomeTransactions, readAmount)
      const expensesTimeline = aggregateTimeline(
        [...expenseRows, ...billRows].length ? [...expenseRows, ...billRows] : expenseTransactions,
        readAmount,
      )
      const invoiceCountTimeline = aggregateTimeline(
        revenueRows.length ? revenueRows : incomeTransactions,
        () => 1,
      )
      const outstandingTimeline = aggregateTimeline(
        financeDataSnapshot.invoices.filter((inv) => inv.status !== "paid" && inv.status !== "cancelled" && inSelectedRange(inv)),
        readAmount,
      )
      const forecastTimeline = aggregateTimeline(
        financeDataSnapshot.dailyForecasts.filter((forecast) => {
          const d = new Date(forecast.date)
          return Number.isFinite(d.getTime()) && d >= dateRange.startDate && d <= dateRange.endDate
        }),
        (forecast: any) => Number(forecast.amount) || 0,
      )

      const profitTimeline = timelineBucketKeys.map((date, index) => ({
        date,
        value: (revenueTimeline[index]?.value || 0) - (expensesTimeline[index]?.value || 0),
      }))
      const cashFlowTimeline = timelineBucketKeys.map((date, index) => ({
        date,
        value: (revenueTimeline[index]?.value || 0) - (expensesTimeline[index]?.value || 0),
      }))
      const profitMarginTimeline = timelineBucketKeys.map((date, index) => {
        const revenueValue = revenueTimeline[index]?.value || 0
        const profitValue = profitTimeline[index]?.value || 0
        return {
          date,
          value: revenueValue > 0 ? (profitValue / revenueValue) * 100 : 0,
        }
      })

      const buildHistoryRows = (
        metricType: DataType,
        displayMode: "price" | "quantity" | "percentage" | "score",
        timelineRows: Array<{ date: string; value: number }>,
      ) =>
        timelineRows.map((item) => ({
          date: item.date,
          [metricType]: buildTypedMetricBucket(item.value, displayMode),
        }))

      const aggregateRows = (
        rows: any[],
        labelReader: (row: any) => string,
        dateReader: (row: any) => string,
        labelKey: string,
      ) => {
        const byLabelDate = new Map<string, Map<string, number>>()
        for (const row of rows) {
          const label = labelReader(row).trim() || "Unknown"
          const rawDate = dateReader(row)
          const parsed = rawDate ? new Date(rawDate) : null
          const date = parsed && Number.isFinite(parsed.getTime()) ? format(parsed, "dd/MM/yy") : String(rawDate || "Undated").slice(0, 8)
          const byDate = byLabelDate.get(label) || new Map<string, number>()
          byDate.set(date, (byDate.get(date) || 0) + readAmount(row))
          byLabelDate.set(label, byDate)
        }

        return Array.from(byLabelDate.entries())
          .map(([label, byDate]) => {
            const total = Array.from(byDate.values()).reduce((sum, value) => sum + value, 0)
            const item: any = { [labelKey]: label }
            for (const [date, amount] of byDate.entries()) {
              item[date] = amount
            }
            item.Total = total
            return item
          })
          .sort((a, b) => (Number(b.Total) || 0) - (Number(a.Total) || 0))
      }

      const revenueByCustomerRows = aggregateRows(
        revenueRows.length ? revenueRows : incomeTransactions,
        (row: any) => String(row?.customerName ?? row?.customer ?? row?.contactName ?? row?.name ?? row?.description ?? "Unknown Customer"),
        (row: any) => readDateText(row),
        "Customer",
      ).slice(0, 12)
      const expenseSourceRows = [...expenseRows, ...billRows].length ? [...expenseRows, ...billRows] : expenseTransactions
      const expensesByCategoryRows = aggregateRows(
        expenseSourceRows,
        (row: any) => String(row?.category ?? row?.expenseCategory ?? row?.accountName ?? row?.supplierName ?? row?.supplier ?? row?.description ?? "Other"),
        (row: any) => readDateText(row),
        "Category",
      ).slice(0, 12)
      const costsTableRows = aggregateRows(
        expenseSourceRows,
        (row: any) =>
          String(
            row?.supplierName ??
              row?.supplier ??
              row?.vendorName ??
              row?.vendor ??
              row?.payee ??
              row?.category ??
              row?.expenseCategory ??
              row?.accountName ??
              row?.description ??
              "Other",
          ),
        (row: any) => readDateText(row),
        "Supplier",
      ).slice(0, 12)

      const buildCardComparison = (
        metricType: DataType,
        metricValue: number,
        displayMode: "price" | "quantity" | "percentage" | "score",
      ) => {
        const widgetId = String((widget as any)?.id || "")
        const explicitComparisonTarget = String((widget as any)?.cardComparisonTarget || "none")
        const comparisonTarget =
          explicitComparisonTarget !== "none"
            ? explicitComparisonTarget
            : widgetId === "finance-revenue"
              ? "forecast"
              : widgetId === "finance-expenses" || widgetId === "finance-profit"
                ? "budget"
                : "none"

        if (comparisonTarget === "budget") {
          const budgetComparableMetrics = new Set<DataType>([
            DataType.REVENUE,
            DataType.EXPENSES,
            DataType.PROFIT,
            DataType.CASH_FLOW,
            DataType.OUTSTANDING_INVOICES,
          ])

          if (!budgetComparableMetrics.has(metricType) || financeDataSnapshot.budgets.length === 0) {
            return null
          }

          const baseline = budgetedTotal
          return {
            target: "budget",
            label: "vs Budget",
            baseline,
            variance: metricValue - baseline,
            percentage: baseline !== 0 ? ((metricValue - baseline) / baseline) * 100 : null,
            displayMode,
            dataType: metricType,
          }
        }

        if (comparisonTarget === "forecast") {
          if (metricType !== DataType.REVENUE || financeDataSnapshot.dailyForecasts.length === 0) {
            return null
          }

          const baseline = dailyForecastTotal
          return {
            target: "forecast",
            label: "vs Forecast",
            baseline,
            variance: metricValue - baseline,
            percentage: baseline !== 0 ? ((metricValue - baseline) / baseline) * 100 : null,
            displayMode,
            dataType: metricType,
          }
        }

        return null
      }

      const buildCardMetricPayload = (
        metricKey: string,
        metricType: DataType,
        metricValue: number,
        displayMode: "price" | "quantity" | "percentage" | "score",
        historyRows: any[],
      ) => {
        const comparison = buildCardComparison(metricType, metricValue, displayMode)
        return {
          [metricKey]: metricValue,
          [metricType]: buildTypedMetricBucket(metricValue, displayMode),
          ...(comparison ? { comparison } : {}),
          history: historyRows,
        }
      }

      // Generate historical data
      const generateHistoricalData = (baseValue: number, _variationFactor: number = 0.1) => {
        const startDate = new Date(dateRange.startDate)
        const endDate = new Date(dateRange.endDate)
        const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))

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
          default:
            dataPoints = Math.min(daysDiff, 30)
            dateIncrement = 1
        }

        return Array.from({ length: dataPoints }).map((_, i) => {
          const currentDate = new Date(startDate.getTime() + i * dateIncrement * 24 * 60 * 60 * 1000)
          const date = format(currentDate, "yyyy-MM-dd")
          const variation = 0.9 + (((Math.sin((i + 1) * 1.618) + 1) / 2) * 0.2)
          return {
            date,
            value: Math.max(0, Math.round(baseValue * variation)),
          }
        })
      }

      const isChartOrTable =
        widget.type === WidgetType.BAR_CHART ||
        widget.type === WidgetType.LINE_CHART ||
        widget.type === WidgetType.PIE_CHART ||
        widget.type === WidgetType.TABLE ||
        widget.type === WidgetType.MULTIPLE_SERIES_LINE_CHART

      if (widget.type === WidgetType.TABLE) {
        if (dataType === DataType.REVENUE_BY_CUSTOMER || String(widget?.id || "") === "finance-revenue-table") {
          return { data: revenueByCustomerRows }
        }
        if (String(widget?.id || "") === "finance-costs-table") {
          return { data: costsTableRows }
        }
        if (dataType === DataType.EXPENSES_BY_CATEGORY || dataType === DataType.EXPENSE_BREAKDOWN) {
          return { data: expensesByCategoryRows }
        }
        if (dataType === DataType.BUDGET_PERFORMANCE) {
          return {
            data: financeDataSnapshot.budgets.map((budget: any) => ({
              name: budget.category || budget.name || "Budget",
              category: budget.category || budget.name || "Budget",
              budgeted: Number(budget.budgeted ?? budget.amount ?? 0) || 0,
              actual: Number(budget.actual ?? 0) || 0,
              variance: Number(budget.remaining ?? (Number(budget.budgeted ?? budget.amount ?? 0) - Number(budget.actual ?? 0))) || 0,
              percentage: Number(budget.percentage ?? 0) || 0,
              value: Number(budget.actual ?? 0) || 0,
              count: Number(budget.actual ?? 0) || 0,
            })),
          }
        }
      }

      if (isChartOrTable) {
        const hashSeed = (input: string) => {
          let h = 2166136261
          for (let i = 0; i < input.length; i++) {
            h ^= input.charCodeAt(i)
            h = Math.imul(h, 16777619)
          }
          return h >>> 0
        }
        const mulberry32 = (a: number) => () => {
          let t = (a += 0x6d2b79f5)
          t = Math.imul(t ^ (t >>> 15), t | 1)
          t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296
        }
        const rngFor = (key: string) =>
          mulberry32(
            hashSeed(
              `finance-widget|${widget.id}|${key}|${format(dateRange.startDate, "yyyy-MM-dd")}|${format(dateRange.endDate, "yyyy-MM-dd")}|${frequency}`,
            ),
          )

        const baseFor = (dt: DataType) => {
          switch (dt) {
            case DataType.REVENUE:
              return totalRevenue
            case DataType.EXPENSES:
              return totalExpenses
            case DataType.EXPENSES_BY_CATEGORY:
            case DataType.EXPENSE_BREAKDOWN:
              return totalExpenses
            case DataType.REVENUE_BY_CUSTOMER:
            case DataType.REVENUE_BY_SOURCE:
              return totalRevenue
            case DataType.COST_OF_SALES:
              return totalExpenses
            case DataType.OUTSTANDING_INVOICES:
              return outstandingInvoices
            case DataType.CASH_FLOW_ANALYSIS:
              return totalBankBalance
            case DataType.PROFIT:
              return profit
            case DataType.BUDGET_VARIANCE:
              return budgetVariance
            case DataType.BUDGET_VS_ACTUAL:
            case DataType.BUDGET_PERFORMANCE:
              return budgetedTotal
            default:
              return totalRevenue
          }
        }

        const rawSeriesList = Array.isArray((widget as any).dataSeries)
          ? (widget as any).dataSeries
          : Array.isArray((widget as any).series)
            ? (widget as any).series
            : []
        const seriesList = rawSeriesList.filter((s: any) => s?.visible !== false)
        const effectiveSeries =
          seriesList.length > 0
            ? seriesList
            : widget.dataType
              ? [{ dataType: widget.dataType, displayMode: widget.displayMode || "quantity", label: "Series 1", color: themeConfig.brandColors.navy, visible: true }]
              : []

        const timelineForSeries = (dt: DataType, optKey?: string) => {
          switch (dt) {
            case DataType.TOTAL_ITEMS:
              return invoiceCountTimeline
            case DataType.REVENUE:
              return optKey === "forecast" ? forecastTimeline : revenueTimeline
            case DataType.EXPENSES:
            case DataType.COST_OF_SALES:
              return expensesTimeline
            case DataType.PROFIT:
              return profitTimeline
            case DataType.CASH_FLOW:
            case DataType.CASH_FLOW_ANALYSIS:
              return cashFlowTimeline
            case DataType.OUTSTANDING_INVOICES:
              return outstandingTimeline
            case DataType.PROFIT_MARGIN:
              return profitMarginTimeline
            case DataType.BUDGET_VARIANCE:
              return profitTimeline.map((item) => ({ date: item.date, value: Math.abs(item.value) }))
            default:
              return revenueTimeline
          }
        }

        const dates = timelineBucketKeys

        if ((widget as any)?.dataConfigMode === "breakdown" && (widget as any)?.breakdownBy) {
          const dt0 = (effectiveSeries[0]?.dataType || widget.dataType || DataType.REVENUE) as DataType
          const mode0 = (effectiveSeries[0]?.displayMode || widget.displayMode || "quantity") as any
          const buckets = ["A", "B", "C", "D"].map((k) => ({ key: k, label: k }))
          const labels = widget.type === WidgetType.PIE_CHART ? buckets.map((b) => b.label) : dates
          const datasets =
            widget.type === WidgetType.PIE_CHART
              ? [
                  {
                    label: String(dt0),
                    data: buckets.map((b, idx) => {
                      const r = rngFor(`breakdown-pie|${String((widget as any).breakdownBy)}|${b.key}|${String(dt0)}`)
                      return Math.max(0, baseFor(dt0) * (0.6 + r() * 0.8) * (0.4 + (idx + 1) / (buckets.length + 2)))
                    }),
                    backgroundColor: buckets.map((_b, i) => widget.colors?.series?.[i] || themeConfig.brandColors.navy),
                  },
                ]
              : buckets.map((b, idx) => {
                  const r = rngFor(`breakdown|${String((widget as any).breakdownBy)}|${b.key}|${String(dt0)}`)
                  const base = baseFor(dt0)
                  return {
                    label: b.label,
                    data: dates.map((_d, i) => {
                      const wave = 0.92 + 0.16 * Math.sin((i / Math.max(1, dates.length - 1)) * Math.PI * 2)
                      const jitter = 0.88 + r() * 0.24
                      return Math.max(0, base * wave * jitter * (0.4 + (idx + 1) / (buckets.length + 2)))
                    }),
                    borderColor: widget.colors?.series?.[idx] || themeConfig.brandColors.navy,
                    backgroundColor: widget.colors?.series?.[idx] || themeConfig.brandColors.navy,
                  }
                })

        const baseValue = baseFor(dt0)
        return {
          [dt0]: { price: baseValue, quantity: baseValue, percentage: baseValue, score: baseValue, value: baseValue, options: {} },
          breakdownChartData: { labels, datasets },
          breakdownMeta: { displayMode: mode0 },
        }
      }

        const history = dates.map((date, i) => {
          const row: any = { date }
          for (const s of effectiveSeries) {
            const dt = s.dataType as DataType
            const optKey = typeof s.dataOption === "string" ? s.dataOption : undefined
            const seriesTimeline = timelineForSeries(dt, optKey)
            const v = Number(seriesTimeline[i]?.value) || 0
            row[dt] = row[dt] || { price: 0, quantity: 0, percentage: 0, score: 0, options: {} }
            const bucket = { price: v, quantity: v, percentage: v, score: v }
            if (optKey) {
              row[dt].options[optKey] = bucket
              if (!row[dt].price && !row[dt].quantity && !row[dt].percentage && !row[dt].score) Object.assign(row[dt], bucket)
            } else {
              Object.assign(row[dt], bucket)
            }
          }
          return row
        })

        return { history }
      }

      // Handle stat and dashboard card widgets
      if (widget.type === WidgetType.CARD || widget.type === WidgetType.DASHBOARD_CARD || widget.type === WidgetType.STAT) {
        const buildNetTaxBreakdown = (grossAmount: number) => {
          const gross = Number(grossAmount) || 0
          if (!(gross > 0)) return null
          const vatRate = 0.2
          const net = gross / (1 + vatRate)
          const tax = Math.max(0, gross - net)
          const labels = ["Net", "Tax"]
          const palette = [themeConfig.colors.success.main, themeConfig.colors.warning.main]
          const colors = labels.map((_l, i) => widget?.colors?.series?.[i] || palette[i % palette.length])
          return {
            breakdownChartData: {
              labels,
              datasets: [
                {
                  label: "Net/Tax",
                  data: [net, tax],
                  backgroundColor: colors,
                },
              ],
            },
            breakdownMeta: { displayMode: "price" as const },
          }
        }

        switch (dataType) {
          case DataType.TOTAL_ITEMS:
            return buildCardMetricPayload(
              "totalItems",
              DataType.TOTAL_ITEMS,
              financeDataSnapshot.invoices.length,
              "quantity",
              buildHistoryRows(DataType.TOTAL_ITEMS, "quantity", invoiceCountTimeline),
            )
          case DataType.REVENUE:
            return {
              ...buildCardMetricPayload(
              "revenue",
              DataType.REVENUE,
              totalRevenue,
              "price",
              buildHistoryRows(DataType.REVENUE, "price", revenueTimeline),
              ),
              ...(buildNetTaxBreakdown(totalRevenue) || {}),
            }
          case DataType.EXPENSES:
            return {
              ...buildCardMetricPayload(
              "expenses",
              DataType.EXPENSES,
              totalExpenses,
              "price",
              buildHistoryRows(DataType.EXPENSES, "price", expensesTimeline),
              ),
              ...(buildNetTaxBreakdown(totalExpenses) || {}),
            }
          case DataType.PROFIT:
            return {
              ...buildCardMetricPayload(
              "profit",
              DataType.PROFIT,
              profit,
              "price",
              buildHistoryRows(DataType.PROFIT, "price", profitTimeline),
              ),
              ...(buildNetTaxBreakdown(profit) || {}),
            }
          case DataType.CASH_FLOW:
            return buildCardMetricPayload(
              "cashFlow",
              DataType.CASH_FLOW,
              totalBankBalance,
              "price",
              buildHistoryRows(DataType.CASH_FLOW, "price", cashFlowTimeline),
            )
          case DataType.OUTSTANDING_INVOICES:
            return buildCardMetricPayload(
              "outstandingInvoices",
              DataType.OUTSTANDING_INVOICES,
              outstandingInvoices,
              "price",
              buildHistoryRows(DataType.OUTSTANDING_INVOICES, "price", outstandingTimeline),
            )
          case DataType.PROFIT_MARGIN:
            return buildCardMetricPayload(
              "profitMargin",
              DataType.PROFIT_MARGIN,
              profitMargin,
              "percentage",
              buildHistoryRows(DataType.PROFIT_MARGIN, "percentage", profitMarginTimeline),
            )
          case DataType.BUDGET_VARIANCE:
            return buildCardMetricPayload(
              "budgetVariance",
              DataType.BUDGET_VARIANCE,
              budgetVariance,
              "price",
              buildHistoryRows(DataType.BUDGET_VARIANCE, "price", profitTimeline.map((item) => ({ date: item.date, value: Math.abs(item.value) }))).map((item) => ({
                ...item,
                [DataType.BUDGET_VARIANCE]: buildTypedMetricBucket(
                  Number((item as any)[DataType.BUDGET_VARIANCE]?.price || 0) * (budgetVariance < 0 ? -1 : 1),
                  "price",
                ),
              })),
            )
        }
      }

      // For charts, provide the history data
      switch (dataType) {
        case DataType.TOTAL_ITEMS:
          return {
            history: buildHistoryRows(DataType.TOTAL_ITEMS, "quantity", invoiceCountTimeline),
          }
        case DataType.REVENUE:
          return {
            history: buildHistoryRows(DataType.REVENUE, "price", revenueTimeline),
          }
        case DataType.EXPENSES:
          return {
            history: buildHistoryRows(DataType.EXPENSES, "price", expensesTimeline),
          }
        case DataType.PROFIT:
          return {
            history: buildHistoryRows(DataType.PROFIT, "price", profitTimeline),
          }
        case DataType.CASH_FLOW:
          return {
            history: buildHistoryRows(DataType.CASH_FLOW, "price", cashFlowTimeline),
          }
        case DataType.OUTSTANDING_INVOICES:
          return {
            history: buildHistoryRows(DataType.OUTSTANDING_INVOICES, "price", outstandingTimeline),
          }
        case DataType.PROFIT_MARGIN:
          return {
            history: buildHistoryRows(DataType.PROFIT_MARGIN, "percentage", profitMarginTimeline),
          }
        case DataType.BUDGET_VARIANCE:
          return {
            history: buildHistoryRows(DataType.BUDGET_VARIANCE, "price", profitTimeline.map((item) => ({ date: item.date, value: Math.abs(item.value) }))).map((item) => ({
              ...item,
              [DataType.BUDGET_VARIANCE]: buildTypedMetricBucket(
                Number((item as any)[DataType.BUDGET_VARIANCE]?.price || 0) * (budgetVariance < 0 ? -1 : 1),
                "price",
              ),
            })),
          }
        case DataType.CASH_FLOW_ANALYSIS:
          return {
            history: buildHistoryRows(DataType.CASH_FLOW_ANALYSIS, "price", cashFlowTimeline),
          }
        case DataType.REVENUE_BY_CUSTOMER:
          return {
            data: revenueByCustomerRows,
          }
        case DataType.EXPENSES_BY_CATEGORY:
        case DataType.EXPENSE_BREAKDOWN:
          return {
            data: expensesByCategoryRows,
          }
        case DataType.BUDGET_PERFORMANCE:
          return {
            data: financeDataSnapshot.budgets.map((budget) => ({
              name: budget.category,
              category: budget.category,
              budgeted: budget.budgeted,
              actual: budget.actual,
              variance: budget.remaining,
              percentage: budget.percentage,
              value: budget.actual || 0,
              count: budget.actual || 0,
            })),
          }
        default:
          return { history: generateHistoricalData(totalRevenue) }
      }
    },
    [dateRange, frequency, financeDataSnapshot]
  )

  // Toggle edit mode
  const toggleEditMode = () => {
    const next = !isEditing
    setIsEditing(next)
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
    setUndoEnabled(false)
    clearUndoHistory()
  }

  const handleRestoreDefaults = () => {
    resetDashboard()
  }

  // Date range handling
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
  }

  const handleFrequencyChange = (newFrequency: string) => {
    setFrequency(String(newFrequency || "").toLowerCase())
  }

  const handleCustomDateApply = () => {
    setCustomDateDialogOpen(false)
  }

  // Widget handling
  const handleWidgetContextMenu = (event: React.MouseEvent, widgetId: string) => {
    if (!isEditing) return

    event.preventDefault()
    setContextMenu({
      mouseX: event.clientX,
      mouseY: event.clientY,
      widgetId,
    })
  }

  const handleOpenWidgetSettings = (widgetId: string) => {
    const settings = getWidgetSettings(widgetId)
    if (settings) {
      setWidgetDialogMode("edit")
      setPendingCreatedWidgetId(null)
      setCurrentWidgetSettings(settings)
      setSettingsDialogOpen(true)
    }
  }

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
    const newWidget = addWidget("stat" as any, DataType.REVENUE)
    setSelectedWidgetId(newWidget.id)
    setCurrentWidgetSettings(newWidget)
    setWidgetDialogMode("create")
    setPendingCreatedWidgetId(newWidget.id)
    setSettingsDialogOpen(true)
  }

  const handleClearWidgets = () => {
    setClearWidgetsDialogOpen(true)
  }

  const confirmClearWidgets = () => {
    clearAllWidgets()
    setClearWidgetsDialogOpen(false)
  }

  // Available data types for finance widgets
  const availableDataTypes = [
    { value: DataType.TOTAL_ITEMS, label: "Total Invoices" },
    { value: DataType.REVENUE, label: "Revenue" },
    { value: DataType.EXPENSES, label: "Expenses" },
    { value: DataType.PROFIT, label: "Profit" },
    { value: DataType.CASH_FLOW, label: "Cash Flow" },
    { value: DataType.OUTSTANDING_INVOICES, label: "Outstanding Invoices" },
    { value: DataType.PROFIT_MARGIN, label: "Profit Margin" },
    { value: DataType.BUDGET_VARIANCE, label: "Budget Variance" },
    { value: DataType.CASH_FLOW_ANALYSIS, label: "Cash Flow Analysis" },
    { value: DataType.REVENUE_BY_CUSTOMER, label: "Revenue by Customer" },
    { value: DataType.EXPENSE_BREAKDOWN, label: "Expense Breakdown" },
    { value: DataType.BUDGET_PERFORMANCE, label: "Budget Performance" },
  ]

  const cardDataTypes = [
    { value: DataType.REVENUE, label: "Sales" },
    { value: DataType.BUDGET_VARIANCE, label: "Budget Variance" },
    { value: DataType.EXPENSES, label: "Expenses" },
    { value: DataType.PROFIT, label: "Profit" },
    { value: DataType.TOTAL_ITEMS, label: "Invoices" },
  ]

  if (!companyState.companyID) {
    return <LocationPlaceholder />
  }

  return (
    <Box sx={{ width: "100%" }}>
      {financeState.error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => {}}>
          {financeState.error}
        </Alert>
      )}
      {/* Dashboard Header */}
      <DashboardHeader
        title="Finance Dashboard"
        subtitle="Finance Dashboard"
        canEdit={hasPermission("finance", "dashboard", "edit")}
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
            label: "Add Widget",
            onClick: handleCreateWidget,
            permission: hasPermission("finance", "dashboard", "edit"),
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
        {dashboardState.widgets.map((widget) => (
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
                data={getWidgetData(widget)}
                onSettingsOpen={handleOpenWidgetSettings}
                onRemove={removeWidget}
                isEditing={isEditing}
              />
            </Box>
          </Rnd>
        ))}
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

      {/* Widget Settings Dialog */}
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

export default FinanceDashboard
