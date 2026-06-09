"use client"

import React, { useEffect, useState, useCallback, useMemo } from "react"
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
import { WidgetType, DataType } from "../types/WidgetTypes"
import DynamicWidget from "../components/reusable/DynamicWidget"
import useWidgetManager from "../hooks/useWidgetManager"
import useResponsiveWidgetCanvas from "../hooks/useResponsiveWidgetCanvas"
import WidgetContextMenu from "../components/reusable/WidgetContextMenu"
import WidgetSettingsDialog from "../components/reusable/WidgetSettingsDialog"
import DashboardHeader from "../components/reusable/DashboardHeader"
import { Rnd } from "react-rnd"
import { useBookingsReportContext } from "../../backend/context/AnalyticsContext"
import { debugWarn } from "../../utils/debugLog"
import { alpha, useTheme } from "@mui/material/styles"
import { themeConfig } from "../../theme/AppTheme"
import { useNavigate } from "react-router-dom"
import { coerceFrequency, getSmartFrequencyOptions } from "../utils/smartFrequency"

// Import date-fns
import { format, subDays, addDays, startOfMonth, startOfYear } from "date-fns"
import { DatePicker, LocalizationProvider } from "@mui/x-date-pickers"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"

// Define the GRID_CELL_SIZE constant
const GRID_CELL_SIZE = 20

const toPascalLabel = (raw: any, fallback: string = "") => {
  const text = String(raw || fallback || "").trim()
  if (!text) return fallback
  return text
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (match: string) => match.toUpperCase())
}

/** Readable title from ids like `siteId-booking-type-breakfast` when type records are missing or mismatched. */
const titleFromBookingTypeId = (rawId: string): string | null => {
  const id = String(rawId || "").trim()
  if (!id) return null
  const m = id.match(/(?:^|-)booking-type-(.+)$/i)
  if (!m?.[1]) return null
  return toPascalLabel(m[1].replace(/-/g, " "), "Booking type")
}

const looksLikeBookingTypeId = (value: string) => {
  const s = String(value || "").trim()
  if (!s) return false
  if (/booking-type/i.test(s)) return true
  if (s.length >= 24 && /^[a-f0-9-]{24,}$/i.test(s)) return true
  return false
}

const formatUkDate = (value: Date | string | null | undefined) => {
  if (!value) return ""
  const parsed = value instanceof Date ? value : new Date(value)
  return Number.isFinite(parsed.getTime()) ? format(parsed, "dd/MM/yyyy") : String(value)
}

