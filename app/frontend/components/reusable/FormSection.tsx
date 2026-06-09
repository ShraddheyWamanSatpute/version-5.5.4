"use client"

import { themeConfig } from "../../../theme/AppTheme";
import { alpha } from "@mui/material/styles";
import React from 'react'
import {
  Box,
  Typography,
  Paper,
  Accordion,
  AccordionSummary,
  AccordionDetails,
} from '@mui/material'
import {
  ExpandMore as ExpandMoreIcon,
} from '@mui/icons-material'

interface FormSectionProps {
  title: string
  subtitle?: string
  children: React.ReactNode
  collapsible?: boolean
  defaultExpanded?: boolean
  icon?: React.ReactNode
  elevation?: number
  /** `plain` = no Paper/card shell (title + content only) */
  variant?: "default" | "plain"
  /** Optional element rendered right-anchored in the header row */
  headerAction?: React.ReactNode
}

const FormSection: React.FC<FormSectionProps> = ({
  title,
  subtitle,
  children,
  collapsible = false,
  defaultExpanded = true,
  icon,
  elevation = 0,
  variant = "default",
  headerAction,
}) => {
  const showHeader = Boolean(String(title || "").trim() || subtitle || icon)

  if (variant === "plain") {
    return (
      <Box sx={{ mb: 3 }}>
        {showHeader ? (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: subtitle ? 1 : 1.5 }}>
            {icon && (
              <Box sx={{ display: "flex", alignItems: "center", color: themeConfig.brandColors.navy }}>{icon}</Box>
            )}
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, fontSize: "1.05rem", lineHeight: 1.3 }}>
                {title}
              </Typography>
              {subtitle && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                  {subtitle}
                </Typography>
              )}
            </Box>
          </Box>
        ) : null}
        <Box>{children}</Box>
      </Box>
    )
  }

  if (collapsible) {
    return (
      <Paper elevation={elevation} sx={{ mb: 2, overflow: 'hidden' }}>
        <Accordion defaultExpanded={defaultExpanded} elevation={0}>
          <AccordionSummary
            expandIcon={<ExpandMoreIcon />}
            sx={{
              bgcolor: 'grey.50',
              borderBottom: 1,
              borderColor: 'divider',
              '&:hover': {
                bgcolor: alpha(themeConfig.brandColors.navy, 0.04),
              },
              ...(showHeader ? undefined : { display: "none" }),
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              {icon && (
                <Box sx={{ display: 'flex', alignItems: 'center', color: themeConfig.brandColors.navy }}>
                  {icon}
                </Box>
              )}
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 600, fontSize: '1rem' }}>
                  {title}
                </Typography>
                {subtitle && (
                  <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.875rem' }}>
                    {subtitle}
                  </Typography>
                )}
              </Box>
            </Box>
          </AccordionSummary>
          <AccordionDetails sx={{ p: showHeader ? 3 : 2 }}>
            {children}
          </AccordionDetails>
        </Accordion>
      </Paper>
    )
  }

  return (
    <Paper elevation={elevation} sx={{ mb: 2, overflow: 'hidden' }}>
      {showHeader ? (
        <Box sx={{ p: 2, bgcolor: 'grey.50', borderBottom: 1, borderColor: 'divider' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            {icon && (
              <Box sx={{ display: 'flex', alignItems: 'center', color: themeConfig.brandColors.navy }}>
                {icon}
              </Box>
            )}
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 600, fontSize: '1rem' }}>
                {title}
              </Typography>
              {subtitle && (
                <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.875rem' }}>
                  {subtitle}
                </Typography>
              )}
            </Box>
            {headerAction && (
              <Box sx={{ ml: 'auto', display: 'flex', alignItems: 'center' }}>
                {headerAction}
              </Box>
            )}
          </Box>
        </Box>
      ) : null}
      <Box sx={{ p: showHeader ? 3 : 0 }}>
        {children}
      </Box>
    </Paper>
  )
}

export default FormSection

