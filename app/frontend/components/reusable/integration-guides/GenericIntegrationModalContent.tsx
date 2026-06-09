"use client";

import React, { useMemo, useState } from "react";
import {
  Alert,
  Box,
  FormControlLabel,
  Grid,
  Link,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import {
  AppRegistration as AppRegistrationIcon,
  Business as BusinessIcon,
  Hub as HubIcon,
  Link as LinkIcon,
  Lock as LockIcon,
  Security as SecurityIcon,
  Sync as SyncIcon,
} from "@mui/icons-material";
import {
  GuideCopyField,
  GuideHero,
  IntegrationConnectionGuideLayout,
  integrationTabsSx,
  type IntegrationGuideStep,
} from "../integrationConnectionGuideLayout";
import type { Integration } from "../IntegrationManager";

type Props = {
  integration: Integration;
  config: Record<string, any>;
  onConfigChange: (
    updater: (prev: Record<string, any>) => Record<string, any>,
  ) => void;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
};

type GuideSpec = {
  title: string;
  description: React.ReactNode;
  chips: string[];
  docs?: { label: string; href: string };
  copyField?: { label: string; value: string; caption: string };
  configLabels: {
    clientId: string;
    clientSecret: string;
    endpoint: string;
    notes: string;
  };
  configHelp: string;
  dataNote: string;
  settingsNote: string;
  steps: IntegrationGuideStep[];
};

const getGuideSpec = (
  integration: Integration,
  config: Record<string, any>,
): GuideSpec => {
  const id = String(integration.id || "");

  switch (id) {
    case "google-calendar": {
      const callback =
        config.redirectUri || `${window.location.origin}/OAuth/Callback/Gmail`;
      return {
        title: "Connect Google Calendar",
        description: (
          <>
            OAuth connection for booking events, availability sync, and calendar
            mirroring with Google Calendar.
          </>
        ),
        chips: ["OAuth", "Calendar sync", "Bookings"],
        docs: {
          label: "Google Calendar API docs",
          href: "https://developers.google.com/calendar/api/guides/overview",
        },
        copyField: {
          label: "OAuth callback URL",
          value: callback,
          caption:
            "Register this exact redirect URI in your Google Cloud OAuth client before connecting.",
        },
        configLabels: {
          clientId: "Google Client ID",
          clientSecret: "Google Client Secret",
          endpoint: "Redirect URL / calendar endpoint",
          notes: "Google Calendar notes",
        },
        configHelp:
          "Use a Google Cloud OAuth app with Calendar scopes appropriate for booking event sync.",
        dataNote:
          "After connecting, test one booking create or update flow into the target calendar.",
        settingsNote:
          "Keep write-back limited to the booking calendar until attendee or multi-calendar behavior is confirmed.",
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Create a Google Cloud app",
            body: (
              <Typography variant="body2">
                Enable the Google Calendar API and configure an OAuth consent
                screen for the deployment environment you are using.
              </Typography>
            ),
            action: {
              label: "Google Cloud Console",
              href: "https://console.cloud.google.com/",
            },
          },
          {
            icon: <AppRegistrationIcon />,
            title: "Create OAuth credentials",
            body: (
              <Box
                component="ol"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>Create an OAuth client.</li>
                <li>Add the callback URL below.</li>
                <li>Copy the client ID and secret into Config.</li>
              </Box>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Connect and validate one calendar",
            body: (
              <Typography variant="body2">
                Connect the target Google account or shared calendar and confirm
                one booking syncs correctly before expanding the setup.
              </Typography>
            ),
          },
        ],
      };
    }
    case "outlook-calendar": {
      const callback =
        config.redirectUri ||
        `${window.location.origin}/OAuth/Callback/Outlook`;
      return {
        title: "Connect Outlook Calendar",
        description: (
          <>
            OAuth connection for booking events and calendar mirroring using
            Microsoft 365 / Outlook calendars.
          </>
        ),
        chips: ["OAuth", "Calendar sync", "Microsoft 365"],
        docs: {
          label: "Microsoft Graph calendar docs",
          href: "https://learn.microsoft.com/graph/api/resources/calendar?view=graph-rest-1.0",
        },
        copyField: {
          label: "OAuth callback URL",
          value: callback,
          caption:
            "Register this exact redirect URI in your Microsoft Entra app registration.",
        },
        configLabels: {
          clientId: "Application (client) ID",
          clientSecret: "Client secret",
          endpoint: "Redirect URL / Graph endpoint",
          notes: "Outlook Calendar notes",
        },
        configHelp:
          "Use a Microsoft Entra app registration with Microsoft Graph calendar permissions for the required mailbox or shared calendar.",
        dataNote:
          "After connecting, test one booking create or update flow into the target Outlook calendar.",
        settingsNote:
          "Confirm whether the sync should target a personal mailbox, shared mailbox, or team calendar before broad rollout.",
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Create a Microsoft Entra app",
            body: (
              <Typography variant="body2">
                Register an application in Microsoft Entra and enable the
                Microsoft Graph calendar permissions you need.
              </Typography>
            ),
            action: {
              label: "Microsoft Entra",
              href: "https://entra.microsoft.com/",
            },
          },
          {
            icon: <LinkIcon />,
            title: "Add the redirect URI",
            body: (
              <Typography variant="body2">
                Use the callback URL below exactly in the app registration for
                this deployment.
              </Typography>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Connect and validate",
            body: (
              <Typography variant="body2">
                Connect the target mailbox and verify one booking syncs
                successfully before enabling regular use.
              </Typography>
            ),
          },
        ],
      };
    }
    case "opentable":
      return {
        title: "Connect OpenTable",
        description: (
          <>
            Partner-led setup for reservation sync and operational coordination
            with OpenTable.
          </>
        ),
        chips: ["Reservations", "Partner access", "Bookings"],
        docs: {
          label: "OpenTable for restaurants",
          href: "https://www.opentable.com/restaurant-solutions",
        },
        configLabels: {
          clientId: "OpenTable partner ID / client ID",
          clientSecret: "OpenTable secret / API key",
          endpoint: "Webhook / endpoint URL",
          notes: "OpenTable notes",
        },
        configHelp:
          "OpenTable integrations are typically partner- or implementation-led rather than self-serve public API setups.",
        dataNote:
          "Validate one reservation flow or availability update path first before enabling regular synchronization.",
        settingsNote:
          "Keep the integration scoped to read-only or the specific write actions approved for the venue.",
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Confirm OpenTable access path",
            body: (
              <Typography variant="body2">
                Check whether the venue has direct OpenTable integration support
                or needs setup through an implementation or partner contact.
              </Typography>
            ),
            action: {
              label: "OpenTable restaurant solutions",
              href: "https://www.opentable.com/restaurant-solutions",
            },
          },
          {
            icon: <BusinessIcon />,
            title: "Capture venue and account mapping",
            body: (
              <Typography variant="body2">
                Store the venue, restaurant, or account identifiers required to
                map OpenTable reservation data to the correct site.
              </Typography>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Test one reservation flow",
            body: (
              <Typography variant="body2">
                Use one confirmed reservation or availability workflow first
                before enabling broader synchronization.
              </Typography>
            ),
          },
        ],
      };
    case "resy":
      return {
        title: "Connect Resy",
        description: (
          <>
            Partner-led setup for reservation sync and booking coordination with
            Resy.
          </>
        ),
        chips: ["Reservations", "Partner access", "Bookings"],
        docs: {
          label: "Resy for restaurants",
          href: "https://resy.com/platform",
        },
        configLabels: {
          clientId: "Resy partner ID / client ID",
          clientSecret: "Resy secret / API key",
          endpoint: "Webhook / endpoint URL",
          notes: "Resy notes",
        },
        configHelp:
          "Resy integrations are usually arranged through partner or implementation channels rather than broad public self-serve API onboarding.",
        dataNote:
          "Validate one reservation or table availability workflow first before enabling regular sync.",
        settingsNote:
          "Confirm whether the venue expects read-only import, availability updates, or a fuller reservation sync before rollout.",
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Confirm Resy integration access",
            body: (
              <Typography variant="body2">
                Check whether the venue’s Resy account and implementation path
                support the required booking sync workflow.
              </Typography>
            ),
            action: {
              label: "Resy platform",
              href: "https://resy.com/platform",
            },
          },
          {
            icon: <BusinessIcon />,
            title: "Store venue identifiers",
            body: (
              <Typography variant="body2">
                Capture the restaurant, venue, or account identifiers needed to
                match Resy data to the correct site in 1Stop.
              </Typography>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Run one controlled test",
            body: (
              <Typography variant="body2">
                Start with one confirmed reservation or availability workflow
                before enabling broader automation.
              </Typography>
            ),
          },
        ],
      };
    case "stripe-terminal":
      return {
        title: "Connect Stripe Terminal",
        description: (
          <>
            Connect Stripe Terminal for in-person payments, reader provisioning,
            and payment collection workflows.
          </>
        ),
        chips: ["Payments", "Terminal", "In-person"],
        docs: {
          label: "Stripe Terminal docs",
          href: "https://docs.stripe.com/terminal",
        },
        configLabels: {
          clientId: "Publishable key / Terminal app ID",
          clientSecret: "Secret key / Terminal secret",
          endpoint: "Connection token / endpoint URL",
          notes: "Stripe Terminal notes",
        },
        configHelp:
          "Use Stripe Terminal credentials and reader setup appropriate for the account, region, and reader fleet in use.",
        dataNote:
          "Test one reader connection and one real or test payment collection flow before rollout.",
        settingsNote:
          "Confirm whether this environment is test or live, and keep reader assignment controlled per site.",
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Enable Stripe Terminal",
            body: (
              <Typography variant="body2">
                Confirm the Stripe account has Terminal enabled and that the
                target readers and locations are provisioned correctly.
              </Typography>
            ),
            action: {
              label: "Stripe Terminal docs",
              href: "https://docs.stripe.com/terminal",
            },
          },
          {
            icon: <BusinessIcon />,
            title: "Store account and location mapping",
            body: (
              <Typography variant="body2">
                Save the relevant Stripe account, location, or reader
                identifiers needed for the site.
              </Typography>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Validate one reader flow",
            body: (
              <Typography variant="body2">
                Test a single reader connection and payment flow before enabling
                the integration for wider use.
              </Typography>
            ),
          },
        ],
      };
    case "xero": {
      const callback =
        config.redirectUri || `${window.location.origin}/oauth/callback/xero`;
      return {
        title: "Connect Xero",
        description: (
          <>
            OAuth setup for accounting sync with Xero across invoices, contacts,
            accounts, and bookkeeping workflows.
          </>
        ),
        chips: ["OAuth", "Accounting", "Finance"],
        docs: {
          label: "Xero developer docs",
          href: "https://developer.xero.com/documentation/",
        },
        copyField: {
          label: "OAuth callback URL",
          value: callback,
          caption:
            "Register this redirect URI in your Xero app before connecting.",
        },
        configLabels: {
          clientId: "Xero Client ID",
          clientSecret: "Xero Client Secret",
          endpoint: "Redirect URL / tenant endpoint",
          notes: "Xero notes",
        },
        configHelp:
          "Use a Xero app with the correct scopes for the finance or supply sync you intend to run.",
        dataNote:
          "After connecting, validate one tenant, one contact, or one invoice sync first.",
        settingsNote:
          "Keep write-back limited to the approved document types and tenant until the finance workflow is confirmed.",
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Create a Xero app",
            body: (
              <Typography variant="body2">
                Create a Xero developer app and configure the accounting scopes
                needed for your workflow.
              </Typography>
            ),
            action: {
              label: "Xero developer docs",
              href: "https://developer.xero.com/documentation/",
            },
          },
          {
            icon: <LinkIcon />,
            title: "Register the callback URL",
            body: (
              <Typography variant="body2">
                Use the callback URL below exactly in your Xero app
                configuration.
              </Typography>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Connect and validate one tenant",
            body: (
              <Typography variant="body2">
                Connect the correct Xero tenant and test one finance sync path
                before enabling wider automation.
              </Typography>
            ),
          },
        ],
      };
    }
    case "quickbooks": {
      const callback =
        config.redirectUri ||
        `${window.location.origin}/oauth/callback/quickbooks`;
      return {
        title: "Connect QuickBooks",
        description: (
          <>
            OAuth setup for accounting sync with QuickBooks across company,
            invoice, and ledger workflows.
          </>
        ),
        chips: ["OAuth", "Accounting", "Finance"],
        docs: {
          label: "QuickBooks developer docs",
          href: "https://developer.intuit.com/app/developer/qbo/docs/get-started",
        },
        copyField: {
          label: "OAuth callback URL",
          value: callback,
          caption:
            "Register this redirect URI in your Intuit app before connecting.",
        },
        configLabels: {
          clientId: "QuickBooks Client ID",
          clientSecret: "QuickBooks Client Secret",
          endpoint: "Redirect URL / company endpoint",
          notes: "QuickBooks notes",
        },
        configHelp:
          "Use an Intuit app with the correct QuickBooks Online scopes for the finance workflow you need.",
        dataNote:
          "After connecting, validate one company and one invoice or contact sync first.",
        settingsNote:
          "Confirm which QuickBooks company is the source of truth before enabling broader write-back flows.",
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Create an Intuit app",
            body: (
              <Typography variant="body2">
                Create an app in the Intuit developer portal and enable the
                QuickBooks Online scopes you need.
              </Typography>
            ),
            action: {
              label: "QuickBooks developer docs",
              href: "https://developer.intuit.com/app/developer/qbo/docs/get-started",
            },
          },
          {
            icon: <LinkIcon />,
            title: "Register the callback URL",
            body: (
              <Typography variant="body2">
                Use the callback URL below exactly in your app configuration for
                the current deployment.
              </Typography>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Connect and validate one company",
            body: (
              <Typography variant="body2">
                Connect the correct QuickBooks company and test one approved
                accounting sync path first.
              </Typography>
            ),
          },
        ],
      };
    }
    case "bank-feeds":
      return {
        title: "Connect Bank Feeds",
        description: (
          <>
            Set up bank feeds or open banking imports for transaction
            synchronization and reconciliation workflows.
          </>
        ),
        chips: ["Banking", "Transactions", "Open banking"],
        docs: {
          label: "Open banking overview",
          href: "https://www.openbanking.org.uk/",
        },
        configLabels: {
          clientId: "Bank feed client ID / provider ID",
          clientSecret: "Bank feed secret / API key",
          endpoint: "Open banking redirect / endpoint URL",
          notes: "Bank feed notes",
        },
        configHelp:
          "Use the aggregator, bank feed, or open banking provider details appropriate for the institution and account coverage needed.",
        dataNote:
          "Validate one account connection and one transaction import window before enabling broader reconciliation workflows.",
        settingsNote:
          "Confirm whether this should be read-only transaction import or part of a wider reconciliation automation flow.",
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Choose the bank feed or open banking provider",
            body: (
              <Typography variant="body2">
                Confirm which provider, aggregator, or banking partner is
                responsible for the account connection used by this finance
                workflow.
              </Typography>
            ),
            action: {
              label: "Open banking overview",
              href: "https://www.openbanking.org.uk/",
            },
          },
          {
            icon: <HubIcon />,
            title: "Capture account and institution mapping",
            body: (
              <Typography variant="body2">
                Store the provider, institution, or account identifiers required
                to connect the correct accounts to the correct company workflow.
              </Typography>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Import a small transaction window first",
            body: (
              <Typography variant="body2">
                Validate a small transaction import and reconcile the data shape
                before enabling recurring bank feed sync.
              </Typography>
            ),
          },
        ],
      };
    case "slack":
      return {
        title: "Connect Slack",
        description: (
          <>
            Connect Slack for company notifications, workflow updates, and
            chat-based operational alerts.
          </>
        ),
        chips: ["Notifications", "Messaging", "Company"],
        docs: { label: "Slack API docs", href: "https://api.slack.com/" },
        configLabels: {
          clientId: "Slack app / client ID",
          clientSecret: "Slack bot token / secret",
          endpoint: "Webhook URL / endpoint",
          notes: "Slack notes",
        },
        configHelp:
          "Use a Slack app or incoming webhook that is scoped to the channels and notification flows you actually need.",
        dataNote:
          "Test one alert into the target Slack channel before enabling the integration for regular use.",
        settingsNote:
          "Keep notifications scoped to the correct workspace and channels to avoid noisy company-wide rollout.",
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Create or confirm a Slack app",
            body: (
              <Typography variant="body2">
                Use a Slack app or webhook with the channel permissions and
                scopes needed for the notifications you want to send.
              </Typography>
            ),
            action: { label: "Slack API docs", href: "https://api.slack.com/" },
          },
          {
            icon: <HubIcon />,
            title: "Store workspace and channel mapping",
            body: (
              <Typography variant="body2">
                Capture the Slack workspace, channel, or webhook details for the
                company or team receiving the notifications.
              </Typography>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Send one controlled test alert",
            body: (
              <Typography variant="body2">
                Test a single notification to verify formatting, delivery, and
                channel targeting before going wider.
              </Typography>
            ),
          },
        ],
      };
    case "microsoft-teams":
      return {
        title: "Connect Microsoft Teams",
        description: (
          <>
            Connect Microsoft Teams for company alerts, workflow updates, and
            shared operational notifications.
          </>
        ),
        chips: ["Notifications", "Teams", "Company"],
        docs: {
          label: "Microsoft Teams developer docs",
          href: "https://learn.microsoft.com/microsoftteams/platform/overview",
        },
        configLabels: {
          clientId: "Teams / Entra app ID",
          clientSecret: "Webhook secret / app secret",
          endpoint: "Webhook URL / Teams endpoint",
          notes: "Microsoft Teams notes",
        },
        configHelp:
          "Use a Teams webhook or app registration aligned with the team, channel, and alerting workflow you need.",
        dataNote:
          "Test one message into the target team or channel before enabling the integration widely.",
        settingsNote:
          "Confirm the right team and channel routing first to avoid over-broadcasting operational alerts.",
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Create or confirm the Teams integration path",
            body: (
              <Typography variant="body2">
                Use a Teams webhook, connector, or Entra-backed app flow
                appropriate for the alerting workflow you want to support.
              </Typography>
            ),
            action: {
              label: "Microsoft Teams developer docs",
              href: "https://learn.microsoft.com/microsoftteams/platform/overview",
            },
          },
          {
            icon: <BusinessIcon />,
            title: "Store team and channel mapping",
            body: (
              <Typography variant="body2">
                Capture the team, channel, or webhook identifiers needed to
                route notifications correctly.
              </Typography>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Validate one message flow",
            body: (
              <Typography variant="body2">
                Send one controlled test update and verify formatting,
                permissions, and channel delivery.
              </Typography>
            ),
          },
        ],
      };
    case "google-workspace":
      return {
        title: "Connect Google Workspace",
        description: (
          <>
            Connect Google Workspace for shared directories, calendars,
            contacts, and company productivity workflows.
          </>
        ),
        chips: ["Workspace", "OAuth", "Company"],
        docs: {
          label: "Google Workspace developer docs",
          href: "https://developers.google.com/workspace",
        },
        configLabels: {
          clientId: "Google Workspace Client ID",
          clientSecret: "Google Workspace Client Secret",
          endpoint: "Redirect URL / workspace endpoint",
          notes: "Google Workspace notes",
        },
        configHelp:
          "Use a Google Cloud / Workspace app with only the scopes required for the company data and collaboration workflow you are enabling.",
        dataNote:
          "After connecting, validate one target workspace flow such as directory access, calendar access, or contact sync.",
        settingsNote:
          "Confirm which Google Workspace data domains are in scope before enabling additional permissions.",
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Create a Google Workspace app",
            body: (
              <Typography variant="body2">
                Set up the Google Cloud / Workspace application and enable only
                the APIs and scopes needed for the workflow.
              </Typography>
            ),
            action: {
              label: "Google Workspace developer docs",
              href: "https://developers.google.com/workspace",
            },
          },
          {
            icon: <AppRegistrationIcon />,
            title: "Register the redirect URI and credentials",
            body: (
              <Typography variant="body2">
                Save the OAuth or service configuration details and capture the
                callback or endpoint URL in Config.
              </Typography>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Validate one workspace flow",
            body: (
              <Typography variant="body2">
                Test one confirmed company workflow first before enabling
                broader access to calendars, contacts, or shared directories.
              </Typography>
            ),
          },
        ],
      };
    default:
      return {
        title: `Connect ${integration.name}`,
        description: (
          <>
            Configure and validate this integration using the same guided setup
            pattern as other integrations.
          </>
        ),
        chips: ["Guide", "Config", "Settings"],
        configLabels: {
          clientId: "Client ID / API key",
          clientSecret: "Client secret / API secret",
          endpoint: "Redirect URL / endpoint",
          notes: "Notes",
        },
        configHelp:
          "Store the credentials, endpoint information, and any implementation notes required for this integration.",
        dataNote:
          "Run one controlled validation flow before enabling this integration broadly.",
        settingsNote:
          "Keep the integration scope narrow until the required workflow is confirmed.",
        steps: [
          {
            icon: <LockIcon />,
            title: "Configure the integration",
            body: (
              <Typography variant="body2">
                Save the credentials, endpoint details, and notes needed for the
                implementation.
              </Typography>
            ),
          },
        ],
      };
  }
};