const BookingsDashboardNew = () => {
  const theme = useTheme()
  const navigate = useNavigate()
  const bookingsState = useBookingsReportContext()
  const { hasPermission } = bookingsState
  
  // All hooks must be called before any conditional returns
  
  // Dashboard widget state - moved from renderDashboard to top level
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
  const [dateRange, setDateRange] = useState<{ startDate: Date; endDate: Date }>({
    startDate: subDays(new Date(), 6),
    endDate: new Date(),
  })
  const [frequency, setFrequency] = useState<string>("daily")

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

  // Widget management - MUST be called before any conditional returns
  const {
    dashboardState,
    addWidget,
    removeWidget,
    updateWidgetSettings,
    updateWidgetPosition,
    updateWidgetSize,
    clearAllWidgets,
    selectedWidgetId,
    setSelectedWidgetId,
    calculateContainerHeight,
    revertDashboard,
    resetDashboard,
    setUndoEnabled,
    clearUndoHistory,
    undo,
    canUndo,
  } = useWidgetManager("bookings")
  const containerHeight = Math.max(calculateContainerHeight(), 400)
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
      w.__dumpBookingsLayout = () => {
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
        console.log("BOOKINGS_DASHBOARD_LAYOUT =", layout)
        return layout
      }
      // eslint-disable-next-line no-console
      console.log("Bookings dashboard dump ready. Run window.__dumpBookingsLayout()")
    } catch {
      // ignore
    }
  }, [])

  // Throttle drag updates to animation frames so we can grow the canvas while dragging.
  // Memoized booking metrics for performance
  const bookingMetrics = useMemo(() => {
    const normalizeStatus = (status: any) => String(status || "").trim().toLowerCase().replace(/[_\s]+/g, "-")
    const bookingDate = (booking: any) => {
      const raw = booking?.date || booking?.startTime || booking?.arrivalDate || booking?.createdAt || booking?.updatedAt
      const parsed = raw ? new Date(raw) : null
      return parsed && Number.isFinite(parsed.getTime()) ? parsed : null
    }
    const bookingsInRange = bookingsState.bookings.filter((booking: any) => {
      const d = bookingDate(booking)
      return !d || (d >= dateRange.startDate && d <= dateRange.endDate)
    })
    const totalBookings = bookingsInRange.length
    const confirmedBookings = bookingsInRange.filter((b: any) => ["confirmed", "completed", "seated"].includes(normalizeStatus(b.status))).length
    const cancelledBookings = bookingsInRange.filter((b: any) => normalizeStatus(b.status) === "cancelled").length
    const noShowBookings = bookingsInRange.filter((b: any) => ["no-show", "noshow"].includes(normalizeStatus(b.status))).length
    const waitlistCount = bookingsState.waitlistEntries.filter((entry: any) => {
      const raw = entry?.timeAdded || entry?.createdAt || entry?.date
      const d = raw ? new Date(raw) : null
      return !d || !Number.isFinite(d.getTime()) || (d >= dateRange.startDate && d <= dateRange.endDate)
    }).length
    const activeTables = bookingsState.tables.filter((t: any) => t.status === "active").length
    const occupancyRate = bookingsState.bookingStats?.occupancyRate || 0
    const averagePartySize = bookingsState.bookings.length > 0 
      ? Math.round(bookingsInRange.reduce((sum: number, b: any) => sum + (Number(b.partySize ?? b.guests ?? b.covers ?? b.guestCount ?? 1) || 1), 0) / bookingsInRange.length)
      : 0

    // Calculate revenue metrics
    const totalRevenue = bookingsInRange.reduce((total: number, booking: any) => {
      return total + (Number(booking.estimatedValue ?? booking.totalValue ?? booking.totalAmount ?? 0) || 0)
    }, 0)

    const typeNameById = new Map(
      (bookingsState.bookingTypes || []).map((type: any) => {
        const id = String(type?.id || type?.bookingTypeId || type?.booking_type_id || "").trim()
        const name = String(type?.name || type?.label || type?.title || id || "").trim()
        return [id, name || id]
      }),
    )
    const readBookingType = (booking: any) => {
      const resolveTypeId = (idRaw: any): string | null => {
        const id = String(idRaw ?? "").trim()
        if (!id) return null
        if (typeNameById.has(id)) return String(typeNameById.get(id))
        return titleFromBookingTypeId(id) || id
      }

      // Prefer explicit IDs / expanded type objects. Do not use `booking.type` (often a document discriminator).
      const embedded = booking?.bookingType
      if (embedded && typeof embedded === "object") {
        const name = String((embedded as any)?.name || (embedded as any)?.label || (embedded as any)?.title || "").trim()
        if (name) return name
        const oid = String((embedded as any)?.id || "").trim()
        if (oid) return resolveTypeId(oid) ?? "Standard"
      }

      const idCandidate =
        booking?.bookingTypeId ?? booking?.booking_type_id ?? booking?.typeId ?? booking?.bookingTypeUUID ?? booking?.booking_type_uuid
      const fromId = resolveTypeId(idCandidate)
      if (fromId) return fromId

      // `booking.bookingType` is sometimes wrongly populated with menu / placeholder text — only trust it if it maps or looks like an id.
      if (typeof embedded === "string") {
        const s = embedded.trim()
        if (!s || s === "[object Object]") return "Standard"
        if (typeNameById.has(s)) return String(typeNameById.get(s))
        if (looksLikeBookingTypeId(s)) return resolveTypeId(s) || s
        return s
      }

      const btn = String(booking?.bookingTypeName ?? "").trim()
      if (btn) return btn

      return "Standard"
    }

    // Get unique booking types and sources
    const bookingTypes = [...new Set(bookingsInRange.map(readBookingType).filter(Boolean))]
    
    const bookingSources = [...new Set(bookingsInRange.map((b: any) =>
      toPascalLabel(b.source || b.bookingSource || "Direct", "Direct")
    ).filter(Boolean))]

    return {
      totalBookings,
      confirmedBookings,
      cancelledBookings,
      noShowBookings,
      waitlistCount,
      activeTables,
      occupancyRate,
      averagePartySize,
      totalRevenue,
      bookingTypes,
      bookingSources,
      bookingsInRange,
      typeNameById,
      normalizeStatus,
      readBookingType,
    }
  }, [bookingsState.bookings, bookingsState.waitlistEntries, bookingsState.tables, bookingsState.bookingStats, bookingsState.bookingTypes, dateRange.startDate, dateRange.endDate])

  // Get widget data function
  const getWidgetData = useCallback((widget: any) => {
    if (!widget || !widget.dataType) return { history: [] }

    const rawDataType = String(widget.dataType || "")
    const dataType =
      rawDataType === "cancellations" || rawDataType === "cancelledBookings" || rawDataType === "bookingCancellations"
        ? DataType.CANCELLATION_ANALYSIS
        : rawDataType === "noShows" || rawDataType === "noShowBookings" || rawDataType === "noshows" || rawDataType === "bookingNoShows"
          ? DataType.NO_SHOW_ANALYSIS
          : widget.dataType

    // Use memoized metrics
    const { 
      totalBookings, confirmedBookings, cancelledBookings, noShowBookings, 
      waitlistCount, activeTables, occupancyRate, averagePartySize,
      bookingTypes, bookingSources, bookingsInRange, normalizeStatus, readBookingType,
    } = bookingMetrics

    // Generate historical data based on date range and frequency
    const generateHistoricalData = (baseValue: number, _variationFactor: number = 0.1) => {
      // Safely parse dates and validate them
      const startDate = dateRange?.startDate instanceof Date && !isNaN(dateRange.startDate.getTime())
        ? dateRange.startDate
        : dateRange?.startDate
        ? new Date(dateRange.startDate)
        : subDays(new Date(), 30)
      
      const endDate = dateRange?.endDate instanceof Date && !isNaN(dateRange.endDate.getTime())
        ? dateRange.endDate
        : dateRange?.endDate
        ? new Date(dateRange.endDate)
        : new Date()
      
      // Validate dates are valid
      if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
        debugWarn('Invalid date range, using default dates')
        const defaultStart = subDays(new Date(), 30)
        const defaultEnd = new Date()
        const daysDiff = Math.ceil((defaultEnd.getTime() - defaultStart.getTime()) / (1000 * 60 * 60 * 24))
        return Array.from({ length: Math.min(daysDiff, 30) }).map((_, i) => {
          const currentDate = new Date(defaultStart.getTime() + (i * 24 * 60 * 60 * 1000))
          return {
            date: frequency === "hourly" ? format(currentDate, "yyyy-MM-dd'T'HH:00:00") : format(currentDate, "yyyy-MM-dd"),
            value: Math.max(0, Math.round(baseValue * (0.9 + (((Math.sin((i + 1) * 1.618) + 1) / 2) * 0.2)))),
          }
        })
      }
      
      const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))
      
      // Ensure daysDiff is positive and reasonable (allow up to 5 years for yearly frequency)
      const maxDays = frequency === 'yearly' ? 1825 : (frequency === 'quarterly' ? 730 : 365) // 5 years, 2 years, or 1 year
      if (daysDiff <= 0 || daysDiff > maxDays) {
        debugWarn('Invalid date range difference, using default')
        const defaultStart = subDays(new Date(), 30)
        const defaultEnd = new Date()
        const validDaysDiff = Math.ceil((defaultEnd.getTime() - defaultStart.getTime()) / (1000 * 60 * 60 * 24))
        return Array.from({ length: Math.min(validDaysDiff, 30) }).map((_, i) => {
          const currentDate = new Date(defaultStart.getTime() + (i * 24 * 60 * 60 * 1000))
          return {
            date: frequency === "hourly" ? format(currentDate, "yyyy-MM-dd'T'HH:00:00") : format(currentDate, "yyyy-MM-dd"),
            value: Math.max(0, Math.round(baseValue * (0.9 + (((Math.sin((i + 1) * 1.618) + 1) / 2) * 0.2)))),
          }
        })
      }
      
      let dataPoints: number
      let dateIncrement: number
      
      switch (frequency) {
        case "hourly":
          dataPoints = Math.min(daysDiff * 24, 168) // Max 1 week of hourly data
          dateIncrement = 1 / 24
          break
        case "daily":
          dataPoints = Math.min(daysDiff, 90) // Max 90 days
          dateIncrement = 1
          break
        case "weekly":
          dataPoints = Math.min(Math.ceil(daysDiff / 7), 52) // Max 52 weeks
          dateIncrement = 7
          break
        case "monthly":
          dataPoints = Math.min(Math.ceil(daysDiff / 30), 24) // Max 24 months
          dateIncrement = 30
          break
        case "quarterly":
          dataPoints = Math.min(Math.ceil(daysDiff / 90), 8) // Max 8 quarters (2 years)
          dateIncrement = 90
          break
        case "yearly":
          dataPoints = Math.min(Math.ceil(daysDiff / 365), 5) // Max 5 years
          dateIncrement = 365
          break
        default:
          dataPoints = Math.min(daysDiff, 30) // Default to 30 days max
          dateIncrement = 1
      }
      
      return Array.from({ length: Math.max(1, dataPoints) }).map((_, i) => {
        const currentDate = new Date(startDate.getTime() + (i * dateIncrement * 24 * 60 * 60 * 1000))
        // Validate the date before formatting
        if (isNaN(currentDate.getTime())) {
          debugWarn('Invalid date generated, using fallback')
          return {
            date: format(new Date(), "yyyy-MM-dd"),
            value: Math.max(0, Math.round(baseValue * (0.9 + (((Math.sin((i + 1) * 1.618) + 1) / 2) * 0.2)))),
          }
        }
        const date = frequency === "hourly" ? format(currentDate, "yyyy-MM-dd'T'HH:00:00") : format(currentDate, "yyyy-MM-dd")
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
      widget.type === WidgetType.MULTIPLE_SERIES_LINE_CHART ||
      widget.type === WidgetType.MULTIPLE_SERIES_BAR_CHART ||
      widget.type === WidgetType.AREA_CHART ||
      widget.type === WidgetType.DONUT_CHART ||
      widget.type === WidgetType.STACKED_BAR_CHART ||
      widget.type === WidgetType.STACKED_AREA_CHART

    const bookingTypeRows = (() => {
      const counts = new Map<string, number>()
      for (const booking of (bookingsInRange || []) as any[]) {
        const label = readBookingType(booking) || "Standard"
        counts.set(label, (counts.get(label) || 0) + 1)
      }
      if (counts.size === 0 && Array.isArray(bookingsState.bookingTypes) && bookingsState.bookingTypes.length > 0) {
        for (const type of bookingsState.bookingTypes as any[]) {
          const label = String(type?.name || type?.label || type?.id || "Standard")
          counts.set(label, 0)
        }
      }
      return Array.from(counts.entries())
        .map(([type, count]) => ({ label: type, type, category: type, name: type, count, value: count }))
        .sort((a, b) => b.count - a.count)
    })()

    if (isChartOrTable && (String(widget?.id || "") === "bookings-types" || dataType === DataType.BOOKINGS_BY_TYPE)) {
      const labels = bookingTypeRows.map((row) => row.type)
      const values = bookingTypeRows.map((row) => row.count)
      const colors = labels.map((_t, i) => widget.colors?.series?.[i] || [
        themeConfig.brandColors.navy,
        themeConfig.colors.success.main,
        themeConfig.colors.warning.main,
        themeConfig.colors.error.main,
        theme.palette.info.main,
      ][i % 5])
      return {
        data: bookingTypeRows,
        breakdownChartData: {
          labels,
          datasets: [
            {
              label: "Booking Types",
              data: values,
              backgroundColor: colors,
            },
          ],
        },
        breakdownMeta: { displayMode: "quantity" },
        [DataType.BOOKINGS_BY_TYPE]: {
          quantity: values.reduce((sum, value) => sum + value, 0),
          price: 0,
          percentage: 0,
          score: 0,
          value: values.reduce((sum, value) => sum + value, 0),
          options: {},
        },
      }
    }

    if (isChartOrTable && String(widget?.id || "") === "bookings-table") {
      const readDate = (booking: any): Date | null => {
        const raw = booking?.date || booking?.bookingDate || booking?.startTime || booking?.arrivalDate || booking?.createdAt || booking?.updatedAt || ""
        const parsed = raw ? new Date(raw) : null
        return parsed && Number.isFinite(parsed.getTime()) ? parsed : null
      }

      // Hourly table: group bookings into hour buckets (e.g. 17:00 covers 17:00–17:59).
      if (String(frequency || "").toLowerCase() === "hourly") {
        const byBucket = new Map<string, { total: number; confirmed: number; cancelled: number; noShow: number }>()
        for (const b of (bookingsInRange || []) as any[]) {
          const d = readDate(b)
          if (!d) continue
          const bucketKey = format(d, "yyyy-MM-dd HH:00")
          const status = normalizeStatus(b?.status)
          const isCancelled = status === "cancelled"
          const isNoShow = status === "no-show" || status === "noshow"
          const isConfirmed = !isCancelled && !isNoShow
          const row = byBucket.get(bucketKey) || { total: 0, confirmed: 0, cancelled: 0, noShow: 0 }
          row.total += 1
          if (isCancelled) row.cancelled += 1
          else if (isNoShow) row.noShow += 1
          else if (isConfirmed) row.confirmed += 1
          byBucket.set(bucketKey, row)
        }

        const rows = Array.from(byBucket.entries())
          .map(([bucket, counts]) => {
            const d = new Date(bucket.replace(" ", "T") + ":00")
            return {
              Date: Number.isFinite(d.getTime()) ? formatUkDate(d) : formatUkDate(String(bucket).slice(0, 10)),
              Hour: Number.isFinite(d.getTime()) ? format(d, "HH:00") : String(bucket).slice(11, 16),
              Bookings: counts.total,
              Confirmed: counts.confirmed,
              Cancelled: counts.cancelled,
              "No Show": counts.noShow,
            }
          })
          .sort((a: any, b: any) => String(b.Date).localeCompare(String(a.Date)) || String(b.Hour).localeCompare(String(a.Hour)))

        return { data: rows }
      }

      const rows = ((bookingsInRange || []) as any[])
        .slice()
        .sort((a, b) => {
          const da = readDate(a)?.getTime() ?? 0
          const db = readDate(b)?.getTime() ?? 0
          return db - da
        })
        .slice(0, 80)
        .map((b: any) => {
          const d = readDate(b)
          const status = normalizeStatus(b?.status)
          const statusLabel =
            status === "no-show" || status === "noshow" ? "No Show" : status === "cancelled" ? "Cancelled" : status ? status.replace(/-/g, " ").replace(/\b\w/g, (m: string) => m.toUpperCase()) : "Confirmed"
          const type = readBookingType(b)
          const covers = Number(b?.partySize ?? b?.covers ?? b?.guests ?? b?.guestCount ?? 0) || 0
          const amount = Number(b?.estimatedValue ?? b?.totalValue ?? b?.totalAmount ?? b?.spendExpected ?? 0) || 0
          return {
            Date: d ? formatUkDate(d) : "",
            Time: d ? format(d, "HH:mm") : "",
            Customer: String(b?.customerName || `${b?.firstName || ""} ${b?.lastName || ""}`.trim() || "Guest"),
            Type: String(type || ""),
            Status: statusLabel,
            Covers: covers,
            Source: toPascalLabel(b?.source || b?.bookingSource || "Direct", "Direct"),
            Amount: amount,
          }
        })

      return { data: rows }
    }

    // Charts/tables: always return a consistent `history[]` structure keyed by DataType.
    // This prevents "blank charts" when older widgets rely on DynamicWidget's series readers.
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

      const seed = `bookings-widget|${widget.id}|${format(dateRange.startDate, "yyyy-MM-dd")}|${format(dateRange.endDate, "yyyy-MM-dd")}|${frequency}`
      const rngFor = (key: string) => mulberry32(hashSeed(`${seed}|${key}`))

      const baseFor = (dt: DataType) => {
        switch (dt) {
          case DataType.TOTAL_BOOKINGS:
          case DataType.BOOKING_TRENDS:
          case DataType.BOOKINGS_BY_DAY:
            return totalBookings
          case DataType.OCCUPANCY_RATE:
          case DataType.TABLE_OCCUPANCY:
          case DataType.TABLE_UTILIZATION:
            return occupancyRate
          case DataType.WAITLIST_ANALYTICS:
            return waitlistCount
          case DataType.CANCELLATION_ANALYSIS:
            return cancelledBookings
          case DataType.NO_SHOW_ANALYSIS:
            return noShowBookings
          default:
            return totalBookings
        }
      }

      const valueForSeries = (s: any) => {
        const dt = s.dataType as DataType
        const opt = String(s.dataOption || "")
        if (dt === DataType.TOTAL_BOOKINGS) {
          if (opt === "confirmed") return confirmedBookings
          if (opt === "cancelled") return cancelledBookings
          if (opt === "noShow" || opt === "no-show" || opt === "noshow") return noShowBookings
        }
        return baseFor(dt)
      }

      const seriesList = Array.isArray(widget.dataSeries) ? widget.dataSeries.filter((s: any) => s?.visible !== false) : []
      const effectiveSeries =
        seriesList.length > 0
          ? seriesList
          : widget.dataType
            ? [{ dataType: widget.dataType, displayMode: widget.displayMode || "quantity", label: "Series 1", color: themeConfig.brandColors.navy, visible: true }]
            : []

      const dates = generateHistoricalData(1).map((d) => d.date)

      // Breakdown mode (simple buckets) for pie/stacked breakdown visualizations.
      if ((widget as any)?.dataConfigMode === "breakdown" && (widget as any)?.breakdownBy) {
        const dt0 = (effectiveSeries[0]?.dataType || widget.dataType || DataType.TOTAL_BOOKINGS) as DataType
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
          const r = rngFor(`series|${String(dt)}|${String(optKey || "base")}`)
          const base = valueForSeries(s)
          const wave = 0.92 + 0.16 * Math.sin((i / Math.max(1, dates.length - 1)) * Math.PI * 2)
          const jitter = 0.88 + r() * 0.24
          const v = base * wave * jitter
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
              // "quantity"
              return Number(bucket.quantity ?? bucket.count ?? bucket.value ?? 0) || 0
            }
            // fallback for custom shapes
            const v = row?.value ?? row?.count ?? 0
            return Number(v) || 0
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
        case DataType.TOTAL_BOOKINGS:
          // Bookings card: show breakdown bar by booking status.
          if (String(widget?.id || "") === "bookings-total") {
            const countsByStatus = new Map<string, number>()
            for (const b of (bookingsState.bookings || []) as any[]) {
              const raw = String(b?.status || "").trim().toLowerCase()
              const key = raw || "unknown"
              countsByStatus.set(key, (countsByStatus.get(key) || 0) + 1)
            }

            const statusLabel = (key: string) => {
              if (key === "no-show" || key === "noshow") return "No Show"
              if (key === "walk_in" || key === "walkin") return "Walk-in"
              return key.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase())
            }

            const orderedKeys = ["confirmed", "pending", "seated", "completed", "cancelled", "no-show", "noshow", "unknown"]
            const keys = Array.from(new Set([...orderedKeys, ...Array.from(countsByStatus.keys())]))
              .map((k) => String(k))
              .filter(Boolean)
            const ranked = keys
              .map((k) => ({ key: k, count: countsByStatus.get(k) || 0 }))
              .filter((x) => x.count > 0)
              .sort((a, b) => b.count - a.count)
              .slice(0, 4)
            const labels = ranked.map((r) => statusLabel(r.key))
            const dataVals = ranked.map((r) => r.count)

            const statusColors: Record<string, string> = {
              confirmed: themeConfig.colors.success.main,
              pending: themeConfig.colors.warning.main,
              seated: theme.palette.info.main,
              completed: alpha(themeConfig.brandColors.navy, 0.8),
              cancelled: themeConfig.colors.error.main,
              "no-show": themeConfig.colors.error.main,
              noshow: themeConfig.colors.error.main,
              unknown: alpha(themeConfig.brandColors.navy, 0.55),
            }
            const palette = [
              themeConfig.brandColors.navy,
              themeConfig.colors.success.main,
              themeConfig.colors.warning.main,
              themeConfig.colors.error.main,
              theme.palette.info.main,
              theme.palette.secondary.main,
            ]
            const colors = ranked.map((r, i) => widget?.colors?.series?.[i] || statusColors[r.key] || palette[i % palette.length])
            const history = generateHistoricalData(totalBookings).map((item) => ({
              date: item.date,
              totalBookings: { count: item.value },
            }))
            return {
              totalBookings,
              comparison: buildComparisonFromHistory(history as any[], DataType.TOTAL_BOOKINGS, "quantity"),
              history,
              breakdownChartData: {
                labels,
                datasets: [
                  {
                    label: "Booking Status",
                    data: dataVals,
                    backgroundColor: colors,
                  },
                ],
              },
              breakdownMeta: { displayMode: "quantity" },
            }
          }
          {
            const history = generateHistoricalData(totalBookings).map((item) => ({
              date: item.date,
              totalBookings: { count: item.value },
            }))
            return {
              totalBookings: totalBookings,
              comparison: buildComparisonFromHistory(history as any[], DataType.TOTAL_BOOKINGS, "quantity"),
              history,
            }
          }
        case DataType.OCCUPANCY_RATE:
          {
            const history = generateHistoricalData(occupancyRate, 0.05).map((item) => ({
              date: item.date,
              occupancyRate: { rate: item.value },
            }))
            return {
            occupancyRate: occupancyRate,
            comparison: buildComparisonFromHistory(history as any[], DataType.OCCUPANCY_RATE, "percentage"),
            history,
            }
          }
        case DataType.BOOKINGS_BY_STATUS:
          {
            const history = generateHistoricalData(totalBookings, 0.1).map((item) => ({
              date: item.date,
              bookingsByStatus: {
                confirmed: Math.round(item.value * 0.7),
                cancelled: Math.round(item.value * 0.15),
                noShow: Math.round(item.value * 0.15),
              },
            }))
            return {
            confirmedBookings: confirmedBookings,
            cancelledBookings: cancelledBookings,
            noShowBookings: noShowBookings,
            comparison: buildComparisonFromHistory(history as any[], DataType.BOOKINGS_BY_STATUS, "quantity"),
            history,
            }
          }
        case DataType.BOOKINGS_BY_TYPE:
          {
            const history = generateHistoricalData(totalBookings, 0.1).map((item) => ({
              date: item.date,
              bookingsByType: { count: item.value },
            }))
            return {
            bookingTypes: bookingTypes,
            comparison: buildComparisonFromHistory(history as any[], DataType.BOOKINGS_BY_TYPE, "quantity"),
            history,
            }
          }
        case DataType.TABLE_UTILIZATION:
          {
            const history = generateHistoricalData(activeTables, 0.05).map((item) => ({
              date: item.date,
              tableUtilization: { utilization: item.value },
            }))
            return {
            activeTables: activeTables,
            comparison: buildComparisonFromHistory(history as any[], DataType.TABLE_UTILIZATION, "percentage"),
            history,
            }
          }
        case DataType.WAITLIST_ANALYTICS:
          {
            const history = generateHistoricalData(waitlistCount, 0.2).map((item) => ({
              date: item.date,
              waitlistAnalytics: { count: item.value },
            }))
            return {
            waitlistCount: waitlistCount,
            comparison: buildComparisonFromHistory(history as any[], DataType.WAITLIST_ANALYTICS, "quantity"),
            history,
            }
          }
        case DataType.BOOKING_TRENDS:
          {
            const history = generateHistoricalData(totalBookings, 0.1).map((item) => ({
              date: item.date,
              bookingTrends: { count: item.value },
            }))
            return {
            totalBookings: totalBookings,
            comparison: buildComparisonFromHistory(history as any[], DataType.BOOKING_TRENDS, "quantity"),
            history,
            }
          }
        case DataType.CUSTOMER_SEGMENTS:
          {
            const history = generateHistoricalData(averagePartySize, 0.1).map((item) => ({
              date: item.date,
              customerSegments: { partySize: item.value },
            }))
            return {
            averagePartySize: averagePartySize,
            comparison: buildComparisonFromHistory(history as any[], DataType.CUSTOMER_SEGMENTS, "quantity"),
            history,
            }
          }
        case DataType.CANCELLATION_ANALYSIS:
          {
            const history = generateHistoricalData(cancelledBookings, 0.2).map((item) => ({
              date: item.date,
              cancellationAnalysis: { count: item.value },
            }))
            return {
            cancellationRate: totalBookings > 0 ? Math.round((cancelledBookings / totalBookings) * 100) : 0,
            cancellationCount: cancelledBookings,
            [DataType.CANCELLATION_ANALYSIS]: {
              quantity: cancelledBookings,
              price: 0,
              percentage: 0,
              score: 0,
              value: cancelledBookings,
              options: {},
            },
            comparison: buildComparisonFromHistory(history as any[], DataType.CANCELLATION_ANALYSIS, "quantity"),
            history,
            }
          }
        case DataType.NO_SHOW_ANALYSIS:
          {
            const history = generateHistoricalData(noShowBookings, 0.2).map((item) => ({
              date: item.date,
              noShowAnalysis: { count: item.value },
            }))
            return {
            noShowCount: noShowBookings,
            [DataType.NO_SHOW_ANALYSIS]: {
              quantity: noShowBookings,
              price: 0,
              percentage: 0,
              score: 0,
              value: noShowBookings,
              options: {},
            },
            comparison: buildComparisonFromHistory(history as any[], DataType.NO_SHOW_ANALYSIS, "quantity"),
            history,
            }
          }
        case DataType.SEASONAL_TRENDS:
          {
            const history = generateHistoricalData(totalBookings, 0.15).map((item) => ({
              date: item.date,
              seasonalTrends: { count: item.value },
            }))
            return {
            totalBookings: totalBookings,
            comparison: buildComparisonFromHistory(history as any[], DataType.SEASONAL_TRENDS, "quantity"),
            history,
            }
          }
      }
    }

    // For charts, provide the history data
    switch (dataType) {
      case DataType.TOTAL_BOOKINGS:
        return {
          history: generateHistoricalData(totalBookings).map((item) => ({
            date: item.date,
            totalBookings: { count: item.value },
          })),
        }
      case DataType.BOOKINGS_BY_DAY:
        return {
          history: generateHistoricalData(totalBookings, 0.1).map((item) => ({
            date: item.date,
            bookingsByDay: { count: item.value },
          })),
        }
      case DataType.BOOKINGS_BY_HOUR:
        return {
          history: generateHistoricalData(24, 0.3).map((item, idx) => ({
            date: item.date,
            bookingsByHour: { 
              hour: idx % 24,
              count: item.value 
            },
          })),
        }
      case DataType.BOOKINGS_BY_SOURCE:
        {
          const sourceCounts = new Map<string, number>()
          for (const booking of (bookingsInRange || []) as any[]) {
            const source = toPascalLabel(booking?.source || booking?.bookingSource || "Direct", "Direct")
            sourceCounts.set(source, (sourceCounts.get(source) || 0) + 1)
          }
          const sourceRows = Array.from(sourceCounts.entries()).map(([source, count]) => ({ source, count, value: count }))
        return {
          data: sourceRows.length ? sourceRows : bookingSources.map((source) => ({ source, count: 0, value: 0 })),
          history: generateHistoricalData(totalBookings, 0.1).map((item) => ({
            date: item.date,
            bookingsBySource: { count: item.value },
          })),
        }
        }
      case DataType.BOOKINGS_BY_PARTY_SIZE:
        {
          const partyCounts = new Map<number, number>()
          for (const booking of (bookingsInRange || []) as any[]) {
            const size = Number(booking?.partySize ?? booking?.guests ?? booking?.covers ?? booking?.guestCount ?? 1) || 1
            partyCounts.set(size, (partyCounts.get(size) || 0) + 1)
          }
        return {
          data: (partyCounts.size ? Array.from(partyCounts.keys()).sort((a, b) => a - b) : [1, 2, 3, 4, 5, 6, 7, 8]).map((size) => ({
            partySize: size,
            count: partyCounts.get(size) || 0,
            value: partyCounts.get(size) || 0,
          })),
          history: generateHistoricalData(averagePartySize, 0.1).map((item) => ({
            date: item.date,
            bookingsByPartySize: { size: item.value },
          })),
        }
        }
      case DataType.BOOKINGS_BY_TYPE:
        return {
          data: bookingTypeRows,
          history: generateHistoricalData(totalBookings, 0.1).map((item) => ({
            date: item.date,
            bookingsByType: { count: item.value },
          })),
        }
      case DataType.TABLE_UTILIZATION:
        return {
          data: bookingsState.tables.slice(0, 10).map((table: any) => ({
            table: table.name || `Table ${table.id}`,
            utilization: ((table.name || `Table ${table.id}`).length * 13) % 100,
            value: ((table.name || `Table ${table.id}`).length * 13) % 100,
            count: 5 + (((table.name || `Table ${table.id}`).length * 3) % 20)
          })),
          history: generateHistoricalData(activeTables, 0.05).map((item) => ({
            date: item.date,
            tableUtilization: { utilization: item.value },
          })),
        }
      case DataType.WAITLIST_ANALYTICS:
        return {
          history: generateHistoricalData(waitlistCount, 0.2).map((item) => ({
            date: item.date,
            waitlistAnalytics: { count: item.value },
          })),
        }
      case DataType.CANCELLATION_ANALYSIS:
        return {
          history: generateHistoricalData(cancelledBookings, 0.2).map((item) => ({
            date: item.date,
            cancellationAnalysis: { count: item.value },
          })),
        }
      case DataType.NO_SHOW_ANALYSIS:
        return {
          history: generateHistoricalData(noShowBookings, 0.2).map((item) => ({
            date: item.date,
            noShowAnalysis: { count: item.value },
          })),
        }
      default:
        return { history: generateHistoricalData(totalBookings) }
    }
  }, [dateRange, frequency, bookingMetrics, bookingsState.tables])

  // Date range handlers
  const handleDateRangeChange = (newRange: string) => {
    setSelectedDateRange(newRange)
    const now = new Date()
    let start: Date, end: Date

    switch (newRange) {
      case "today":
        start = end = now
        break
      case "yesterday":
        start = end = subDays(now, 1)
        break
      case "last7days":
        start = subDays(now, 7)
        end = now
        break
      case "last30days":
        start = subDays(now, 30)
        end = now
        break
      case "thismonth":
        start = startOfMonth(now)
        end = now
        break
      case "lastmonth":
        start = startOfMonth(subDays(now, 30))
        end = startOfMonth(now)
        break
      case "thisyear":
        start = startOfYear(now)
        end = now
        break
      case "custom":
        setCustomDateDialogOpen(true)
        return
      default:
        start = subDays(now, 7)
        end = now
    }

    setDateRange({ startDate: start, endDate: end })
  }

  const handleFrequencyChange = (newFrequency: string) => {
    setFrequency(newFrequency.toLowerCase())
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
      case "thismonth":
        return "Monthly"
      case "lastmonth":
        return "Monthly"
      case "thisyear":
        return "Yearly"
      case "custom":
        // Safely validate dates before formatting
        const startDate = dateRange?.startDate instanceof Date && !isNaN(dateRange.startDate.getTime())
          ? dateRange.startDate
          : dateRange?.startDate
          ? new Date(dateRange.startDate)
          : subDays(new Date(), 30)
        const endDate = dateRange?.endDate instanceof Date && !isNaN(dateRange.endDate.getTime())
          ? dateRange.endDate
          : dateRange?.endDate
          ? new Date(dateRange.endDate)
          : new Date()
        
        // Validate dates before formatting
        if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
          return "Invalid date range"
        }
        
        return `${format(startDate, "MMM d, yyyy")} - ${format(endDate, "MMM d, yyyy")}`
      default:
        return "Last 7 Days"
    }
  }

  // Widget management functions
  const toggleEditMode = () => {
    const next = !isEditing
    setIsEditing(next)
    setUndoEnabled(next)
    clearUndoHistory()
    if (isEditing) {
      setSelectedWidgetId(null)
    }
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
    setSelectedWidgetId(null)
  }

  const handleRestoreDefaults = () => {
    resetDashboard()
  }

  const handleClearWidgets = () => {
    setClearWidgetsDialogOpen(true)
  }

  const confirmClearWidgets = () => {
    clearAllWidgets()
    setClearWidgetsDialogOpen(false)
  }

  // Available data types for widgets
  const availableDataTypes = [
    { value: DataType.TOTAL_BOOKINGS, label: "Bookings" },
    { value: DataType.WAITLIST_ANALYTICS, label: "Waitlist" },
    { value: DataType.CANCELLATION_ANALYSIS, label: "Cancellations" },
    { value: DataType.NO_SHOW_ANALYSIS, label: "No Shows" },
  ]

  const cardDataTypes = [
    { value: DataType.TOTAL_BOOKINGS, label: "Bookings" },
    { value: DataType.WAITLIST_ANALYTICS, label: "Waitlist" },
    { value: DataType.CANCELLATION_ANALYSIS, label: "Cancellations" },
    { value: DataType.NO_SHOW_ANALYSIS, label: "No Shows" },
  ]

  // Render the dashboard content
  const renderDashboard = () => {
    return (
      <Box sx={{ width: "100%" }}>
        {/* Dashboard Header */}
        <DashboardHeader
          title="Bookings Dashboard"
          subtitle="Bookings Dashboard"
          canEdit={hasPermission("bookings", "dashboard", "edit")}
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
              permission: hasPermission("bookings", "dashboard", "edit"),
            },
            {
              label: "New Booking",
              onClick: () => navigate("/Bookings/List"),
              permission: hasPermission("bookings", "list", "edit"),
            },
            {
              label: "Manage Tables",
              onClick: () => navigate("/Bookings/Tables"),
              permission: hasPermission("bookings", "tables", "edit"),
            },
            {
              label: "View Calendar",
              onClick: () => navigate("/Bookings/Calendar"),
              permission: hasPermission("bookings", "calendar", "view"),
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
              onContextMenu={(e: React.MouseEvent<Element, MouseEvent>) => {
                e.preventDefault()
                setContextMenu({
                  mouseX: e.clientX + 2,
                  mouseY: e.clientY - 6,
                  widgetId: widget.id,
                })
              }}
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

      </Box>
    )
  }

  // Context menu handlers

  const handleCloseContextMenu = () => {
    setContextMenu(null)
  }

  const handleOpenWidgetSettings = (widgetId: string) => {
    const widget = dashboardState.widgets.find((w: any) => w.id === widgetId)
    if (widget) {
      setWidgetDialogMode("edit")
      setPendingCreatedWidgetId(null)
      setCurrentWidgetSettings(widget)
      setSettingsDialogOpen(true)
    }
    setContextMenu(null)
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
    const newWidget = addWidget("stat" as any, DataType.TOTAL_BOOKINGS)
    setSelectedWidgetId(newWidget.id)
    setCurrentWidgetSettings(newWidget)
    setWidgetDialogMode("create")
    setPendingCreatedWidgetId(newWidget.id)
    setSettingsDialogOpen(true)
  }

  const handleDeleteWidget = (widgetId: string) => {
    removeWidget(widgetId)
    setContextMenu(null)
  }

  return (
    <Box sx={{ width: "100%" }}>
      {renderDashboard()}

      {/* Clear Widgets Dialog */}
      <Dialog open={clearWidgetsDialogOpen} onClose={() => setClearWidgetsDialogOpen(false)}>
        <DialogTitle>Clear All Widgets</DialogTitle>
        <DialogContent>
          <Typography>Are you sure you want to clear all widgets? This action cannot be undone.</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setClearWidgetsDialogOpen(false)}>Cancel</Button>
          <Button onClick={confirmClearWidgets} color="error" variant="contained">
            Clear All
          </Button>
        </DialogActions>
      </Dialog>

      {/* Custom Date Range Dialog */}
      <Dialog open={customDateDialogOpen} onClose={() => setCustomDateDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Select Custom Date Range</DialogTitle>
        <DialogContent>
          <LocalizationProvider dateAdapter={AdapterDateFns}>
            <Box sx={{ display: "flex", gap: 2, mt: 2 }}>
              <DatePicker
                label="Start Date"
                value={dateRange.startDate}
                onChange={(newValue) => {
                  if (newValue) {
                    setDateRange((prev) => ({ ...prev, startDate: newValue }))
                  }
                }}
                slotProps={{
                  textField: {
                    fullWidth: true,
                    margin: 'normal'
                  }
                }}
              />
              <DatePicker
                label="End Date"
                value={dateRange.endDate}
                onChange={(newValue) => {
                  if (newValue) {
                    setDateRange((prev) => ({ ...prev, endDate: newValue }))
                  }
                }}
                slotProps={{
                  textField: {
                    fullWidth: true,
                    margin: 'normal'
                  }
                }}
              />
            </Box>
          </LocalizationProvider>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCustomDateDialogOpen(false)}>Cancel</Button>
          <Button onClick={() => setCustomDateDialogOpen(false)} variant="contained">
            Apply
          </Button>
        </DialogActions>
      </Dialog>

      {/* Widget Context Menu */}
      <WidgetContextMenu
        open={contextMenu !== null}
        position={contextMenu ? { x: contextMenu.mouseX, y: contextMenu.mouseY } : { x: 0, y: 0 }}
        onClose={handleCloseContextMenu}
        widgetId={contextMenu?.widgetId || ""}
        onSettingsOpen={handleOpenWidgetSettings}
        onRemove={() => handleDeleteWidget(contextMenu?.widgetId || "")}
      />

      {/* Widget Settings Dialog */}
      <WidgetSettingsDialog
        open={settingsDialogOpen}
        onClose={handleCloseWidgetDialog}
        widget={currentWidgetSettings}
        onSave={(updatedWidget) => {
          updateWidgetSettings(updatedWidget)
          setWidgetDialogMode("edit")
          setPendingCreatedWidgetId(null)
          setCurrentWidgetSettings(null)
          setSettingsDialogOpen(false)
        }}
        availableDataTypes={availableDataTypes}
        cardDataTypes={cardDataTypes}
        seriesDataTypes={availableDataTypes}
        mode={widgetDialogMode}
      />
    </Box>
  )
}

export default BookingsDashboardNew
