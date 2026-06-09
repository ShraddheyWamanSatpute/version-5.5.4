"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import AccessTimeIcon from "@mui/icons-material/AccessTime"
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown"
import Box from "@mui/material/Box"
import ClickAwayListener from "@mui/material/ClickAwayListener"
import Divider from "@mui/material/Divider"
import Grow from "@mui/material/Grow"
import IconButton from "@mui/material/IconButton"
import InputAdornment from "@mui/material/InputAdornment"
import List from "@mui/material/List"
import ListItemButton from "@mui/material/ListItemButton"
import Paper from "@mui/material/Paper"
import Popper from "@mui/material/Popper"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import type { SxProps, Theme } from "@mui/material/styles"
import { alpha } from "@mui/material/styles"
import { themeConfig } from "../../../theme/AppTheme"

const pad2 = (n: number) => String(n).padStart(2, "0")

/** Parse typed time: `10` → `10:00`, `9:30` → `09:30`, `.` allowed as `:`. Returns `HH:mm` or null if empty/invalid. */
export function parseTypedTime(raw: string): string | null {
  const t = String(raw ?? "")
    .trim()
    .replace(/\./g, ":")
  if (!t) return null
  if (/^\d{1,2}$/.test(t)) {
    const h = Number.parseInt(t, 10)
    if (h >= 0 && h <= 23) return `${pad2(h)}:00`
    return null
  }
  if (/^\d{1,2}:$/.test(t)) {
    const h = Number.parseInt(t.slice(0, -1), 10)
    if (h >= 0 && h <= 23) return `${pad2(h)}:00`
    return null
  }
  if (/^\d{1,2}:\d{1,2}$/.test(t)) {
    const [a, b] = t.split(":")
    const h = Number.parseInt(a, 10)
    const m = Number.parseInt(b, 10)
    if (Number.isFinite(h) && Number.isFinite(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${pad2(h)}:${pad2(m)}`
    }
    return null
  }
  return null
}

export function buildTimeOptions(stepMinutes: number): string[] {
  const out: string[] = []
  const step = Math.min(60, Math.max(1, Math.round(stepMinutes)))
  for (let h = 0; h < 24; h++) {
    for (let m = 0; m < 60; m += step) {
      out.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`)
    }
  }
  return out
}

