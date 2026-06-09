"use client"

import React from "react"
import { Box, Grid, Card, CardContent } from "@mui/material"
import { alpha } from "@mui/material/styles"
import AutoFitText from "./AutoFitText"

/**
 * "Alt" stat cards — an alternate visual style to the reusable `StatsSection`
 * / `StatCard`. Mirrors the HR Time Off summary cards: a softly tinted,
 * rounded card with an optional icon on top, a large bold number, and a
 * caption label beneath — all centered.
 *
 * The public API matches `StatsSection` (an array of `AltStatItem`) so it can
 * be dropped in wherever `StatsSection` is used, with the addition of an
 * optional per-stat `icon`.
 */
export interface AltStatItem {
  value: string | number
  label: string
  /**
   * Palette key used for the card tint, border, icon and number color.
   * Mirrors the colors supported by `StatsSection`.
   */
  color?: "primary" | "secondary" | "success" | "error" | "warning" | "info"
  prefix?: string
  suffix?: string
  /** Optional icon rendered above the value (e.g. `<PendingIcon />`). */
  icon?: React.ReactNode
}

interface AltStatsSectionProps {
  stats: AltStatItem[]
  columns?: 2 | 3 | 4 | 5 | 6
  spacing?: number
  sx?: any
}

type PaletteKey = "primary" | "secondary" | "success" | "error" | "warning" | "info"

const resolvePaletteKey = (color?: string): PaletteKey => {
  switch (color) {
    case "primary":
    case "secondary":
    case "success":
    case "error":
    case "warning":
    case "info":
      return color
    default:
      return "primary"
  }
}

const AltStatsSection: React.FC<AltStatsSectionProps> = ({ stats, columns = 4, spacing = 2.5, sx = {} }) => {
  const getGridSize = (): number => {
    switch (columns) {
      case 2:
        return 6
      case 3:
        return 4
      case 4:
        return 3
      case 5:
        return 2.4
      case 6:
        return 2
      default:
        return 3
    }
  }

  return (
    <Box sx={{ mb: { xs: 2, sm: 3 }, ...sx }}>
      <Grid container spacing={{ xs: 1.5, sm: 2, md: spacing }}>
        {stats.map((stat, index) => {
          const paletteKey = resolvePaletteKey(stat.color)
          return (
            <Grid item xs={12} sm={6} md={getGridSize()} key={index}>
              <Card
                sx={{
                  height: "100%",
                  borderRadius: { xs: 2, sm: 2.5 },
                  bgcolor: (theme) => alpha(theme.palette[paletteKey].main, 0.1),
                  border: 1,
                  borderColor: (theme) => alpha(theme.palette[paletteKey].main, 0.28),
                }}
              >
                <CardContent
                  sx={{
                    textAlign: "center",
                    py: { xs: 1.25, sm: 1.5 },
                    px: { xs: 1.25, sm: 2 },
                    "&:last-child": { pb: { xs: 1.25, sm: 1.5 } },
                  }}
                >
                  {stat.icon ? (
                    <Box
                      sx={{
                        color: `${paletteKey}.main`,
                        mb: 0.5,
                        display: "flex",
                        justifyContent: "center",
                        "& svg": { fontSize: { xs: 32, sm: 38, md: 42 } },
                      }}
                    >
                      {stat.icon}
                    </Box>
                  ) : null}

                  <Box
                    sx={{
                      width: "100%",
                      minWidth: 0,
                      minHeight: { xs: 36, sm: 42 },
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      mb: 0.5,
                    }}
                  >
                    <AutoFitText
                      measureText={`${stat.prefix || ""}${stat.value}${stat.suffix || ""}`}
                      minFontSize={18}
                      maxFontSize={42}
                      lineHeight={1.05}
                      fontWeight={800}
                      textAlign="center"
                      sx={{
                        color: `${paletteKey}.dark`,
                        letterSpacing: "-0.02em",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {stat.prefix}
                      {stat.value}
                      {stat.suffix}
                    </AutoFitText>
                  </Box>

                  <Box
                    sx={{
                      width: "100%",
                      minWidth: 0,
                      minHeight: { xs: 28, sm: 32 },
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <AutoFitText
                      measureText={stat.label}
                      minFontSize={12}
                      maxFontSize={16}
                      lineHeight={1.25}
                      whiteSpace="normal"
                      textAlign="center"
                      sx={{
                        color: "text.secondary",
                        fontWeight: 600,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {stat.label}
                    </AutoFitText>
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          )
        })}
      </Grid>
    </Box>
  )
}

export default AltStatsSection
