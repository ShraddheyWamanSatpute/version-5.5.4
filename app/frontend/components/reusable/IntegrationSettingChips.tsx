"use client"

import React from "react"
import { Chip, Stack } from "@mui/material"
import { alpha } from "@mui/material/styles"
import { themeConfig } from "../../../theme/AppTheme"

export type IntegrationSettingChipOption = {
  id: string
  label: string
  active: boolean
  onToggle: () => void
  /** Primary style when active (e.g. Enable). */
  primaryWhenActive?: boolean
}

type Props = {
  options: IntegrationSettingChipOption[]
  disabled?: boolean
}

const IntegrationSettingChips: React.FC<Props> = ({ options, disabled }) => {
  const toggleSx = {
    cursor: disabled ? "default" : "pointer",
    opacity: disabled ? 0.5 : 1,
    ...(!disabled ? { "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.06) } } : {}),
  }

  return (
    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ pt: 0.25 }}>
      {options.map((opt) => {
        const usePrimary = opt.primaryWhenActive !== false && opt.active
        return (
          <Chip
            key={opt.id}
            size="small"
            label={opt.label}
            color={usePrimary ? "primary" : "default"}
            variant={opt.active ? (usePrimary ? "filled" : "outlined") : "outlined"}
            clickable={!disabled}
            onClick={disabled ? undefined : opt.onToggle}
            sx={{
              ...toggleSx,
              ...(!opt.active && !usePrimary
                ? { opacity: 0.42, borderColor: alpha(themeConfig.brandColors.navy, 0.2) }
                : {}),
            }}
          />
        )
      })}
    </Stack>
  )
}

export default IntegrationSettingChips
