"use client"

import React from "react"
import { Alert, Box, Link, Typography } from "@mui/material"
import {
  AppRegistration as AppRegistrationIcon,
  Key as KeyIcon,
  Link as LinkIcon,
  Lock as LockIcon,
  Restaurant as RestaurantIcon,
  Security as SecurityIcon,
  Sync as SyncIcon,
} from "@mui/icons-material"
import {
  GuideCopyField,
  GuideHero,
  IntegrationConnectionGuideLayout,
  type IntegrationGuideStep,
} from "../reusable/integrationConnectionGuideLayout"

export interface LightspeedKSeriesConnectionGuideProps {
  lightspeedOAuthCallbackUrl: string
}

const LS_DEV_URL = "https://developers.lightspeedhq.com"

const LightspeedKSeriesConnectionGuide: React.FC<LightspeedKSeriesConnectionGuideProps> = ({
  lightspeedOAuthCallbackUrl,
}) => {
  const steps: IntegrationGuideStep[] = [
    {
      icon: <SecurityIcon />,
      title: "Lightspeed Developer account",
      body: (
        <Typography variant="body2">
          Register at the Lightspeed Developer Portal (separate from your restaurant POS login). Verify your email
          before creating an application.
        </Typography>
      ),
      action: { label: "Developer portal", href: LS_DEV_URL },
    },
    {
      icon: <AppRegistrationIcon />,
      title: "Create an OAuth application",
      body: (
        <Box component="ol" sx={{ m: 0, pl: 2.25, "& li": { mb: 0.75, typography: "body2" } }}>
          <li>Applications → Create application for Lightspeed Restaurant (K-Series / LSK).</li>
          <li>Name it e.g. <strong>1Stop Integration</strong>.</li>
          <li>Open the app credentials page when done.</li>
        </Box>
      ),
    },
    {
      icon: <KeyIcon />,
      title: "Client ID & Client Secret",
      body: (
        <Box component="ul" sx={{ m: 0, pl: 2.25, "& li": { mb: 0.75, typography: "body2" } }}>
          <li>
            Copy <strong>Client ID</strong> and <strong>Client Secret</strong> into the Config tab in 1Stop.
          </li>
          <li>Secret is stored on our servers only — leave blank on later saves to keep the existing secret.</li>
          <li>
            Recommended scopes: <strong>items</strong>, <strong>orders-api</strong>, <strong>financial-api</strong>,{" "}
            <strong>offline_access</strong>.
          </li>
        </Box>
      ),
    },
    {
      icon: <LinkIcon />,
      title: "Redirect URI",
      body: (
        <Typography variant="body2">
          In Lightspeed app settings, add the redirect URI below as <strong>Callback URL</strong>. It must match this
          deployment exactly (you can register multiple URIs for dev and production on the same app).
        </Typography>
      ),
    },
    {
      icon: <RestaurantIcon />,
      title: "Connect in 1Stop",
      body: (
        <Box component="ul" sx={{ m: 0, pl: 2.25, "& li": { mb: 0.75, typography: "body2" } }}>
          <li>
            <strong>Config</strong> tab → paste credentials → <strong>Connect to Lightspeed</strong> → authorize in
            browser.
          </li>
          <li>Discover your business location, save sync options, run sync.</li>
          <li>
            <strong>Settings</strong> tab controls stock-level import and overwrite behaviour.
          </li>
        </Box>
      ),
    },
    {
      icon: <SyncIcon />,
      title: "Security note",
      body: (
        <Typography variant="body2">
          Access and refresh tokens stay server-side. Disable the integration to pause sync without disconnecting OAuth.
        </Typography>
      ),
    },
  ]

  return (
    <IntegrationConnectionGuideLayout
      hero={
        <GuideHero
          icon={<LockIcon />}
          title="Connect Lightspeed Restaurant (K-Series)"
          description={
            <>
              OAuth link for products, inventory, orders, and financial data. Create a Lightspeed Developer app and
              register the redirect URI before connecting.
            </>
          }
          chips={["LSK / K-Series", "OAuth", "Server-side tokens"]}
        />
      }
      steps={steps}
      footer={
        <Typography variant="body2" color="text.secondary">
          Help:{" "}
          <Link href="https://developers.lightspeedhq.com/restaurant/introduction/authorization/" target="_blank" rel="noreferrer">
            Lightspeed authorization docs
          </Link>
        </Typography>
      }
    >
      <GuideCopyField
        label="OAuth redirect URI"
        value={lightspeedOAuthCallbackUrl}
        caption="Register in Lightspeed Developer → your app → Redirect / Callback URL, then connect in Config."
      />
      <Alert severity="warning" sx={{ borderRadius: 2 }}>
        <Typography variant="body2">
          You cannot complete OAuth until this URL is saved in your Lightspeed application settings.
        </Typography>
      </Alert>
    </IntegrationConnectionGuideLayout>
  )
}

export default LightspeedKSeriesConnectionGuide