/** Snap any typed or `HH:mm` string to the nearest slot on `stepMinutes` grid (caps at last slot of day). */
export function snapTimeToStep(timeStr: string | undefined | null, stepMinutes: number): string {
  const raw = String(timeStr ?? "").trim()
  if (!raw) return ""
  const step = Math.min(60, Math.max(1, Math.round(stepMinutes)))
  const parsed = parseTypedTime(raw)
  if (!parsed) return ""
  const [hPart, mPart] = parsed.split(":")
  let h = Number.parseInt(hPart, 10)
  let m = Number.parseInt(mPart, 10)
  if (!Number.isFinite(h)) return ""
  if (!Number.isFinite(m)) m = 0
  h = Math.min(23, Math.max(0, h))
  m = Math.min(59, Math.max(0, m))
  const total = h * 60 + m
  let snapped = Math.round(total / step) * step
  const lastMinute = 60 - step
  const maxTotal = 23 * 60 + lastMinute
  snapped = Math.min(maxTotal, Math.max(0, snapped))
  const nh = Math.floor(snapped / 60) % 24
  const nm = snapped % 60
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`
}

const navy = themeConfig.brandColors.navy
const accent = themeConfig.brandColors.lightBlue

const listColSx: SxProps<Theme> = {
  width: "100%",
  maxHeight: 260,
  overflowY: "auto",
  py: 0.5,
  scrollbarWidth: "none",
  msOverflowStyle: "none",
  "&::-webkit-scrollbar": { display: "none" },
  "& .MuiListItemButton-root": {
    justifyContent: "center",
    textAlign: "center",
    fontVariantNumeric: "tabular-nums",
    fontWeight: 500,
    borderRadius: 1,
    mx: 0.5,
    my: 0.1,
    py: 0.75,
  },
  "& .MuiListItemButton-root.Mui-selected": {
    bgcolor: alpha(accent, 0.18),
    color: navy,
  },
  "& .MuiListItemButton-root.Mui-selected:hover": {
    bgcolor: alpha(accent, 0.26),
  },
  "& .MuiListItemButton-root:hover": {
    bgcolor: alpha(navy, 0.06),
  },
}

export type TimeSelectFieldProps = {
  label: string
  value: string
  onChange: (nextHHmm: string | null) => void
  minuteStep?: 5 | 10 | 15 | 30
  disabled?: boolean
  required?: boolean
  clearable?: boolean
  fullWidth?: boolean
  id?: string
  sx?: SxProps<Theme>
}

const HOURS = Array.from({ length: 24 }, (_, h) => h)

function minuteValuesForStep(step: number): number[] {
  const s = Math.min(60, Math.max(1, Math.round(step)))
  const out: number[] = []
  for (let m = 0; m < 60; m += s) out.push(m)
  return out
}

export default function TimeSelectField({
  label,
  value,
  onChange,
  minuteStep = 15,
  disabled = false,
  required = false,
  clearable = false,
  fullWidth = true,
  id,
  sx: sxProp,
}: TimeSelectFieldProps) {
  const minuteOptions = useMemo(() => minuteValuesForStep(minuteStep), [minuteStep])
  const anchorRef = useRef<HTMLDivElement | null>(null)
  const popperPaperRef = useRef<HTMLDivElement | null>(null)
  const [open, setOpen] = useState(false)
  const [draftText, setDraftText] = useState("")
  const [focused, setFocused] = useState(false)

  const snappedDisplay = useMemo(() => {
    const raw = String(value ?? "").trim()
    if (!raw) return ""
    return snapTimeToStep(raw, minuteStep)
  }, [value, minuteStep])

  const inputValue = focused ? draftText : snappedDisplay

  useEffect(() => {
    if (!focused) setDraftText("")
  }, [snappedDisplay, focused])

  const parsed = useMemo(() => {
    const raw = String(value ?? "").trim()
    if (!raw) return { hour: "" as number | "", minute: "" as number | "" }
    const snapped = snapTimeToStep(raw, minuteStep)
    if (!snapped) return { hour: "" as number | "", minute: "" as number | "" }
    const [hs, ms] = snapped.split(":")
    const h = Number.parseInt(hs, 10)
    const m = Number.parseInt(ms, 10)
    return {
      hour: Number.isFinite(h) ? h : ("" as const),
      minute: Number.isFinite(m) ? m : ("" as const),
    }
  }, [value, minuteStep])

  const commitText = useCallback(() => {
    const t = draftText.trim()
    if (!t) {
      if (clearable) {
        onChange(null)
        setDraftText("")
      }
      return
    }
    const normalized = parseTypedTime(t)
    if (!normalized) {
      setDraftText("")
      return
    }
    const snapped = snapTimeToStep(normalized, minuteStep)
    onChange(snapped)
    setDraftText("")
    setFocused(false)
  }, [draftText, clearable, onChange, minuteStep])

  const emit = useCallback(
    (hour: number | "", minute: number | "") => {
      if (clearable && (hour === "" || minute === "")) {
        onChange(null)
        setDraftText("")
        setFocused(false)
        return
      }
      if (hour === "" || minute === "") return
      const next = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
      onChange(next)
      setDraftText("")
      setFocused(false)
    },
    [clearable, onChange],
  )

  const pickHour = (h: number) => {
    const minute = parsed.minute === "" ? minuteOptions[0] ?? 0 : parsed.minute
    emit(h, minute)
  }

  const pickMinute = (m: number) => {
    const hour = parsed.hour === "" ? 0 : parsed.hour
    emit(hour, m)
  }

  const handleBlur = (e: React.FocusEvent<HTMLInputElement | HTMLDivElement>) => {
    const next = e.relatedTarget as Node | null
    if (popperPaperRef.current && next && popperPaperRef.current.contains(next)) {
      return
    }
    commitText()
    setOpen(false)
    setFocused(false)
  }

  const toggleOpen = () => {
    if (disabled) return
    setOpen((o) => !o)
  }

  useEffect(() => {
    if (!open) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setOpen(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open])

  const baseId = id || `time-select-${label.replace(/\s+/g, "-").toLowerCase()}`

  const popperContent = (
    <Grow in={open} style={{ transformOrigin: "top left" }}>
      <Paper
        ref={popperPaperRef}
        elevation={4}
        sx={{
          mt: 0.5,
          borderRadius: `${themeConfig.borderRadius}px`,
          border: `1px solid ${alpha(navy, 0.14)}`,
          boxShadow: `0 10px 28px ${alpha(navy, 0.14)}`,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          alignItems: "stretch",
          minWidth: 200,
        }}
      >
        <Box
          sx={{
            display: "flex",
            flexDirection: "row",
            alignItems: "stretch",
            minHeight: 0,
            width: "100%",
          }}
        >
          <Box
            sx={{
              flex: "1 1 0",
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
            }}
          >
          <Typography
            variant="caption"
            sx={{
              display: "block",
              width: "100%",
              px: 1,
              pt: 1,
              pb: 0.25,
              fontWeight: 700,
              color: alpha(navy, 0.75),
              letterSpacing: "0.04em",
              textAlign: "center",
            }}
          >
            Hour
          </Typography>
          <List dense disablePadding sx={listColSx} aria-label="Hours">
            {HOURS.map((h) => (
              <ListItemButton
                key={h}
                selected={parsed.hour !== "" && parsed.hour === h}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickHour(h)}
              >
                {pad2(h)}
              </ListItemButton>
            ))}
          </List>
        </Box>

        <Divider orientation="vertical" flexItem sx={{ borderColor: alpha(navy, 0.1), my: 0.5 }} />

        <Box
          sx={{
            flex: "1 1 0",
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <Typography
            variant="caption"
            sx={{
              display: "block",
              width: "100%",
              px: 1,
              pt: 1,
              pb: 0.25,
              fontWeight: 700,
              color: alpha(navy, 0.75),
              letterSpacing: "0.04em",
              textAlign: "center",
            }}
          >
            Min
          </Typography>
          <List dense disablePadding sx={listColSx} aria-label="Minutes">
            {minuteOptions.map((m) => (
              <ListItemButton
                key={m}
                selected={parsed.minute !== "" && parsed.minute === m}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickMinute(m)}
              >
                {pad2(m)}
              </ListItemButton>
            ))}
          </List>
        </Box>
        </Box>

        {clearable && (
          <>
            <Divider sx={{ borderColor: alpha(navy, 0.1) }} />
            <ListItemButton
              dense
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => emit("", "")}
              sx={{
                justifyContent: "center",
                textAlign: "center",
                fontSize: "0.8rem",
                py: 0.75,
                color: alpha(navy, 0.75),
                "&:hover": { bgcolor: alpha(navy, 0.06) },
              }}
            >
              Clear time
            </ListItemButton>
          </>
        )}
      </Paper>
    </Grow>
  )

  return (
    <ClickAwayListener
      onClickAway={() => {
        commitText()
        setOpen(false)
      }}
    >
      <Box
        ref={anchorRef}
        sx={{
          width: fullWidth ? "100%" : "auto",
          position: "relative",
          ...sxProp,
        }}
      >
        <TextField
          id={`${baseId}-input`}
          label={label}
          value={inputValue}
          onChange={(e) => {
            setFocused(true)
            setDraftText(e.target.value.replace(/\./g, ":"))
          }}
          onBlur={handleBlur}
          onFocus={() => {
            if (disabled) return
            setFocused(true)
            setDraftText(snappedDisplay)
            setOpen(true)
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              commitText()
              setOpen(false)
              ;(e.target as HTMLInputElement).blur()
            }
          }}
          disabled={disabled}
          required={required}
          placeholder="e.g. 10 → 10:00"
          autoComplete="off"
          variant="outlined"
          fullWidth
          inputProps={{
            inputMode: "decimal",
            "aria-expanded": open,
            "aria-controls": open ? `${baseId}-time-panel` : undefined,
            "aria-haspopup": "listbox",
          }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <AccessTimeIcon sx={{ color: navy, opacity: disabled ? 0.35 : 0.55, fontSize: "1.25rem" }} />
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  size="small"
                  edge="end"
                  tabIndex={-1}
                  aria-label="Open time lists"
                  disabled={disabled}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleOpen()
                  }}
                  sx={{
                    color: navy,
                    "&:hover": { bgcolor: alpha(navy, 0.06) },
                  }}
                >
                  <ArrowDropDownIcon
                    sx={{
                      transform: open ? "rotate(180deg)" : "none",
                      transition: "transform 0.2s ease",
                    }}
                  />
                </IconButton>
              </InputAdornment>
            ),
          }}
          sx={{
            "& .MuiOutlinedInput-root": {
              borderRadius: `${themeConfig.borderRadius}px`,
              "&:hover .MuiOutlinedInput-notchedOutline": {
                borderColor: alpha(navy, 0.45),
              },
              "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                borderWidth: 2,
                borderColor: navy,
              },
            },
            "& .MuiInputLabel-root.Mui-focused": {
              color: navy,
            },
          }}
        />

        <Popper
          id={`${baseId}-time-panel`}
          open={open && !disabled}
          anchorEl={anchorRef.current}
          placement="bottom-start"
          disablePortal
          modifiers={[
            { name: "offset", options: { offset: [0, 4] } },
            {
              name: "sameWidth",
              enabled: true,
              phase: "beforeWrite",
              requires: ["computeStyles"],
              fn: ({ state }) => {
                const w = Math.max(state.rects.reference.width, 200)
                state.styles.popper.width = `${w}px`
              },
            },
          ]}
          style={{ zIndex: 1400 }}
        >
          {popperContent}
        </Popper>
      </Box>
    </ClickAwayListener>
  )
}
