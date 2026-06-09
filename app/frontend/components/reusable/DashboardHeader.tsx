import { themeConfig } from "../../../theme/AppTheme";
import React, { useState } from "react"
import {
  Box,
  Button,
  Chip,
  Menu,
  MenuItem,
  IconButton,
  useTheme,
} from "@mui/material"
import {
  Add as AddIcon,
  KeyboardArrowDown as KeyboardArrowDownIcon,
  Edit as EditIcon,
  Save as SaveIcon,
  Undo as UndoIcon,
} from "@mui/icons-material"
import { alpha } from "@mui/material/styles"
import DataHeader from "./DataHeader"
import { frequencyLabel, type FrequencyKey } from "../../utils/smartFrequency"
import { endOfMonth, endOfYear, isSameMonth, isSameYear, startOfMonth, startOfYear, subDays } from "date-fns"

export interface DashboardMenuItem {
  label: string
  onClick: () => void
  permission?: boolean
}

export interface DashboardHeaderProps {
  title: string
  subtitle?: string
  canEdit?: boolean
  isEditing?: boolean
  onToggleEdit?: () => void
  onClearWidgets?: () => void
  onRevert?: () => void
  onCancel?: () => void
  onRestoreDefaults?: () => void
  canUndo?: boolean
  showGrid?: boolean
  onToggleGrid?: (show: boolean) => void
  menuItems?: DashboardMenuItem[]
  dateRange?: {
    value: string
    label: string
    onChange: (range: string) => void
  }
  dateWindow?: {
    startDate: Date
    endDate: Date
    onCustomRangeChange?: (startDate: Date, endDate: Date) => void
    onNavigateRangeChange?: (startDate: Date, endDate: Date) => void
  }
  frequency?: {
    value: string
    options: string[]
    onChange: (freq: string) => void
  }
  className?: string
}

