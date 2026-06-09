"use client"

import type React from "react"
import { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from "react"
import {
  Box,
  Typography,
  IconButton,
  Table as MuiTable,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from "@mui/material"
import { alpha, useTheme } from "@mui/material/styles"
import {
  Settings as SettingsIcon,
  Delete as DeleteIcon,
  KeyboardArrowUp as KeyboardArrowUpIcon,
  KeyboardArrowDown as KeyboardArrowDownIcon,
} from "@mui/icons-material"
import { Bar, Doughnut, Line, Pie } from "react-chartjs-2"
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  Tooltip as ChartTooltip,
  Legend,
  Filler,
} from "chart.js"
import { DataGrid } from "@mui/x-data-grid"
import { type DynamicWidgetProps, WidgetType, DataType, type DataSeries } from "../../types/WidgetTypes"
import AnimatedCounter from "./AnimatedCounter"
import { Icon } from "@iconify/react"
import { useTouchInteractions } from "../../hooks/useTouchInteractions"
import { getCurrencyPrefix, formatValueByDataType, isCurrencyDataType } from "../../utils/currencyUtils"
import SimpleCalculatorWidget from "../tools/SimpleCalculatorWidget"
import EmptyCardState from "../dashboard/cards/EmptyCardState"
import AutoFitText from "./AutoFitText"
import { themeConfig } from "../../../theme/AppTheme"
import { format as formatDateFns } from "date-fns"

// Register ChartJS components
/* ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  ChartTooltip,
  Legend,
  Filler,
);

*/

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  ArcElement,
  Title,
  ChartTooltip,
  Legend,
  Filler,
)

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

const LEGACY_AUTO_SERIES_PALETTE = [
  themeConfig.brandColors.navy,
  themeConfig.colors.success.main,
  themeConfig.colors.warning.main,
  themeConfig.colors.error.main,
] as const

const CARD_DATA_BLUE_PALETTE = [
  "#19B9E6",
  "#1E88E5",
  "#0F5C8B",
  "#44C3E4",
  "#20A0EA",
  "#0C4E77",
] as const

