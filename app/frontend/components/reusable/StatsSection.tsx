"use client"

import { themeConfig } from "../../../theme/AppTheme";
import React from "react"
import { Box, Grid, Card, CardContent } from "@mui/material"
import AutoFitText from "./AutoFitText"

export interface StatItem {
  value: string | number
  label: string
  color?: 'primary' | 'secondary' | 'success' | 'error' | 'warning' | 'info'
  prefix?: string
  suffix?: string
}

interface StatsSectionProps {
  stats: StatItem[]
  columns?: 2 | 3 | 4 | 6
  spacing?: number
  sx?: any
}

const StatsSection: React.FC<StatsSectionProps> = ({ 
  stats, 
  columns = 4, 
  spacing = 3, 
  sx = {} 
}) => {
  const getGridSize = () => {
    switch (columns) {
      case 2: return 6
      case 3: return 4
      case 4: return 3
      case 6: return 2
      default: return 3
    }
  }

  const getColorValue = (color?: string) => {
    switch (color) {
      case 'primary': return themeConfig.brandColors.navy
      case 'secondary': return themeConfig.brandColors.offWhite
      case 'success': return 'success.main'
      case 'error': return 'error.main'
      case 'warning': return 'warning.main'
      case 'info': return 'info.main'
      default: return 'text.primary'
    }
  }

  return (
    <Box sx={{ mb: 3, ...sx }}>
      <Grid container spacing={spacing}>
        {stats.map((stat, index) => (
          <Grid item xs={12} sm={6} md={getGridSize()} key={index}>
            <Card
              sx={{
                minHeight: 120,
                height: "100%",
              }}
            >
              <CardContent 
                sx={{ 
                  py: 2,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  textAlign: "center",
                  "&:last-child": { pb: 2 },
                }}
              >
                <Box
                  sx={{
                    width: "100%",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 0.75,
                    px: 1,
                    minWidth: 0,
                    minHeight: 80,
                  }}
                >
                  <Box
                    sx={{
                      width: "100%",
                      minWidth: 0,
                      minHeight: 40,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <AutoFitText
                      measureText={`${stat.prefix || ""}${stat.value}${stat.suffix || ""}`}
                      minFontSize={18}
                      maxFontSize={40}
                      lineHeight={1.05}
                      fontWeight={800}
                      textAlign="center"
                      sx={{
                        color: getColorValue(stat.color),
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
                      minHeight: 36,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <AutoFitText
                      measureText={stat.label}
                      minFontSize={12}
                      maxFontSize={20}
                      lineHeight={1.15}
                      whiteSpace="normal"
                      textAlign="center"
                      sx={{
                        color: "text.secondary",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {stat.label}
                    </AutoFitText>
                  </Box>
                </Box>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
    </Box>
  )
}

export default StatsSection
