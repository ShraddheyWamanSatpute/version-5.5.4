"use client"

import React from "react"
import { Box, Button, Link, Typography } from "@mui/material"
import {
  AppRegistration as AppRegistrationIcon,
  Link as LinkIcon,
  Lock as LockIcon,
  Place as PlaceIcon,
  Store as StoreIcon,
  Sync as SyncIcon,
} from "@mui/icons-material"
import {
  GuideCopyField,
  GuideHero,
  IntegrationConnectionGuideLayout,
  type IntegrationGuideStep,
} from "../reusable/integrationConnectionGuideLayout"

export interface SquareConnectionGuideProps {
  squareOAuthCallbackUrl: string
}

const SQUARE_DEV_URL = "https://developer.squareup.com/apps"

const SquareConnectionGuide: React.FC<SquareConnectionGuideProps> = ({ squareOAuthCallbackUrl }) => {
  const steps: IntegrationGuideStep[] = [
    {
      icon: <StoreIcon />,
      title: "Square Developer account",
      body: (
        <Typography variant="body2">
          Sign in to the Square Developer Dashboard and create an application for your business (Production or Sandbox).
        </Typography>
      ),
      action: { label: "Open Square Developer", href: SQUARE_DEV_URL },
    },
    {
      icon: <AppRegistrationIcon />,
      title: "Application ID & secret",
      body: (
        <Box component="ul" sx={{ m: 0, pl: 2.25, "& li": { mb: 0.75, typography: "body2" } }}>
          <li>Copy the <strong>Application ID</strong> and <strong>Application secret</strong> from your app credentials.</li>
          <li>Under OAuth, add the redirect URI shown below — it must match exactly.</li>
          <li>Enable the OAuth scopes your sync needs (catalog, inventory, orders, payments).</li>
        </Box>
      ),
    },
    {
      icon: <LinkIcon />,
      title: "Redirect URI",
      body: (
        <Typography variant="body2">
          Register this URL in Square → your application → <strong>OAuth</strong> → Redirect URL. Use the same value in
          every environment that connects to this 1Stop deployment.
        </Typography>
      ),
    },
    {
      icon: <PlaceIcon />,
      title: "Connect in 1Stop",
      body: (
        <Box component="ul" sx={{ m: 0, pl: 2.25, "& li": { mb: 0.75, typography: "body2" } }}>
          <li>
            Open the <strong>Config</strong> tab and paste Application ID and secret, then <strong>Connect to Square</strong>.
          </li>
          <li>
            <strong>Discover</strong> and <strong>Save</strong> your Square location.
          </li>
          <li>
            Choose sync options and run <strong>Sync now</strong>. Use the <strong>Settings</strong> tab for stock-level import
            toggles.
          </li>
        </Box>
      ),
    },
    {
      icon: <SyncIcon />,
      title: "After connecting",
      body: (
        <Typography variant="body2">
          Credentials and tokens are stored server-side. Disconnect removes OAuth access for this company / site /
          subsite.
        </Typography>
      ),
    },
  ]

  return (
    <IntegrationConnectionGuideLayout
      hero={
        <GuideHero
          icon={<LockIcon />}
          title="Connect Square with OAuth"
          description={
            <>
              Link Square to sync catalog, inventory, orders, and payments into 1Stop Stock. Use a Square{" "}
              <strong>application secret</strong> — never share it outside the Config tab.
            </>
          }
          chips={["OAuth application", "Per company / site", "Read-only sync"]}
        />
      }
      steps={steps}
      footer={
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
          <Typography variant="body2" color="text.secondary">
            Square documentation
          </Typography>
          <Button
            size="small"
            component={Link}
            href="https://developer.squareup.com/docs/oauth-api/overview"
            target="_blank"
            rel="noreferrer"
            sx={{ textTransform: "none", fontWeight: 600 }}
          >
            OAuth overview
          </Button>
        </Box>
      }
    >
      <GuideCopyField
        label="Redirect URI"
        value={squareOAuthCallbackUrl}
        caption={
          squareOAuthCallbackUrl
            ? "Paste into Square Developer → Application → OAuth → Redirect URL."
            : "Configure Supabase URL in app keys so the callback URL is generated."
        }
      />
    </IntegrationConnectionGuideLayout>
  )
}

export default SquareConnectionGuide
