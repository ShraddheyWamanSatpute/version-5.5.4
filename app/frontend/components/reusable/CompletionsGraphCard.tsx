"use client"

import type React from "react"
import { Box, Card, CardContent, Typography } from "@mui/material"
import { alpha } from "@mui/material/styles"
import { themeConfig } from "../../../theme/AppTheme"

export type CompletionsPoint = {
  label: string
  value: number
}

interface CompletionsGraphCardProps {
  title?: string
  subtitle?: string
  points: CompletionsPoint[]
  totalLabel?: string
  totalValue: number
  color?: string
  height?: number
}

const CompletionsGraphCard: React.FC<CompletionsGraphCardProps> = ({
  title = "Completions",
  subtitle,
  points,
  totalLabel = "Total",
  totalValue,
  color = themeConfig.brandColors.navy,
  height = 220,
}) => {
  const values = points.map((p) => Number(p.value) || 0)
  let max = Math.max(...values, 0)
  let min = Math.min(...values, 0)
  // If the series is flat, expand the domain so the line doesn't sit on the baseline.
  if (points.length > 0 && max === min) {
    const pad = Math.max(1, Math.ceil(Math.abs(max) * 0.1))
    max = max + pad
    min = min - pad
  }

  const w = 600
  const h = 220
  const padX = 16
  const padY = 18
  const innerW = w - padX * 2
  const innerH = h - padY * 2

  const xForIndex = (i: number) => {
    if (points.length <= 1) return padX
    return padX + (i / (points.length - 1)) * innerW
  }

  const yForValue = (v: number) => {
    const denom = max - min || 1
    const t = (v - min) / denom
    return padY + (1 - t) * innerH
  }

  const linePath = points
    .map((p, i) => {
      const x = xForIndex(i)
      const y = yForValue(Number(p.value) || 0)
      return `${i === 0 ? "M" : "L"} ${x} ${y}`
    })
    .join(" ")

  const areaPath =
    points.length > 0
      ? `${linePath} L ${xForIndex(points.length - 1)} ${padY + innerH} L ${xForIndex(0)} ${padY + innerH} Z`
      : ""

  return (
    <Card sx={{ height: "100%" }}>
      <CardContent sx={{ pb: 2, "&:last-child": { pb: 2 } }}>
        <Box sx={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 2 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6" sx={{ fontWeight: 700, color: themeConfig.brandColors.navy }}>
              {title}
            </Typography>
            {subtitle ? (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {subtitle}
              </Typography>
            ) : null}
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
            {points.length ? `${points.length} pts` : "—"}
          </Typography>
        </Box>

        <Box sx={{ mt: 1.5, width: "100%", height }}>
          <Box
            component="svg"
            viewBox={`0 0 ${w} ${h}`}
            preserveAspectRatio="none"
            sx={{
              width: "100%",
              height: "100%",
              display: "block",
              borderRadius: 1.5,
              background: `linear-gradient(180deg, ${alpha(color, 0.06)} 0%, ${alpha(color, 0.0)} 100%)`,
            }}
          >
            <defs>
              <linearGradient id="completionsFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={alpha(color, 0.28)} />
                <stop offset="100%" stopColor={alpha(color, 0.02)} />
              </linearGradient>
            </defs>

            {/* subtle grid */}
            {Array.from({ length: 3 }).map((_, i) => {
              const y = padY + (innerH / 2) * (i + 1) / 2
              return (
                <line
                  key={`grid-${i}`}
                  x1={padX}
                  y1={y}
                  x2={padX + innerW}
                  y2={y}
                  stroke={alpha(themeConfig.brandColors.navy, 0.08)}
                  strokeWidth={2}
                />
              )
            })}

            {/* baseline */}
            <line
              x1={padX}
              y1={padY + innerH}
              x2={padX + innerW}
              y2={padY + innerH}
              stroke={alpha(themeConfig.brandColors.navy, 0.12)}
              strokeWidth={2}
            />

            {/* area */}
            {areaPath ? <path d={areaPath} fill="url(#completionsFill)" /> : null}

            {/* line */}
            {linePath ? (
              <path
                d={linePath}
                fill="none"
                stroke={color}
                strokeWidth={3.5}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}

            {/* points */}
            {points.map((p, i) => {
              const x = xForIndex(i)
              const y = yForValue(Number(p.value) || 0)
              return (
                <circle
                  key={`${p.label}-${i}`}
                  cx={x}
                  cy={y}
                  r={5.5}
                  fill={themeConfig.brandColors.offWhite}
                  stroke={color}
                  strokeWidth={3}
                />
              )
            })}
          </Box>
        </Box>

        <Box sx={{ mt: 1.25, textAlign: "center" }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 0.25 }}>
            {totalLabel}
          </Typography>
          <Typography
            component="div"
            sx={{
              fontWeight: 900,
              color,
              fontSize: "clamp(2.1rem, 4.6vw, 3.25rem)",
              lineHeight: 1,
            }}
          >
            {totalValue.toLocaleString("en-GB")}
          </Typography>
        </Box>
      </CardContent>
    </Card>
  )
}

export default CompletionsGraphCard

