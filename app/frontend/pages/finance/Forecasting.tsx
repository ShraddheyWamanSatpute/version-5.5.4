"use client"

import React, { useEffect, useMemo, useState } from "react"
import {
  Alert,
  Box,
  Grid,
  InputAdornment,
  Paper,
  Snackbar,
  TextField,
  Typography,
  useTheme,
} from "@mui/material"
import {
  Edit as EditIcon,
  Close as CancelIcon,
  Save as SaveIcon,
} from "@mui/icons-material"
import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns"

import { useFinance } from "../../../backend/context/FinanceContext"
import type { DailyForecast } from "../../../backend/interfaces/Finance"
import DataHeader from "../../components/reusable/DataHeader"
import { usePermission } from "../../hooks/usePermission"

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

const toISODateLocal = (d: Date) => format(d, "yyyy-MM-dd")

const formatAmount = (amount: number | undefined | null) => {
  if (amount == null || !Number.isFinite(amount)) return "—"
  return `£${amount.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

const Forecasting: React.FC = () => {
  const theme = useTheme()
  const { state: financeState, refreshDailyForecasts, upsertDailyForecast, deleteDailyForecast } = useFinance()
  const { canEdit } = usePermission()
  const canMutate = canEdit("finance", "forecasting")

  const [currentDate, setCurrentDate] = useState<Date>(new Date())
  const [isPageEditing, setIsPageEditing] = useState(false)
  const [draftByDate, setDraftByDate] = useState<Record<string, string>>({})
  const [isSaving, setIsSaving] = useState(false)
  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" } | null>(null)

  useEffect(() => {
    if ((financeState.dailyForecasts?.length || 0) === 0 && !financeState.loading) {
      refreshDailyForecasts().catch(() => {})
    }
  }, [financeState.dailyForecasts?.length, financeState.loading, refreshDailyForecasts])

  useEffect(() => {
    if (!financeState.basePath) return
    setIsPageEditing(false)
    setDraftByDate({})
    refreshDailyForecasts().catch(() => {})
  }, [financeState.basePath, refreshDailyForecasts])

  const forecastsByDate = useMemo(() => {
    const map = new Map<string, DailyForecast>()
    ;(financeState.dailyForecasts || []).forEach((f) => {
      if (!f?.date) return
      if (!map.has(f.date)) map.set(f.date, f)
    })
    return map
  }, [financeState.dailyForecasts])

  const days = useMemo(() => {
    const d = currentDate || new Date()
    return eachDayOfInterval({ start: startOfMonth(d), end: endOfMonth(d) }).map((day) => toISODateLocal(day))
  }, [currentDate])

  const daysSet = useMemo(() => new Set(days), [days])

  // Calendar layout days aligned to full Mon–Sun weeks (with leading/trailing padding).
  const gridDays = useMemo(() => {
    const d = currentDate || new Date()
    return eachDayOfInterval({
      start: startOfWeek(startOfMonth(d), { weekStartsOn: 1 }),
      end: endOfWeek(endOfMonth(d), { weekStartsOn: 1 }),
    })
  }, [currentDate])

  const weeks = useMemo(() => {
    const chunked: Date[][] = []
    for (let i = 0; i < gridDays.length; i += 7) {
      chunked.push(gridDays.slice(i, i + 7))
    }
    return chunked
  }, [gridDays])

  useEffect(() => {
    setIsPageEditing(false)
    setDraftByDate({})
  }, [days.join("|")])

  const buildDraftsForDays = () => {
    const drafts: Record<string, string> = {}
    for (const date of days) {
      const existing = forecastsByDate.get(date)
      drafts[date] = existing?.amount != null ? String(existing.amount) : ""
    }
    return drafts
  }

  const total = useMemo(() => {
    return days.reduce((sum, date) => {
      const amountStr = isPageEditing
        ? draftByDate[date] ?? ""
        : (() => {
            const existing = forecastsByDate.get(date)
            return existing?.amount != null ? String(existing.amount) : ""
          })()
      const n = Number.parseFloat(amountStr)
      return sum + (Number.isFinite(n) ? n : 0)
    }, 0)
  }, [days, draftByDate, forecastsByDate, isPageEditing])

  const handleHeaderEdit = () => {
    if (!canMutate || isPageEditing) return
    setDraftByDate(buildDraftsForDays())
    setIsPageEditing(true)
  }

  const handleHeaderCancel = () => {
    setIsPageEditing(false)
    setDraftByDate({})
  }

  const onChangeAmount = (date: string, amount: string) => {
    setDraftByDate((prev) => ({ ...prev, [date]: amount }))
  }

  const handleHeaderSave = async () => {
    if (!canMutate || !isPageEditing) return

    setIsSaving(true)
    let savedCount = 0
    let removedCount = 0
    let invalidDate: string | null = null

    try {
      for (const date of days) {
        const existing = forecastsByDate.get(date)
        const draft = draftByDate[date]
        if (draft == null) continue

        const amountTrimmed = draft.trim()

        if (amountTrimmed === "") {
          if (existing?.id) {
            await deleteDailyForecast(existing.id)
            removedCount += 1
          }
          continue
        }

        const amountNum = Number.parseFloat(amountTrimmed)
        if (!Number.isFinite(amountNum)) {
          invalidDate = date
          break
        }

        const existingAmount = typeof existing?.amount === "number" ? existing.amount : undefined
        const isNoop = existing && existingAmount === amountNum

        if (!isNoop) {
          await upsertDailyForecast({
            id: existing?.id,
            date,
            amount: amountNum,
            // Notes are no longer edited here, but preserve any existing value.
            notes: existing?.notes,
            entity_id: existing?.entity_id,
          })
          savedCount += 1
        }
      }

      if (invalidDate) {
        setNotification({
          message: `Enter a valid forecast amount for ${format(parseISO(invalidDate), "dd MMM yyyy")}`,
          type: "error",
        })
        return
      }

      await refreshDailyForecasts()

      const parts: string[] = []
      if (savedCount > 0) parts.push(`${savedCount} saved`)
      if (removedCount > 0) parts.push(`${removedCount} removed`)
      setNotification({
        message: parts.length > 0 ? `Forecasts updated (${parts.join(", ")})` : "No changes to save",
        type: "success",
      })

      setIsPageEditing(false)
      setDraftByDate({})
    } catch (error) {
      console.error("Error saving forecasts:", error)
      setNotification({ message: "Failed to save forecasts", type: "error" })
    } finally {
      setIsSaving(false)
    }
  }

  const renderDayCard = (day: Date, options?: { showFullDate?: boolean }) => {
    const iso = toISODateLocal(day)
    const inRange = daysSet.has(iso)
    const isCurrentDay = isToday(day)
    const isCurrentMonth = isSameMonth(day, currentDate)
    const existing = forecastsByDate.get(iso)
    const amountValue = isPageEditing ? draftByDate[iso] ?? "" : existing?.amount != null ? String(existing.amount) : ""

    return (
      <Paper
        key={iso}
        elevation={isCurrentDay ? 3 : 0}
        sx={{
          height: 120,
          p: 1,
          display: "flex",
          flexDirection: "column",
          position: "relative",
          borderRadius: 1,
          backgroundColor: isCurrentDay
            ? `${theme.palette.primary.main}15`
            : inRange
              ? theme.palette.background.paper
              : theme.palette.action.disabledBackground,
          opacity: inRange && isCurrentMonth ? 1 : 0.55,
          border: isCurrentDay
            ? `1px solid ${theme.palette.primary.main}`
            : `1px solid ${theme.palette.divider}`,
        }}
      >
        <Typography
          variant="caption"
          sx={{
            position: "absolute",
            top: 6,
            left: 8,
            fontWeight: isCurrentDay ? "bold" : 600,
            color: isCurrentDay ? theme.palette.primary.main : "text.secondary",
          }}
        >
          {options?.showFullDate ? format(day, "EEE d MMM") : format(day, "d")}
        </Typography>

        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
            flexGrow: 1,
            width: "100%",
            pt: 2,
          }}
        >
          {inRange ? (
            isPageEditing ? (
              <TextField
                value={amountValue}
                onChange={(e) => onChangeAmount(iso, e.target.value)}
                size="small"
                disabled={isSaving}
                placeholder="0.00"
                inputProps={{ inputMode: "decimal", style: { textAlign: "center" } }}
                InputProps={{
                  startAdornment: <InputAdornment position="start">£</InputAdornment>,
                }}
                sx={{ width: "100%" }}
              />
            ) : (
              <Typography
                variant="h6"
                sx={{
                  fontWeight: 700,
                  color: existing?.amount != null ? theme.palette.text.primary : "text.disabled",
                }}
              >
                {formatAmount(existing?.amount)}
              </Typography>
            )
          ) : null}
        </Box>
      </Paper>
    )
  }

  return (
    <Box sx={{ width: "100%" }}>
      {financeState.error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {financeState.error}
        </Alert>
      )}

      {!canMutate && (
        <Alert severity="info" sx={{ mb: 2 }}>
          You have view-only access to forecasting.
        </Alert>
      )}

      <DataHeader
        showDateControls
        availableDateTypes={["month"]}
        currentDate={currentDate}
        onDateChange={setCurrentDate}
        dateType="month"
        singleRow
        onRefresh={() => void refreshDailyForecasts()}
        additionalButtons={
          canMutate
            ? isPageEditing
              ? [
                  {
                    label: "Cancel",
                    icon: <CancelIcon />,
                    onClick: handleHeaderCancel,
                    variant: "outlined",
                    color: "secondary",
                    disabled: isSaving,
                  },
                  {
                    label: isSaving ? "Saving…" : "Save",
                    icon: <SaveIcon />,
                    onClick: () => void handleHeaderSave(),
                    variant: "contained",
                    color: "primary",
                    disabled: isSaving,
                  },
                ]
              : [
                  {
                    label: "Edit",
                    icon: <EditIcon />,
                    onClick: handleHeaderEdit,
                    variant: "contained",
                    color: "primary",
                    disabled: isSaving || days.length === 0,
                  },
                ]
            : undefined
        }
        additionalControls={
          <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
            <Typography variant="body2" sx={{ color: "white", ml: 1, fontWeight: 600 }}>
              Total: £{total.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Typography>
            {isPageEditing ? (
              <Typography variant="body2" sx={{ color: "white", opacity: 0.9 }}>
                Editing {days.length} day{days.length === 1 ? "" : "s"}
              </Typography>
            ) : null}
          </Box>
        }
      />

      <Box sx={{ mt: 2 }}>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <Grid container>
            {WEEKDAY_LABELS.map((label) => (
              <Grid item xs key={label} sx={{ textAlign: "center" }}>
                <Typography
                  variant="subtitle2"
                  sx={{
                    fontWeight: "bold",
                    color: "text.secondary",
                    py: 1,
                    borderBottom: `1px solid ${theme.palette.divider}`,
                  }}
                >
                  {label}
                </Typography>
              </Grid>
            ))}
          </Grid>
          {weeks.map((week, wi) => (
            <Grid container spacing={1} key={wi}>
              {week.map((day) => (
                <Grid item xs key={toISODateLocal(day)}>
                  {renderDayCard(day)}
                </Grid>
              ))}
            </Grid>
          ))}
        </Box>
      </Box>

      <Snackbar
        open={!!notification}
        autoHideDuration={6000}
        onClose={() => setNotification(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        {notification ? (
          <Alert onClose={() => setNotification(null)} severity={notification.type} sx={{ width: "100%" }}>
            {notification.message}
          </Alert>
        ) : (
          <span />
        )}
      </Snackbar>
    </Box>
  )
}

export default Forecasting