const GenericIntegrationModalContent: React.FC<Props> = ({
  integration,
  config,
  onConfigChange,
  enabled,
  onEnabledChange,
}) => {
  const [tab, setTab] = useState<0 | 1 | 2 | 3>(0);
  const spec = useMemo(
    () => getGuideSpec(integration, config),
    [integration, config],
  );

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Tabs
        value={tab}
        onChange={(_, value) => setTab(value as 0 | 1 | 2 | 3)}
        aria-label={`${integration.name} integration tabs`}
        variant="scrollable"
        scrollButtons="auto"
        sx={integrationTabsSx}
      >
        <Tab label="Guide" />
        <Tab label="Config" />
        <Tab label="Data" />
        <Tab label="Settings" />
      </Tabs>

      {tab === 0 ? (
        <IntegrationConnectionGuideLayout
          hero={
            <GuideHero
              icon={<LockIcon />}
              title={spec.title}
              description={spec.description}
              chips={spec.chips}
            />
          }
          steps={spec.steps}
          footer={
            spec.docs ? (
              <Typography variant="body2" color="text.secondary">
                Help:{" "}
                <Link href={spec.docs.href} target="_blank" rel="noreferrer">
                  {spec.docs.label}
                </Link>
              </Typography>
            ) : undefined
          }
        >
          {spec.copyField ? (
            <GuideCopyField
              label={spec.copyField.label}
              value={spec.copyField.value}
              caption={spec.copyField.caption}
            />
          ) : null}
          <Alert severity="info" sx={{ borderRadius: 2 }}>
            <Typography variant="body2">{spec.configHelp}</Typography>
          </Alert>
        </IntegrationConnectionGuideLayout>
      ) : tab === 1 ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <Typography variant="body2" color="text.secondary">
            {integration.description}
          </Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label={spec.configLabels.clientId}
                value={config.clientId || config.apiKey || ""}
                onChange={(e) =>
                  onConfigChange((prev) => ({
                    ...prev,
                    clientId: e.target.value,
                    apiKey: e.target.value,
                  }))
                }
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                type="password"
                label={spec.configLabels.clientSecret}
                value={config.clientSecret || config.apiSecret || ""}
                onChange={(e) =>
                  onConfigChange((prev) => ({
                    ...prev,
                    clientSecret: e.target.value,
                    apiSecret: e.target.value,
                  }))
                }
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label={spec.configLabels.endpoint}
                value={config.redirectUri || config.endpointUrl || ""}
                onChange={(e) =>
                  onConfigChange((prev) => ({
                    ...prev,
                    redirectUri: e.target.value,
                    endpointUrl: e.target.value,
                  }))
                }
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label={spec.configLabels.notes}
                value={config.notes || ""}
                onChange={(e) =>
                  onConfigChange((prev) => ({ ...prev, notes: e.target.value }))
                }
              />
            </Grid>
          </Grid>
        </Box>
      ) : tab === 2 ? (
        <Alert severity="info" sx={{ borderRadius: 2 }}>
          <Typography variant="body2">{spec.dataNote}</Typography>
        </Alert>
      ) : (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <FormControlLabel
            control={
              <Switch
                checked={enabled}
                onChange={(e) => onEnabledChange(e.target.checked)}
              />
            }
            label="Enabled"
          />
          <Alert severity="info" sx={{ borderRadius: 2 }}>
            <Typography variant="body2">{spec.settingsNote}</Typography>
          </Alert>
        </Box>
      )}
    </Box>
  );
};

export default GenericIntegrationModalContent;