const DashboardHeader: React.FC<DashboardHeaderProps> = ({

  title,
  subtitle,
  canEdit = false,
  isEditing = false,
  onToggleEdit,
  onClearWidgets,
  onRevert,
  onCancel,
  onRestoreDefaults,
  canUndo = false,
  showGrid = false,
  onToggleGrid,
  menuItems = [],
  dateRange,
  dateWindow,
  frequency,
 
}) => {
  const theme = useTheme()
  const [addMenuAnchor, setAddMenuAnchor] = useState<null | HTMLElement>(null)
  const normalizedTitle = title.trim()
  const normalizedSubtitle = subtitle?.trim()
  const displaySubtitle =
    normalizedSubtitle && normalizedSubtitle.toLowerCase() !== normalizedTitle.toLowerCase()
      ? normalizedSubtitle
      : undefined

  const handleFrequencyChange = (freq: string) => {
    frequency?.onChange(freq)
  }

  const orderedFrequencyKeys = (() => {
    const opts = (frequency?.options || []).map((o) => String(o || "").toLowerCase())
    const order = ["hourly", "daily", "weekly", "monthly", "quarterly", "yearly"]
    const rank = new Map(order.map((k, i) => [k, i]))
    return opts
      .slice()
      .sort((a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999))
  })()

  const selectedFrequencyKey = (() => {
    const current = String(frequency?.value || "").toLowerCase()
    if (orderedFrequencyKeys.includes(current)) return current
    return orderedFrequencyKeys[0] || "daily"
  })()

  const mapRangeToDateType = (range: string): "day" | "week" | "month" | "year" | "custom" => {
    const r = String(range || "").toLowerCase()
    if (r === "custom") return "custom"
    if (r === "thisyear" || r === "lastyear") return "year"
    if (r === "thismonth" || r === "lastmonth" || r === "last30days" || r === "last90days") return "month"
    if (r === "last7days") return "week"
    return "day"
  }

  const mapDateTypeToRange = (type: "day" | "week" | "month" | "year" | "custom") => {
    switch (type) {
      case "day":
        return "today"
      case "week":
        return "last7days"
      case "month":
        return "thisMonth"
      case "year":
        return "thisYear"
      case "custom":
      default:
        return "custom"
    }
  }

  const applyDateWindowFor = (type: "day" | "week" | "month" | "year" | "custom", anchorDate: Date) => {
    const apply =
      dateWindow?.onNavigateRangeChange || dateWindow?.onCustomRangeChange || null
    if (!apply) return
    const now = new Date()
    const d = anchorDate instanceof Date && !isNaN(anchorDate.getTime()) ? anchorDate : now

    if (type === "day") {
      apply(d, d)
      return
    }

    if (type === "week") {
      const end = d
      const start = subDays(end, 6)
      apply(start, end)
      return
    }

    if (type === "month") {
      const start = startOfMonth(d)
      const monthEnd = endOfMonth(d)
      const end = isSameMonth(d, now) ? now : monthEnd
      apply(start, end)
      return
    }

    if (type === "year") {
      const start = startOfYear(d)
      const yearEnd = endOfYear(d)
      const end = isSameYear(d, now) ? now : yearEnd
      apply(start, end)
      return
    }

    // custom: keep as-is (arrows shouldn't be active for custom)
  }

  return (
    <>

      {/* Add New Menu */}
      {menuItems.length > 0 && (
        <Menu
          anchorEl={addMenuAnchor}
          open={Boolean(addMenuAnchor)}
          onClose={() => setAddMenuAnchor(null)}
        >
          {menuItems.map((item, index) => {
            // Don't render if permission is explicitly false
            if (item.permission === false) return null
            
            return (
              <MenuItem
                key={index}
                onClick={() => {
                  setAddMenuAnchor(null)
                  // Prevent focus remaining on the trigger button while MUI applies aria-hidden to #root
                  // during Dialog/Modal open (avoids Chrome "Blocked aria-hidden..." warning).
                  ;(document.activeElement as HTMLElement | null)?.blur?.()
                  item.onClick()
                }}
              >
                {item.label}
              </MenuItem>
            )
          })}
        </Menu>
      )}

      {/* Header (uses reusable DataHeader date controls) */}
      {(dateRange || frequency) && (
        <Box sx={{ mb: 2 }}>
          <DataHeader
            title={normalizedTitle}
            subtitle={displaySubtitle}
            hideTitleText
            singleRow
            backgroundColor={themeConfig.brandColors.navy}
            textColor={themeConfig.brandColors.offWhite}
            showDateControls
            showDateTypeSelector
            availableDateTypes={["day", "week", "month", "year", "custom"]}
            currentDate={dateWindow?.endDate || new Date()}
            dateType={mapRangeToDateType(dateRange?.value || "today")}
            onDateChange={(nextDate) => {
              const t = mapRangeToDateType(dateRange?.value || "today")
              applyDateWindowFor(t, nextDate)
            }}
            onDateTypeChange={(t) => {
              const next = mapDateTypeToRange(t)
              dateRange?.onChange(next)
            }}
            customStartDate={dateWindow?.startDate}
            customEndDate={dateWindow?.endDate}
            onCustomDateRangeChange={(startDate, endDate) => {
              dateWindow?.onCustomRangeChange?.(startDate, endDate)
            }}
            additionalControls={
              frequency ? (
                <Box
                  sx={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 0.5,
                    ml: 1,
                  }}
                >
                  {orderedFrequencyKeys.map((optKey) => {
                    const selected = optKey === selectedFrequencyKey
                    const label = frequencyLabel(optKey as FrequencyKey)
                    return (
                      <Chip
                        key={optKey}
                        size="small"
                        label={label}
                        clickable
                        onClick={() => {
                          if (selected) return
                          handleFrequencyChange(optKey)
                        }}
                        variant={selected ? "filled" : "outlined"}
                        sx={{
                          height: 28,
                          fontSize: "0.8rem",
                          fontWeight: 700,
                          borderRadius: 999,
                          px: 0.5,
                          transition:
                            "background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease",
                          ...(selected
                            ? {
                                bgcolor: themeConfig.brandColors.offWhite,
                                color: themeConfig.brandColors.navy,
                                borderColor: themeConfig.brandColors.offWhite,
                                "&:hover": {
                                  bgcolor: themeConfig.brandColors.offWhite,
                                  color: themeConfig.brandColors.navy,
                                },
                              }
                            : {
                                bgcolor: "transparent",
                                color: themeConfig.brandColors.offWhite,
                                borderColor: alpha(themeConfig.brandColors.offWhite, 0.35),
                                "&:hover": {
                                  bgcolor: alpha(themeConfig.brandColors.offWhite, 0.08),
                                },
                              }),
                        }}
                      />
                    )
                  })}
                </Box>
              ) : null
            }
            additionalButtons={[]}
            actionsSlot={
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
                {/* Not editing */}
                {!isEditing && canEdit && onToggleEdit && (
                  <Button
                    variant="contained"
                    onClick={onToggleEdit}
                    startIcon={<EditIcon />}
                    size="small"
                    sx={{
                      bgcolor: themeConfig.brandColors.offWhite,
                      color: themeConfig.brandColors.navy,
                      "&:hover": { bgcolor: themeConfig.colors.secondary.main, color: themeConfig.brandColors.offWhite },
                      textTransform: "none",
                      height: 32,
                    }}
                  >
                    Edit
                  </Button>
                )}

                {!isEditing && menuItems.length > 0 && (
                  <Button
                    variant="contained"
                    size="small"
                    startIcon={<AddIcon />}
                    endIcon={<KeyboardArrowDownIcon />}
                    onClick={(e) => setAddMenuAnchor(e.currentTarget)}
                    sx={{
                      bgcolor: themeConfig.brandColors.offWhite,
                      color: themeConfig.brandColors.navy,
                      "&:hover": { bgcolor: themeConfig.colors.secondary.main, color: themeConfig.brandColors.offWhite },
                      textTransform: "none",
                      height: 32,
                    }}
                  >
                    Add
                  </Button>
                )}

                {/* Editing */}
                {isEditing && onToggleGrid && (
                  <Button
                    variant="text"
                    size="small"
                    onClick={() => onToggleGrid?.(!showGrid)}
                    sx={{
                      color: themeConfig.brandColors.offWhite,
                      textTransform: "none",
                      height: 32,
                      textDecoration: showGrid ? "underline" : "none",
                      textUnderlineOffset: "4px",
                    }}
                  >
                    Grid
                  </Button>
                )}

                {isEditing && onClearWidgets && (
                  <Button
                    variant="text"
                    size="small"
                    onClick={onClearWidgets}
                    sx={{ color: themeConfig.brandColors.offWhite, textTransform: "none", height: 32 }}
                  >
                    Clear
                  </Button>
                )}

                {isEditing && onRevert && (
                  <IconButton
                    size="small"
                    onClick={() => canUndo && onRevert()}
                    disabled={!canUndo}
                    sx={{ color: themeConfig.brandColors.offWhite, opacity: canUndo ? 1 : 0.35 }}
                  >
                    <UndoIcon fontSize="small" />
                  </IconButton>
                )}

                {isEditing && canEdit && onToggleEdit && (
                  <IconButton size="small" onClick={onToggleEdit} sx={{ color: themeConfig.brandColors.offWhite }}>
                    <SaveIcon fontSize="small" />
                  </IconButton>
                )}

                {isEditing && onCancel && (
                  <Button
                    variant="text"
                    size="small"
                    onClick={onCancel}
                    sx={{ color: themeConfig.brandColors.offWhite, textTransform: "none", height: 32 }}
                  >
                    Cancel
                  </Button>
                )}

                {isEditing && onRestoreDefaults && (
                  <Button
                    variant="text"
                    size="small"
                    onClick={onRestoreDefaults}
                    sx={{ color: themeConfig.brandColors.offWhite, textTransform: "none", height: 32 }}
                  >
                    Defaults
                  </Button>
                )}

                {isEditing && menuItems.length > 0 && (
                  <Button
                    variant="contained"
                    size="small"
                    startIcon={<AddIcon />}
                    endIcon={<KeyboardArrowDownIcon />}
                    onClick={(e) => setAddMenuAnchor(e.currentTarget)}
                    sx={{
                      bgcolor: themeConfig.brandColors.offWhite,
                      color: themeConfig.brandColors.navy,
                      "&:hover": { bgcolor: themeConfig.colors.secondary.main, color: themeConfig.brandColors.offWhite },
                      textTransform: "none",
                      height: 32,
                    }}
                  >
                    Add
                  </Button>
                )}
              </Box>
            }
          />
        </Box>
      )}
    </>
  )
}

export default DashboardHeader
