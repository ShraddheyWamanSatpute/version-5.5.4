"use client"

import type React from "react"
import { useState } from "react"
import { Box, IconButton, ToggleButton, ToggleButtonGroup, useTheme } from "@mui/material"
import { Add, Remove } from "@mui/icons-material"

interface StepAdjusterProps {
  value: number
  onChange: (newValue: number) => void
}

const StepAdjuster: React.FC<StepAdjusterProps> = ({ value, onChange }) => {
  const theme = useTheme()
  // Stock count uses this as a "nudge" control (delta), so + / - should emit +/- step.
  const [step, setStep] = useState<number>(0.5)
  const steps = [0.1, 0.5, 1] as const

  const emitDelta = (delta: number) => {
    // Preserve the existing signature (newValue: number). If callers pass `value=0`,
    // they receive a delta. If they pass an actual value, it still behaves sensibly.
    const next = Number.parseFloat((value + delta).toFixed(2))
    onChange(next)
  }

  return (
    <Box
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.75,
        px: 0.5,
        py: 0.25,
        borderRadius: 999,
        border: `1px solid ${theme.palette.divider}`,
        backgroundColor: theme.palette.background.paper,
        boxShadow: theme.shadows[1],
      }}
    >
      <IconButton
        size="small"
        onClick={() => emitDelta(-step)}
        sx={{
          borderRadius: 999,
          border: `1px solid ${theme.palette.divider}`,
          width: 28,
          height: 28,
        }}
      >
        <Remove fontSize="small" />
      </IconButton>

      <ToggleButtonGroup
        size="small"
        exclusive
        value={step}
        onChange={(_, next) => {
          if (next == null) return
          setStep(next)
        }}
        sx={{
          "& .MuiToggleButton-root": {
            px: 1,
            py: 0.25,
            borderRadius: 999,
            fontSize: 12,
            lineHeight: 1.2,
            textTransform: "none",
          },
        }}
      >
        {steps.map((s) => (
          <ToggleButton key={s} value={s} aria-label={`step ${s}`}>
            {s}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>

      <IconButton
        size="small"
        onClick={() => emitDelta(step)}
        sx={{
          borderRadius: 999,
          border: `1px solid ${theme.palette.divider}`,
          width: 28,
          height: 28,
        }}
      >
        <Add fontSize="small" />
      </IconButton>
    </Box>
  )
}

export default StepAdjuster
