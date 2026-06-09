"use client"

import React, { useState } from "react"
import {
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  Link,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import {
  Check as CheckIcon,
  ContentCopy as CopyIcon,
  Email as EmailIcon,
  Key as KeyIcon,
  Lock as LockIcon,
  OpenInNew as OpenInNewIcon,
  Place as PlaceIcon,
  Security as SecurityIcon,
  Star as StarIcon,
} from "@mui/icons-material"
import { themeConfig } from "../../../theme/AppTheme"
import type { MailboxConfigType } from "./GmailMailboxIntegrationSettings"

const MODULE_LABELS: Record<MailboxConfigType, string> = {
  bookings: "Bookings",
  hr: "HR",
  stock: "Stock",
  admin: "Admin",
}

const GOOGLE_2FA_URL = "https://myaccount.google.com/signinoptions/two-step-verification"
const GOOGLE_APP_PASSWORDS_URL = "https://myaccount.google.com/apppasswords"
const GOOGLE_HELP_URL = "https://support.google.com/accounts/answer/185833"

export interface GmailConnectionGuideProps {
  configType: MailboxConfigType
}

type GuideStep = {
  icon: React.ReactNode
  title: string
  body: React.ReactNode
  action?: { label: string; href: string }
}

const GuideStepCard: React.FC<{
  index: number
  step: GuideStep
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

    <Paper
      elevation={0}
      sx={{
        flex: 1,
        p: 2,
        borderRadius: 2,
        border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.12)}`,
        bgcolor: themeConfig.brandColors.offWhite,
      }}
    >
      <Stack direction="row" spacing={1.25} alignItems="flex-start" sx={{ mb: 1 }}>
        <Box
          sx={{
            color: themeConfig.brandColors.navy,
            display: "flex",
            mt: 0.15,
            "& .MuiSvgIcon-root": { fontSize: 22 },
          }}
        >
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
            "&:hover": {
              borderColor: themeConfig.brandColors.navy,
              bgcolor: alpha(themeConfig.brandColors.navy, 0.06),
            },
          }}
        >
          {step.action.label}
        </Button>
      ) : null}
    </Paper>
  </Box>
)

const GmailConnectionGuide: React.FC<GmailConnectionGuideProps> = ({ configType }) => {
  const [copied, setCopied] = useState(false)
  const moduleLabel = MODULE_LABELS[configType]

  const copy = (text: string) => {
    void navigator.clipboard.writeText(text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  const steps: GuideStep[] = [
    {
      icon: <SecurityIcon />,
      title: "Turn on 2-Step Verification",
      body: (
        <Typography variant="body2" component="div">
          Google only issues app passwords when <strong>2-Step Verification</strong> is enabled on the Gmail account you
          want to connect.
        </Typography>
      ),
      action: { label: "Open 2-Step Verification", href: GOOGLE_2FA_URL },
    },
    {
      icon: <KeyIcon />,
      title: "Create an app password",
      body: (
        <Typography variant="body2">
          In Google Account → <strong>Security</strong> → <strong>App passwords</strong>, create a new password (name it
          e.g. <strong>1Stop {moduleLabel}</strong>). Copy the <strong>16-character</strong> code — you paste it once in
          1Stop.
        </Typography>
      ),
      action: { label: "Create app password", href: GOOGLE_APP_PASSWORDS_URL },
    },
    {
      icon: <EmailIcon />,
      title: "Add mailboxes in 1Stop",
      body: (
        <Box component="ul" sx={{ m: 0, pl: 2.25, "& li": { mb: 0.75, typography: "body2" } }}>
          <li>
            Open the <strong>Mailboxes</strong> tab and click <strong>Add new mailbox</strong> at the bottom (or{" "}
            <strong>Edit</strong> on an existing account).
          </li>
          <li>
            Enter <strong>Email</strong> and <strong>Name</strong> (shown to recipients).
          </li>
          <li>
            Paste the <strong>app password</strong> — spaces are fine; they are removed when saved.
          </li>
          <li>
            Turn on <strong>Send</strong> and/or <strong>Receive</strong> as needed.
          </li>
          <li>
            Click <strong>Add</strong> or <strong>Save</strong>. Add more rows for extra inboxes (e.g. orders@ and
            noreply@).
          </li>
        </Box>
      ),
    },
    {
      icon: <StarIcon />,
      title: "Set the default mailbox",
      body: (
        <Typography variant="body2">
          Toggle <strong>Default</strong> on the account that should send {moduleLabel.toLowerCase()} emails
          automatically. Only one default per company / site / subsite. Other accounts stay available where the app
          lets you pick a sender.
        </Typography>
      ),
    },
    {
      icon: <PlaceIcon />,
      title: "Company, site & subsite",
      body: (
        <Typography variant="body2">
          Mailboxes are stored for your current <strong>company</strong>, <strong>site</strong>, and{" "}
          <strong>subsite</strong> in the header. Switch site or subsite before adding accounts if each venue needs its
          own inbox.
        </Typography>
      ),
    },
  ]

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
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
          <LockIcon sx={{ fontSize: 28, opacity: 0.95, mt: 0.25 }} />
          <Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 800, mb: 0.5 }}>
              Connect Gmail with an app password
            </Typography>
            <Typography variant="body2" sx={{ opacity: 0.92, lineHeight: 1.55 }}>
              Use a <strong>Google app password</strong>, not your normal Gmail password. App passwords are required for
              sending mail from 1Stop {moduleLabel}. Receive is saved for when inbound sync is enabled.
            </Typography>
          </Box>
        </Stack>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 2 }}>
          <Chip
            size="small"
            label="Do not use your login password"
            sx={{ bgcolor: alpha("#fff", 0.14), color: "inherit", fontWeight: 600 }}
          />
          <Chip
            size="small"
            label="16-character app password"
            sx={{ bgcolor: alpha("#fff", 0.14), color: "inherit", fontWeight: 600 }}
          />
          <Chip
            size="small"
            label={`${moduleLabel} module`}
            sx={{ bgcolor: alpha("#fff", 0.14), color: "inherit", fontWeight: 600 }}
          />
        </Stack>
      </Paper>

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
          App password format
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
            component="code"
            sx={{ flex: 1, fontFamily: "monospace", letterSpacing: "0.12em", fontSize: "0.9rem" }}
          >
            xxxx xxxx xxxx xxxx
          </Typography>
          <Tooltip title={copied ? "Copied" : "Copy example"}>
            <IconButton size="small" onClick={() => copy("xxxx xxxx xxxx xxxx")} aria-label="Copy example format">
              {copied ? <CheckIcon color="success" fontSize="small" /> : <CopyIcon fontSize="small" />}
            </IconButton>
          </Tooltip>
        </Box>
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1 }}>
          Google displays the password in four groups. Paste it exactly as shown in the App password field.
        </Typography>
      </Paper>

      <Divider />

      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={1}
        alignItems={{ xs: "flex-start", sm: "center" }}
        justifyContent="space-between"
      >
        <Typography variant="body2" color="text.secondary">
          Official Google help
        </Typography>
        <Button
          size="small"
          endIcon={<OpenInNewIcon />}
          href={GOOGLE_HELP_URL}
          target="_blank"
          rel="noreferrer"
          sx={{ color: themeConfig.brandColors.navy, textTransform: "none", fontWeight: 600 }}
        >
          Sign in with app passwords
        </Button>
      </Stack>
    </Box>
  )
}

export default GmailConnectionGuide
