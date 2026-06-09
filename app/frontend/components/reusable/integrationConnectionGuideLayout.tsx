"use client"

import React, { useState } from "react"
import {
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import { Check as CheckIcon, ContentCopy as CopyIcon, OpenInNew as OpenInNewIcon } from "@mui/icons-material"
import { themeConfig } from "../../../theme/AppTheme"

export type IntegrationGuideStep = {
  icon: React.ReactNode
  title: string
  body: React.ReactNode
  action?: { label: string; href: string }
}

export const integrationTabsSx = {
  borderBottom: 1,
  borderColor: "divider",
  mb: 2,
  "& .MuiTab-root": { textTransform: "none", minHeight: 40 },
} as const

export const integrationSectionPaperSx = {
  p: 2,
  borderRadius: 2,
  border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.12)}`,
  bgcolor: themeConfig.brandColors.offWhite,
} as const

export const integrationFieldLabelSx = {
  display: "block",
  fontSize: "0.65rem",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  color: "text.secondary",
  mb: 0.5,
} as const

export const GuideStepCard: React.FC<{
  index: number
  step: IntegrationGuideStep
  isLast?: boolean
}> = ({ index, step, isLast }) => (
  <Box sx={{ display: "flex", gap: 2, pb: isLast ? 0 : 2.5 }}>
    <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0 }}>
      <Box
        sx={{
          width: 36,
          height: 36,
          borderRadius: "50%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          bgcolor: themeConfig.brandColors.navy,
          color: themeConfig.brandColors.offWhite,
          fontWeight: 800,
          fontSize: "0.875rem",
        }}
      >
        {index}
      </Box>
      {!isLast ? (
        <Box
          sx={{
            width: 2,
            flex: 1,
            minHeight: 24,
            mt: 1,
            bgcolor: alpha(themeConfig.brandColors.navy, 0.15),
            borderRadius: 1,
          }}
        />
      ) : null}
    </Box>

    <Paper elevation={0} sx={{ flex: 1, p: 2, ...integrationSectionPaperSx }}>
      <Stack direction="row" spacing={1.25} alignItems="flex-start" sx={{ mb: 1 }}>
        <Box sx={{ color: themeConfig.brandColors.navy, display: "flex", mt: 0.15, "& .MuiSvgIcon-root": { fontSize: 22 } }}>
          {step.icon}
        </Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, color: themeConfig.brandColors.navy }}>
          {step.title}
        </Typography>
      </Stack>
      <Box sx={{ color: "text.secondary", "& strong": { color: "text.primary", fontWeight: 600 } }}>{step.body}</Box>
      {step.action ? (
        <Button
          variant="outlined"
          size="small"
          startIcon={<OpenInNewIcon />}
          href={step.action.href}
          target="_blank"
          rel="noreferrer"
          sx={{
            mt: 1.5,
            borderColor: alpha(themeConfig.brandColors.navy, 0.35),
            color: themeConfig.brandColors.navy,
            "&:hover": { borderColor: themeConfig.brandColors.navy, bgcolor: alpha(themeConfig.brandColors.navy, 0.06) },
          }}
        >
          {step.action.label}
        </Button>
      ) : null}
    </Paper>
  </Box>
)

export const GuideHero: React.FC<{
  icon: React.ReactNode
  title: string
  description: React.ReactNode
  chips?: string[]
}> = ({ icon, title, description, chips }) => (
  <Paper
    elevation={0}
    sx={{
      p: 2.5,
      borderRadius: 2,
      background: `linear-gradient(135deg, ${themeConfig.brandColors.navy} 0%, ${themeConfig.brandColors.lightBlue} 100%)`,
      color: themeConfig.brandColors.offWhite,
    }}
  >
    <Stack direction="row" spacing={1.5} alignItems="flex-start">
      <Box sx={{ "& .MuiSvgIcon-root": { fontSize: 28, opacity: 0.95 }, mt: 0.25 }}>{icon}</Box>
      <Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 800, mb: 0.5 }}>
          {title}
        </Typography>
        <Typography variant="body2" sx={{ opacity: 0.92, lineHeight: 1.55 }}>
          {description}
        </Typography>
      </Box>
    </Stack>
    {chips?.length ? (
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 2 }}>
        {chips.map((label) => (
          <Chip
            key={label}
            size="small"
            label={label}
            sx={{ bgcolor: alpha("#fff", 0.14), color: "inherit", fontWeight: 600 }}
          />
        ))}
      </Stack>
    ) : null}
  </Paper>
)

export const GuideCopyField: React.FC<{
  label: string
  value: string
  caption?: string
  monospace?: boolean
}> = ({ label, value, caption, monospace = true }) => {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    void navigator.clipboard.writeText(value)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 2,
        borderRadius: 2,
        borderColor: alpha(themeConfig.brandColors.navy, 0.12),
        bgcolor: alpha(themeConfig.brandColors.navy, 0.03),
      }}
    >
      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1, color: themeConfig.brandColors.navy }}>
        {label}
      </Typography>
      <Box
        sx={{
          display: "flex",
          gap: 1,
          alignItems: "center",
          p: 1.25,
          borderRadius: 1,
          bgcolor: themeConfig.brandColors.offWhite,
          border: `1px dashed ${alpha(themeConfig.brandColors.navy, 0.25)}`,
        }}
      >
        <Typography
          variant="body2"
          component={monospace ? "code" : "span"}
          sx={{ flex: 1, wordBreak: "break-all", fontFamily: monospace ? "monospace" : undefined, fontSize: "0.85rem" }}
        >
          {value || "—"}
        </Typography>
        <Tooltip title={copied ? "Copied" : "Copy"}>
          <IconButton size="small" onClick={copy} disabled={!value} aria-label={`Copy ${label}`}>
            {copied ? <CheckIcon color="success" fontSize="small" /> : <CopyIcon fontSize="small" />}
          </IconButton>
        </Tooltip>
      </Box>
      {caption ? (
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
          {caption}
        </Typography>
      ) : null}
    </Paper>
  )
}

export const IntegrationConnectionGuideLayout: React.FC<{
  hero: React.ReactNode
  steps: IntegrationGuideStep[]
  footer?: React.ReactNode
  children?: React.ReactNode
}> = ({ hero, steps, footer, children }) => (
  <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
    {hero}
    <Box>
      <Typography
        variant="overline"
        sx={{ fontWeight: 700, letterSpacing: 0.8, color: themeConfig.brandColors.navy, display: "block", mb: 2 }}
      >
        Setup steps
      </Typography>
      {steps.map((step, i) => (
        <GuideStepCard key={step.title} index={i + 1} step={step} isLast={i === steps.length - 1} />
      ))}
    </Box>
    {children}
    {footer ? (
      <>
        <Divider />
        {footer}
      </>
    ) : null}
  </Box>
)
