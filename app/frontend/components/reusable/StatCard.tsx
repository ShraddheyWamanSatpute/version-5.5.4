import { themeConfig } from "../../../theme/AppTheme";
import type React from "react"
import { Box, Typography, Paper, Chip, Tooltip } from "@mui/material"
import { TrendingUp, TrendingDown, TrendingFlat } from "@mui/icons-material"
import AnimatedCounter from "./AnimatedCounter"
import AutoFitText from "./AutoFitText"

interface StatCardProps {
  title: string
  value: number
  previousValue?: number
  format?: string
  trend?: "up" | "down" | "flat"
  trendValue?: number
  trendLabel?: string
  color?: string
  icon?: React.ReactNode
  size?: "small" | "medium" | "large"
  rating?: "positive" | "negative" | "neutral"
}

const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  previousValue,
  format = "number",
  trend,
  trendValue,
  trendLabel,
  color = themeConfig.brandColors.navy,
  icon,
  size = "medium",
  rating,
}) => {
  const formatValue = (val: number): string => {
    if (format === "currency") {
      return new Intl.NumberFormat("en-GB", {
        style: "currency",
        currency: "GBP",
        minimumFractionDigits: 2,
      }).format(val)
    } else if (format === "percent") {
      return `${val.toFixed(1)}%`
    } else {
      return val.toLocaleString('en-GB')
    }
  }

  const calculateTrend = (): { trend: "up" | "down" | "flat"; value: number } => {
    if (trend && trendValue !== undefined) {
      return { trend, value: trendValue }
    }

    if (previousValue === undefined || previousValue === 0) {
      return { trend: "flat", value: 0 }
    }

    const diff = value - previousValue
    const percentChange = (diff / Math.abs(previousValue)) * 100

    if (Math.abs(percentChange) < 0.5) {
      return { trend: "flat", value: percentChange }
    } else if (percentChange > 0) {
      return { trend: "up", value: percentChange }
    } else {
      return { trend: "down", value: percentChange }
    }
  }

  const { trend: calculatedTrend, value: calculatedValue } = calculateTrend()
  const formattedValue = formatValue(value)

  const getTrendIcon = (trend: "up" | "down" | "flat") => {
    switch (trend) {
      case "up":
        return <TrendingUp fontSize={size === "small" ? "small" : "medium"} />
      case "down":
        return <TrendingDown fontSize={size === "small" ? "small" : "medium"} />
      default:
        return <TrendingFlat fontSize={size === "small" ? "small" : "medium"} />
    }
  }

  const getTrendColor = (trend: "up" | "down" | "flat", rating?: "positive" | "negative" | "neutral") => {
    if (rating === "positive") {
      return trend === "up" ? "success" : trend === "down" ? "error" : "default"
    } else if (rating === "negative") {
      return trend === "down" ? "success" : trend === "up" ? "error" : "default"
    } else {
      return trend === "up" ? "success" : trend === "down" ? "error" : "default"
    }
  }

  const sizeStyles = {
    small: {
      padding: 1.5,
      iconSize: 32,
      chipSize: "small" as const,
      titleMin: 12,
      titleMax: 16,
      valueMin: 18,
      valueMax: 28,
      titleHeight: 44,
      valueHeight: 48,
    },
    medium: {
      padding: 2,
      iconSize: 40,
      chipSize: "medium" as const,
      titleMin: 13,
      titleMax: 20,
      valueMin: 22,
      valueMax: 40,
      titleHeight: 52,
      valueHeight: 64,
    },
    large: {
      padding: 3,
      iconSize: 48,
      chipSize: "medium" as const,
      titleMin: 15,
      titleMax: 24,
      valueMin: 26,
      valueMax: 52,
      titleHeight: 60,
      valueHeight: 76,
    },
  }

  const currentSize = sizeStyles[size]

  return (
    <Paper
      elevation={2}
      sx={{
        p: currentSize.padding,
        height: "100%",
        minHeight: size === "large" ? 220 : size === "medium" ? 180 : 140,
        display: "flex",
        flexDirection: "column",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1, mb: 1.25 }}>
        <Box sx={{ flex: 1, minWidth: 0, minHeight: currentSize.titleHeight, display: "flex", alignItems: "center" }}>
          <AutoFitText
            measureText={title}
            minFontSize={currentSize.titleMin}
            maxFontSize={currentSize.titleMax}
            lineHeight={1.15}
            textAlign="left"
            sx={{
              color: "text.secondary",
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-start",
            }}
          >
            {title}
          </AutoFitText>
        </Box>
        {icon && (
          <Box
            sx={{
              backgroundColor: `${color}15`,
              borderRadius: "50%",
              width: currentSize.iconSize,
              height: currentSize.iconSize,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color,
            }}
          >
            {icon}
          </Box>
        )}
      </Box>

      <Box sx={{ flexGrow: 1, minHeight: 0, display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <Box
          sx={{
            minHeight: currentSize.valueHeight,
            display: "flex",
            alignItems: "center",
          }}
        >
          <AutoFitText
            measureText={formattedValue}
            minFontSize={currentSize.valueMin}
            maxFontSize={currentSize.valueMax}
            lineHeight={1.02}
            fontWeight={700}
            textAlign="left"
            sx={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-start",
            }}
          >
            <AnimatedCounter value={value} format={formatValue} />
          </AutoFitText>
        </Box>
      </Box>

      {(calculatedTrend !== "flat" || trendLabel) && (
        <Box sx={{ display: "flex", alignItems: "center", justifyContent: "flex-start", mt: 1 }}>
          <Tooltip
            title={
              trendLabel ||
              `${Math.abs(calculatedValue).toFixed(1)}% ${calculatedTrend === "up" ? "increase" : "decrease"} from previous period`
            }
          >
            <Chip
              icon={getTrendIcon(calculatedTrend)}
              label={trendLabel || `${Math.abs(calculatedValue).toFixed(1)}%`}
              color={getTrendColor(calculatedTrend, rating)}
              size={currentSize.chipSize}
              sx={{
                backgroundColor: `${getTrendColor(calculatedTrend, rating)}15`,
                fontWeight: "bold",
              }}
            />
          </Tooltip>
        </Box>
      )}
    </Paper>
  )
}

export default StatCard