/** UK-style short dates for simple row tables (matches pivot `normalizeDateLabel` behaviour). */
function normalizeSimpleTableDateUk(raw: string): string {
  const s = String(raw || "").trim()
  if (!s) return ""
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1].slice(-2)}`
  const slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/)
  if (slash) {
    const a = Number(slash[1])
    const b = Number(slash[2])
    const looksUS = a >= 1 && a <= 12 && b > 12 && b <= 31
    const dd = String(looksUS ? b : a).padStart(2, "0")
    const mm = String(looksUS ? a : b).padStart(2, "0")
    const yy = slash[3].length === 4 ? slash[3].slice(-2) : slash[3].padStart(2, "0")
    return `${dd}/${mm}/${yy}`
  }
  try {
    const d = new Date(s)
    if (Number.isFinite(d.getTime())) return formatDateFns(d, "dd/MM/yy")
  } catch {
    /* ignore */
  }
  return s
}

function normalizeWidgetChartType(widget: any): WidgetType {
  const rawType = String(widget?.type ?? "").trim()
  const type = rawType.toLowerCase()

  // Common legacy/non-enum widget types
  if (type === "stat" || type === "kpi" || type === "metric" || type === "number") return WidgetType.CARD
  if (type === "kpicard" || type === "dashboardcard" || type === "card") return WidgetType.CARD
  if (type === "table" || type === "datagrid" || type === "grid") return WidgetType.TABLE
  if (type === "calculator") return WidgetType.CALCULATOR
  if (type === "barchart" || type === "bar") return WidgetType.BAR_CHART
  if (type === "linechart" || type === "line") return WidgetType.LINE_CHART
  if (type === "piechart" || type === "pie") return WidgetType.PIE_CHART
  if (type === "donutchart" || type === "donut" || type === "doughnut") return WidgetType.DONUT_CHART
  if (type === "areachart" || type === "area") return WidgetType.AREA_CHART
  if (type === "stackedbarchart") return WidgetType.STACKED_BAR_CHART
  if (type === "stackedareachart") return WidgetType.STACKED_AREA_CHART
  if (type === "multipleserieslinechart" || type === "multiserieslinechart") return WidgetType.MULTIPLE_SERIES_LINE_CHART
  if (type === "multipleseriesbarchart" || type === "multiseriesbarchart") return WidgetType.MULTIPLE_SERIES_BAR_CHART

  // New/legacy chart variants that this renderer doesn't natively support.
  // Fallback to a bar chart instead of breaking the widget.
  if (
    type === "radarchart" ||
    type === "scatterchart" ||
    type === "bubblechart" ||
    type === "heatmap" ||
    type === "gauge" ||
    type === "funnelchart" ||
    type === "waterfallchart" ||
    type === "candlestickchart" ||
    type === "calendarheatmap" ||
    type === "treemap" ||
    type === "sankeydiagram" ||
    type === "networkdiagram" ||
    type === "polarchart" ||
    type.endsWith("chart")
  ) {
    return WidgetType.BAR_CHART
  }

  // Legacy widgets used `type: "chart"` plus `chartType` / `displayType` strings.
  if (rawType === WidgetType.CHART || type === "chart") {
    const chartType = String(widget?.chartType || widget?.displayType || "bar").toLowerCase()
    if (chartType === "bar") return WidgetType.BAR_CHART
    if (chartType === "line") return WidgetType.LINE_CHART
    if (chartType === "pie") return WidgetType.PIE_CHART
    if (chartType === "donut" || chartType === "doughnut") return WidgetType.DONUT_CHART
    if (chartType === "area") return WidgetType.AREA_CHART
    if (chartType === "multiline" || chartType === "multi_line" || chartType === "multi") {
      return WidgetType.MULTIPLE_SERIES_LINE_CHART
    }
    return WidgetType.BAR_CHART
  }

  return widget?.type as WidgetType
}

// Chart.js's built-in legend allocates a fixed slab of the canvas to draw
// labels into. When a pie/donut has many slices (or long category names) that
// slab either truncates entries silently or eats so much chart area that the
// pie shrinks to nothing. This is a small, presentational HTML legend we
// render BESIDE the chart so the labels can scroll vertically with up/down
// arrow controls when they don't all fit at once.
const ScrollableChartLegend: React.FC<{
  items: { label: string; color: string }[]
  textColor: string
  mutedTextColor: string
  fontSize: number
}> = ({ items, textColor, mutedTextColor, fontSize }) => {
  const listRef = useRef<HTMLDivElement>(null)
  const [canScrollUp, setCanScrollUp] = useState(false)
  const [canScrollDown, setCanScrollDown] = useState(false)

  const updateScrollState = useCallback(() => {
    const el = listRef.current
    if (!el) {
      setCanScrollUp(false)
      setCanScrollDown(false)
      return
    }
    // 1px tolerance for sub-pixel scroll positions on hi-DPI displays.
    setCanScrollUp(el.scrollTop > 1)
    setCanScrollDown(el.scrollTop + el.clientHeight < el.scrollHeight - 1)
  }, [])

  useLayoutEffect(() => {
    updateScrollState()
  }, [items, updateScrollState])

  useEffect(() => {
    const el = listRef.current
    if (!el || typeof ResizeObserver === "undefined") return
    const obs = new ResizeObserver(() => updateScrollState())
    obs.observe(el)
    return () => obs.disconnect()
  }, [updateScrollState])

  const scrollBy = (delta: number) => {
    const el = listRef.current
    if (!el) return
    el.scrollBy({ top: delta, behavior: "smooth" })
  }

  // Step ≈ two rows so each click advances visibly without scrolling past
  // the next item the user wanted to read.
  const step = Math.max(36, Math.round(fontSize * 3))

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        height: "100%",
        minHeight: 0,
        gap: 0.25,
      }}
    >
      <IconButton
        size="small"
        disableRipple
        onClick={() => scrollBy(-step)}
        aria-label="Scroll legend up"
        sx={{
          alignSelf: "center",
          py: 0,
          height: 18,
          width: 24,
          borderRadius: 0.5,
          color: mutedTextColor,
          visibility: canScrollUp ? "visible" : "hidden",
          "&:hover": { color: textColor },
        }}
      >
        <KeyboardArrowUpIcon fontSize="small" />
      </IconButton>
      <Box
        ref={listRef}
        onScroll={updateScrollState}
        sx={{
          flexGrow: 1,
          minHeight: 0,
          overflowY: "auto",
          overflowX: "hidden",
          pr: 0.5,
          "&::-webkit-scrollbar": { width: 4 },
          "&::-webkit-scrollbar-thumb": {
            backgroundColor: alpha(textColor, 0.18),
            borderRadius: 2,
          },
          "&::-webkit-scrollbar-track": { backgroundColor: "transparent" },
        }}
      >
        {items.map((it, i) => (
          <Box
            key={`${it.label}-${i}`}
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 0.75,
              py: 0.4,
              fontSize: `${fontSize}px`,
              color: textColor,
              lineHeight: 1.2,
            }}
          >
            <Box
              sx={{
                width: Math.max(10, fontSize * 0.9),
                height: Math.max(10, fontSize * 0.9),
                borderRadius: "3px",
                backgroundColor: it.color,
                flexShrink: 0,
              }}
            />
            <Box
              title={it.label}
              sx={{
                flexGrow: 1,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {it.label}
            </Box>
          </Box>
        ))}
      </Box>
      <IconButton
        size="small"
        disableRipple
        onClick={() => scrollBy(step)}
        aria-label="Scroll legend down"
        sx={{
          alignSelf: "center",
          py: 0,
          height: 18,
          width: 24,
          borderRadius: 0.5,
          color: mutedTextColor,
          visibility: canScrollDown ? "visible" : "hidden",
          "&:hover": { color: textColor },
        }}
      >
        <KeyboardArrowDownIcon fontSize="small" />
      </IconButton>
    </Box>
  )
}

const DynamicWidget: React.FC<DynamicWidgetProps> = ({ widget, data, onSettingsOpen, onRemove, isEditing = false }) => {
  const theme = useTheme()
  const [chartData, setChartData] = useState<any>(null)
  const chartRef = useRef<any>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const lastUsableDataRef = useRef<any>(null)
  const lastRenderableChartDataRef = useRef<any>(null)
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 })
  const effectiveWidgetType = useMemo(() => normalizeWidgetChartType(widget as any), [widget])
  // Some older saved widget layouts may omit `dataSeries`; normalize so the widget never crashes.
  const dataSeries = useMemo<DataSeries[]>(() => {
    return Array.isArray((widget as any)?.dataSeries) ? (widget as any).dataSeries : []
  }, [(widget as any)?.dataSeries])
  // Some saved widget configs may omit colors; normalize to prevent crashes
  const hasExplicitWidgetSeriesPalette = useMemo(() => {
    const series = (widget as any)?.colors?.series
    if (!Array.isArray(series) || series.length === 0) return false
    return series.some(
      (value: any) =>
        !LEGACY_AUTO_SERIES_PALETTE.some(
          (legacy) => String(legacy || "").trim().toLowerCase() === String(value || "").trim().toLowerCase(),
        ),
    )
  }, [widget])
  const widgetColors = useMemo(() => {
    const c = (widget as any)?.colors
    return {
      background: c?.background || themeConfig.brandColors.offWhite,
      text: c?.text || themeConfig.brandColors.navy,
      title: c?.title || c?.text || themeConfig.brandColors.navy,
      border: c?.border || themeConfig.colors.divider,
      series:
        hasExplicitWidgetSeriesPalette && Array.isArray(c?.series) && c.series.length > 0
          ? c.series
          : [...COOL_DATA_FALLBACK_PALETTE],
    }
  }, [hasExplicitWidgetSeriesPalette, widget])

  const isLegacyAutoSeriesColor = (color?: string | null) => {
    const normalized = String(color || "").trim().toLowerCase()
    return normalized !== "" && LEGACY_AUTO_SERIES_PALETTE.some((value) => String(value || "").trim().toLowerCase() === normalized)
  }

  const hasExplicitNonLegacyColor = (color?: string | null) => {
    const normalized = String(color || "").trim()
    return normalized !== "" && !isLegacyAutoSeriesColor(normalized)
  }

  const resolveSeriesColor = (color: any, index: number) => {
    const direct = String(color || "").trim()
    if (direct && (hasExplicitWidgetSeriesPalette || !isLegacyAutoSeriesColor(direct))) return direct
    return String(widgetColors.series[index % widgetColors.series.length] || themeConfig.brandColors.navy)
  }

  const resolveCategoricalColor = (color: any, index: number) => {
    if (Array.isArray(color)) return resolveSeriesColor(color[index], index)
    return hasExplicitNonLegacyColor(color) ? String(color).trim() : resolveSeriesColor(undefined, index)
  }

  const resolveCardAccentColor = (color: any, index: number) => {
    const direct = String(color || "").trim()
    if (direct && !isLegacyAutoSeriesColor(direct)) return direct
    return String(CARD_DATA_BLUE_PALETTE[index % CARD_DATA_BLUE_PALETTE.length])
  }

  const hasUsableWidgetData = (value: any) => {
    if (!value || typeof value !== "object") return false
    if (Array.isArray(value.history) && value.history.length > 0) return true
    if (Array.isArray(value.data) && value.data.length > 0) return true
    if (
      value.breakdownChartData &&
      Array.isArray(value.breakdownChartData.labels) &&
      value.breakdownChartData.labels.length > 0
    ) {
      return true
    }
    return Object.keys(value).some((key) => key !== "history" && key !== "data" && key !== "breakdownChartData")
  }

  const hasRenderableChartData = (value: any) =>
    Boolean(value?.labels?.length) &&
    Array.isArray(value?.datasets) &&
    value.datasets.some((ds: any) => Array.isArray(ds?.data) && ds.data.length > 0)

  const effectiveData = hasUsableWidgetData(data) ? data : lastUsableDataRef.current

  if (hasUsableWidgetData(data)) {
    lastUsableDataRef.current = data
  }

  // Touch interaction for long press to open settings
  const { handleTouchStart: onTouchStart, onTouchMove: onTouchMoveRaw, onTouchEnd, isLongPress } = useTouchInteractions({
    longPressDelay: 800,
    moveThreshold: 10,
  })

  const formatCompactDisplayValue = (
    rawValue: number,
    mode: "price" | "quantity" | "percentage" | "score",
    dataType?: DataType,
    decimals = 0,
    suffix = "",
    prefix = "",
  ) => {
    if (!Number.isFinite(rawValue)) return "0"
    if (mode === "price") return formatValueByDataType(rawValue, String(dataType || ""))
    if (mode === "percentage") return `${rawValue.toFixed(Math.max(decimals, 1))}%`
    if (mode === "score") return `${rawValue.toFixed(Math.max(decimals, 1))}`
    return `${prefix}${rawValue.toLocaleString("en-GB", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}${suffix}`
  }

  // Update container size on resize (drives responsive layout).
  useLayoutEffect(() => {
    if (!containerRef.current) return

    const updateSize = () => {
      if (containerRef.current) {
        setContainerSize({
          width: containerRef.current.offsetWidth,
          height: containerRef.current.offsetHeight,
        })
      }
    }

    updateSize()

    const resizeObserver = new ResizeObserver(updateSize)
    resizeObserver.observe(containerRef.current)
    window.addEventListener("resize", updateSize)

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener("resize", updateSize)
    }
  }, [])

  type TimeLabelUnit = "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "unknown"

  const parseDateSafe = (raw: string): Date | null => {
    try {
      const d = new Date(raw)
      return Number.isFinite(d.getTime()) ? d : null
    } catch {
      return null
    }
  }

  const inferTimeLabelUnit = (rawLabels: any[]): TimeLabelUnit => {
    const labels = (rawLabels || []).map((l) => String(l ?? "")).filter(Boolean)
    if (labels.length < 2) return "unknown"
    const dates = labels.map(parseDateSafe).filter(Boolean) as Date[]
    if (dates.length < 2) return "unknown"

    const diffs = []
    for (let i = 1; i < dates.length; i++) {
      const a = dates[i - 1].getTime()
      const b = dates[i].getTime()
      const d = Math.abs(b - a)
      if (Number.isFinite(d) && d > 0) diffs.push(d)
    }
    if (diffs.length === 0) return "unknown"
    diffs.sort((a, b) => a - b)
    const mid = diffs[Math.floor(diffs.length / 2)]

    const hour = 1000 * 60 * 60
    const day = hour * 24
    const week = day * 7

    if (mid <= day * 0.95) return "hourly"
    if (mid <= day * 2.2) return "daily"
    if (mid <= week * 1.4) return "weekly"
    if (mid <= day * 45) return "monthly"
    return "yearly"
  }

  // Helper function to format dates for compact display
  const formatDateLabel = (
    dateString: string,
    hint?: { labelsCount?: number; unit?: TimeLabelUnit },
  ): string => {
    try {
      const date = parseDateSafe(dateString)
      if (!date) return dateString

      const labelsCount = hint?.labelsCount ?? 0
      const unit = hint?.unit || "unknown"

      if (unit === "hourly") return formatDateFns(date, "HH") // 00-23
      if (unit === "daily") return formatDateFns(date, "d") // 1..31
      if (unit === "monthly") return labelsCount > 12 ? formatDateFns(date, "MMM yy") : formatDateFns(date, "MMM")
      if (unit === "yearly") return formatDateFns(date, "yyyy")

      if (unit === "weekly") {
        // A weekly point uses its date as the start of the range.
        const start = new Date(date)
        const end = new Date(date)
        end.setDate(end.getDate() + 6)
        const startMon = formatDateFns(start, "MMM")
        const endMon = formatDateFns(end, "MMM")
        const startY = formatDateFns(start, "yy")
        const endY = formatDateFns(end, "yy")

        if (startY !== endY) return `${formatDateFns(start, "d MMM yy")}-${formatDateFns(end, "d MMM yy")}`
        if (startMon !== endMon) return `${formatDateFns(start, "d MMM")}-${formatDateFns(end, "d MMM")}`
        return `${formatDateFns(start, "d")}-${formatDateFns(end, "d")} ${endMon}`
      }

      // Fallback if unit couldn't be inferred
      // Prefer day-of-month for small sets, month for bigger.
      if (labelsCount > 0 && labelsCount <= 31) return formatDateFns(date, "d")
      return formatDateFns(date, "MMM")
    } catch {
      return dateString
    }
  }

  const normalizeRuntimeDataType = (dt?: any): DataType | undefined => {
    const v = String(dt || "")
    if (v === "itemsSummary" || v === "invoice" || v === "invoices") return DataType.TOTAL_ITEMS
    if (v === "timeOff" || v === "timeOffRequests" || v === "holidays" || v === "holidayRequests") return DataType.TIME_OFF_REQUESTS
    if (v === "cancellations" || v === "cancelledBookings" || v === "bookingCancellations") return DataType.CANCELLATION_ANALYSIS
    if (v === "noShows" || v === "noShowBookings" || v === "noshows" || v === "bookingNoShows") return DataType.NO_SHOW_ANALYSIS
    if (v === "sales") return DataType.REVENUE
    if (v === "expense" || v === "expenses") return DataType.EXPENSES
    if (v === "budget" || v === "budgetVariance" || v === "budgetvariance") return DataType.BUDGET_VARIANCE
    return dt as DataType | undefined
  }

  const getFallbackNumeric = (value: any): number => {
    if (typeof value === "number" && Number.isFinite(value)) return value
    if (typeof value === "string") {
      const parsed = Number(value)
      return Number.isFinite(parsed) ? parsed : 0
    }
    if (!value || typeof value !== "object") return 0

    const numericEntry = Object.entries(value).find(
      ([key, raw]) => key !== "id" && typeof raw === "number" && Number.isFinite(raw),
    )

    return numericEntry ? Number(numericEntry[1]) || 0 : 0
  }

  const getValueForDisplayMode = (value: any, mode: "price" | "quantity" | "percentage" | "score"): number => {
    if (!value) return 0

    if (mode === "price") {
      return (
        Number(
          value.price ??
            value.value ??
            value.amount ??
            value.cost ??
            value.revenue ??
            value.profit ??
            value.expenses ??
            value.actual ??
            value.budgeted ??
            value.variance ??
            value.net,
        ) || getFallbackNumeric(value)
      )
    }

    if (mode === "percentage") {
      return (
        Number(
          value.percentage ??
            value.rate ??
            value.completion ??
            value.utilization ??
            value.margin ??
            value.conversion ??
            value.growth,
        ) || getFallbackNumeric(value)
      )
    }

    if (mode === "score") {
      return Number(value.score ?? value.value ?? value.benchmark ?? value.average ?? value.rating) || getFallbackNumeric(value)
    }

    return (
      Number(
        value.quantity ??
          value.count ??
          value.value ??
          value.bookings ??
          value.employees ??
          value.transactions ??
          value.items ??
          value.present ??
          value.active ??
          value.waitlisted ??
          value.converted,
      ) || getFallbackNumeric(value)
    )
  }

  const getCategoricalLabel = (item: any, index?: number): string => {
    const keys = [
      "label",
      "name",
      "category",
      "supplier",
      "customer",
      "department",
      "employee",
      "table",
      "hour",
      "day",
      "month",
      "source",
      "segment",
      "stage",
      "role",
      "course",
      "account",
      "contact",
      "type",
      // Prefer booking type fields before generic `item` (preorder / line-item noise on booking-shaped rows).
      "bookingType",
      "bookingTypeName",
      "location",
      "status",
      "reason",
      "item",
      "tracking",
      "tag",
      "device",
      "paymentType",
      "subcategory",
      "salesDivision",
      "ratio",
      "period",
    ]

    for (const key of keys) {
      const raw = item?.[key]
      if (raw !== undefined && raw !== null && String(raw).trim() !== "") return String(raw)
    }

    const firstStringEntry = Object.entries(item || {}).find(([, raw]) => typeof raw === "string" && raw.trim() !== "")
    if (firstStringEntry) return String(firstStringEntry[1])

    return `Item ${Number(index ?? 0) + 1}`
  }

  // Process data for charts
  useEffect(() => {
    if (!effectiveData || !widget) {
      return
    }

    const processChartData = () => {
      try {
        const sourceData = effectiveData
        /** Per-row color from data (e.g. stock taxonomy); else default categorical palette (stable). */
        const pickCategoricalColor = (item: any, index: number): string => {
          const direct = String(item?.color ?? item?.colour ?? "").trim()
          if (direct) return direct
          const labelKey = getCategoricalLabel(item, index)
          const wid = String((widget as any)?.id ?? "")

          // Default categorical palette for items without explicit colors (statuses/categories/etc).
          // Intentionally cool-toned to match the product look & feel.
          const DEFAULT_CATEGORICAL_PALETTE = [...COOL_DATA_FALLBACK_PALETTE]

          let h = 2166136261 ^ (index * 0x9e3779b9)
          for (let i = 0; i < labelKey.length; i++) {
            h ^= labelKey.charCodeAt(i)
            h = Math.imul(h, 16777619)
          }
          for (let i = 0; i < wid.length; i++) {
            h ^= wid.charCodeAt(i)
            h = Math.imul(h, 0x85ebca6b)
          }
          const palette = DEFAULT_CATEGORICAL_PALETTE
          if (Array.isArray(palette) && palette.length > 0) {
            const ix = (h >>> 0) % palette.length
            return String(palette[ix] || themeConfig.brandColors.navy)
          }
          const hue = (h >>> 0) % 360
          const hue2 = (hue + Math.round(index * 137.508) + index * 23) % 360
          return `hsl(${hue2} 58% 52%)`
        }

        const getSeriesValue = (item: any, series: any) => {
          const dt = series?.dataType
          const optKey = typeof series?.dataOption === "string" ? series.dataOption : undefined
          const mode = series?.displayMode as "price" | "quantity" | "percentage" | "score"
          const base = dt ? item?.[dt] : null
          const bucket = optKey ? base?.options?.[optKey] || base : base
          if (!bucket) return 0
          return getValueForDisplayMode(bucket, mode)
        }

      switch (effectiveWidgetType) {
        case WidgetType.BAR_CHART:
        case WidgetType.MULTIPLE_SERIES_BAR_CHART:
        case WidgetType.STACKED_BAR_CHART:
          // Handle both history and data arrays for bar charts
          const barLabels =
            sourceData.history?.map((item: any) => String(item?.date ?? "")) ||
            sourceData.data?.map((item: any, index: number) => getCategoricalLabel(item, index)) ||
            []
          
          return {
            labels: barLabels,
            datasets: dataSeries
              .filter((series) => series.visible)
              .map((series, seriesIndex) => {
                const dataArray = sourceData.history || sourceData.data || []
                if (!Array.isArray(dataArray)) {
                  return {
                    label: series.label || series.dataType,
                    data: [],
                    backgroundColor: resolveSeriesColor(series.color, seriesIndex),
                    borderColor: resolveSeriesColor(series.color, seriesIndex),
                    borderWidth: 1,
                  }
                }
                
                const chartData = dataArray.map((item: any) => {
                  let value = 0
                  
                  // For category/supplier data (data.data format)
                  if (sourceData.data) {
                    value = getValueForDisplayMode(item, series.displayMode || "quantity")
                  } else {
                    // For history data (data.history format)
                    value = getSeriesValue(item, series)
                  }
                  
                  // silent
                  return value;
                })
                
                const categoricalPalette = Boolean(sourceData.data) && dataArray.length > 0
                return {
                  label: series.label || series.dataType,
                  data: chartData,
                  backgroundColor: categoricalPalette
                    ? dataArray.map((item: any, i: number) => alpha(pickCategoricalColor(item, i), 0.75))
                    : resolveSeriesColor(series.color, seriesIndex),
                  borderColor: categoricalPalette
                    ? dataArray.map((item: any, i: number) => pickCategoricalColor(item, i))
                    : resolveSeriesColor(series.color, seriesIndex),
                  borderWidth: 1,
                }
              }),
          }

        case WidgetType.LINE_CHART:
        case WidgetType.MULTIPLE_SERIES_LINE_CHART:
        case WidgetType.AREA_CHART:
        case WidgetType.STACKED_AREA_CHART:
          // For line charts, we primarily use history data (time series)
          const lineLabels = sourceData.history?.map((item: any) => String(item?.date ?? "")) || []
          
          return {
            labels: lineLabels,
            datasets: dataSeries
              .filter((series) => series.visible)
              .map((series, seriesIndex) => {
                const dataArray = sourceData.history || []
                if (!Array.isArray(dataArray)) {
                  // silent
                  return {
                    label: series.label || series.dataType,
                    data: [],
                    borderColor: resolveSeriesColor(series.color, seriesIndex),
                    backgroundColor: alpha(resolveSeriesColor(series.color, seriesIndex), 0.12),
                    borderWidth: 2,
                    tension: 0.4,
                  }
                }
                
                const chartData = dataArray.map((item: any) => {
                  let value = 0
                  
                  // For history data (data.history format)
                  value = getSeriesValue(item, series)
                  
                  return value || 0
                })
                
                return {
                  label: series.label || series.dataType,
                  data: chartData,
                  borderColor:
                    resolveSeriesColor(series.color, seriesIndex),
                  backgroundColor: alpha(
                    resolveSeriesColor(series.color, seriesIndex),
                    0.12,
                  ),
                  borderWidth: 2,
                  tension: 0.4,
                  fill:
                    effectiveWidgetType === WidgetType.AREA_CHART ||
                    effectiveWidgetType === WidgetType.STACKED_AREA_CHART ||
                    widget.chartType === "area",
                  pointRadius: 3,
                  pointHoverRadius: 5,
                }
              }),
          }

        case WidgetType.PIE_CHART:
        case WidgetType.DONUT_CHART:
          // Prefer explicit breakdown data if provided by the data source.
          // This avoids "duplicated" pies when a widget has both `breakdownChartData` and `history/data`.
          const breakdownChartData = (sourceData as any)?.breakdownChartData
          if (breakdownChartData && Array.isArray(breakdownChartData.labels) && Array.isArray(breakdownChartData.datasets)) {
            const ds0 = breakdownChartData.datasets[0]
            const isPieLike =
              breakdownChartData.datasets.length === 1 &&
              Array.isArray(ds0?.data) &&
              ds0.data.length === breakdownChartData.labels.length

            if (isPieLike) {
              const sliceColors = breakdownChartData.labels.map((_label: any, index: number) =>
                resolveCategoricalColor(ds0?.backgroundColor || ds0?.borderColor, index),
              )
              return {
                ...breakdownChartData,
                datasets: [
                  {
                    ...ds0,
                    backgroundColor: sliceColors,
                    borderColor: ds0?.borderColor || alpha(widgetColors.border, 0.25),
                    borderWidth: typeof ds0?.borderWidth === "number" ? ds0.borderWidth : 1,
                  },
                ],
              }
            }

            // Common alternate breakdown shape: N datasets with a single value each.
            const singleValueDatasets =
              breakdownChartData.datasets.length > 1 &&
              breakdownChartData.datasets.every((d: any) => Array.isArray(d?.data) && d.data.length === 1)

            if (singleValueDatasets) {
              return {
                labels: breakdownChartData.datasets.map((d: any, i: number) => String(d?.label || breakdownChartData.labels?.[i] || `Segment ${i + 1}`)),
                datasets: [
                  {
                    data: breakdownChartData.datasets.map((d: any) => Number(d?.data?.[0]) || 0),
                    backgroundColor: breakdownChartData.datasets.map(
                      (d: any, i: number) => resolveCategoricalColor(d?.backgroundColor || d?.borderColor, i),
                    ),
                    borderColor: alpha(widgetColors.border, 0.25),
                    borderWidth: 1,
                  },
                ],
              }
            }
          }

          if (Array.isArray(sourceData.data) && sourceData.data.length > 0) {
            const pieLabels = sourceData.data.map((item: any, index: number) => getCategoricalLabel(item, index))
            const visibleSeries = dataSeries.filter((series) => series.visible)
            const primaryMode = (visibleSeries[0]?.displayMode || widget.displayMode || "quantity") as
              | "price"
              | "quantity"
              | "percentage"
              | "score"

            // If the "categories" are actually dates (daily buckets), aggregate into one chunk for the period.
            // This keeps pie charts as a period summary rather than one slice per day.
            const dateishCount = pieLabels.filter((l: any) => {
              const raw = String(l ?? "")
              return /\d{4}-\d{2}-\d{2}/.test(raw) || /\d{2}\/\d{2}\/\d{4}/.test(raw) || /T\d{2}:\d{2}/.test(raw)
            }).length
            const mostlyDates = dateishCount >= Math.max(2, Math.floor(pieLabels.length * 0.6))
            if (mostlyDates) {
              const total = sourceData.data.reduce((sum: number, item: any) => sum + (getValueForDisplayMode(item, primaryMode) || 0), 0)
              return {
                labels: ["Total"],
                datasets: [
                  {
                    data: [total],
                    backgroundColor: [resolveSeriesColor(undefined, 0)],
                    borderColor: alpha(widgetColors.border, 0.25),
                    borderWidth: 1,
                  },
                ],
              }
            }

            return {
              labels: pieLabels,
              datasets: [
                {
                  data: sourceData.data.map((item: any) => getValueForDisplayMode(item, primaryMode)),
                  backgroundColor: sourceData.data.map((item: any, index: number) => pickCategoricalColor(item, index)),
                  borderColor: alpha(widgetColors.border, 0.25),
                  borderWidth: 1,
                },
              ],
            }
          }

          // For pie charts, we need to aggregate data differently
          const pieData = dataSeries
            .filter((series) => series.visible)
            .map((series) => {
              // Handle both history and data arrays
              const dataArray = sourceData.history || sourceData.data || []
              
              // Ensure dataArray is actually an array
              if (!Array.isArray(dataArray)) {
                // silent
                return {
                  label: series.label || series.dataType,
                  value: 0,
                }
              }
              
              // Sum up all values for this series
              const total = dataArray.reduce((sum: number, item: any) => {
                let value = 0
                
                // For category/supplier data (data.data format)
                if (sourceData.data) {
                  value = getValueForDisplayMode(item, series.displayMode || "quantity")
                } else {
                  // For history data (data.history format)
                  value = getSeriesValue(item, series)
                }
                
                return sum + (value || 0)
              }, 0)

              return {
                label: series.label || series.dataType,
                value: total,
              }
            })

          return {
            labels: pieData.map((item) => item.label),
            datasets: [
              {
                data: pieData.map((item) => item.value),
                backgroundColor: dataSeries
                  .filter((series) => series.visible)
                  .map(
                    (series, seriesIndex) =>
                      resolveSeriesColor(series.color, seriesIndex),
                  ),
                borderColor: widgetColors.border || themeConfig.brandColors.offWhite,
                borderWidth: 2,
              },
            ],
          }

        default:
          return null
      }
      } catch (error) {
        // silent
        return null
      }
    }

    const nextChartData = processChartData()
    if (hasRenderableChartData(nextChartData)) {
      lastRenderableChartDataRef.current = nextChartData
      setChartData(nextChartData)
      return
    }
    if (!lastRenderableChartDataRef.current) {
      setChartData(nextChartData)
    }
  }, [effectiveData, widget, dataSeries, widgetColors.series, widgetColors.border, effectiveWidgetType])

  // Handle long press to open settings
  useEffect(() => {
    if (isLongPress && isEditing && onSettingsOpen) {
      onSettingsOpen(widget.id)
    }
  }, [isLongPress, isEditing, onSettingsOpen, widget.id])

  // Render different widget types
  const renderWidget = () => {
    if (!widget) return null

        // Shared title sizing used by every widget kind (cards, charts, tables, default).
        // Goal: every widget title renders at the SAME target size (16px) by default,
        // and AutoFitText only shrinks it (down to 10px) when the text physically
        // wouldn't fit in the available space. That way adjacent widgets — a card
        // next to a chart next to a table — all read at the same visual rhythm.
        const widgetTitleMinPx = 10
        const widgetTitleMaxPx = 16

        // Two-tier text hierarchy across every widget:
        //   - Data text (table headers/cells, axis tick labels, card values,
        //     breakdown segment numbers) stays in `widgetColors.text` (navy)
        //     so the actual numbers always read at full strength.
        //   - Supporting text (widget titles, comparison chips, breakdown
        //     segment captions, small footnote labels) uses this muted grey
        //     so they recede behind the data.
        const widgetMutedTextColor = alpha(widgetColors.text || themeConfig.brandColors.navy, 0.55)

    switch (effectiveWidgetType) {
      case WidgetType.CARD:
      case WidgetType.STAT: // legacy
      case WidgetType.DASHBOARD_CARD: // legacy
      case WidgetType.KPI_CARD: // legacy
        let value = 0
        let hasValidData = false
        const legacyCardType = String((widget as any)?.cardType || "")

        const fallbackIconFromLegacyType = (t: string): string | undefined => {
          switch (t) {
            case "sales":
              return "mdi:cash-register"
            case "inventory":
              return "mdi:package-variant-closed"
            case "alerts":
              return "mdi:alert-circle-outline"
            case "performance":
              return "mdi:chart-line"
            default:
              return undefined
          }
        }

        const fallbackIconFromDataType = (dt?: DataType): string | undefined => {
          switch (dt) {
            case DataType.SALES:
            case DataType.REVENUE:
            case DataType.PROFIT:
            case DataType.PROFIT_MARGIN:
              return "mdi:cash-register"
            case DataType.STOCK_VALUE:
            case DataType.INVENTORY_VALUE:
            case DataType.TOTAL_ITEMS:
            case DataType.LOW_STOCK_ITEMS:
            case DataType.NO_STOCK_ITEMS:
            case DataType.NEW_STOCK_ITEMS:
              return "mdi:package-variant-closed"
            case DataType.COST_OF_SALES:
            case DataType.PURCHASES:
              return "mdi:tag-outline"
            default:
              return undefined
          }
        }

        const normalizedWidgetDataType = normalizeRuntimeDataType(widget.dataType)

        const resolvedIcon =
          widget.icon || fallbackIconFromLegacyType(legacyCardType) || fallbackIconFromDataType(normalizedWidgetDataType)

        const primarySeries = Array.isArray(dataSeries) && dataSeries.length > 0 ? dataSeries[0] : (undefined as any)
        const dt0 = normalizeRuntimeDataType(primarySeries?.dataType || normalizedWidgetDataType) as any
        const opt0 = typeof (primarySeries as any)?.dataOption === "string" ? (primarySeries as any).dataOption : undefined
        const mode0 = (primarySeries?.displayMode || widget.displayMode || "quantity") as
          | "price"
          | "quantity"
          | "percentage"
          | "score"

        const tryResolveFromTypedBucket = () => {
          if (!data || !dt0) return null
          const base = (data as any)?.[dt0]
          if (typeof base === "number") return Number(base) || 0
          const bucket = opt0 ? base?.options?.[opt0] || base : base
          if (!bucket) return null
          return getValueForDisplayMode(bucket, mode0)
        }

        const typedResolved = tryResolveFromTypedBucket()

        if (!data) {
          value = 0
          hasValidData = false
        } else if (typedResolved !== null) {
          value = typedResolved
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.PREVIOUS_STOCK_VALUE && data.previousStockValue !== undefined) {
          value = data.previousStockValue
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.PREDICTED_STOCK_VALUE && data.predictedStockValue !== undefined) {
          value = data.predictedStockValue
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.STOCK_VALUE && data.totalValue !== undefined) {
          value = data.totalValue
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.STOCK_QUANTITY && data.totalQuantity !== undefined) {
          value = data.totalQuantity
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.STOCK_PROFIT && data.totalProfit !== undefined) {
          value = data.totalProfit
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.TOTAL_ITEMS && data.totalItems !== undefined) {
          value = data.totalItems
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.PROFIT_MARGIN && data.profitMargin !== undefined) {
          value = data.profitMargin
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.LOW_STOCK_ITEMS && data.lowStockItems !== undefined) {
          value = data.lowStockItems
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.NEW_STOCK_ITEMS && data.newStockItems !== undefined) {
          value = data.newStockItems
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.NO_STOCK_ITEMS && data.noStockItems !== undefined) {
          value = data.noStockItems
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.WASTAGE && data.wastage !== undefined) {
          value = data.wastage
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.INVENTORY_VALUE && data.inventoryValue !== undefined) {
          value = data.inventoryValue
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.PURCHASES && data.purchasesValue !== undefined) {
          value = data.purchasesValue
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.SALES && data.totalSalesValue !== undefined) {
          value = data.totalSalesValue
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.COST_OF_SALES && data.totalCostValue !== undefined) {
          value = data.totalCostValue
          hasValidData = true
        } else if (normalizedWidgetDataType === DataType.PROFIT && data.profit !== undefined) {
          value = data.profit
          hasValidData = true
        } else if (widget.dataType === DataType.STOCK_QUANTITY && data.totalQuantity !== undefined) {
          value = data.totalQuantity
          hasValidData = true
        } else if (widget.dataType === DataType.ATTENDANCE && data.attendanceRate !== undefined) {
          value = data.attendanceRate
          hasValidData = true
        } else if (widget.dataType === DataType.PERFORMANCE && data.performanceScore !== undefined) {
          value = data.performanceScore
          hasValidData = true
        } else if (widget.dataType === DataType.TURNOVER && data.turnoverRate !== undefined) {
          value = data.turnoverRate
          hasValidData = true
        } else if (widget.dataType === DataType.RECRUITMENT && data.timeToHire !== undefined) {
          value = data.timeToHire
          hasValidData = true
        } else if (widget.dataType === DataType.TRAINING && data.trainingCompletion !== undefined) {
          value = data.trainingCompletion
          hasValidData = true
        } else if (widget.dataType === DataType.PAYROLL && data.payrollCost !== undefined) {
          value = data.payrollCost
          hasValidData = true
        } else if (widget.dataType === DataType.POS_TRANSACTIONS && data.totalTransactions !== undefined) {
          value = data.totalTransactions
          hasValidData = true
        } else if (widget.dataType === DataType.SALES_BY_DAY && data.dailySales !== undefined) {
          value = data.dailySales
          hasValidData = true
        } else if (widget.dataType === DataType.SALES_BY_HOUR && data.hourlySales !== undefined) {
          value = data.hourlySales
          hasValidData = true
        } else if (widget.dataType === DataType.PAYMENT_METHOD_BREAKDOWN && data.paymentMethods !== undefined) {
          value = data.paymentMethods
          hasValidData = true
        } else if (widget.dataType === DataType.CUSTOMER_ANALYTICS && data.customerAnalytics !== undefined) {
          value = data.customerAnalytics
          hasValidData = true
        } else if (widget.dataType === DataType.TOTAL_BOOKINGS && data.totalBookings !== undefined) {
          value = data.totalBookings
          hasValidData = true
        } else if (widget.dataType === DataType.OCCUPANCY_RATE && data.occupancyRate !== undefined) {
          value = data.occupancyRate
          hasValidData = true
        } else if (widget.dataType === DataType.WAITLIST_ANALYTICS && data.waitlistCount !== undefined) {
          value = data.waitlistCount
          hasValidData = true
        } else if (widget.dataType === DataType.TABLE_UTILIZATION && data.activeTables !== undefined) {
          value = data.activeTables
          hasValidData = true
        } else if (widget.dataType === DataType.BOOKING_TRENDS && data.totalBookings !== undefined) {
          value = data.totalBookings
          hasValidData = true
        } else if (widget.dataType === DataType.SUPPLY_CLIENTS && data.totalSupplyClients !== undefined) {
          value = data.totalSupplyClients
          hasValidData = true
        } else if (widget.dataType === DataType.SUPPLY_ORDERS && data.totalSupplyOrders !== undefined) {
          value = data.totalSupplyOrders
          hasValidData = true
        } else if (widget.dataType === DataType.SUPPLY_DELIVERIES && data.totalSupplyDeliveries !== undefined) {
          value = data.totalSupplyDeliveries
          hasValidData = true
        } else if (widget.dataType === DataType.SUPPLY_ORDERS_DRAFT && data.supplyOrdersDraft !== undefined) {
          value = data.supplyOrdersDraft
          hasValidData = true
        } else if (
          widget.dataType === DataType.SUPPLY_DELIVERIES_IN_TRANSIT &&
          data.supplyDeliveriesInTransit !== undefined
        ) {
          value = data.supplyDeliveriesInTransit
          hasValidData = true
        }

        if (!Number.isFinite(value)) {
          value = 0
          hasValidData = false
        }

        const prefix = getCurrencyPrefix(normalizedWidgetDataType || DataType.STOCK_VALUE)
        const comparison = (data as any)?.comparison as
          | {
              label?: string
              variance?: number
              percentage?: number | null
              displayMode?: "price" | "quantity" | "percentage" | "score"
              dataType?: DataType
            }
          | undefined
        const breakdownChartData = (data as any)?.breakdownChartData as
          | {
              labels?: any[]
              datasets?: Array<{
                label?: string
                data?: any[]
                backgroundColor?: any
                borderColor?: any
              }>
            }
          | undefined
        const comparisonValue = Number(comparison?.variance ?? 0)
        const comparisonLabelOnly =
          comparison &&
          (String((comparison as any)?.target || "") === "top-item" || typeof (comparison as any)?.displayText === "string") &&
          String((comparison as any)?.displayText || comparison?.label || "").trim() !== ""
        const hasComparison = Boolean(comparisonLabelOnly || (comparison && Number.isFinite(comparisonValue)))
        const comparisonTone =
          comparisonLabelOnly
            ? widgetMutedTextColor
            : comparisonValue > 0
            ? themeConfig.colors.success.main
            : comparisonValue < 0
              ? themeConfig.colors.error.main
              : widgetMutedTextColor
        const comparisonSign = comparisonValue > 0 ? "+" : comparisonValue < 0 ? "-" : ""
        const comparisonMode = (comparison?.displayMode || mode0) as any
        const comparisonDataType = (comparison?.dataType || normalizedWidgetDataType || DataType.STOCK_VALUE) as any
        const comparisonText = (() => {
          if (!hasComparison) return ""
          const displayText = String((comparison as any)?.displayText || "").trim()
          if (displayText) return displayText
          if (String((comparison as any)?.target || "") === "top-item" && String(comparison?.label || "").trim()) {
            return String(comparison?.label || "").trim()
          }
          if (typeof comparison?.percentage === "number" && Number.isFinite(comparison.percentage)) {
            const p = Number(comparison.percentage)
            const s = p > 0 ? "+" : p < 0 ? "-" : ""
            return `${s}${Math.abs(p).toFixed(0)}%`
          }
          const absValue = Math.abs(comparisonValue)
          if (comparisonMode === "price") return `${comparisonSign}${formatValueByDataType(absValue, comparisonDataType)}`
          if (comparisonMode === "percentage") return `${comparisonSign}${absValue.toFixed(1)}%`
          if (comparisonMode === "score") return `${comparisonSign}${absValue.toFixed(1)}`
          return `${comparisonSign}${absValue.toLocaleString("en-GB")}`
        })()
        const cardSplitItems = (() => {
          const raw: any = data || {}
          const items: Array<{ key: string; label: string; value: number; fmt: "price" | "quantity" | "percentage" | "score" }> = []

          const gross = getFallbackNumeric(raw.gross ?? raw.grossSales ?? raw.grossRevenue)
          const net = getFallbackNumeric(raw.net ?? raw.netSales ?? raw.netRevenue)
          if (gross > 0 || net > 0) {
            items.push({ key: "gross", label: "Gross", value: gross, fmt: "price" })
            items.push({ key: "net", label: "Net", value: net, fmt: "price" })
          }

          const nNew = getFallbackNumeric(raw.new ?? raw.newCustomers ?? raw.newOrders ?? raw.newItems)
          const existing = getFallbackNumeric(raw.existing ?? raw.existingCustomers ?? raw.repeatCustomers ?? raw.existingOrders)
          if (nNew > 0 || existing > 0) {
            items.push({ key: "new", label: "New", value: nNew, fmt: "quantity" })
            items.push({ key: "existing", label: "Existing", value: existing, fmt: "quantity" })
          }

          const pct = getFallbackNumeric(raw.percentage ?? raw.percent ?? raw.rate)
          if (pct > 0) {
            items.push({ key: "percent", label: "%", value: pct, fmt: "percentage" })
          }

          // keep it compact: at most 3 mini stats
          return items.slice(0, 3)
        })()
        // Any card can opt into the HR-style breakdown bar by providing `breakdownChartData`.
        // We keep the legacy ID allowlist only for a couple of formatting tweaks (e.g. stock profit).
        const legacyBreakdownStatCardIds = [
          "hr-headcount",
          "hr-performance",
          "hr-training",
          "stock-total-items",
          "stock-margin",
          "bookings-total",
          "finance-revenue",
          "finance-expenses",
          "finance-profit",
          "pos-profit",
          "pos-transactions",
          "pos-items",
          "pos-bills",
          // Global dashboard cards reuse the same breakdown-bar chrome.
          "global-revenue",
          "global-profit",
          "global-bookings",
          "global-payroll",
          "global-stock-value",
        ]
        const isBreakdownStatCard = legacyBreakdownStatCardIds.includes(String((widget as any)?.id || ""))
        const breakdownSegments = (() => {
          if (!breakdownChartData || !Array.isArray(breakdownChartData.datasets) || breakdownChartData.datasets.length === 0) return []

          const firstDataset = breakdownChartData.datasets[0]
          const isPieLike = Array.isArray(firstDataset?.data) && Array.isArray(breakdownChartData.labels) && firstDataset.data.length === breakdownChartData.labels.length

          if (isPieLike && breakdownChartData.datasets.length === 1) {
            const values = (firstDataset.data || []).map((entry: any) => Number(entry) || 0)
            const total = values.reduce((sum: number, current: number) => sum + current, 0)
            if (total <= 0) {
              if (!isBreakdownStatCard) return []
              return values.map((_segmentValue: number, index: number) => ({
                label: String(breakdownChartData.labels?.[index] || `Segment ${index + 1}`),
                value: 0,
                percent: 0,
                color: resolveCardAccentColor(
                  Array.isArray(firstDataset.backgroundColor) ? firstDataset.backgroundColor[index] : firstDataset.backgroundColor,
                  index,
                ),
              }))
            }
            return values
              .map((segmentValue: number, index: number) => ({
                label: String(breakdownChartData.labels?.[index] || `Segment ${index + 1}`),
                value: segmentValue,
                percent: segmentValue / total,
                color: resolveCardAccentColor(
                  Array.isArray(firstDataset.backgroundColor) ? firstDataset.backgroundColor[index] : firstDataset.backgroundColor,
                  index,
                ),
              }))
              .filter((segment) => (isBreakdownStatCard ? segment.value >= 0 : segment.value > 0))
          }

          const values = breakdownChartData.datasets.map((dataset: any) => {
            const series = Array.isArray(dataset?.data) ? dataset.data : []
            const lastValue = series.length > 0 ? Number(series[series.length - 1]) || 0 : 0
            return {
              label: String(dataset?.label || "Segment"),
              value: lastValue,
              color: resolveCardAccentColor(dataset?.backgroundColor || dataset?.borderColor, index),
            }
          })
          const total = values.reduce((sum: number, segment: any) => sum + segment.value, 0)
          if (total <= 0) {
            if (!isBreakdownStatCard) return []
            return values.map((segment: any) => ({ ...segment, percent: 0 }))
          }
          return values
            .map((segment: any) => ({
              ...segment,
              percent: segment.value / total,
            }))
            .filter((segment: any) => (isBreakdownStatCard ? segment.value >= 0 : segment.value > 0))
        })()

        // If a card is using the breakdown bar, keep it clean: main value + breakdown only.
        const hasBreakdownBar = breakdownSegments.length >= 2 && breakdownSegments.length <= 4

        const minDim = Math.max(1, Math.min(containerSize.width || 0, containerSize.height || 0))
        const cardPadPx = Math.max(9, Math.min(22, Math.round(minDim * 0.075)))
        const cardGap = minDim < 160 ? 0.25 : 0.5
        // Give the header enough room for centered 2-line titles without clipping.
        const headerMinH = Math.max(22, Math.min(40, Math.round(containerSize.height * 0.15)))
        // (kept for future tiny-card tuning)
        // Small caption / segment-label size used inside card breakdown bars.
        // Fixed so breakdown labels look consistent across every card; they
        // already ellipsis-truncate inside their narrow segment columns.
        const titleLabelPx = 12
        // The "vs forecast / vs budget" comparison chip and the per-segment
        // value (e.g. "65%") above the breakdown labels.
        const segmentNumberPx = 14
        const breakdownGapPx = Math.max(1, Math.min(4, Math.round(minDim * 0.02)))
        const breakdownBlockTopPx = Math.max(1, Math.min(6, Math.round(minDim * 0.03)))
        const isCompactCard = minDim < 140 || (containerSize.width || 0) < 200 || (containerSize.height || 0) < 140
        const isTallCard = (containerSize.height || 0) > (containerSize.width || 0) * 1.12
        const forceHorizontalCardIds = [
          "bookings-total",
          "finance-revenue",
          "finance-expenses",
          "finance-profit",
          "global-revenue",
          "global-profit",
          "global-bookings",
          "global-payroll",
          "global-stock-value",
        ]
        const forceHorizontalCard = forceHorizontalCardIds.includes(String((widget as any)?.id || ""))
        const isSquareCard = (() => {
          if (forceHorizontalCard) return false
          const w = Math.max(1, containerSize.width || 0)
          const h = Math.max(1, containerSize.height || 0)
          const diff = Math.abs(w - h)
          const max = Math.max(w, h)
          return max > 0 && diff / max <= 0.22
        })()
        const mainValueMaxPxRaw = Math.max(16, Math.min(44, Math.floor(containerSize.height * 0.26)))
        const mainValueMaxPx = mainValueMaxPxRaw
        const primaryAccentColor = resolveCardAccentColor(primarySeries?.color, 0)
        const iconAccentColor = themeConfig.brandColors.lightBlue
        const splitItemAccent = (index: number) =>
          resolveCardAccentColor((cardSplitItems[index] as any)?.color || dataSeries[index + 1]?.color, index + 1)
        const iconBoxW = resolvedIcon ? Math.max(18, Math.min(34, Math.round(minDim * 0.16))) : 0
        const vsBoxW = hasComparison ? Math.max(56, Math.min(120, Math.round(minDim * 0.55))) : 0
        const sideW = Math.max(iconBoxW, vsBoxW)

        // Square / near-square cards (e.g. Waitlist, No Shows on the
        // bookings dashboard): keep the title and number tightly grouped and
        // centred together in the middle of the card.
        if (isSquareCard) {
          const titleSlotPx = Math.max(widgetTitleMaxPx + 4, Math.round((containerSize.height || 0) * 0.18))
          const valueSlotPx = Math.max(
            Math.round(Math.max(18, mainValueMaxPx + 10)),
            Math.round((containerSize.height || 0) * 0.32),
          )
          const titleValueGapPx = Math.max(2, Math.round(minDim * 0.02))
          return (
            <Box
              sx={{
                height: "100%",
                width: "100%",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: `${titleValueGapPx}px`,
                p: `${cardPadPx}px`,
              }}
            >
              <Box
                sx={{
                  width: "100%",
                  height: `${titleSlotPx}px`,
                  flex: "0 0 auto",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <AutoFitText
                  measureText={String(widget.title || "")}
                  minFontSize={widgetTitleMinPx}
                  maxFontSize={widgetTitleMaxPx}
                  lineHeight={1.05}
                  fontWeight={850}
                  whiteSpace="normal"
                  textAlign="center"
                  sx={{
                    color: widgetMutedTextColor,
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {widget.title}
                </AutoFitText>
              </Box>

              {hasValidData ? (
                <Box
                  sx={{
                    width: "100%",
                    height: `${valueSlotPx}px`,
                    flex: "0 0 auto",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <AutoFitText
                    measureText={`${prefix}${formatCompactDisplayValue(
                      value,
                      mode0,
                      normalizedWidgetDataType,
                      normalizedWidgetDataType === DataType.PROFIT_MARGIN ? 1 : 0,
                      normalizedWidgetDataType === DataType.PROFIT_MARGIN ? "%" : "",
                    )}`}
                    minFontSize={14}
                    maxFontSize={Math.max(18, mainValueMaxPx + 10)}
                    lineHeight={1}
                    fontWeight={950}
                    whiteSpace="nowrap"
                    textAlign="center"
                    sx={{
                      color: widgetColors.text,
                      letterSpacing: -0.6,
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <AnimatedCounter
                      value={value}
                      prefix={prefix}
                      suffix={normalizedWidgetDataType === DataType.PROFIT_MARGIN ? "%" : ""}
                      decimals={normalizedWidgetDataType === DataType.PROFIT_MARGIN ? 1 : 0}
                      isCurrency={isCurrencyDataType(normalizedWidgetDataType || DataType.STOCK_VALUE)}
                    />
                  </AutoFitText>
                </Box>
              ) : (
                <Box sx={{ width: "100%", height: `${valueSlotPx}px`, flex: "0 0 auto" }} />
              )}
            </Box>
          )
        }

        return (
          <Box
            sx={{
              height: "100%",
              width: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "stretch",
              p: `${cardPadPx}px`,
              gap: cardGap,
            }}
          >
            {isTallCard ? (
              <Box
                sx={{
                  minHeight: headerMinH,
                  display: "grid",
                  gridTemplateRows: "auto auto",
                  rowGap: `${Math.max(1, Math.round(minDim * 0.01))}px`,
                }}
              >
                {/* Row 1: icon left, vs right */}
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: `${iconBoxW}px 1fr ${vsBoxW}px`,
                    columnGap: `${Math.max(6, Math.round(minDim * 0.03))}px`,
                    alignItems: "start",
                  }}
                >
                  <Box
                    sx={{
                      width: iconBoxW,
                      height: iconBoxW,
                      display: "flex",
                      alignItems: "flex-start",
                      justifyContent: "flex-start",
                      color: iconAccentColor,
                    }}
                  >
                    {resolvedIcon ? <Icon icon={resolvedIcon} style={{ fontSize: Math.max(14, Math.min(22, Math.round(minDim * 0.12))) }} /> : null}
                  </Box>

                  <Box />

                  <Box
                    sx={{
                      width: vsBoxW,
                      display: "flex",
                      justifyContent: "flex-end",
                      pr: `${Math.max(3, Math.round(cardPadPx * 0.35))}px`,
                    }}
                  >
                    {hasComparison ? (
                      <Box
                        sx={{
                          px: 0,
                          py: 0,
                          borderRadius: 0,
                          border: "none",
                          bgcolor: "transparent",
                          color: comparisonTone,
                          fontWeight: 900,
                          fontSize: `${segmentNumberPx}px`,
                          lineHeight: 1,
                          maxWidth: "100%",
                          whiteSpace: "normal",
                          wordBreak: "break-word",
                          textAlign: "right",
                        }}
                      >
                        {comparisonText}
                      </Box>
                    ) : null}
                  </Box>
                </Box>

                {/* Row 2: centered title — same target size as chart / table titles */}
                <Box sx={{ minWidth: 0, display: "flex", justifyContent: "center", minHeight: widgetTitleMaxPx + 4 }}>
                  <AutoFitText
                    measureText={String(widget.title || "")}
                    minFontSize={widgetTitleMinPx}
                    maxFontSize={widgetTitleMaxPx}
                    lineHeight={1.1}
                    fontWeight={800}
                    whiteSpace="normal"
                    textAlign="center"
                    sx={{
                      color: widgetMutedTextColor,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {widget.title}
                  </AutoFitText>
                </Box>
              </Box>
            ) : (
              <Box
                sx={{
                  minHeight: headerMinH,
                  display: "grid",
                  alignItems: "start",
                  // Keep title truly centered by reserving equal space left/right.
                  gridTemplateColumns: `${sideW}px 1fr ${sideW}px`,
                  columnGap: `${Math.max(6, Math.round(minDim * 0.03))}px`,
                }}
              >
                <Box
                  sx={{
                    width: sideW,
                    height: iconBoxW,
                    mt: 0,
                    ml: 0,
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "flex-start",
                    color: iconAccentColor,
                  }}
                >
                  {resolvedIcon ? <Icon icon={resolvedIcon} style={{ fontSize: Math.max(14, Math.min(22, Math.round(minDim * 0.12))) }} /> : null}
                </Box>

                <Box sx={{ minWidth: 0, display: "flex", alignItems: "center", justifyContent: "center", px: 0.5, minHeight: widgetTitleMaxPx + 4 }}>
                  <AutoFitText
                    measureText={String(widget.title || "")}
                    minFontSize={widgetTitleMinPx}
                    maxFontSize={widgetTitleMaxPx}
                    lineHeight={1.1}
                    fontWeight={800}
                    whiteSpace={isCompactCard ? "nowrap" : "normal"}
                    textAlign="center"
                    sx={{
                      color: widgetMutedTextColor,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {widget.title}
                  </AutoFitText>
                </Box>

                <Box
                  sx={{
                    width: sideW,
                    display: "flex",
                    justifyContent: "flex-end",
                    pr: `${Math.max(3, Math.round(cardPadPx * 0.35))}px`,
                  }}
                >
                  {hasComparison ? (
                    <Box
                      sx={{
                        px: 0,
                        py: 0,
                        borderRadius: 0,
                        border: "none",
                        bgcolor: "transparent",
                        color: comparisonTone,
                        fontWeight: 900,
                        fontSize: `${segmentNumberPx}px`,
                        lineHeight: 1,
                        maxWidth: "100%",
                        whiteSpace: "normal",
                        wordBreak: "break-word",
                        textAlign: "right",
                      }}
                    >
                      {comparisonText}
                    </Box>
                  ) : null}
                </Box>
              </Box>
            )}

            {/* Main value directly under title (consistent across cards) */}
            <Box
              sx={{
                width: "100%",
                minHeight: 0,
                // Horizontal / wide cards: let the value fill the leftover
                // vertical space so the number renders large — clearly bigger
                // than the title, matching the square cards and the rest of
                // the dashboards. Previously the value box had no `flex`, so
                // the trailing `flex: 1` spacer ate all the spare height and
                // the number collapsed to its 12px minimum (smaller than the
                // 16px title). Tall cards keep their natural flow so the
                // vertical breakdown bar still owns the space below.
                ...(!isTallCard
                  ? { flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }
                  : {}),
              }}
            >
              {hasValidData ? (
                <AutoFitText
                  measureText={`${prefix}${formatCompactDisplayValue(
                    value,
                    mode0,
                    normalizedWidgetDataType,
                    normalizedWidgetDataType === DataType.PROFIT_MARGIN ? 1 : 0,
                    normalizedWidgetDataType === DataType.PROFIT_MARGIN ? "%" : "",
                  )}`}
                  minFontSize={12}
                  maxFontSize={mainValueMaxPx}
                  lineHeight={1}
                  fontWeight={950}
                  whiteSpace="nowrap"
                  textAlign="center"
                  sx={{
                    color: primaryAccentColor,
                    letterSpacing: -0.6,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <AnimatedCounter
                    value={value}
                    prefix={prefix}
                    suffix={normalizedWidgetDataType === DataType.PROFIT_MARGIN ? "%" : ""}
                    decimals={normalizedWidgetDataType === DataType.PROFIT_MARGIN ? 1 : 0}
                    isCurrency={isCurrencyDataType(normalizedWidgetDataType || DataType.STOCK_VALUE)}
                  />
                </AutoFitText>
              ) : (
                <Box sx={{ width: "100%" }} />
              )}
            </Box>

            {cardSplitItems.length > 0 && !hasBreakdownBar ? (
              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: `repeat(${cardSplitItems.length}, minmax(0, 1fr))`,
                  gap: 1,
                }}
              >
                {cardSplitItems.map((it, index) => (
                  <Box key={it.key} sx={{ minWidth: 0 }}>
                    <Typography variant="caption" sx={{ color: widgetMutedTextColor, fontWeight: 800 }}>
                      {it.label}
                    </Typography>
                    <Typography
                      sx={{
                        fontWeight: 900,
                        color: splitItemAccent(index),
                        lineHeight: 1.05,
                        fontSize: Math.max(9, Math.floor(containerSize.height * 0.07)),
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {it.fmt === "price"
                        ? formatValueByDataType(it.value, normalizedWidgetDataType || DataType.STOCK_VALUE)
                        : it.fmt === "percentage"
                          ? `${Number.isFinite(it.value) ? it.value.toFixed(1) : "0.0"}%`
                          : it.value.toLocaleString("en-GB")}
                    </Typography>
                  </Box>
                ))}
              </Box>
            ) : null}

            {/* Breakdown: bottom (wide) vs right-side vertical (tall) */}
            {breakdownSegments.length >= 2 && breakdownSegments.length <= 4 ? (
              isTallCard ? (
                <Box sx={{ flex: 1, minHeight: 0, display: "flex", alignItems: "stretch", gap: `${breakdownGapPx}px` }}>
                  {/* Left: centered split indicators */}
                  <Box
                    sx={{
                      flex: 1,
                      minWidth: 0,
                      display: "flex",
                      justifyContent: "center",
                      alignItems: "stretch",
                    }}
                  >
                    {/* Text column aligned to segment heights */}
                    <Box sx={{ width: "100%", maxWidth: Math.max(90, Math.min(180, Math.round(containerSize.width * 0.55))), minWidth: 0, display: "flex", flexDirection: "column" }}>
                      {breakdownSegments.map((segment: any, index: number) => (
                        <Box
                          key={`${segment.label}-vtxt-${index}`}
                          sx={{
                            // For Profit card (4 segments, mixed units), keep rows equal height.
                            flexGrow: String((widget as any)?.id || "") === "stock-margin" && breakdownSegments.length === 4 ? 1 : Math.max(0.0001, Number(segment.percent) || 0),
                            flexBasis: 0,
                            minHeight: 0,
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            textAlign: "center",
                            px: 0.25,
                          }}
                        >
                          {Number(segment.value) > 0 ? (
                            <>
                              <Typography
                                variant="caption"
                                sx={{
                                  fontWeight: 950,
                                  color: alpha(widgetColors.text || themeConfig.brandColors.navy, 0.85),
                                  lineHeight: 1.05,
                                  fontSize: segmentNumberPx,
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                }}
                              >
                                {String((widget as any)?.id || "") === "stock-margin" && breakdownSegments.length === 4
                                  ? String(segment.label).includes("%")
                                    ? `${Number(segment.value || 0).toFixed(0)}%`
                                    : formatValueByDataType(Number(segment.value || 0), DataType.PROFIT)
                                  : `${Math.round((Number(segment.percent) || 0) * 100)}%`}
                              </Typography>
                              <Typography
                                variant="caption"
                                sx={{
                                  fontWeight: 900,
                                  color: widgetMutedTextColor,
                                  lineHeight: 1.05,
                                  fontSize: titleLabelPx,
                                  whiteSpace: "normal",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  display: "-webkit-box",
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: "vertical",
                                  wordBreak: "break-word",
                                }}
                              >
                                {String(segment.label)}
                              </Typography>
                            </>
                          ) : null}
                        </Box>
                      ))}
                    </Box>
                  </Box>

                  {/* Right: thicker vertical bar */}
                  <Box
                    sx={{
                      width: Math.max(10, Math.min(18, Math.round(minDim * 0.1))),
                      display: "flex",
                      flexDirection: "column",
                      overflow: "hidden",
                      borderRadius: 999,
                      backgroundColor: alpha(widgetColors.text || themeConfig.brandColors.navy, 0.08),
                      flexShrink: 0,
                    }}
                  >
                    {breakdownSegments.map((segment: any, index: number) => (
                      <Box
                        key={`${segment.label}-vbar-${index}`}
                        sx={{
                          height: `${
                            String((widget as any)?.id || "") === "stock-margin" && breakdownSegments.length === 4
                              ? Math.max(2, 100 / Math.max(1, breakdownSegments.length))
                              : Math.max(2, (Number(segment.percent) || 0) * 100)
                          }%`,
                          backgroundColor: segment.color,
                          flexShrink: 0,
                        }}
                        title={`${segment.label}: ${(segment.percent * 100).toFixed(0)}%`}
                      />
                    ))}
                  </Box>
                </Box>
              ) : (
                // Non-tall card WITH a bottom breakdown bar: don't grow here —
                // the value box already grows and centers, and the breakdown
                // bar sits beneath it.
                <Box sx={{ minHeight: 0 }} />
              )
            ) : (
              // No breakdown: only let this spacer grow for tall cards. For
              // horizontal cards the value box owns the spare height so the
              // number stays large and vertically centered.
              <Box sx={{ flex: isTallCard ? 1 : 0, minHeight: 0 }} />
            )}

            {!isTallCard && breakdownSegments.length > 0 ? (
              <Box sx={{ width: "100%" }}>
                {legacyBreakdownStatCardIds.includes(String((widget as any)?.id || "")) &&
                breakdownSegments.length >= 2 &&
                breakdownSegments.length <= 4 ? (
                  <Box sx={{ mt: `${breakdownBlockTopPx}px`, width: "100%" }}>
                    {/* Percent above the bar, aligned to each segment */}
                    <Box sx={{ display: "flex", width: "100%", gap: 0, mb: `${breakdownGapPx}px` }}>
                      {breakdownSegments.map((segment: any, index: number) => (
                        <Box
                          key={`${segment.label}-val-${index}`}
                          sx={{
                            flexGrow: String((widget as any)?.id || "") === "stock-margin" && breakdownSegments.length === 4 ? 1 : Math.max(0.0001, Number(segment.percent) || 0),
                            flexBasis: 0,
                            minWidth: 0,
                            textAlign: "center",
                          }}
                        >
                          {Number(segment.value) > 0 ? (
                            <Typography
                              variant="caption"
                              sx={{
                                fontWeight: 950,
                                color: alpha(widgetColors.text || themeConfig.brandColors.navy, 0.85),
                                lineHeight: 1.05,
                                fontSize: segmentNumberPx,
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {String((widget as any)?.id || "") === "stock-margin" && breakdownSegments.length === 4
                                ? String(segment.label).includes("%")
                                  ? `${Number(segment.value || 0).toFixed(0)}%`
                                  : formatValueByDataType(Number(segment.value || 0), DataType.PROFIT)
                                : `${Math.round((Number(segment.percent) || 0) * 100)}%`}
                            </Typography>
                          ) : null}
                        </Box>
                      ))}
                    </Box>

                    {/* Bar */}
                    <Box
                      sx={{
                        width: "100%",
                        height: Math.max(4, Math.min(8, Math.round(minDim * 0.045))),
                        display: "flex",
                        overflow: "hidden",
                        borderRadius: 999,
                        backgroundColor: alpha(widgetColors.text || themeConfig.brandColors.navy, 0.08),
                      }}
                    >
                      {breakdownSegments.map((segment: any, index: number) => (
                        <Box
                          key={`${segment.label}-${index}`}
                          sx={{
                            width: `${
                              String((widget as any)?.id || "") === "stock-margin" && breakdownSegments.length === 4
                                ? Math.max(2, 100 / Math.max(1, breakdownSegments.length))
                                : Math.max(segment.percent * 100, 2)
                            }%`,
                            backgroundColor: segment.color,
                            flexShrink: 0,
                          }}
                          title={`${segment.label}: ${(segment.percent * 100).toFixed(0)}%`}
                        />
                      ))}
                    </Box>

                    {/* Label below the bar, aligned to each segment */}
                    <Box sx={{ display: "flex", width: "100%", gap: 0, mt: `${breakdownGapPx}px` }}>
                      {breakdownSegments.map((segment: any, index: number) => (
                        <Box
                          key={`${segment.label}-lbl-${index}`}
                          sx={{
                            flexGrow: Math.max(0.0001, Number(segment.percent) || 0),
                            flexBasis: 0,
                            minWidth: 0,
                            textAlign: "center",
                          }}
                        >
                          {Number(segment.value) > 0 ? (
                            <Typography
                              variant="caption"
                              sx={{
                                fontWeight: 900,
                                color: widgetMutedTextColor,
                                lineHeight: 1.05,
                                fontSize: titleLabelPx,
                                whiteSpace: "normal",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                wordBreak: "break-word",
                              }}
                            >
                              {String(segment.label)}
                            </Typography>
                          ) : null}
                        </Box>
                      ))}
                    </Box>
                  </Box>
                ) : null}
              </Box>
            ) : null}
          </Box>
        )

      case WidgetType.BAR_CHART:
      case WidgetType.MULTIPLE_SERIES_BAR_CHART:
      case WidgetType.LINE_CHART:
      case WidgetType.PIE_CHART:
      case WidgetType.MULTIPLE_SERIES_LINE_CHART:
      case WidgetType.AREA_CHART:
      case WidgetType.DONUT_CHART:
      case WidgetType.STACKED_BAR_CHART:
      case WidgetType.STACKED_AREA_CHART:
        if (dataSeries.length === 0) {
          return <Box sx={{ width: "100%", height: "100%" }} />
        }
        const resolvedChartData = hasRenderableChartData(chartData) ? chartData : lastRenderableChartDataRef.current
        const hasChartPoints = hasRenderableChartData(resolvedChartData)

        if (!resolvedChartData || !hasChartPoints) {
          return <Box sx={{ width: "100%", height: "100%" }} />
        }

        // Calculate percentage-based sizes
        const titleHeight = Math.max(containerSize.height * 0.12, 18) // allow smaller widgets
        const axisLabelSize = Math.max(containerSize.height * 0.04, 6)
        const legendSize = Math.max(containerSize.height * 0.045, 7)

        const isPieOrDonut =
          effectiveWidgetType === WidgetType.PIE_CHART || effectiveWidgetType === WidgetType.DONUT_CHART
        const widgetId = String((widget as any)?.id || "")
        const forcePieLegend = widgetId === "hr-role-mix"
        const isLineLikeTooltip =
          effectiveWidgetType === WidgetType.LINE_CHART ||
          effectiveWidgetType === WidgetType.MULTIPLE_SERIES_LINE_CHART ||
          effectiveWidgetType === WidgetType.AREA_CHART ||
          effectiveWidgetType === WidgetType.STACKED_AREA_CHART
        const barOrientation = String((widget as any)?.barOrientation || "vertical").toLowerCase()
        const isHorizontalBar =
          (effectiveWidgetType === WidgetType.BAR_CHART ||
            effectiveWidgetType === WidgetType.MULTIPLE_SERIES_BAR_CHART ||
            effectiveWidgetType === WidgetType.STACKED_BAR_CHART) &&
          barOrientation === "horizontal"
        const isWideWidget = containerSize.width > containerSize.height * 1.25
        const pieLegendPosition = (isWideWidget ? "left" : "bottom") as "left" | "bottom"
        // Prefer the original Chart.js native legend whenever the slice list
        // is short enough to fit without clipping. Only fall back to the
        // custom `ScrollableChartLegend` when the list is too long — this is
        // what the user wanted: keep the old, well-formatted legend for the
        // common short-category case (4-6 slices) and only swap to the
        // scrollable column when categories overflow.
        const pieLabelCount =
          isPieOrDonut && Array.isArray((chartData as any)?.labels)
            ? ((chartData as any).labels as any[]).length
            : 0
        const pieLongestLabelChars = (() => {
          if (!isPieOrDonut) return 0
          const labels = Array.isArray((chartData as any)?.labels) ? ((chartData as any).labels as any[]) : []
          let max = 0
          for (const l of labels) {
            const len = String(l ?? "").length
            if (len > max) max = len
          }
          return max
        })()
        // Item budget the native legend can render without truncating /
        // overlapping the chart. Scaled to widget size so tiny tiles fall
        // back to the scrollable legend sooner.
        const pieNativeLegendBudget = (() => {
          if (!isPieOrDonut) return 0
          if (pieLegendPosition === "left") {
            // Side legend: one item per ~legendSize * 1.8px of column height.
            const usableHeight = Math.max(40, containerSize.height - titleHeight - 24)
            return Math.max(3, Math.floor(usableHeight / Math.max(legendSize * 1.8, 14)))
          }
          // Bottom legend: ~2 rows of items at the widget's width.
          const itemsPerRow = Math.max(2, Math.floor((containerSize.width - 24) / 110))
          return Math.max(3, itemsPerRow * 2)
        })()
        // If labels are very long they wrap / get truncated even when there
        // are only a few of them, so step down to scrollable mode in that
        // case too. ~16 chars at the default legend font is the practical
        // limit before the native legend starts clipping the pie.
        const pieLabelsAreLong = pieLongestLabelChars > 18
        const useNativePieLegend =
          isPieOrDonut && pieLabelCount > 0 && pieLabelCount <= pieNativeLegendBudget && !pieLabelsAreLong
        const isChartLegendWide = containerSize.width > 520
        const isChartLegendTall = containerSize.height > 280
        const showSeriesLegend = dataSeries.length > 1 && (containerSize.width > 360 || containerSize.height > 240)
        const seriesLegendPosition = (isChartLegendWide ? "right" : isChartLegendTall ? "bottom" : "bottom") as
          | "right"
          | "bottom"
        const timeLabelUnit = inferTimeLabelUnit(Array.isArray(chartData?.labels) ? chartData.labels : [])

        // Charts can look blurry when the widget is CSS-scaled (e.g. dashboard zoom/transform).
        // Compensate by rendering the canvas at a higher internal resolution.
        const visualScale = (() => {
          try {
            const el = containerRef.current
            if (!el) return 1
            const rect = el.getBoundingClientRect()
            const ow = el.offsetWidth || rect.width || 1
            const oh = el.offsetHeight || rect.height || 1
            const sx = rect.width / ow
            const sy = rect.height / oh
            const s = Math.min(sx || 1, sy || 1)
            return Number.isFinite(s) && s > 0 ? s : 1
          } catch {
            return 1
          }
        })()
        const computedDpr = (() => {
          const base = typeof window !== "undefined" ? Number((window as any).devicePixelRatio || 1) : 1
          const boosted = base / Math.max(0.5, Math.min(1, visualScale))
          return Math.max(1, Math.min(4, boosted))
        })()

        const chartPlugins = (() => {
          if (!isPieOrDonut) return []

          // Capture formatting info from the widget series
          const s = dataSeries?.[0]
          const mode = ((s as any)?.displayMode || "quantity") as "price" | "quantity" | "percentage" | "score"
          const dt = (s as any)?.dataType

          const formatArcValue = (n: number) => {
            if (!Number.isFinite(n)) return "0"
            if (mode === "price") return formatValueByDataType(n, String(dt || ""))
            if (mode === "percentage") return `${n.toFixed(1)}%`
            if (mode === "score") return `${n.toFixed(1)}`
            return n.toLocaleString("en-GB")
          }

          const pieCenterTextPlugin = {
            id: "pieCenterText",
            afterDraw: (chart: any) => {
              const ds0 = chart?.data?.datasets?.[0]
              const values: number[] = Array.isArray(ds0?.data) ? ds0.data.map((v: any) => Number(v) || 0) : []
              if (values.length === 0) return

              const total = values.reduce((a, b) => a + (Number(b) || 0), 0)
              if (!Number.isFinite(total) || total <= 0) return

              const active = typeof chart.getActiveElements === "function" ? chart.getActiveElements() : []
              const activeIndex = Array.isArray(active) && active.length > 0 ? active[0]?.index : null

              const isHovering = !(activeIndex === null || activeIndex === undefined)
              // If nothing is hovered, show overall total only (no 100%)
              const value = isHovering ? values[activeIndex] || 0 : total
              const pct = isHovering ? value / total : null

              const ctx = chart.ctx
              const area = chart.chartArea
              if (!ctx || !area) return

              const cx = (area.left + area.right) / 2
              const cy = (area.top + area.bottom) / 2

              const percentText = pct === null ? "" : `${Math.round(pct * 100)}%`
              const valueText = formatArcValue(value)
              const labels = Array.isArray(chart?.data?.labels) ? chart.data.labels : []
              const rawName =
                !isHovering ? "" : labels[activeIndex] !== undefined ? String(labels[activeIndex]) : ""
              const nameText = rawName || ""

              ctx.save()
              ctx.textAlign = "center"
              ctx.textBaseline = "middle"

              // Prefer sizing based on the pie/donut inner radius rather than the widget height.
              const meta0 = typeof chart.getDatasetMeta === "function" ? chart.getDatasetMeta(0) : null
              const arc0 = meta0?.data?.[0]
              const innerRadius = Number(arc0?.innerRadius) || 0
              const outerRadius = Number(arc0?.outerRadius) || Math.min(area.right - area.left, area.bottom - area.top) / 2
              const r = Math.max(18, Math.floor((innerRadius > 0 ? innerRadius : outerRadius * 0.42) * 0.92))
              const maxW = Math.max(42, Math.floor(r * 1.55))

              const percentSizeBase = Math.max(12, Math.min(22, Math.floor(r * 0.62)))
              const valueSizeBase = Math.max(10, Math.min(18, Math.floor(r * 0.48)))
              const nameSizeBase = Math.max(9, Math.min(14, Math.floor(r * 0.38)))

              // Subtle backdrop for readability (esp. for pie with no cutout)
              ctx.fillStyle = alpha(theme.palette.background.paper, 0.75)
              ctx.beginPath()
              ctx.arc(cx, cy, r, 0, Math.PI * 2)
              ctx.fill()

              const family = (theme as any)?.typography?.fontFamily || "Roboto, Arial, sans-serif"
              const measureW = (text: string) => ctx.measureText(String(text || "")).width || 0
              const splitHard = (t: string, maxChars: number) => {
                const s = String(t || "")
                const chunks: string[] = []
                for (let i = 0; i < s.length; i += maxChars) chunks.push(s.slice(i, i + maxChars))
                return chunks
              }
              const wrapText = (text: string, fontPx: number, weight: number, maxWidth: number, maxLines: number) => {
                ctx.font = `${weight} ${fontPx}px ${family}`
                const raw = String(text || "").trim()
                if (!raw) return []
                const words = raw.split(/\s+/).filter(Boolean)
                if (words.length <= 1) {
                  if (measureW(raw) <= maxWidth) return [raw]
                  const approxChars = Math.max(3, Math.floor((raw.length * (maxWidth / Math.max(1, measureW(raw)))) * 0.95))
                  return splitHard(raw, approxChars).slice(0, maxLines)
                }
                const lines: string[] = []
                let line = ""
                for (const w of words) {
                  const next = line ? `${line} ${w}` : w
                  if (measureW(next) <= maxWidth) {
                    line = next
                    continue
                  }
                  if (line) lines.push(line)
                  line = w
                  if (lines.length >= maxLines - 1) break
                }
                if (line && lines.length < maxLines) lines.push(line)
                return lines
              }
              if (!isHovering) {
                // Fully center value on both axes
                ctx.fillStyle = alpha(widgetColors.text || themeConfig.brandColors.navy, 0.9)
                let valueSize = Math.max(14, valueSizeBase + 2)
                ctx.font = `900 ${valueSize}px ${family}`
                while (valueSize > 12 && measureW(valueText) > maxW) {
                  valueSize -= 1
                  ctx.font = `900 ${valueSize}px ${family}`
                }
                ctx.fillText(valueText, cx, cy)
                ctx.restore()
                return
              }

              // Hover layout: wrapped name, percent, value; sizes adapt to fit inside the center circle.
              const gap = Math.max(2, Math.floor(r * 0.08))
              const maxTextH = Math.max(24, Math.floor(r * 1.55))

              let nameSize = nameSizeBase
              let percentSize = percentSizeBase
              let valueSize = valueSizeBase
              let nameLines: string[] = []

              for (let tries = 0; tries < 12; tries++) {
                nameLines = wrapText(nameText, nameSize, 800, maxW, 2)
                ctx.font = `900 ${percentSize}px ${family}`
                const pctW = measureW(percentText)
                ctx.font = `800 ${valueSize}px ${family}`
                const valW = measureW(valueText)
                const widest = Math.max(
                  pctW,
                  valW,
                  ...nameLines.map((l) => {
                    ctx.font = `800 ${nameSize}px ${family}`
                    return measureW(l)
                  }),
                )
                const totalH =
                  nameLines.length * Math.ceil(nameSize * 1.12) +
                  gap +
                  Math.ceil(percentSize * 1.08) +
                  gap +
                  Math.ceil(valueSize * 1.12)
                const fits = widest <= maxW && totalH <= maxTextH
                if (fits) break
                if (valueSize > 10) valueSize -= 1
                if (percentSize > 12) percentSize -= 1
                if (nameSize > 9) nameSize -= 1
              }

              const lineHName = Math.ceil(nameSize * 1.12)
              const lineHPct = Math.ceil(percentSize * 1.08)
              const lineHVal = Math.ceil(valueSize * 1.12)
              const totalH = nameLines.length * lineHName + gap + lineHPct + gap + lineHVal
              let y = cy - totalH / 2 + lineHName / 2

              if (nameLines.length) {
                ctx.fillStyle = alpha(widgetColors.text || themeConfig.brandColors.navy, 0.74)
                ctx.font = `800 ${nameSize}px ${family}`
                for (const line of nameLines) {
                  ctx.fillText(line, cx, y)
                  y += lineHName
                }
              }

              y += gap
              ctx.fillStyle = alpha(widgetColors.text || themeConfig.brandColors.navy, 0.92)
              ctx.font = `900 ${percentSize}px ${family}`
              ctx.fillText(percentText, cx, y + lineHPct / 2)

              y += lineHPct + gap
              ctx.fillStyle = alpha(widgetColors.text || themeConfig.brandColors.navy, 0.8)
              ctx.font = `800 ${valueSize}px ${family}`
              ctx.fillText(valueText, cx, y + lineHVal / 2)

              ctx.restore()
            },
          }

          return [pieCenterTextPlugin]
        })()
        
        const isTinyChart = Math.min(containerSize.width || 0, containerSize.height || 0) < 180
        const chartPadTop = isTinyChart ? 2 : 6
        const chartPadRight = isTinyChart ? 2 : 8
        const chartPadBottom = isTinyChart ? 2 : 4
        const chartPadLeft = isTinyChart ? 2 : 6

        const chartOptions = {
          responsive: true,
          maintainAspectRatio: false,
          devicePixelRatio: computedDpr,
          ...(isHorizontalBar ? { indexAxis: "y" as const } : null),
          interaction: {
            // For stacked bars we want the hovered segment (not always the first dataset).
            mode: "nearest" as const,
            intersect: effectiveWidgetType === WidgetType.STACKED_BAR_CHART ? true : false,
          },
          layout: {
            padding: {
              top: chartPadTop,
              right: chartPadRight,
              bottom: chartPadBottom,
              left: chartPadLeft,
            },
          },
          elements: {
            point: {
              radius:
                effectiveWidgetType === WidgetType.LINE_CHART ||
                effectiveWidgetType === WidgetType.MULTIPLE_SERIES_LINE_CHART ||
                effectiveWidgetType === WidgetType.AREA_CHART ||
                effectiveWidgetType === WidgetType.STACKED_AREA_CHART
                  ? 0
                  : 2,
              hoverRadius: 4,
              hitRadius: 10,
            },
            line: {
              tension: 0.35,
              borderWidth: 2,
              capBezierPoints: true,
            },
            bar: {
              borderWidth: 0,
              // Stacked bars look odd with bottom-only rounding; keep them crisp.
              borderRadius: effectiveWidgetType === WidgetType.STACKED_BAR_CHART ? 0 : 6,
            },
            arc: {
              borderWidth: 1,
              borderColor: alpha(widgetColors.border || themeConfig.colors.divider, 0.6),
            },
          },
          plugins: {
            legend: {
              // Pie/donut: prefer Chart.js's native legend (the original
              // "good format") whenever the slice list is short enough to
              // fit. Only when it overflows do we hand off to the custom
              // `ScrollableChartLegend` rendered next to the canvas — see
              // `useNativePieLegend` above for the threshold logic.
              display: isPieOrDonut ? useNativePieLegend : showSeriesLegend,
              position: isPieOrDonut ? pieLegendPosition : seriesLegendPosition,
              align:
                isPieOrDonut && pieLegendPosition === "left"
                  ? ("start" as const)
                  : !isPieOrDonut && seriesLegendPosition === "right"
                    ? ("center" as const)
                    : ("center" as const),
              labels: {
                boxWidth: Math.max(containerSize.width * 0.025, 8), // 2.5% of width
                padding: Math.max(containerSize.height * 0.02, 4), // 2% of height
                color: theme.palette.text.primary,
                font: {
                  size: legendSize,
                },
                usePointStyle: true,
                // Match requested "color key" style: rounded square + spacing to text.
                pointStyle: "rectRounded",
                // Pie / donut legends were getting cut off by the chart when
                // category names were long (e.g. "Glassware & Disposables").
                // Truncate the legend text deterministically so each entry
                // fits within the legend column without overlapping the
                // chart. The hover overlay in the centre still shows the
                // full slice name on hover.
                ...(isPieOrDonut
                  ? {
                      generateLabels: (chart: any) => {
                        const data = chart?.data
                        if (!data || !Array.isArray(data.labels) || !Array.isArray(data.datasets?.[0]?.data)) return []
                        const ds = data.datasets[0] || {}
                        const colors = Array.isArray(ds.backgroundColor) ? ds.backgroundColor : []
                        const borders = Array.isArray(ds.borderColor) ? ds.borderColor : []
                        // Smaller widget → fewer characters before the
                        // ellipsis kicks in. The bottom legend is narrow so
                        // we are stricter there than for the side legend.
                        const widthBudget = pieLegendPosition === "left"
                          ? Math.max(containerSize.width * 0.42, 140)
                          : Math.max(containerSize.width - 24, 140)
                        // ~6.5px per char at 12px font; clamp to a sensible
                        // range so the labels still read as names.
                        const maxChars = Math.max(8, Math.min(26, Math.floor(widthBudget / (legendSize * 0.62))))
                        const truncate = (raw: string) => {
                          const text = String(raw ?? "")
                          if (text.length <= maxChars) return text
                          return `${text.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`
                        }
                        return data.labels.map((label: any, i: number) => {
                          const bg = Array.isArray(colors) ? colors[i] : colors
                          const bd = Array.isArray(borders) ? borders[i] : borders
                          return {
                            text: truncate(label),
                            fillStyle: bg || themeConfig.brandColors.navy,
                            strokeStyle: bd || bg || themeConfig.brandColors.navy,
                            lineWidth: 0,
                            hidden: false,
                            index: i,
                            pointStyle: "rectRounded",
                          }
                        })
                      },
                    }
                  : null),
              },
            },
            tooltip: {
              // For pie/donut we use the center overlay instead of the popup tooltip
              enabled: !isPieOrDonut,
              // For stacked bars, show the segment you're actually hovering.
              mode: (isPieOrDonut
                ? "nearest"
                : effectiveWidgetType === WidgetType.STACKED_BAR_CHART
                  ? "nearest"
                  : isLineLikeTooltip
                    ? "nearest"
                    : "index") as "nearest" | "index",
              intersect: isPieOrDonut ? true : effectiveWidgetType === WidgetType.STACKED_BAR_CHART ? true : false,
              // Match tooltip background to the hovered dataset color
              backgroundColor: (ctx: any) => {
                const item = ctx?.tooltip?.dataPoints?.[0]
                const ds = item?.dataset || {}
                const raw =
                  ds?.borderColor ||
                  (Array.isArray(ds?.backgroundColor) ? ds.backgroundColor?.[item?.dataIndex] : ds?.backgroundColor) ||
                  themeConfig.brandColors.navy
                return alpha(String(raw), 0.92)
              },
              titleColor: themeConfig.brandColors.offWhite,
              bodyColor: themeConfig.brandColors.offWhite,
              borderColor: alpha(themeConfig.brandColors.offWhite, 0.2),
              borderWidth: 1,
              padding: 10,
              displayColors: Boolean(isLineLikeTooltip || effectiveWidgetType === WidgetType.STACKED_BAR_CHART),
              titleAlign: "center" as const,
              bodyAlign: "center" as const,
              callbacks: {
                title: (items: any[]) => {
                  const first = Array.isArray(items) ? items[0] : null
                  const raw = String(first?.label ?? "")
                  const date = parseDateSafe(raw)
                  if (!date) return raw

                  if (timeLabelUnit === "hourly") return formatDateFns(date, "dd/MM/yy HH:00")
                  if (timeLabelUnit === "weekly") return formatDateFns(date, "dd/MM/yy")
                  if (timeLabelUnit === "monthly") return formatDateFns(date, "MM/yy")
                  if (timeLabelUnit === "yearly") return formatDateFns(date, "yy")
                  return formatDateFns(date, "dd/MM/yy")
                },
                beforeBody: (items: any[]) => {
                  if (isLineLikeTooltip) return ""
                  const first = Array.isArray(items) ? items[0] : null
                  const series = dataSeries?.[first?.datasetIndex ?? 0]
                  return String(series?.label || first?.dataset?.label || "")
                },
                label: (context: any) => {
                  const parsed =
                    typeof context?.parsed === "number"
                      ? context.parsed
                      : context?.parsed?.y !== undefined || context?.parsed?.x !== undefined
                        ? (context.parsed.y !== undefined ? context.parsed.y : context.parsed.x)
                        : undefined
                  const s = dataSeries[context.datasetIndex]
                  const mode = (s?.displayMode || "quantity") as any
                  const dt = s?.dataType
                  const v = Number(parsed || 0)
                  const valueText =
                    mode === "price"
                      ? formatValueByDataType(v, dt)
                      : mode === "percentage"
                        ? `${Number.isFinite(v) ? v.toFixed(1) : "0.0"}%`
                        : mode === "score"
                          ? `${Number.isFinite(v) ? v.toFixed(1) : "0.0"}`
                          : v.toLocaleString("en-GB")
                  const labelText = String(s?.label || context?.dataset?.label || "").trim()
                  return isLineLikeTooltip && labelText ? `${labelText}: ${valueText}` : valueText
                },
              },
            },
          },
          ...(effectiveWidgetType === WidgetType.DONUT_CHART
            ? {
                // Slightly thinner ring for readability.
                cutout: isWideWidget ? "72%" : "66%",
              }
            : null),
          scales:
            effectiveWidgetType !== WidgetType.PIE_CHART && effectiveWidgetType !== WidgetType.DONUT_CHART
              ? {
                  x: {
                    grid: {
                      display: false,
                      drawBorder: false,
                    },
                    stacked: effectiveWidgetType === WidgetType.STACKED_BAR_CHART || effectiveWidgetType === WidgetType.STACKED_AREA_CHART,
                    ticks: {
                      color: theme.palette.text.primary,
                      font: {
                        size: axisLabelSize,
                      },
                      maxRotation: 35, // Reduced from 45 for better readability
                      minRotation: 35,
                      autoSkip: true,
                      maxTicksLimit: Math.max(Math.floor(containerSize.width / 45), 4), // More aggressive limiting
                      padding: 2, // Minimal padding
                      // Use function() to access the scale via `this`
                      callback: function (this: any, value: any) {
                        const labels = Array.isArray(chartData?.labels) ? chartData.labels : []
                        const rawLabel =
                          typeof this?.getLabelForValue === "function"
                            ? this.getLabelForValue(value)
                            : labels[Number(value)] ?? value
                        const raw = String(rawLabel ?? "")
                        const looksDateish =
                          /\d{4}-\d{2}-\d{2}/.test(raw) || /\d{2}\/\d{2}\/\d{4}/.test(raw) || /T\d{2}:\d{2}/.test(raw)
                        return looksDateish ? formatDateLabel(raw, { labelsCount: labels.length, unit: timeLabelUnit }) : raw
                      },
                    },
                  },
                  y: {
                    beginAtZero: true,
                    stacked: effectiveWidgetType === WidgetType.STACKED_BAR_CHART || effectiveWidgetType === WidgetType.STACKED_AREA_CHART,
                    grid: {
                      color: alpha(widgetColors.text || themeConfig.brandColors.navy, 0.08),
                      drawBorder: false,
                      lineWidth: 1,
                      drawTicks: false,
                    },
                    ticks: {
                      color: theme.palette.text.primary,
                      font: {
                        size: axisLabelSize,
                      },
                      padding: Math.max(containerSize.width * 0.01, 2), // 1% of width
                      autoSkip: true,
                      // Reduce horizontal indicators for cleaner bar/line charts
                      maxTicksLimit: Math.max(3, Math.floor(containerSize.height / 90)),
                      callback: function (this: any, value: any) {
                        if (isHorizontalBar) {
                          const labels = Array.isArray(chartData?.labels) ? chartData.labels : []
                          const rawLabel =
                            typeof this?.getLabelForValue === "function"
                              ? this.getLabelForValue(value)
                              : labels[Number(value)] ?? value
                          const raw = String(rawLabel ?? "")
                          const looksDateish =
                            /\d{4}-\d{2}-\d{2}/.test(raw) || /\d{2}\/\d{2}\/\d{4}/.test(raw) || /T\d{2}:\d{2}/.test(raw)
                          return looksDateish ? formatDateLabel(raw, { labelsCount: labels.length, unit: timeLabelUnit }) : raw
                        }
                        if (
                          dataSeries.some(
                            (s) => (s as any)?.displayMode === "price"
                          )
                        ) {
                          // Compact currency format for small charts
                          const numValue = Number(value)
                          if (numValue >= 1000000) {
                            return `£${(numValue / 1000000).toFixed(1)}M`
                          } else if (numValue >= 1000) {
                            return `£${(numValue / 1000).toFixed(1)}K`
                          }
                          return formatValueByDataType(value, dataSeries[0]?.dataType || 'STOCK_VALUE')
                        }
                        if (dataSeries.some((s) => (s as any)?.displayMode === "percentage")) {
                          const numValue = Number(value)
                          return `${Number.isFinite(numValue) ? numValue.toFixed(0) : "0"}%`
                        }
                        // Compact number format
                        const numValue = Number(value)
                        if (numValue >= 1000000) {
                          return `${(numValue / 1000000).toFixed(1)}M`
                        } else if (numValue >= 1000) {
                          return `${(numValue / 1000).toFixed(1)}K`
                        }
                        return value
                      },
                    },
                  },
                }
              : undefined,
        }

        const enhancedChartData = (() => {
          if (!resolvedChartData || !Array.isArray(resolvedChartData.datasets)) return resolvedChartData
          const isLineLike =
            effectiveWidgetType === WidgetType.LINE_CHART ||
            effectiveWidgetType === WidgetType.MULTIPLE_SERIES_LINE_CHART ||
            effectiveWidgetType === WidgetType.AREA_CHART ||
            effectiveWidgetType === WidgetType.STACKED_AREA_CHART
          const isBarLike =
            effectiveWidgetType === WidgetType.BAR_CHART ||
            effectiveWidgetType === WidgetType.MULTIPLE_SERIES_BAR_CHART ||
            effectiveWidgetType === WidgetType.STACKED_BAR_CHART

          return {
            ...resolvedChartData,
            datasets: resolvedChartData.datasets.map((ds: any) => {
              const base = { ...ds }
              const defaultColor = widgetColors.series?.[Math.max(0, (base as any)?.datasetIndex ?? 0)] || widgetColors.series?.[0] || themeConfig.brandColors.navy
              const ensureArrayColors = (count: number) => {
                const palette = widgetColors.series?.length ? widgetColors.series : [themeConfig.brandColors.navy, themeConfig.colors.success.main, themeConfig.colors.warning.main, themeConfig.colors.error.main]
                return Array.from({ length: count }).map((_, i) => alpha(String(palette[i % palette.length]), 0.85))
              }
              if (isLineLike) {
                return {
                  ...base,
                  borderWidth: 2,
                  tension: 0.35,
                  pointRadius: 0,
                  pointHoverRadius: 4,
                  // Prefer a subtle fill for modern readability (line + area).
                  fill: true,
                  borderColor: (base as any).borderColor || defaultColor,
                  backgroundColor:
                    (base as any).backgroundColor ||
                    alpha(defaultColor, effectiveWidgetType === WidgetType.AREA_CHART || effectiveWidgetType === WidgetType.STACKED_AREA_CHART ? 0.18 : 0.12),
                }
              }
              if (isBarLike) {
                return {
                  ...base,
                  borderRadius: effectiveWidgetType === WidgetType.STACKED_BAR_CHART ? 0 : 6,
                  borderSkipped: false,
                  maxBarThickness: 28,
                  categoryPercentage: 0.7,
                  barPercentage: 0.85,
                  backgroundColor: (base as any).backgroundColor || alpha(defaultColor, 0.75),
                }
              }
              if (isPieOrDonut) {
                const labels = Array.isArray((resolvedChartData as any)?.labels) ? ((resolvedChartData as any).labels as any[]) : []
                const n = Array.isArray((base as any)?.data) ? (base as any).data.length : labels.length
                const bg =
                  Array.isArray((base as any).backgroundColor) && (base as any).backgroundColor.length > 0
                    ? (base as any).backgroundColor
                    : ensureArrayColors(Math.max(1, n))
                return {
                  ...base,
                  backgroundColor: bg,
                }
              }
              return base
            }),
          }
        })()

        return (
          <Box sx={{ 
            height: "100%", 
            display: "flex", 
            flexDirection: "column", 
            p: 1.5,
            overflow: "visible",
          }}>
            <Box
              sx={{
                height: `${titleHeight}px`,
                maxHeight: `${titleHeight}px`,
                px: 0.25,
                mb: 0.5,
                flexShrink: 0,
              }}
            >
                <AutoFitText
                measureText={widget.title}
                  minFontSize={widgetTitleMinPx}
                maxFontSize={widgetTitleMaxPx}
                lineHeight={1.05}
                fontWeight={700}
                whiteSpace="nowrap"
                textAlign="center"
                sx={{
                  color: widgetMutedTextColor,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {widget.title}
              </AutoFitText>
            </Box>
            <Box sx={{ 
              flexGrow: 1, 
              position: "relative",
              backgroundColor: "transparent",
              border: "none",
              outline: "none",
              minHeight: 0,
              overflow: "visible", // Allow labels to overflow
              mx: 0, // No negative margin needed with minimal padding
              // For pie/donut we only switch to the side-by-side
              // [chart canvas] [scrollable legend] layout when the slice
              // list is too long for the native Chart.js legend. For short
              // lists we let Chart.js render its own legend inline so the
              // original well-formatted look is preserved.
              ...(isPieOrDonut && !useNativePieLegend
                ? {
                    display: "flex",
                    flexDirection: containerSize.width >= 320 ? "row" : "column",
                    gap: containerSize.width >= 320 ? 1 : 0.5,
                    alignItems: "stretch",
                  }
                : null),
            }}>
              {(effectiveWidgetType === WidgetType.BAR_CHART ||
                effectiveWidgetType === WidgetType.MULTIPLE_SERIES_BAR_CHART ||
                effectiveWidgetType === WidgetType.STACKED_BAR_CHART) && (
                <Bar data={enhancedChartData} options={chartOptions} ref={chartRef} />
              )}
              {(effectiveWidgetType === WidgetType.LINE_CHART ||
                effectiveWidgetType === WidgetType.MULTIPLE_SERIES_LINE_CHART ||
                effectiveWidgetType === WidgetType.AREA_CHART ||
                effectiveWidgetType === WidgetType.STACKED_AREA_CHART) && (
                <Line data={enhancedChartData} options={chartOptions} ref={chartRef} />
              )}
              {isPieOrDonut ? (() => {
                // Short list → render the chart inline and let Chart.js's
                // own legend handle the keys (this is the "old logic" the
                // user asked us to restore for the common case).
                if (useNativePieLegend) {
                  return effectiveWidgetType === WidgetType.PIE_CHART ? (
                    <Pie data={enhancedChartData} options={chartOptions} ref={chartRef} plugins={chartPlugins} />
                  ) : (
                    <Doughnut data={enhancedChartData} options={chartOptions} ref={chartRef} plugins={chartPlugins} />
                  )
                }

                // Long list → pair the chart with the custom scrollable
                // legend so nothing gets clipped by the pie.
                const labelsArr = Array.isArray((enhancedChartData as any)?.labels)
                  ? ((enhancedChartData as any).labels as any[])
                  : []
                const ds0 = Array.isArray((enhancedChartData as any)?.datasets) ? (enhancedChartData as any).datasets[0] : null
                const bgArr = ds0 && Array.isArray(ds0.backgroundColor) ? ds0.backgroundColor : []
                const legendItems = labelsArr.map((label: any, i: number) => ({
                  label: String(label ?? ""),
                  color: String(
                    (Array.isArray(bgArr) ? bgArr[i] : bgArr) ||
                      widgetColors.series?.[i % Math.max(1, widgetColors.series.length)] ||
                      themeConfig.brandColors.navy,
                  ),
                }))
                // Hide the custom legend on truly tiny tiles — the centre
                // overlay on hover already shows the slice name there.
                const showLegend = forcePieLegend || (!isTinyChart && legendItems.length > 1)
                const isSideLegend = containerSize.width >= 320
                const legendWidthPx = Math.max(96, Math.min(160, Math.floor(containerSize.width * 0.34)))
                const legendHeightPx = Math.max(56, Math.min(96, Math.floor(containerSize.height * 0.32)))
                return (
                  <>
                    <Box sx={{ position: "relative", flexGrow: 1, minWidth: 0, minHeight: 0 }}>
                      {effectiveWidgetType === WidgetType.PIE_CHART ? (
                        <Pie data={enhancedChartData} options={chartOptions} ref={chartRef} plugins={chartPlugins} />
                      ) : (
                        <Doughnut data={enhancedChartData} options={chartOptions} ref={chartRef} plugins={chartPlugins} />
                      )}
                    </Box>
                    {showLegend && (
                      <Box
                        sx={
                          isSideLegend
                            ? {
                                width: `${legendWidthPx}px`,
                                flexShrink: 0,
                                minHeight: 0,
                                display: "flex",
                                flexDirection: "column",
                              }
                            : {
                                width: "100%",
                                height: `${legendHeightPx}px`,
                                flexShrink: 0,
                                minHeight: 0,
                                display: "flex",
                                flexDirection: "column",
                              }
                        }
                      >
                        <ScrollableChartLegend
                          items={legendItems}
                          textColor={widgetColors.text}
                          mutedTextColor={widgetMutedTextColor}
                          fontSize={legendSize}
                        />
                      </Box>
                    )}
                  </>
                )
              })() : null}
            </Box>
          </Box>
        )

      case WidgetType.TABLE: {
        const OUTER_PAD_PX = 12
        const isTotalLabourTable = String((widget as any)?.id || "") === "hr-total-labour"
        const isBreakdown = (widget as any)?.dataConfigMode === "breakdown"
        const breakdownChartData = isBreakdown ? (data as any)?.breakdownChartData : null

        const visibleSeries = Array.isArray((widget as any)?.dataSeries)
          ? ((widget as any).dataSeries as any[]).filter((s) => s?.visible !== false)
          : []

        const getValueFromItem = (item: any, series: any): number => {
          const dt = series?.dataType
          const optKey = typeof series?.dataOption === "string" ? series.dataOption : undefined
          const mode = (series?.displayMode || "quantity") as "price" | "quantity" | "percentage" | "score"
          const base = dt ? item?.[dt] : null
          const bucket = optKey ? base?.options?.[optKey] || base : base
          if (!bucket) {
            // Fallback: try common scalar keys.
            return getValueForDisplayMode(item, mode)
          }
          return getValueForDisplayMode(bucket, mode)
        }

        const formatCell = (value: number, mode: "price" | "quantity" | "percentage" | "score", dtHint?: any) => {
          if (mode === "price") return formatValueByDataType(value, String(dtHint || ""))
          if (mode === "percentage") return `${Number.isFinite(value) ? value.toFixed(1) : "0.0"}%`
          if (mode === "score") return `${Number.isFinite(value) ? value.toFixed(1) : "0.0"}`
          return (Number.isFinite(value) ? value : 0).toLocaleString("en-GB")
        }

        const buildTotals = (values: number[], mode: "price" | "quantity" | "percentage" | "score") => {
          if (values.length === 0) return 0
          if (mode === "percentage" || mode === "score") {
            const sum = values.reduce((a, b) => a + (Number(b) || 0), 0)
            return sum / values.length
          }
          return values.reduce((a, b) => a + (Number(b) || 0), 0)
        }

        const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

        const measureCtxRef: any = (DynamicWidget as any).__measureCtxRef || { current: null }
        ;(DynamicWidget as any).__measureCtxRef = measureCtxRef

        const getMeasureCtx = () => {
          if (measureCtxRef.current) return measureCtxRef.current as CanvasRenderingContext2D
          const canvas = document.createElement("canvas")
          measureCtxRef.current = canvas.getContext("2d")
          return measureCtxRef.current as CanvasRenderingContext2D
        }

        const measureWidth = (text: string, fontSizePx: number, fontWeight: number) => {
          const ctx = getMeasureCtx()
          const family = (theme as any)?.typography?.fontFamily || "Roboto, Arial, sans-serif"
          ctx.font = `${fontWeight} ${fontSizePx}px ${family}`
          return ctx.measureText(String(text || "")).width || 0
        }

        const fitFontPx = (texts: string[], colW: number, padX: number, basePx: number, fontWeight: number, minPx: number) => {
          const usableW = Math.max(1, colW - padX * 2 - 10)
          const widestAtBase = Math.max(1, ...texts.map((t) => measureWidth(t, basePx, fontWeight)))
          // Scale as large as possible without clipping (keep a tiny safety margin).
          const scaled = Math.floor((basePx * usableW) / widestAtBase * 0.96)
          // Allow growing above basePx.
          // basePx is height-derived and can be too conservative when there is lots of horizontal space.
          // Cap by column width so 3-5 column tables can get appropriately large text.
          const maxPxByWidth = Math.max(basePx, Math.min(56, Math.floor(colW * 0.58)))
          const maxPx = Math.max(maxPxByWidth, Math.floor(basePx * 2.8))
          return clamp(scaled, minPx, maxPx)
        }

        // Shrink-only fit: pick `basePx` whenever the column has room, otherwise
        // step down (down to `minPx`) just enough to stop clipping. Tables that
        // want consistent type across cells (HR labour, Stock pivots, etc.) use
        // this so wide columns can't blow body text up to 40-50px.
        const fitFontPxShrink = (
          texts: string[],
          colW: number,
          padX: number,
          basePx: number,
          fontWeight: number,
          minPx: number,
        ) => Math.min(basePx, fitFontPx(texts, colW, padX, basePx, fontWeight, minPx))

        // Fixed type scale for pivot/breakdown tables (HR labour, Stock pivots,
        // series tables). Body sits one notch below the shared widget title
        // (16px) so the table reads as supporting content, not headline. Header
        // is +1px for hierarchy.
        const tableBodyTargetPx = 13
        const tableHeadTargetPx = 14

        const computeBreakdownTableSizing = (colCount: number, bodyRowCount: number) => {
          const w = Math.max(1, containerSize.width || 0)
          const h = Math.max(1, containerSize.height || 0)
          const titlePx = clamp(Math.round(h * 0.085), 16, 34)
          const availableH = Math.max(80, h - titlePx - 10)
          const totalRows = Math.max(1, bodyRowCount + 1)
          const targetRowH = clamp(Math.floor(availableH / totalRows), 18, 52)
          const cellPadY = clamp(Math.floor(targetRowH * 0.18), 3, 8)
          const textH = Math.max(12, targetRowH - cellPadY * 2)
          const bodyFont = clamp(Math.floor(textH * 0.86), 10, 30)
          const headFont = clamp(bodyFont + 1, 11, 32)
          const cellPadX = clamp(Math.floor((w / Math.max(1, colCount)) * 0.04), 4, 12)
          return {
            titlePx,
            targetRowH,
            headFont,
            bodyFont,
            cellPadY,
            cellPadX,
            nameColMin: clamp(Math.floor(w * 0.28), 90, 280),
            totalColMin: clamp(Math.floor(w * 0.16), 70, 180),
          }
        }

        // Simple row-table: if a widget supplies `data.data` as an array of row objects,
        // render a straightforward table (used by Bookings table / hourly rollups).
        const simpleRows = Array.isArray((data as any)?.data) ? ((data as any).data as any[]) : []
        const simpleRow0 = simpleRows[0]
        const simpleColumns =
          simpleRows.length > 0 && simpleRow0 && typeof simpleRow0 === "object" && !Array.isArray(simpleRow0)
            ? Object.keys(simpleRow0)
            : []

        if (simpleColumns.length > 0) {
          const wid = String((widget as any)?.id || "").trim().toLowerCase()
          const wtDataType = (widget as any)?.dataType as DataType | undefined
          const isBookingsSimpleTable = wid === "bookings-table"
          const isFinanceSimpleTable =
            wid === "finance-revenue-table" ||
            wid === "finance-costs-table" ||
            wtDataType === DataType.REVENUE_BY_CUSTOMER ||
            wtDataType === DataType.EXPENSES_BY_CATEGORY ||
            wtDataType === DataType.EXPENSE_BREAKDOWN
          const isPosSimpleTable = wid === "pos-bills-table" || wid === "pos-reviews" || wid === "pos-top-items"
          // Global dashboard "Low Stock Watch" table — reuse the shared,
          // consistent font sizing so short cells don't balloon vs text columns.
          const isGlobalSimpleTable = wid === "global-stock-health" || wtDataType === DataType.LOW_STOCK_ITEMS
          // Match HR `hr-total-labour` table rhythm: slightly larger type + tighter padding.
          const labourLikeSimpleTable =
            isBookingsSimpleTable || isPosSimpleTable || isFinanceSimpleTable || isGlobalSimpleTable
          const fontScale = labourLikeSimpleTable ? 1.12 : 1
          const padScale = labourLikeSimpleTable ? 0.85 : 1
          const padX = 10
          const effectivePadX = labourLikeSimpleTable ? Math.max(2, Math.round(padX * padScale)) : padX
          const titleH = Math.max(containerSize.height * 0.12, 24)
          const bodyH = Math.max(1, containerSize.height - titleH - OUTER_PAD_PX * 2)
          const availableW = Math.max(1, containerSize.width - OUTER_PAD_PX * 2)
          const defaultColW = Math.max(60, Math.floor(availableW / simpleColumns.length))
          const simpleRowsForLayout = (() => {
            const shouldTransposeFinance =
              isFinanceSimpleTable && simpleColumns.length >= 7 && availableW < Math.max(820, simpleColumns.length * 92)
            if (!shouldTransposeFinance) return simpleRows
            return simpleColumns.slice(1).map((column) => {
              const row: any = {
                [simpleColumns[0]]: column,
              }
              simpleRows.slice(0, 24).forEach((sourceRow: any) => {
                row[String(sourceRow?.[simpleColumns[0]] ?? "")] = sourceRow?.[column] ?? ""
              })
              return row
            })
          })()
          const simpleColumnsForLayout =
            simpleRowsForLayout.length > 0 && simpleRowsForLayout[0] && typeof simpleRowsForLayout[0] === "object" && !Array.isArray(simpleRowsForLayout[0])
              ? Object.keys(simpleRowsForLayout[0])
              : simpleColumns
          const equalSimpleColW = Math.max(44, Math.floor(availableW / Math.max(1, simpleColumnsForLayout.length)))
          /** Finance revenue/costs: fixed equal widths + HR sizingForFonts maths (see pivot `hr-total-labour` path). */
          const simpleColWidths = simpleColumnsForLayout.map((_column) =>
            labourLikeSimpleTable ? equalSimpleColW : defaultColW,
          )
          const simpleTableMinWidth = labourLikeSimpleTable
            ? availableW
            : simpleColWidths.reduce((sum, width) => sum + width, 0)
          /** Pivot tables use sizingForFonts = computeBreakdownTableSizing(colCount + 2, 8); match that for Finance simple tables */
          const sizingForLabourFonts = labourLikeSimpleTable
            ? computeBreakdownTableSizing(
                Math.max(1, simpleColumnsForLayout.length + (isFinanceSimpleTable ? 2 : 0)),
                isFinanceSimpleTable ? 8 : 10,
              )
            : null
          const headBase = sizingForLabourFonts
            ? isFinanceSimpleTable
              ? Math.max(9, Math.round(sizingForLabourFonts.headFont * fontScale))
              : Math.max(11, Math.round(sizingForLabourFonts.headFont * fontScale))
            : Math.max(10, Math.floor(bodyH * 0.09 * fontScale))
          const bodyBase = sizingForLabourFonts
            ? isFinanceSimpleTable
              ? Math.max(9, Math.round(sizingForLabourFonts.bodyFont * fontScale))
              : Math.max(10, Math.round(sizingForLabourFonts.bodyFont * fontScale))
            : Math.max(10, Math.floor(bodyH * 0.085 * fontScale))
          const fitMinHead = labourLikeSimpleTable ? 11 : 9
          const fitMinBody = labourLikeSimpleTable ? 10 : 9
          const fittedHeadFonts = simpleColumnsForLayout.map((column, index) =>
            fitFontPx([String(column || "")], simpleColWidths[index], effectivePadX, headBase, 800, fitMinHead),
          )
          const formatSimpleFinanceCell = (column: string, rawValue: any) => {
            if (!isFinanceSimpleTable) return rawValue === null || rawValue === undefined ? "" : String(rawValue)
            const key = String(column || "").toLowerCase()
            if (rawValue === null || rawValue === undefined || rawValue === "") return ""
            if (key === "customer" || key === "category") return String(rawValue)
            if (key === "total" || /^\d{2}\/\d{2}\/\d{2}$/.test(String(column || ""))) {
              const amount = Number(rawValue) || 0
              return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(amount)
            }
            return String(rawValue)
          }
          const formatSimpleBookingsCell = (column: string, rawValue: any) => {
            if (!isBookingsSimpleTable) return rawValue === null || rawValue === undefined ? "" : String(rawValue)
            if (rawValue === null || rawValue === undefined || rawValue === "") return ""
            const key = String(column || "").toLowerCase()
            if (key === "date") return normalizeSimpleTableDateUk(String(rawValue))
            if (key === "amount") {
              const n = Number(rawValue)
              if (!Number.isFinite(n)) return String(rawValue)
              return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(n)
            }
            return String(rawValue)
          }
          const formatSimplePosCell = (column: string, rawValue: any) => {
            if (!isPosSimpleTable) return rawValue === null || rawValue === undefined ? "" : String(rawValue)
            if (rawValue === null || rawValue === undefined || rawValue === "") return ""
            const key = String(column || "").toLowerCase()
            if (key === "date") return normalizeSimpleTableDateUk(String(rawValue))
            if (key === "total" || key === "sales" || key === "value") {
              const n = Number(rawValue)
              if (!Number.isFinite(n)) return String(rawValue)
              return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(n)
            }
            if (key === "rating") {
              const n = Number(rawValue)
              return Number.isFinite(n) ? String(Math.round(n)) : String(rawValue)
            }
            if (key === "items" || key === "count") {
              const n = Number(rawValue)
              return Number.isFinite(n) ? n.toLocaleString("en-GB") : String(rawValue)
            }
            return String(rawValue)
          }
          const rowCount = Math.min(simpleRowsForLayout.length, 120)
          const fittedSimpleBodyFonts = simpleColumnsForLayout.map((column, index) => {
            if (isFinanceSimpleTable) {
              const texts = [
                String(column || ""),
                ...simpleRowsForLayout.slice(0, rowCount).map((row: any) => formatSimpleFinanceCell(column, row?.[column])),
              ]
              return fitFontPx(texts, simpleColWidths[index], effectivePadX, bodyBase, 400, fitMinBody)
            }
            if (isBookingsSimpleTable) {
              const texts = [
                String(column || ""),
                ...simpleRowsForLayout.slice(0, rowCount).map((row: any) => formatSimpleBookingsCell(column, row?.[column])),
              ]
              return fitFontPx(texts, simpleColWidths[index], effectivePadX, bodyBase, 400, fitMinBody)
            }
            if (isPosSimpleTable) {
              const texts = [
                String(column || ""),
                ...simpleRowsForLayout.slice(0, rowCount).map((row: any) => formatSimplePosCell(column, row?.[column])),
              ]
              return fitFontPx(texts, simpleColWidths[index], effectivePadX, bodyBase, 400, fitMinBody)
            }
            if (isGlobalSimpleTable) {
              const texts = [
                String(column || ""),
                ...simpleRowsForLayout.slice(0, rowCount).map((row: any) => {
                  const v = row?.[column]
                  return v === null || v === undefined ? "" : String(v)
                }),
              ]
              return fitFontPx(texts, simpleColWidths[index], effectivePadX, bodyBase, 400, fitMinBody)
            }
            return null
          })
          const sharedBodyFont =
            labourLikeSimpleTable && fittedSimpleBodyFonts.filter((font): font is number => typeof font === "number").length > 0
              ? Math.max(fitMinBody, Math.min(...fittedSimpleBodyFonts.filter((font): font is number => typeof font === "number")))
              : null
          const simpleBodyFonts =
            sharedBodyFont !== null
              ? simpleColumnsForLayout.map(() => sharedBodyFont)
              : fittedSimpleBodyFonts
          // Cap the shared head font so short labels ("Total", "07/04") can't
          // balloon to ~3× the body size in finance / bookings / pos tables.
          // The cap keeps the header at most a touch larger than the body row.
          const headBodyBaseline = sharedBodyFont ?? bodyBase
          const sharedHeadCap = Math.max(fitMinHead + 1, Math.round(headBodyBaseline * 1.15))
          const sharedHeadFont =
            labourLikeSimpleTable && fittedHeadFonts.length > 0
              ? clamp(Math.min(...fittedHeadFonts), fitMinHead, sharedHeadCap)
              : null
          const headFonts =
            sharedHeadFont !== null
              ? simpleColumnsForLayout.map(() => sharedHeadFont)
              : fittedHeadFonts

          return (
            <Box
              sx={{
                height: "100%",
                display: "flex",
                flexDirection: "column",
                minHeight: 0,
                ...(labourLikeSimpleTable
                  ? { px: 1.5, py: 1.25, gap: 0.75 }
                  : { p: `${OUTER_PAD_PX}px` }),
              }}
            >
              <Box
                sx={{
                  height: labourLikeSimpleTable ? `${Math.max(containerSize.height * 0.12, 20)}px` : `${titleH}px`,
                  maxHeight: labourLikeSimpleTable ? `${Math.max(containerSize.height * 0.12, 20)}px` : undefined,
                  mb: labourLikeSimpleTable ? 0 : 1,
                  px: labourLikeSimpleTable ? 0.25 : 0,
                  flexShrink: 0,
                }}
              >
                <AutoFitText
                  measureText={widget.title}
                  minFontSize={widgetTitleMinPx}
                  maxFontSize={widgetTitleMaxPx}
                  lineHeight={1.05}
                  fontWeight={700}
                  whiteSpace="nowrap"
                  textAlign="center"
                  sx={{
                    color: widgetMutedTextColor,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {widget.title}
                </AutoFitText>
              </Box>

              <Box sx={{ flexGrow: 1, minHeight: 0, width: "100%" }}>
                <TableContainer
                  sx={{
                    flexGrow: 1,
                    minHeight: 0,
                    height: "100%",
                    overflowY: "auto",
                    overflowX: labourLikeSimpleTable ? "hidden" : "auto",
                    borderRadius: labourLikeSimpleTable ? 0 : undefined,
                    border: labourLikeSimpleTable ? "none" : undefined,
                    backgroundColor: labourLikeSimpleTable ? "transparent" : undefined,
                    boxShadow: labourLikeSimpleTable ? "none" : undefined,
                  }}
                >
                  <MuiTable
                    stickyHeader
                    size="small"
                    sx={{
                      tableLayout: "fixed",
                      width: "100%",
                      minWidth: labourLikeSimpleTable ? "100%" : `${simpleTableMinWidth}px`,
                      borderCollapse: "separate",
                      borderSpacing: labourLikeSimpleTable ? "2px 2px" : "3px 3px",
                      ...(labourLikeSimpleTable
                        ? {
                            "& .MuiTableCell-root": {
                              lineHeight: 1.15,
                              verticalAlign: "middle",
                              borderBottom: "none",
                              borderRadius: "4px",
                              backgroundColor: alpha(theme.palette.background.paper, 0.68),
                            },
                            "& .MuiTableHead .MuiTableCell-root": {
                              whiteSpace: "normal",
                              overflow: "visible",
                              textOverflow: "clip",
                              wordBreak: "break-word",
                              verticalAlign: "bottom",
                              fontWeight: 800,
                              backgroundColor: alpha(theme.palette.background.paper, 0.92),
                            },
                            "& .MuiTableBody .MuiTableCell-root:first-of-type": {
                              whiteSpace: "normal",
                              overflow: "visible",
                              textOverflow: "clip",
                              wordBreak: "break-word",
                            },
                            "& .MuiTableBody-root .MuiTableRow-root:nth-of-type(even) .MuiTableCell-root": {
                              backgroundColor: alpha(theme.palette.background.default, 0.35),
                            },
                          }
                        : {}),
                    }}
                  >
                    <TableHead>
                      <TableRow>
                        {simpleColumnsForLayout.map((c, columnIdx) => (
                          <TableCell
                            key={`simple-hdr-${columnIdx}-${String(c)}`}
                            align={
                              (isBookingsSimpleTable && String(c).toLowerCase() === "customer") ||
                              (isPosSimpleTable && ["customer", "comment"].includes(String(c).toLowerCase())) ||
                              (isFinanceSimpleTable && ["customer", "category"].includes(String(c).toLowerCase())) ||
                              (isGlobalSimpleTable && ["item", "category"].includes(String(c).toLowerCase()))
                                ? "left"
                                : "center"
                            }
                            sx={{
                              fontWeight: 800,
                              fontSize: `${headFonts[columnIdx]}px`,
                              px: `${labourLikeSimpleTable ? effectivePadX : padX}px`,
                              py: `${Math.max(2, Math.round(6 * (labourLikeSimpleTable ? padScale : 1)))}px`,
                              minWidth: simpleColWidths[columnIdx],
                              width: `${100 / Math.max(1, simpleColumnsForLayout.length)}%`,
                              maxWidth: labourLikeSimpleTable ? "none" : simpleColWidths[columnIdx],
                              whiteSpace: "normal",
                              wordBreak: "break-word",
                              lineHeight: labourLikeSimpleTable ? 1.15 : 1.05,
                              borderBottom: "none",
                              borderRadius: "4px",
                              backgroundColor: alpha(theme.palette.background.paper, 0.92),
                            }}
                          >
                            {c}
                          </TableCell>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {simpleRowsForLayout.slice(0, rowCount).map((r: any, idx: number) => (
                        <TableRow key={`simple-row-${idx}`} sx={{ "& td": { borderBottom: "none" } }}>
                          {simpleColumnsForLayout.map((c, columnIdx) => {
                            const raw = r?.[c]
                            const text = isFinanceSimpleTable
                              ? formatSimpleFinanceCell(c, raw)
                              : isBookingsSimpleTable
                                ? formatSimpleBookingsCell(c, raw)
                                : isPosSimpleTable
                                  ? formatSimplePosCell(c, raw)
                                  : raw === null || raw === undefined
                                    ? ""
                                    : String(raw)
                            const bodyPx =
                              simpleBodyFonts[columnIdx] ||
                              fitFontPx(
                                [text || c],
                                simpleColWidths[columnIdx],
                                labourLikeSimpleTable ? effectivePadX : padX,
                                  bodyBase,
                                  400,
                                  fitMinBody,
                                )
                            const isLeftAlignedColumn =
                              (isBookingsSimpleTable && String(c).toLowerCase() === "customer") ||
                              (isPosSimpleTable && ["customer", "comment"].includes(String(c).toLowerCase())) ||
                              (isFinanceSimpleTable && ["customer", "category"].includes(String(c).toLowerCase())) ||
                              (isGlobalSimpleTable && ["item", "category"].includes(String(c).toLowerCase()))
                            return (
                              <TableCell
                                key={`${idx}-${columnIdx}-${String(c)}`}
                                align={isLeftAlignedColumn ? "left" : "center"}
                                sx={{
                                  fontWeight: 400,
                                  fontSize: `${bodyPx}px`,
                                  px: `${labourLikeSimpleTable ? effectivePadX : padX}px`,
                                  py: `${Math.max(2, Math.round(6 * (labourLikeSimpleTable ? padScale : 1)))}px`,
                                  minWidth: simpleColWidths[columnIdx],
                                  width: `${100 / Math.max(1, simpleColumnsForLayout.length)}%`,
                                  maxWidth: labourLikeSimpleTable ? "none" : simpleColWidths[columnIdx],
                                  whiteSpace: "normal",
                                  wordBreak: "break-word",
                                  lineHeight: labourLikeSimpleTable ? 1.15 : 1.05,
                                  borderBottom: "none",
                                  borderRadius: "4px",
                                  ...(labourLikeSimpleTable
                                    ? {}
                                    : { backgroundColor: alpha(theme.palette.background.paper, idx % 2 === 0 ? 0.72 : 0.54) }),
                                }}
                              >
                                {text}
                              </TableCell>
                            )
                          })}
                        </TableRow>
                      ))}
                    </TableBody>
                  </MuiTable>
                </TableContainer>
              </Box>
            </Box>
          )
        }

        const normalizeDateLabel = (raw: string) => {
          const s = String(raw || "").trim()
          const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
          if (iso) return `${iso[3]}/${iso[2]}/${iso[1].slice(-2)}`
          const slash = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/)
          if (slash) {
            // Prefer UK dd/MM. If the input looks like US MM/dd (e.g. 04/28/2026), swap when month would be invalid.
            const a = Number(slash[1])
            const b = Number(slash[2])
            const looksUS = a >= 1 && a <= 12 && b > 12 && b <= 31
            const dd = String(looksUS ? b : a).padStart(2, "0")
            const mm = String(looksUS ? a : b).padStart(2, "0")
            const yy = slash[3].length === 4 ? slash[3].slice(-2) : slash[3].padStart(2, "0")
            return `${dd}/${mm}/${yy}`
          }
          const d = parseDateSafe(s)
          if (d) return formatDateFns(d, "dd/MM/yy")
          return s
        }

        /** Prefer dd/MM/yy when width allows, then dd/MM — never blank. */
        const compactDateLabelToFit = (raw: string, colW: number, padX: number, headFontPx: number, rotate: boolean) => {
          const s = normalizeDateLabel(raw)
          const usableW = Math.max(1, colW - padX * 2 - 10)
          const m = s.match(/^(\d{2})\/(\d{2})\/(\d{2})$/)
          const candidates = m ? [s, `${m[1]}/${m[2]}`] : [s]

          const angle = rotate ? Math.PI / 4 : 0
          const cos = rotate ? Math.cos(angle) : 1
          const sin = rotate ? Math.sin(angle) : 0
          const approxTextH = headFontPx * 1.2

          for (const c of candidates) {
            if (!c) continue
            const w = measureWidth(c, headFontPx, 800)
            const requiredW = rotate ? w * cos + approxTextH * sin + 4 : w + 4
            if (requiredW <= usableW) return c
          }
          return candidates[candidates.length - 1] || s
        }

        const splitHourlyDateLabel = (raw: string) => {
          const d = parseDateSafe(String(raw || ""))
          if (!d) return null
          return {
            date: formatDateFns(d, "dd/MM/yy"),
            hour: formatDateFns(d, "HH:00"),
          }
        }

        const computeColumnFonts = (opts: {
          containerW: number
          nameColW: number
          totalColW: number
          padX: number
          baseHeadFont: number
          baseBodyFont: number
          headerLabels: string[]
          rowLabels: string[]
          cellStrings: string[][]
          totalStrings: string[]
          grandTotalString: string
          minDateColW?: number
          equalColumns?: boolean
        }) => {
          const dateColCount = opts.headerLabels.length
          const effectiveW = Math.max(1, opts.containerW - 8)
          const equalColW = Math.max(24, Math.floor(effectiveW / Math.max(1, dateColCount + 2)))
          const minDateColW = opts.minDateColW ?? 68
          let nameColW = opts.equalColumns ? equalColW : Math.max(54, Math.min(opts.nameColW, Math.floor(effectiveW * 0.42)))
          let totalColW = opts.equalColumns ? equalColW : Math.max(48, Math.min(opts.totalColW, Math.floor(effectiveW * 0.24)))
          let remainingW = Math.max(1, effectiveW - nameColW - totalColW)
          const minimumDateAreaW = Math.max(1, dateColCount) * minDateColW

          if (!opts.equalColumns && remainingW < minimumDateAreaW) {
            const deficit = minimumDateAreaW - remainingW
            const nameShrink = Math.min(deficit * 0.65, Math.max(0, nameColW - 58))
            nameColW -= nameShrink
            const totalShrink = Math.min(deficit - nameShrink, Math.max(0, totalColW - 50))
            totalColW -= totalShrink
            remainingW = Math.max(1, effectiveW - nameColW - totalColW)
          }

          const dateColW = opts.equalColumns
            ? equalColW
            : Math.max(minDateColW, Math.floor(remainingW / Math.max(1, dateColCount)))
          const tableW = nameColW + totalColW + dateColW * Math.max(1, dateColCount)

          const headFonts: number[] = []
          const bodyFonts: number[] = []

          const seriesAdornmentW = 10
          const seriesColW = Math.max(16, nameColW - seriesAdornmentW)
          headFonts.push(fitFontPx(["Series"], seriesColW, opts.padX, opts.baseHeadFont, 800, 2))
          bodyFonts.push(fitFontPx(opts.rowLabels, seriesColW, opts.padX, opts.baseBodyFont, 400, 1))

          for (let c = 0; c < dateColCount; c++) {
            const header = String(opts.headerLabels[c] || "")
            const colTexts = [...opts.cellStrings.map((row) => String(row?.[c] ?? "")), String(opts.totalStrings?.[c] ?? "")]
            headFonts.push(fitFontPx([header], dateColW, opts.padX, opts.baseHeadFont, 800, 2))
            bodyFonts.push(fitFontPx(colTexts, dateColW, opts.padX, opts.baseBodyFont, 400, 1))
          }

          const totalTexts = [...opts.totalStrings, String(opts.grandTotalString || "")]
          headFonts.push(fitFontPx(["Total"], totalColW, opts.padX, opts.baseHeadFont, 800, 2))
          bodyFonts.push(fitFontPx(totalTexts, totalColW, opts.padX, opts.baseBodyFont, 400, 1))

          return { headFonts, bodyFonts, dateColW, nameColW, totalColW, tableW }
        }

        // Breakdown mode: use pre-built ChartJS data to form rows/cols.
        if (breakdownChartData && Array.isArray(breakdownChartData.labels) && Array.isArray(breakdownChartData.datasets)) {
          const rawColLabels0 = breakdownChartData.labels.map((l: any) => String(l))
          const breakdownTimeLabelUnit = inferTimeLabelUnit(rawColLabels0)
          const isStockTable = String((widget as any)?.id || "").startsWith("stock-")
          // When the data layer feeds us multiple datasets with the same label
          // (e.g. the HR Total Labour table on "all sites" view, where each
          // venue contributes its own "Kitchen" / "Operations" department), we
          // merge them into a single row whose values are the per-column sum.
          // This both prevents the React "duplicate key" warning AND avoids
          // showing two visually identical rows with split totals.
          const rows0Raw = (breakdownChartData.datasets as any[]).map((ds: any, idx: number) => ({
            key: String(ds?.label || `Series ${idx + 1}`),
            label: String(ds?.label || `Series ${idx + 1}`),
            color: String(ds?.borderColor || ds?.backgroundColor || resolveSeriesColor(undefined, idx)),
            values: Array.isArray(ds?.data) ? (ds.data as number[]).map((v: any) => Number(v) || 0) : [],
          }))
          const rows0 = (() => {
            const byKey = new Map<string, { key: string; label: string; color: string; values: number[] }>()
            for (const row of rows0Raw) {
              const existing = byKey.get(row.key)
              if (!existing) {
                byKey.set(row.key, { ...row, values: [...row.values] })
                continue
              }
              const maxLen = Math.max(existing.values.length, row.values.length)
              const merged: number[] = []
              for (let i = 0; i < maxLen; i += 1) {
                merged.push((existing.values[i] ?? 0) + (row.values[i] ?? 0))
              }
              existing.values = merged
            }
            return Array.from(byKey.values())
          })()

          const displayMode = ((data as any)?.breakdownMeta?.displayMode || "quantity") as any
          const sizingBase = computeBreakdownTableSizing(rawColLabels0.length + 2, rows0.length + 2)
          const transposeByFit = (() => {
            const containerW = Math.max(1, (containerSize.width || 0) - OUTER_PAD_PX * 2)
            const minDateColW = isTotalLabourTable ? 56 : 72
            const requiredW = sizingBase.nameColMin + sizingBase.totalColMin + rawColLabels0.length * minDateColW
            return requiredW > containerW
          })()
          const forceTransposeHourly = isStockTable && breakdownTimeLabelUnit === "hourly"
        const isBookingsTable = String((widget as any)?.id || "").startsWith("bookings-")
        const shouldTranspose =
            forceTransposeHourly ||
            transposeByFit ||
          (rawColLabels0.length >= 10 && rows0.length <= 6 && containerSize.width < 760) ||
          (isBookingsTable && rawColLabels0.length >= 6 && containerSize.width < 760)

          const rawColLabels = shouldTranspose ? rows0.map((r: any) => String(r.label || "")) : rawColLabels0
          const rows = shouldTranspose
            ? rawColLabels0.map((lbl: string, rowIdx: number) => ({
                key: `row-${rowIdx}`,
                label: lbl,
                // no per-row color in transposed mode
                color: undefined,
                values: rows0.map((r: any) => Number(r.values?.[rowIdx]) || 0),
              }))
            : rows0

          const colTotals = rawColLabels.map((_c: string, colIdx: number) =>
            buildTotals(rows.map((r: any) => r.values[colIdx] ?? 0), displayMode),
          )
          const rowTotals = rows.map((r: any) => buildTotals(r.values, displayMode))
          const grandTotal = buildTotals(rows.flatMap((r: any) => r.values), displayMode)

          const sizing = computeBreakdownTableSizing(rawColLabels.length + 2, rows.length + 2)
          const rowLabels = rows.map((r: any) => String(r.label || ""))
          const cellStrings = rows.map((r: any) => rawColLabels.map((_c: string, colIdx: number) => formatCell(r.values[colIdx] ?? 0, displayMode, widget.dataType)))
          const totalStrings = colTotals.map((v: number) => formatCell(v, displayMode, widget.dataType))
          const grandTotalString = formatCell(grandTotal, displayMode, widget.dataType)
          const rowTotalStrings = rowTotals.map((v: number) => formatCell(v, displayMode, widget.dataType))

          // Breakdown tables (HR labour, Stock pivots, etc.) use fixed font
          // targets that match the rest of the dashboard. Per-column fitting
          // is shrink-only (`fitFontPxShrink`) so wide columns can't blow text
          // up to 40-50px — they just stay at the target and only shrink when
          // the actual cell text wouldn't fit the column.
          const padScale = isTotalLabourTable ? 0.85 : 1
          const tablePadX = Math.max(2, Math.round(sizing.cellPadX * padScale))

          const tmp = computeColumnFonts({
            containerW: Math.max(1, (containerSize.width || 0) - OUTER_PAD_PX * 2),
            nameColW: sizing.nameColMin,
            totalColW: sizing.totalColMin,
            padX: tablePadX,
            baseHeadFont: tableHeadTargetPx,
            baseBodyFont: tableBodyTargetPx,
            headerLabels: rawColLabels,
            rowLabels,
            cellStrings,
            totalStrings,
            grandTotalString,
            minDateColW: isTotalLabourTable ? 56 : 68,
            equalColumns: false,
          })

          let { headFonts, bodyFonts, dateColW, nameColW, totalColW, tableW } = tmp
          // Post-clamp the per-column fits to the shared target so columns with
          // very short cell values can't grow above the rest of the table.
          headFonts = headFonts.map((px: number) => Math.min(px, tableHeadTargetPx))
          bodyFonts = bodyFonts.map((px: number) => Math.min(px, tableBodyTargetPx))
          const bodyBaseFont = tableBodyTargetPx
          const hourlyRowParts = rowLabels.map((label: string) => splitHourlyDateLabel(label))
          const splitDateHourRows =
            shouldTranspose &&
            breakdownTimeLabelUnit === "hourly" &&
            hourlyRowParts.some(Boolean) &&
            (isTotalLabourTable || isStockTable)
          if (splitDateHourRows) {
            const availableW = Math.max(1, (containerSize.width || 0) - OUTER_PAD_PX * 2 - 8)
            const dataCols = Math.max(1, rawColLabels.length)
            const compactDateW = clamp(Math.round(availableW * 0.16), 66, 108)
            const compactHourW = clamp(Math.round(availableW * 0.09), 44, 62)
            const compactTotalW = clamp(Math.round(availableW * 0.14), 62, 104)
            const remainingDataW = Math.max(dataCols * 44, availableW - compactDateW - compactHourW - compactTotalW)
            nameColW = compactDateW + compactHourW
            totalColW = compactTotalW
            dateColW = Math.max(44, Math.floor(remainingDataW / dataCols))
            tableW = nameColW + totalColW + dateColW * dataCols
            headFonts = [
              fitFontPxShrink(["Date"], compactDateW, tablePadX, tableHeadTargetPx, 800, 8),
              ...rawColLabels.map((label: string) => fitFontPxShrink([label], dateColW, tablePadX, tableHeadTargetPx, 800, 8)),
              fitFontPxShrink(["Total"], totalColW, tablePadX, tableHeadTargetPx, 800, 8),
            ]
            bodyFonts = [
              fitFontPxShrink(rowLabels, nameColW, tablePadX, bodyBaseFont, 400, 8),
              ...(cellStrings[0]?.map((_text: string, colIdx: number) =>
                fitFontPxShrink(
                  cellStrings.map((row: string[]) => String(row?.[colIdx] ?? "")),
                  dateColW,
                  tablePadX,
                  bodyBaseFont,
                  400,
                  8,
                ),
              ) ?? []),
              fitFontPxShrink(rowTotalStrings, totalColW, tablePadX, bodyBaseFont, 800, 8),
            ]
          }
          const rowLabelFonts = rowLabels.map((label: string) => fitFontPxShrink([label], nameColW, tablePadX, bodyBaseFont, 400, 8))
          const rowTotalFonts = rowTotalStrings.map((text: string) => fitFontPxShrink([text], totalColW, tablePadX, bodyBaseFont, 800, 8))
          const cellFonts = cellStrings.map((row: string[]) =>
            row.map((text: string) => fitFontPxShrink([String(text)], dateColW, tablePadX, bodyBaseFont, 400, 8)),
          )
          const colTotalFonts = totalStrings.map((text: string) => fitFontPxShrink([text], dateColW, tablePadX, bodyBaseFont, 900, 8))
          const grandTotalFont = fitFontPxShrink([grandTotalString], totalColW, tablePadX, bodyBaseFont, 900, 8)
          const seriesHeaderLabel = nameColW < 60 ? "S" : nameColW < 90 ? "Ser" : "Series"
          const totalHeaderLabel = totalColW < 60 ? "T" : totalColW < 90 ? "Tot" : "Total"
          const rotateDates = !shouldTranspose && dateColW < (rawColLabels.length >= 7 ? 70 : 58)
          const hourColW = splitDateHourRows ? Math.min(82, Math.max(46, Math.floor(nameColW * 0.38))) : 0
          const dateNameColW = splitDateHourRows ? Math.max(54, nameColW - hourColW) : nameColW
          const rowDateFonts = splitDateHourRows
            ? hourlyRowParts.map((parts: { date: string; hour: string } | null, idx: number) =>
                fitFontPx([parts?.date || rowLabels[idx] || ""], dateNameColW, tablePadX, bodyBaseFont, 400, 8),
              )
            : rowLabelFonts
          const rowHourFonts = splitDateHourRows
            ? hourlyRowParts.map((parts: { date: string; hour: string } | null) =>
                fitFontPx([parts?.hour || ""], hourColW, tablePadX, bodyBaseFont, 500, 8),
              )
            : []
          const colLabels = shouldTranspose
            ? rawColLabels.map((l: string) => l)
            : rawColLabels.map((l: string, i: number) =>
                compactDateLabelToFit(l, dateColW, sizing.cellPadX, headFonts[i + 1] || sizing.headFont, rotateDates),
              )

          const headerRowHeight = (() => {
            if (!rotateDates) return sizing.targetRowH + 2
            const angle = Math.PI / 4
            const sin = Math.sin(angle)
            const cos = Math.cos(angle)
            const h = Math.max(
              ...colLabels.map((lbl: string, i: number) => {
                if (!lbl) return sizing.targetRowH + 2
                const fontPx = headFonts[i + 1] || sizing.headFont
                const w = measureWidth(lbl, fontPx, 800)
                const textH = fontPx * 1.2
                const requiredH = w * sin + textH * cos
                return Math.ceil(requiredH + sizing.cellPadY * 2 + 6)
              }),
              sizing.targetRowH + 2,
            )
            return h
          })()

          return (
            <Box
              sx={{
                height: "100%",
                display: "flex",
                flexDirection: "column",
                px: 1.5,
                py: 1.25,
                minHeight: 0,
                gap: 0.75,
              }}
            >
              <Box
                sx={{
                  height: `${Math.max(containerSize.height * 0.12, 20)}px`,
                  maxHeight: `${Math.max(containerSize.height * 0.12, 20)}px`,
                  px: 0.25,
                  flexShrink: 0,
                }}
              >
                <AutoFitText
                  measureText={widget.title}
                  minFontSize={widgetTitleMinPx}
                  maxFontSize={widgetTitleMaxPx}
                  lineHeight={1.05}
                  fontWeight={700}
                  whiteSpace="nowrap"
                  textAlign="center"
                  sx={{
                    color: widgetMutedTextColor,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {widget.title}
                </AutoFitText>
              </Box>

              <TableContainer
                sx={{
                  flexGrow: 1,
                  minHeight: 0,
                  overflowY: "auto",
                  overflowX: isTotalLabourTable ? "hidden" : "auto",
                  borderRadius: 0,
                  border: "none",
                  backgroundColor: "transparent",
                  boxShadow: "none",
                }}
              >
                <MuiTable
                  size="small"
                  stickyHeader
                  sx={{
                    tableLayout: "fixed",
                    width: "100%",
                    minWidth: `${Math.ceil(tableW)}px`,
                    borderCollapse: "separate",
                    borderSpacing: isTotalLabourTable ? "2px 2px" : "3px 3px",
                    "& .MuiTableCell-root": {
                      py: `${Math.max(2, Math.round(sizing.cellPadY * (isTotalLabourTable ? 0.85 : 1)))}px`,
                      px: `${Math.max(2, Math.round(sizing.cellPadX * (isTotalLabourTable ? 0.85 : 1)))}px`,
                      lineHeight: 1.15,
                      verticalAlign: "middle",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      fontSize: `${tableBodyTargetPx}px`,
                      borderBottom: "none",
                      borderRadius: "4px",
                      backgroundColor: alpha(theme.palette.background.paper, 0.68),
                    },
                    "& .MuiTableHead .MuiTableCell-root": {
                      whiteSpace: "normal",
                      overflow: "visible",
                      textOverflow: "clip",
                      wordBreak: "break-word",
                      verticalAlign: "bottom",
                    },
                    "& .MuiTableBody .MuiTableCell-root:first-of-type": {
                      whiteSpace: "normal",
                      overflow: "visible",
                      textOverflow: "clip",
                      wordBreak: "break-word",
                    },
                    "& .MuiTableCell-head": {
                      fontSize: `${tableHeadTargetPx}px`,
                      fontWeight: 800,
                      backgroundColor: alpha(theme.palette.background.paper, 0.92),
                      borderBottom: "none",
                    },
                    "& .MuiTableBody-root .MuiTableRow-root:nth-of-type(even) .MuiTableCell-root": {
                      backgroundColor: alpha(theme.palette.background.default, 0.35),
                    },
                  }}
                >
                <TableHead>
                  <TableRow sx={{ height: `${headerRowHeight}px` }}>
                      <TableCell sx={{ minWidth: 0, width: dateNameColW, maxWidth: dateNameColW, fontSize: `${headFonts[0]}px` }}>
                        {shouldTranspose ? "Date" : seriesHeaderLabel}
                      </TableCell>
                      {splitDateHourRows ? (
                        <TableCell align="center" sx={{ minWidth: 0, width: hourColW, maxWidth: hourColW, fontSize: `${headFonts[0]}px` }}>
                          Time
                        </TableCell>
                      ) : null}
                      {colLabels.map((c: string, i: number) => (
                        <TableCell
                          key={`${c}-${i}`}
                          align="center"
                          sx={{ width: dateColW, minWidth: 0, maxWidth: dateColW, fontSize: `${headFonts[i + 1]}px` }}
                        >
                          {rotateDates && c ? (
                            <Box component="span" sx={{ position: "relative", display: "block", width: "100%", height: "100%" }}>
                              <Box
                                component="span"
                                sx={{
                                  position: "absolute",
                                  left: "50%",
                                  bottom: 2,
                                  transform: "translateX(-50%) rotate(-45deg)",
                                  transformOrigin: "center",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {c}
                              </Box>
                            </Box>
                          ) : (
                            <Typography component="span" variant="caption" sx={{ display: "block", fontSize: "inherit", fontWeight: 800, lineHeight: 1.2 }}>
                              {c}
                            </Typography>
                          )}
                        </TableCell>
                      ))}
                      <TableCell align="center" sx={{ minWidth: 0, width: totalColW, maxWidth: totalColW, fontSize: `${headFonts[headFonts.length - 1]}px` }}>
                        {totalHeaderLabel}
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {rows.map((r: any, idx: number) => (
                      <TableRow key={`${r.key ?? "row"}-${idx}`} hover sx={{ height: "auto" }}>
                        <TableCell sx={{ fontSize: `${rowDateFonts[idx] || rowLabelFonts[idx] || bodyFonts[0]}px`, minWidth: 0, width: dateNameColW, maxWidth: dateNameColW }}>
                          <Typography
                            variant="body2"
                            sx={{
                              fontSize: "inherit",
                              minWidth: 0,
                              whiteSpace: "normal",
                              overflow: "visible",
                              textOverflow: "clip",
                              wordBreak: "break-word",
                              lineHeight: 1.15,
                            }}
                          >
                            {splitDateHourRows
                              ? hourlyRowParts[idx]?.date || r.label
                              : shouldTranspose
                                ? normalizeDateLabel(r.label)
                                : r.label}
                          </Typography>
                        </TableCell>
                        {splitDateHourRows ? (
                          <TableCell align="center" sx={{ fontSize: `${rowHourFonts[idx] || bodyFonts[0]}px`, minWidth: 0, width: hourColW, maxWidth: hourColW }}>
                            {hourlyRowParts[idx]?.hour || ""}
                          </TableCell>
                        ) : null}
                        {colLabels.map((_c: string, colIdx: number) => (
                          <TableCell key={`${r.key ?? "row"}-${idx}-${colIdx}`} align="center" sx={{ width: dateColW, minWidth: 0, maxWidth: dateColW, fontSize: `${cellFonts[idx]?.[colIdx] || bodyFonts[colIdx + 1]}px` }}>
                            {cellStrings[idx]?.[colIdx] ?? formatCell(r.values[colIdx] ?? 0, displayMode, widget.dataType)}
                          </TableCell>
                        ))}
                        <TableCell align="center" sx={{ fontWeight: 800, fontSize: `${rowTotalFonts[idx] || bodyFonts[bodyFonts.length - 1]}px`, minWidth: 0, width: totalColW, maxWidth: totalColW }}>
                          {rowTotalStrings[idx] ?? formatCell(rowTotals[idx] ?? 0, displayMode, widget.dataType)}
                        </TableCell>
                      </TableRow>
                    ))}

                    <TableRow sx={{ height: "auto" }}>
                      <TableCell sx={{ fontWeight: 900, fontSize: `${fitFontPxShrink(["Total"], dateNameColW, tablePadX, bodyBaseFont, 900, 8)}px`, minWidth: 0, width: dateNameColW, maxWidth: dateNameColW }}>
                        Total
                      </TableCell>
                      {splitDateHourRows ? (
                        <TableCell sx={{ minWidth: 0, width: hourColW, maxWidth: hourColW }} />
                      ) : null}
                      {colTotals.map((v: number, i: number) => (
                        <TableCell key={`col-total-${i}`} align="center" sx={{ fontWeight: 900, width: dateColW, minWidth: 0, maxWidth: dateColW, fontSize: `${colTotalFonts[i] || bodyFonts[i + 1]}px` }}>
                          {totalStrings[i] ?? formatCell(v, displayMode, widget.dataType)}
                        </TableCell>
                      ))}
                      <TableCell align="center" sx={{ fontWeight: 900, fontSize: `${grandTotalFont}px`, minWidth: 0, width: totalColW, maxWidth: totalColW }}>
                        {grandTotalString}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </MuiTable>
              </TableContainer>
            </Box>
          )
        }

        // Series mode: build table from history (column headers: British dd/MM when parseable).
        const history = Array.isArray((data as any)?.history) ? ((data as any).history as any[]) : []
        const rawColLabels0 = history.map((h: any) => {
          const raw = String(h?.date || "")
          const d = parseDateSafe(raw)
          if (d) return formatDateFns(d, "dd/MM/yy")
          return raw
        })

        const seriesRows0 = (visibleSeries.length > 0
          ? visibleSeries
          : [{ dataType: widget.dataType, displayMode: (widget as any)?.displayMode || "quantity", label: "Series 1", color: resolveSeriesColor(undefined, 0), visible: true }]).map(
          (s: any, idx: number) => {
            const values = history.map((item: any) => getValueFromItem(item, s))
            return {
              key: `${String(s.dataType || "series")}-${idx}-${String(s.dataOption || "none")}`,
              label: String(s.label || s.dataType || `Series ${idx + 1}`),
              color: resolveSeriesColor(s.color, idx),
              mode: (s.displayMode || "quantity") as any,
              dt: s.dataType,
              values,
            }
          },
        )

        const mode0Base = (seriesRows0[0]?.mode || "quantity") as any
        const dt0Base = seriesRows0[0]?.dt

        const sizingBase = computeBreakdownTableSizing(rawColLabels0.length + 2, seriesRows0.length + 2)
        const transposeByFit = (() => {
          const containerW = Math.max(1, (containerSize.width || 0) - OUTER_PAD_PX * 2)
          const minDateColW = isTotalLabourTable ? 56 : 72
          const requiredW = sizingBase.nameColMin + sizingBase.totalColMin + rawColLabels0.length * minDateColW
          return requiredW > containerW
        })()
        const seriesTimeLabelUnit = inferTimeLabelUnit(rawColLabels0)
        const isStockTable = String((widget as any)?.id || "").startsWith("stock-")
        const forceTransposeHourly = isStockTable && seriesTimeLabelUnit === "hourly"
        const isBookingsTable = String((widget as any)?.id || "").startsWith("bookings-")
        const shouldTranspose =
          forceTransposeHourly ||
          transposeByFit ||
          (rawColLabels0.length >= 10 && seriesRows0.length <= 6 && containerSize.width < 760) ||
          (isBookingsTable && rawColLabels0.length >= 6 && containerSize.width < 760)

        const rawColLabels = shouldTranspose ? seriesRows0.map((r: any) => String(r.label || "")) : rawColLabels0
        const seriesRows = shouldTranspose
          ? rawColLabels0.map((lbl: string, rowIdx: number) => ({
              key: `row-${rowIdx}`,
              label: lbl,
              color: undefined,
              mode: mode0Base,
              dt: dt0Base,
              values: seriesRows0.map((r: any) => Number(r.values?.[rowIdx]) || 0),
            }))
          : seriesRows0

        const colTotals = rawColLabels.map((_c: string, colIdx: number) => {
          const mode = seriesRows[0]?.mode || "quantity"
          return buildTotals(seriesRows.map((r: any) => r.values[colIdx] ?? 0), mode)
        })
        const rowTotals = seriesRows.map((r: any) => buildTotals(r.values, r.mode))
        const mode0 = seriesRows[0]?.mode || "quantity"
        const grandTotal = buildTotals(seriesRows.flatMap((r: any) => r.values), mode0)

        const sizing = computeBreakdownTableSizing(rawColLabels.length + 2, seriesRows.length + 2)
        const rowLabels = seriesRows.map((r: any) => String(r.label || ""))
        const cellStrings = seriesRows.map((r: any) => rawColLabels.map((_c: string, colIdx: number) => formatCell(r.values[colIdx] ?? 0, r.mode, r.dt)))
        const totalStrings = colTotals.map((v: number) => formatCell(v, mode0, widget.dataType))
        const grandTotalString = formatCell(grandTotal, mode0, widget.dataType)
        const rowTotalStrings = rowTotals.map((v: number, idx: number) => formatCell(v, seriesRows[idx]?.mode || mode0, seriesRows[idx]?.dt))

        // Series table mirrors the breakdown table's fixed font targets so
        // wide widget heights don't blow body text up to 30-40px.
        const padScale = isTotalLabourTable ? 0.85 : 1
        const tablePadX = Math.max(2, Math.round(sizing.cellPadX * padScale))

        const tmp = computeColumnFonts({
          containerW: Math.max(1, (containerSize.width || 0) - OUTER_PAD_PX * 2),
          nameColW: sizing.nameColMin,
          totalColW: sizing.totalColMin,
          padX: tablePadX,
          baseHeadFont: tableHeadTargetPx,
          baseBodyFont: tableBodyTargetPx,
          headerLabels: rawColLabels,
          rowLabels,
          cellStrings,
          totalStrings,
          grandTotalString,
          minDateColW: isTotalLabourTable ? 56 : 68,
          equalColumns: false,
        })
        let { headFonts, bodyFonts, dateColW, nameColW, totalColW, tableW } = tmp
        headFonts = headFonts.map((px: number) => Math.min(px, tableHeadTargetPx))
        bodyFonts = bodyFonts.map((px: number) => Math.min(px, tableBodyTargetPx))
        const bodyBaseFont = tableBodyTargetPx
        const hourlyRowParts = rowLabels.map((label: string) => splitHourlyDateLabel(label))
        const splitDateHourRows =
          shouldTranspose &&
          seriesTimeLabelUnit === "hourly" &&
          hourlyRowParts.some(Boolean) &&
          (isTotalLabourTable || isStockTable)
        if (splitDateHourRows) {
          const availableW = Math.max(1, (containerSize.width || 0) - OUTER_PAD_PX * 2 - 8)
          const dataCols = Math.max(1, rawColLabels.length)
          const compactDateW = clamp(Math.round(availableW * 0.16), 66, 108)
          const compactHourW = clamp(Math.round(availableW * 0.09), 44, 62)
          const compactTotalW = clamp(Math.round(availableW * 0.14), 62, 104)
          const remainingDataW = Math.max(dataCols * 44, availableW - compactDateW - compactHourW - compactTotalW)
          nameColW = compactDateW + compactHourW
          totalColW = compactTotalW
          dateColW = Math.max(44, Math.floor(remainingDataW / dataCols))
          tableW = nameColW + totalColW + dateColW * dataCols
          headFonts = [
            fitFontPxShrink(["Date"], compactDateW, tablePadX, tableHeadTargetPx, 800, 8),
            ...rawColLabels.map((label: string) => fitFontPxShrink([label], dateColW, tablePadX, tableHeadTargetPx, 800, 8)),
            fitFontPxShrink(["Total"], totalColW, tablePadX, tableHeadTargetPx, 800, 8),
          ]
          bodyFonts = [
            fitFontPxShrink(rowLabels, nameColW, tablePadX, bodyBaseFont, 400, 8),
            ...(cellStrings[0]?.map((_text, colIdx) => fitFontPxShrink(cellStrings.map((row) => String(row?.[colIdx] ?? "")), dateColW, tablePadX, bodyBaseFont, 400, 8)) ?? []),
            fitFontPxShrink(rowTotalStrings, totalColW, tablePadX, bodyBaseFont, 800, 8),
          ]
        }
        const rowLabelFonts = rowLabels.map((label: string) => fitFontPxShrink([label], nameColW, tablePadX, bodyBaseFont, 400, 8))
        const rowTotalFonts = rowTotalStrings.map((text: string) => fitFontPxShrink([text], totalColW, tablePadX, bodyBaseFont, 800, 8))
        const cellFonts = cellStrings.map((row) =>
          row.map((text) => fitFontPxShrink([String(text)], dateColW, tablePadX, bodyBaseFont, 400, 8)),
        )
        const colTotalFonts = totalStrings.map((text: string) => fitFontPxShrink([text], dateColW, tablePadX, bodyBaseFont, 900, 8))
        const grandTotalFont = fitFontPxShrink([grandTotalString], totalColW, tablePadX, bodyBaseFont, 900, 8)
        const seriesHeaderLabel = nameColW < 60 ? "S" : nameColW < 90 ? "Ser" : "Series"
        const totalHeaderLabel = totalColW < 60 ? "T" : totalColW < 90 ? "Tot" : "Total"
        const rotateDates = !shouldTranspose && dateColW < (rawColLabels.length >= 7 ? 70 : 58)
        const colLabels = shouldTranspose
          ? rawColLabels.map((l: string) => l)
          : rawColLabels.map((l: string, i: number) =>
              compactDateLabelToFit(l, dateColW, sizing.cellPadX, headFonts[i + 1] || sizing.headFont, rotateDates),
            )
        const headerRowHeight = (() => {
          if (!rotateDates) return sizing.targetRowH + 2
          const angle = Math.PI / 4
          const sin = Math.sin(angle)
          const cos = Math.cos(angle)
          const h = Math.max(
            ...colLabels.map((lbl: string, i: number) => {
              if (!lbl) return sizing.targetRowH + 2
              const fontPx = headFonts[i + 1] || sizing.headFont
              const w = measureWidth(lbl, fontPx, 800)
              const textH = fontPx * 1.2
              const requiredH = w * sin + textH * cos
              return Math.ceil(requiredH + sizing.cellPadY * 2 + 6)
            }),
            sizing.targetRowH + 2,
          )
          return h
        })()

        if (history.length === 0) {
          return (
            <Box sx={{ height: "100%", display: "flex", flexDirection: "column", p: 2 }}>
              <Box sx={{ height: `${Math.max(containerSize.height * 0.12, 24)}px`, mb: 1, flexShrink: 0 }}>
                <AutoFitText
                  measureText={widget.title}
                  minFontSize={widgetTitleMinPx}
                  maxFontSize={widgetTitleMaxPx}
                  lineHeight={1.05}
                  fontWeight={700}
                  whiteSpace="nowrap"
                  textAlign="center"
                  sx={{
                    color: widgetMutedTextColor,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {widget.title}
                </AutoFitText>
              </Box>
              <Box sx={{ flexGrow: 1 }} />
            </Box>
          )
        }

        return (
          <Box
            sx={{
              height: "100%",
              display: "flex",
              flexDirection: "column",
              px: 1.5,
              py: 1.25,
              minHeight: 0,
              gap: 0.75,
            }}
          >
            <Box
              sx={{
                height: `${Math.max(containerSize.height * 0.12, 20)}px`,
                maxHeight: `${Math.max(containerSize.height * 0.12, 20)}px`,
                px: 0.25,
                flexShrink: 0,
              }}
            >
              <AutoFitText
                measureText={widget.title}
                minFontSize={widgetTitleMinPx}
                maxFontSize={widgetTitleMaxPx}
                lineHeight={1.05}
                fontWeight={700}
                whiteSpace="nowrap"
                textAlign="center"
                sx={{
                  color: widgetMutedTextColor,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {widget.title}
              </AutoFitText>
            </Box>

            <TableContainer
              sx={{
                flexGrow: 1,
                minHeight: 0,
                overflowY: "auto",
                overflowX: isTotalLabourTable ? "hidden" : "auto",
                borderRadius: 0,
                border: "none",
                backgroundColor: "transparent",
                boxShadow: "none",
              }}
            >
              <MuiTable
                size="small"
                stickyHeader
                sx={{
                  tableLayout: "fixed",
                  width: "100%",
                  minWidth: `${Math.ceil(tableW)}px`,
                  borderCollapse: "separate",
                  borderSpacing: isTotalLabourTable ? "2px 2px" : "3px 3px",
                  "& .MuiTableCell-root": {
                    py: `${sizing.cellPadY}px`,
                    px: `${sizing.cellPadX}px`,
                    lineHeight: 1.15,
                    verticalAlign: "middle",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    fontSize: `${tableBodyTargetPx}px`,
                    borderBottom: "none",
                    borderRadius: "4px",
                    backgroundColor: alpha(theme.palette.background.paper, 0.68),
                  },
                  "& .MuiTableHead .MuiTableCell-root": {
                    whiteSpace: "normal",
                    overflow: "visible",
                    textOverflow: "clip",
                    wordBreak: "break-word",
                    verticalAlign: "bottom",
                  },
                  "& .MuiTableBody .MuiTableCell-root:first-of-type": {
                    whiteSpace: "normal",
                    overflow: "visible",
                    textOverflow: "clip",
                    wordBreak: "break-word",
                  },
                  "& .MuiTableCell-head": {
                    fontSize: `${tableHeadTargetPx}px`,
                    fontWeight: 800,
                    backgroundColor: alpha(theme.palette.background.paper, 0.92),
                    borderBottom: "none",
                  },
                  "& .MuiTableBody-root .MuiTableRow-root:nth-of-type(even) .MuiTableCell-root": {
                    backgroundColor: alpha(theme.palette.background.default, 0.35),
                  },
                }}
              >
                <TableHead>
                  <TableRow sx={{ height: `${headerRowHeight}px` }}>
                    <TableCell sx={{ minWidth: 0, width: nameColW, maxWidth: nameColW, fontSize: `${headFonts[0]}px` }}>
                      {shouldTranspose ? "Date" : seriesHeaderLabel}
                    </TableCell>
                    {colLabels.map((c: string, i: number) => (
                      <TableCell
                        key={`${c}-${i}`}
                        align="center"
                        sx={{ width: dateColW, minWidth: 0, maxWidth: dateColW, fontSize: `${headFonts[i + 1]}px` }}
                      >
                        {rotateDates && c ? (
                          <Box component="span" sx={{ position: "relative", display: "block", width: "100%", height: "100%" }}>
                            <Box
                              component="span"
                              sx={{
                                position: "absolute",
                                left: "50%",
                                bottom: 2,
                                transform: "translateX(-50%) rotate(-45deg)",
                                transformOrigin: "center",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {c}
                            </Box>
                          </Box>
                        ) : (
                          <Typography component="span" variant="caption" sx={{ display: "block", fontSize: "inherit", fontWeight: 800, lineHeight: 1.2 }}>
                            {c}
                          </Typography>
                        )}
                      </TableCell>
                    ))}
                    <TableCell align="center" sx={{ minWidth: 0, width: totalColW, maxWidth: totalColW, fontSize: `${headFonts[headFonts.length - 1]}px` }}>
                      {totalHeaderLabel}
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {seriesRows.map((r: any, idx: number) => (
                    <TableRow key={`${r.key ?? "row"}-${idx}`} hover sx={{ height: "auto" }}>
                      <TableCell sx={{ fontSize: `${rowLabelFonts[idx] || bodyFonts[0]}px`, minWidth: 0, width: nameColW, maxWidth: nameColW }}>
                        <Typography
                          variant="body2"
                          sx={{
                            fontSize: "inherit",
                            minWidth: 0,
                            whiteSpace: "normal",
                            overflow: "visible",
                            textOverflow: "clip",
                            wordBreak: "break-word",
                            lineHeight: 1.15,
                          }}
                        >
                          {shouldTranspose ? normalizeDateLabel(r.label) : r.label}
                        </Typography>
                      </TableCell>
                      {colLabels.map((_c: string, colIdx: number) => (
                        <TableCell key={`${r.key ?? "row"}-${idx}-${colIdx}`} align="center" sx={{ width: dateColW, minWidth: 0, maxWidth: dateColW, fontSize: `${cellFonts[idx]?.[colIdx] || bodyFonts[colIdx + 1]}px` }}>
                          {cellStrings[idx]?.[colIdx] ?? formatCell(r.values[colIdx] ?? 0, r.mode, r.dt)}
                        </TableCell>
                      ))}
                      <TableCell align="center" sx={{ fontWeight: 800, fontSize: `${rowTotalFonts[idx] || bodyFonts[bodyFonts.length - 1]}px`, minWidth: 0, width: totalColW, maxWidth: totalColW }}>
                        {rowTotalStrings[idx] ?? formatCell(rowTotals[idx] ?? 0, r.mode, r.dt)}
                      </TableCell>
                    </TableRow>
                  ))}

                  <TableRow sx={{ height: "auto" }}>
                    <TableCell sx={{ fontWeight: 900, fontSize: `${fitFontPxShrink(["Total"], nameColW, tablePadX, bodyBaseFont, 900, 8)}px`, minWidth: 0, width: nameColW, maxWidth: nameColW }}>
                      Total
                    </TableCell>
                    {colTotals.map((v: number, i: number) => (
                      <TableCell key={`col-total-${i}`} align="center" sx={{ fontWeight: 900, width: dateColW, minWidth: 0, maxWidth: dateColW, fontSize: `${colTotalFonts[i] || bodyFonts[i + 1]}px` }}>
                        {totalStrings[i] ?? formatCell(v, mode0, widget.dataType)}
                      </TableCell>
                    ))}
                    <TableCell align="center" sx={{ fontWeight: 900, fontSize: `${grandTotalFont}px`, minWidth: 0, width: totalColW, maxWidth: totalColW }}>
                      {grandTotalString}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </MuiTable>
            </TableContainer>
          </Box>
        )
      }

      case WidgetType.DATA_GRID: {
        // Prepare columns and rows for DataGrid (inventory-style tables).
        const clampGrid = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
        const gridFontPx = clampGrid(Math.round((containerSize.width || 0) * 0.045), 10, 20)
        const gridHeaderPx = clampGrid(gridFontPx + 1, 11, 22)
        const gridRowH = clampGrid(Math.round(gridFontPx * 2.35), 30, 54)
        const columns: any[] = [
          { field: "name", headerName: "Name", flex: 1, headerAlign: "center", align: "center" as const },
          {
            field: "quantity",
            headerName: "Quantity",
            width: 120,
            headerAlign: "center",
            align: "center" as const,
            valueFormatter: (params: any) => {
              return params.value !== null && params.value !== undefined ? params.value.toLocaleString() : "0"
            },
          },
          {
            field: "value",
            headerName: "Value",
            width: 120,
            headerAlign: "center",
            align: "center" as const,
            valueFormatter: (params: any) => {
              return params.value !== null && params.value !== undefined
                ? formatValueByDataType(params.value, "STOCK_VALUE")
                : formatValueByDataType(0, "STOCK_VALUE")
            },
          },
        ]

        const rows =
          data.items?.map((item: any, index: number) => ({
            id: index,
            name: item.name || "Unknown",
            quantity: item.quantity || 0,
            value: item.value || 0,
          })) || []

        if (rows.length === 0) {
          return (
            <Box sx={{ height: "100%", display: "flex", flexDirection: "column", p: 2 }}>
              <Box sx={{ height: `${Math.max(containerSize.height * 0.12, 24)}px`, mb: 1, flexShrink: 0 }}>
                <AutoFitText
                  measureText={widget.title}
                  minFontSize={widgetTitleMinPx}
                  maxFontSize={widgetTitleMaxPx}
                  lineHeight={1.05}
                  fontWeight={700}
                  whiteSpace="nowrap"
                  textAlign="center"
                  sx={{
                    color: widgetMutedTextColor,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {widget.title}
                </AutoFitText>
              </Box>
              <Box sx={{ flexGrow: 1, width: "100%" }}>
                <EmptyCardState message="No table data available" height="100%" />
              </Box>
            </Box>
          )
        }

        return (
          <Box sx={{ height: "100%", display: "flex", flexDirection: "column", p: 2 }}>
            <Box sx={{ height: `${Math.max(containerSize.height * 0.12, 24)}px`, mb: 1, flexShrink: 0 }}>
              <AutoFitText
                measureText={widget.title}
                minFontSize={widgetTitleMinPx}
                maxFontSize={widgetTitleMaxPx}
                lineHeight={1.05}
                fontWeight={700}
                whiteSpace="nowrap"
                textAlign="center"
                sx={{
                  color: widgetMutedTextColor,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {widget.title}
              </AutoFitText>
            </Box>
            <Box sx={{ flexGrow: 1, width: "100%" }}>
              <DataGrid
                rows={rows}
                columns={columns}
                disableRowSelectionOnClick
                density="compact"
                autoPageSize
                rowHeight={gridRowH}
                sx={{
                  border: "none",
                  borderRadius: 0,
                  overflow: "hidden",
                  backgroundColor: "transparent",
                  boxShadow: "none",
                  "& .MuiDataGrid-cell": {
                    fontSize: `${gridFontPx}px`,
                    borderBottom: `1px solid ${alpha(widgetColors.border || themeConfig.colors.divider, 0.25)}`,
                    justifyContent: "center",
                  },
                  "& .MuiDataGrid-columnHeader": {
                    fontSize: `${gridHeaderPx}px`,
                    fontWeight: 800,
                    backgroundColor: alpha(theme.palette.background.paper, 0.92),
                    borderBottom: `1px solid ${alpha(widgetColors.border || themeConfig.colors.divider, 0.5)}`,
                  },
                  "& .MuiDataGrid-row:nth-of-type(even) .MuiDataGrid-cell": {
                    backgroundColor: alpha(theme.palette.background.default, 0.35),
                  },
                  "& .MuiDataGrid-virtualScroller": {
                    overflow: "auto",
                  },
                }}
              />
            </Box>
          </Box>
        )
      }

      case WidgetType.CALCULATOR:
        return (
          <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <Box sx={{ flexGrow: 1, overflow: 'hidden' }}>
              <SimpleCalculatorWidget />
            </Box>
          </Box>
        )

      default:
        return (
          <Box sx={{ height: "100%", width: "100%", p: 1.5 }}>
            <AutoFitText
              measureText="Unsupported widget type"
              minFontSize={widgetTitleMinPx}
              maxFontSize={widgetTitleMaxPx}
              lineHeight={1.05}
              fontWeight={600}
              whiteSpace="nowrap"
              textAlign="center"
              sx={{
                color: widgetColors.text,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              Unsupported widget type
            </AutoFitText>
          </Box>
        )
    }
  }

  return (
    <Box
      component="div"
      ref={containerRef}
      sx={{
        height: "100%",
        width: "100%",
        display: "flex",
        flexDirection: "column",
        // Card sits on top of the off-white page background (#f8f9fa), so we
        // use a soft cool grey as the default fill — distinct enough to read
        // as a card without needing a divider border. A per-widget
        // `colors.background` override still wins, but the legacy auto-default
        // (#f8f9fa, baked into every saved layout by older builds) is treated
        // as "no override" so existing dashboards pick up the new grey.
        backgroundColor: (() => {
          const raw = String((widget as any)?.colors?.background || "").trim().toLowerCase()
          const isLegacyOffWhiteDefault = raw === "" || raw === "#f8f9fa" || raw === "#fff" || raw === "#ffffff"
          return isLegacyOffWhiteDefault ? "#e9ecef" : raw
        })(),
        color: widgetColors.text,
        // No outline and no shadow at rest — the grey fill alone defines the
        // tile. When editing we add the navy ring so the user can still see
        // widget bounds while dragging/resizing.
        border: "none",
        // Match the reusable stat cards used by HR Time Off, the company
        // dashboard, etc. — `borderRadius: { xs: 2, sm: 2.5 }` (≈8-10px) with
        // MUI's default 4px shape unit. Previously this was `8` which renders
        // as ~32px corners and made the dashboard tiles look out-of-step with
        // the rest of the UI.
        borderRadius: { xs: 2, sm: 2.5 },
        overflow: "hidden",
        boxShadow: isEditing ? `0 0 0 2px ${alpha(themeConfig.brandColors.navy, 0.55)}` : "none",
        transition: "box-shadow 180ms ease",
        position: "relative",
        touchAction: isEditing ? "none" : "auto", // Prevent scrolling when editing
        "&:hover": {
          boxShadow: isEditing ? `0 0 0 2px ${alpha(themeConfig.brandColors.navy, 0.55)}` : "none",
        },
      }}
      onTouchStart={onTouchStart}
      onTouchMove={(e) => {
        // Convert React.TouchEvent to TouchEvent for the hook
        onTouchMoveRaw(e.nativeEvent)
      }}
      onTouchEnd={onTouchEnd}
    >
      {isEditing && (onSettingsOpen || onRemove) && (
        <Box
          sx={{
            position: "absolute",
            top: 10,
            right: 10,
            display: "flex",
            alignItems: "center",
            gap: 0.5,
            zIndex: 10,
          }}
          // Stop drag/long-press handlers from firing when interacting with
          // the edit-mode controls so a click reliably opens settings / deletes.
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
        >
          {onSettingsOpen && (
            <IconButton
              size="small"
              aria-label="Configure widget"
              sx={{
                borderRadius: 999,
                boxShadow: "none",
                backgroundColor: alpha(themeConfig.brandColors.offWhite, 0.9),
                "&:hover": {
                  boxShadow: "none",
                  backgroundColor: alpha(themeConfig.brandColors.offWhite, 1),
                },
              }}
              onClick={(e) => {
                e.stopPropagation()
                onSettingsOpen(widget.id)
              }}
            >
              <SettingsIcon fontSize="small" />
            </IconButton>
          )}
          {onRemove && (
            <IconButton
              size="small"
              aria-label="Delete widget"
              sx={{
                borderRadius: 999,
                boxShadow: "none",
                color: themeConfig.colors.error.main,
                backgroundColor: alpha(themeConfig.brandColors.offWhite, 0.9),
                "&:hover": {
                  boxShadow: "none",
                  color: "#fff",
                  backgroundColor: themeConfig.colors.error.main,
                },
              }}
              onClick={(e) => {
                e.stopPropagation()
                onRemove(widget.id)
              }}
            >
              <DeleteIcon fontSize="small" />
            </IconButton>
          )}
        </Box>
      )}
      {renderWidget()}
    </Box>
  )
}

export default DynamicWidget
