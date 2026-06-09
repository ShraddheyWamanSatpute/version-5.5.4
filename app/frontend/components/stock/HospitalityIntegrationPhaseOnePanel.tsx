"use client";

import React, { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  FormControl,
  FormControlLabel,
  Grid,
  InputLabel,
  Link,
  MenuItem,
  Select,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material";
import {
  GuideCopyField,
  GuideHero,
  IntegrationConnectionGuideLayout,
  type IntegrationGuideStep,
  integrationFieldLabelSx,
  integrationTabsSx,
} from "../reusable/integrationConnectionGuideLayout";
import IntegrationSettingChips from "../reusable/IntegrationSettingChips";
import {
  defaultHospitalityIntegrationConfig,
  getHospitalityIntegrationSpec,
  type HospitalityIntegrationId,
} from "./hospitalityIntegrations";
import {
  AppRegistration as AppRegistrationIcon,
  Business as BusinessIcon,
  Hub as HubIcon,
  Key as KeyIcon,
  Link as LinkIcon,
  Lock as LockIcon,
  Restaurant as RestaurantIcon,
  Security as SecurityIcon,
  ShoppingCart as ShoppingCartIcon,
  Sync as SyncIcon,
} from "@mui/icons-material";
import {
  deleteHospitalityCredentials,
  getHospitalityConnectorEdgeBaseUrl,
  getHospitalityCredentialStatus,
  runHospitalityConnectorPull,
  saveHospitalityCredentials,
  sendHospitalityConnectorTestMirror,
  type HospitalityCredentialStatus,
} from "./hospitalityConnectorClient";

type Draft = {
  id: string;
  enabled: boolean;
  connected?: boolean;
  config?: Record<string, unknown>;
};

type Props = {
  draft: Draft;
  companyId?: string;
  siteId?: string;
  subsiteId?: string;
  onChange: (draft: Draft) => void;
};

type HospitalityConfigView = Record<string, unknown> & {
  environment?: string;
  authMethod?: string;
  baseUrl?: string;
  webhookUrl?: string;
  externalLocationId?: string;
  externalLocationName?: string;
  autoSyncEnabled?: boolean;
  pull?: Record<string, unknown>;
  push?: Record<string, unknown>;
  notes?: string;
  credentials: Record<string, unknown> & {
    clientId?: string;
    username?: string;
    accountId?: string;
    apiKeyLabel?: string;
    hasApiKey?: boolean;
    hasClientSecret?: boolean;
    hasWebhookSecret?: boolean;
  };
};

const setPath = (
  source: Record<string, unknown>,
  path: string[],
  value: unknown,
): Record<string, unknown> => {
  const next: Record<string, unknown> = { ...source };
  let cursor: Record<string, unknown> = next;
  for (let i = 0; i < path.length - 1; i++) {
    const key = path[i]!;
    const nextChild = cursor[key];
    cursor[key] =
      typeof nextChild === "object" && nextChild !== null
        ? { ...(nextChild as Record<string, unknown>) }
        : {};
    cursor = cursor[key] as Record<string, unknown>;
  }
  cursor[path[path.length - 1]!] = value;
  return next;
};

const boolEntries = (
  value: Record<string, unknown> | undefined,
  labels: string[],
  defaultValue: boolean,
) =>
  labels.map((label) => ({
    id: label,
    label,
    active: value?.[label] !== undefined ? value[label] === true : defaultValue,
  }));

const PROVIDER_DOC_LINKS: Partial<
  Record<HospitalityIntegrationId, { label: string; href: string }>
> = {
  deliverect: {
    label: "Deliverect developer docs",
    href: "https://developers.deliverect.com/docs/building-a-pos-integration",
  },
  fourth: {
    label: "Fourth developer portal",
    href: "https://developer.fourth.com/",
  },
  "mapal-one": {
    label: "MAPAL sales API guide",
    href: "https://help.mapal-os.com/analytics/sales/submit-real-time-sales-via-api/",
  },
  rekki: {
    label: "REKKI supplier API docs",
    href: "https://api.rekki.com/swagger/index.html",
  },
  vitamojo: {
    label: "Vita Mojo integration partners",
    href: "https://www.vitamojo.com/integration-partners-for-qsr/",
  },
  marketman: {
    label: "MarketMan API docs",
    href: "https://api-doc.marketman.com/",
  },
  harri: {
    label: "Harri platform overview",
    href: "https://harri.com/platform/",
  },
};

const getProviderGuide = (
  id: HospitalityIntegrationId,
  webhookUrl: string,
  rowId: string,
): {
  heroTitle: string;
  heroDescription: React.ReactNode;
  heroChips: string[];
  steps: IntegrationGuideStep[];
  copyFields?: Array<{
    label: string;
    value: string;
    caption?: string;
    monospace?: boolean;
  }>;
  footer?: React.ReactNode;
  alert?: React.ReactNode;
} => {
  switch (id) {
    case "fourth":
      return {
        heroTitle: "Connect Fourth",
        heroDescription: (
          <>
            Partner-led connection for workforce, purchasing, inventory, and
            analytics data. Fourth access normally requires customer enablement
            plus the correct API family for that module.
          </>
        ),
        heroChips: [
          "Partner access",
          "Module-specific APIs",
          "Server-to-server",
        ],
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Confirm the Fourth product in use",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Check whether the customer is using Fourth Workforce, Fourth
                  Inventory for Restaurants, or Adaco.
                </li>
                <li>
                  API availability depends on the exact Fourth module and the
                  customer’s enabled products.
                </li>
                <li>
                  Use the same module details when requesting credentials from
                  Fourth.
                </li>
              </Box>
            ),
            action: PROVIDER_DOC_LINKS.fourth,
          },
          {
            icon: <AppRegistrationIcon />,
            title: "Request partner or client API access",
            body: (
              <Box
                component="ol"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Ask Fourth or the client implementation team to enable the
                  required API set for this venue.
                </li>
                <li>
                  For inventory and purchasing use cases, confirm whether a
                  dedicated inventory API or Adaco API applies.
                </li>
                <li>
                  For HR or labour use cases, request the workforce API scope
                  that matches the planned sync.
                </li>
              </Box>
            ),
          },
          {
            icon: <KeyIcon />,
            title: "Collect the environment and credentials",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Enter the supplied <strong>Base URL</strong> and choose{" "}
                  <strong>sandbox</strong> or <strong>production</strong>.
                </li>
                <li>
                  Add the API account details in <strong>Config</strong>. Some
                  Fourth APIs use API keys or basic-style credentials rather
                  than browser OAuth.
                </li>
                <li>
                  Keep secrets in the secure fields only; they are encrypted
                  server-side.
                </li>
              </Box>
            ),
          },
          {
            icon: <LinkIcon />,
            title: "Configure webhooks only if Fourth requires them",
            body: (
              <Typography variant="body2">
                Most Fourth integrations are pull-based. If your Fourth
                implementation provides event delivery or requires a callback
                endpoint, use the webhook URL below and save the matching
                webhook secret in Config.
              </Typography>
            ),
          },
          {
            icon: <RestaurantIcon />,
            title: "Validate the first sync path",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Save credentials in <strong>Config</strong>.
                </li>
                <li>
                  Open the <strong>Data</strong> tab and run a targeted pull for
                  the agreed module endpoint first.
                </li>
                <li>
                  Only enable outbound updates after the customer confirms the
                  exact objects 1Stop is allowed to write.
                </li>
              </Box>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Keep the scope narrow at first",
            body: (
              <Typography variant="body2">
                Fourth has several product-specific APIs. Start read-only for
                the required module, then expand once the customer has confirmed
                location, property, and write permissions.
              </Typography>
            ),
          },
        ],
        copyFields: [
          {
            label: "Webhook endpoint",
            value: webhookUrl,
            caption:
              "Only needed if your Fourth implementation uses callbacks or event delivery.",
          },
          {
            label: "Scoped row ID",
            value: rowId,
            caption:
              "Credentials and settings are isolated by company, site, and subsite.",
          },
        ],
        footer: (
          <Typography variant="body2" color="text.secondary">
            Help:{" "}
            <Link
              href="https://developer.fourth.com/"
              target="_blank"
              rel="noreferrer"
            >
              Fourth developer portal
            </Link>
          </Typography>
        ),
      };
    case "harri":
      return {
        heroTitle: "Connect Harri",
        heroDescription: (
          <>
            Partner-led setup for hospitality HR, scheduling, time and
            attendance, and labour datasets. Harri access is typically
            customer-enabled and scope-specific, so start with the exact
            workforce use case rather than a broad sync.
          </>
        ),
        heroChips: ["HR + labour", "Partner access", "Server-to-server"],
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Confirm the Harri workforce scope",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Agree which Harri datasets are required first: employees,
                  onboarding, schedules, time off, or attendance.
                </li>
                <li>
                  Check whether the venue has direct partner access or is
                  working through a Harri implementation contact.
                </li>
                <li>
                  Keep the first sync narrow to the exact HR or labour workflows
                  the customer expects.
                </li>
              </Box>
            ),
            action: PROVIDER_DOC_LINKS.harri,
          },
          {
            icon: <AppRegistrationIcon />,
            title: "Request the correct Harri environment and credentials",
            body: (
              <Box
                component="ol"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>Ask for sandbox access first where available.</li>
                <li>
                  Collect the Harri base URL, API account details, and any
                  customer or tenant identifiers required for the venue.
                </li>
                <li>
                  Do not assume write permissions are included unless Harri has
                  confirmed them.
                </li>
              </Box>
            ),
          },
          {
            icon: <KeyIcon />,
            title: "Store credentials securely in Config",
            body: (
              <Typography variant="body2">
                Enter visible account labels in the normal fields and store the
                actual API key or client secret in the secure credential fields
                only.
              </Typography>
            ),
          },
          {
            icon: <BusinessIcon />,
            title: "Map the customer account and site scope",
            body: (
              <Typography variant="body2">
                Save the Harri tenant, employer, or external account identifier
                in <strong>External location/account ID</strong> so mirrored
                records stay scoped to the correct company and site.
              </Typography>
            ),
          },
          {
            icon: <RestaurantIcon />,
            title: "Validate one workforce endpoint first",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Start with a read-only pull such as employees or schedules.
                </li>
                <li>
                  Use the <strong>Data</strong> tab to test a single agreed path
                  before enabling scheduled sync.
                </li>
                <li>
                  Only enable outbound labour or forecast updates after the
                  exact write contract has been confirmed.
                </li>
              </Box>
            ),
          },
          {
            icon: <LockIcon />,
            title: "Keep write-back disabled until approved",
            body: (
              <Typography variant="body2">
                HR systems are sensitive. Treat Harri as read-only by default
                and only expand to write flows once the customer and Harri have
                approved the exact objects and permissions.
              </Typography>
            ),
          },
        ],
        copyFields: [
          {
            label: "Scoped row ID",
            value: rowId,
            caption:
              "Use this when validating the Harri tenant-to-site mapping.",
          },
        ],
        footer: (
          <Typography variant="body2" color="text.secondary">
            Help:{" "}
            <Link
              href="https://harri.com/platform/"
              target="_blank"
              rel="noreferrer"
            >
              Harri platform overview
            </Link>
          </Typography>
        ),
        alert: (
          <Alert severity="info" sx={{ borderRadius: 2 }}>
            <Typography variant="body2">
              Harri API availability and permissions are usually customer- and
              scope-specific. Confirm the allowed HR datasets before enabling
              scheduled sync or any write-back behaviour.
            </Typography>
          </Alert>
        ),
      };
    case "mapal-one":
      return {
        heroTitle: "Connect MAPAL One",
        heroDescription: (
          <>
            Server-to-server integration for MAPAL workforce and sales import
            flows. MAPAL’s public material is mainly focused on submitting sales
            data into MAPAL rather than pulling broad operational datasets out.
          </>
        ),
        heroChips: ["JWT password grant", "Sales import", "Server-to-server"],
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Confirm the MAPAL module and business unit",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Check the customer is using MAPAL Workforce / MAPAL OS for the
                  sales workflow you are connecting.
                </li>
                <li>
                  Identify the correct business unit or unit ID before testing
                  any API calls.
                </li>
                <li>
                  Confirm whether the venue wants real-time sales only, or
                  additional import datasets managed outside the public API.
                </li>
              </Box>
            ),
            action: PROVIDER_DOC_LINKS["mapal-one"],
          },
          {
            icon: <KeyIcon />,
            title: "Request MAPAL API credentials",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  MAPAL public guidance shows a JWT/password token flow using{" "}
                  <strong>username</strong>, <strong>password</strong>,{" "}
                  <strong>client_id</strong>, and <strong>client_secret</strong>
                  .
                </li>
                <li>
                  Enter the supplied user and client details in{" "}
                  <strong>Config</strong>.
                </li>
                <li>
                  Use the secure secret fields for the password or client secret
                  values.
                </li>
              </Box>
            ),
          },
          {
            icon: <BusinessIcon />,
            title: "Set the correct environment and base URL",
            body: (
              <Typography variant="body2">
                Select <strong>sandbox</strong> or <strong>production</strong>,
                then enter the MAPAL API base URL provided for the tenant.
                Public examples reference the MAPAL Workforce sales domain.
              </Typography>
            ),
          },
          {
            icon: <RestaurantIcon />,
            title: "Store the external location mapping",
            body: (
              <Typography variant="body2">
                Save the venue’s MAPAL business unit or external location ID in{" "}
                <strong>Config</strong>. This lets the connector scope pulls and
                pushes to the right site.
              </Typography>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Test the first import path",
            body: (
              <Box
                component="ol"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>Save credentials.</li>
                <li>
                  Use the <strong>Data</strong> tab to run a pull or test
                  request against the agreed sales endpoint.
                </li>
                <li>
                  Keep outbound options limited to the sales/import feed that
                  the customer has explicitly enabled.
                </li>
              </Box>
            ),
          },
          {
            icon: <LockIcon />,
            title: "Treat MAPAL as partner-configured where needed",
            body: (
              <Typography variant="body2">
                If the customer needs datasets beyond the published sales import
                flow, keep the guide partner-led and confirm the exact API path
                with MAPAL before enabling more settings.
              </Typography>
            ),
          },
        ],
        copyFields: [
          {
            label: "Scoped row ID",
            value: rowId,
            caption:
              "Use this scope when validating the venue-specific MAPAL configuration.",
          },
        ],
        footer: (
          <Typography variant="body2" color="text.secondary">
            Help:{" "}
            <Link
              href="https://help.mapal-os.com/analytics/sales/submit-real-time-sales-via-api/"
              target="_blank"
              rel="noreferrer"
            >
              MAPAL real-time sales API guide
            </Link>
          </Typography>
        ),
        alert: (
          <Alert severity="info" sx={{ borderRadius: 2 }}>
            <Typography variant="body2">
              MAPAL’s public docs are strongest for sales submission. For other
              modules, confirm the exact tenant access and API contract with
              MAPAL before going live.
            </Typography>
          </Alert>
        ),
      };
    case "deliverect":
      return {
        heroTitle: "Connect Deliverect",
        heroDescription: (
          <>
            Event-driven integration for orders, menus, availability, and status
            updates. Deliverect partner flows are heavily webhook-based, so the
            registration and callback URLs must be configured correctly.
          </>
        ),
        heroChips: ["Partner access", "Webhooks", "Orders + menu sync"],
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Get Deliverect partner access",
            body: (
              <Typography variant="body2">
                Deliverect integrations typically require partner onboarding or
                customer enablement before API credentials and live endpoints
                are available.
              </Typography>
            ),
            action: PROVIDER_DOC_LINKS.deliverect,
          },
          {
            icon: <LinkIcon />,
            title: "Register the 1Stop webhook endpoints",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Use the webhook endpoint below for the Deliverect callback
                  that 1Stop will receive.
                </li>
                <li>
                  In Deliverect, configure the required partner webhook events
                  for orders, status changes, and menu/availability updates.
                </li>
                <li>
                  Save the webhook secret in the secure Config fields if
                  Deliverect provides one.
                </li>
              </Box>
            ),
          },
          {
            icon: <KeyIcon />,
            title: "Save API credentials and environment",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Select <strong>staging</strong> first, then move to{" "}
                  <strong>production</strong> after successful testing.
                </li>
                <li>
                  Enter the Deliverect base URL and partner credentials in{" "}
                  <strong>Config</strong>.
                </li>
                <li>Keep secrets in the encrypted fields only.</li>
              </Box>
            ),
          },
          {
            icon: <HubIcon />,
            title: "Map the Deliverect account or location",
            body: (
              <Typography variant="body2">
                Store the Deliverect account, location, or channel-link
                identifier in <strong>External location/account ID</strong> so
                the connector can associate callbacks with the correct venue.
              </Typography>
            ),
          },
          {
            icon: <RestaurantIcon />,
            title: "Run the first end-to-end test",
            body: (
              <Box
                component="ol"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Send a test mirror from the <strong>Data</strong> tab.
                </li>
                <li>Verify Deliverect can reach the webhook endpoint.</li>
                <li>
                  Then test one inbound order or menu event before enabling
                  regular sync.
                </li>
              </Box>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Prefer webhook delivery over polling",
            body: (
              <Typography variant="body2">
                Deliverect documentation emphasises webhooks for real-time order
                and status flows. Use polling only where a specific endpoint and
                rate limit have been confirmed.
              </Typography>
            ),
          },
        ],
        copyFields: [
          {
            label: "Webhook endpoint",
            value: webhookUrl,
            caption: "Register this in Deliverect for partner webhook events.",
          },
          {
            label: "Scoped row ID",
            value: rowId,
            caption: "Useful when validating the account-to-venue mapping.",
          },
        ],
        footer: (
          <Typography variant="body2" color="text.secondary">
            Help:{" "}
            <Link
              href="https://developers.deliverect.com/reference/pos_webhooks"
              target="_blank"
              rel="noreferrer"
            >
              Deliverect POS webhook docs
            </Link>
          </Typography>
        ),
        alert: (
          <Alert severity="warning" sx={{ borderRadius: 2 }}>
            <Typography variant="body2">
              Deliverect setup is not complete until the webhook endpoints are
              registered and verified in the Deliverect partner configuration.
            </Typography>
          </Alert>
        ),
      };
    case "rekki":
      return {
        heroTitle: "Connect REKKI",
        heroDescription: (
          <>
            Supplier and catalogue integration for purchasing workflows. REKKI’s
            public API materials are supplier-facing, so access normally depends
            on supplier onboarding or direct coordination with REKKI.
          </>
        ),
        heroChips: ["Supplier API", "Bearer token", "Catalogue + orders"],
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Confirm the REKKI role and access path",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Check whether this connection is for a supplier integration or
                  a customer-side data workflow.
                </li>
                <li>
                  The public REKKI API docs are supplier-oriented, so some
                  customer use cases may still need REKKI partner support.
                </li>
                <li>
                  Agree the exact catalogue, order, or invoice data required
                  before enabling sync.
                </li>
              </Box>
            ),
            action: PROVIDER_DOC_LINKS.rekki,
          },
          {
            icon: <KeyIcon />,
            title: "Save the REKKI API token",
            body: (
              <Typography variant="body2">
                REKKI’s published API materials reference Bearer token
                authentication. Enter the token label in Config and store the
                actual token in the secure API key field.
              </Typography>
            ),
          },
          {
            icon: <ShoppingCartIcon />,
            title: "Choose the first purchasing datasets",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Start with supplier catalogues, suppliers, or order
                  confirmations.
                </li>
                <li>
                  Only enable outbound purchase-order flows after the supplier
                  confirms the endpoint and payload contract.
                </li>
                <li>Keep finance-related imports read-only at first.</li>
              </Box>
            ),
          },
          {
            icon: <BusinessIcon />,
            title: "Map the account or supplier scope",
            body: (
              <Typography variant="body2">
                Save the REKKI supplier or account identifier in{" "}
                <strong>External location/account ID</strong> so records can be
                matched to the correct site.
              </Typography>
            ),
          },
          {
            icon: <RestaurantIcon />,
            title: "Test with one API resource first",
            body: (
              <Box
                component="ol"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>Save credentials.</li>
                <li>
                  Use the <strong>Data</strong> tab to pull one confirmed REKKI
                  resource path first.
                </li>
                <li>
                  Review the mirrored data before enabling scheduled sync.
                </li>
              </Box>
            ),
          },
          {
            icon: <LockIcon />,
            title: "Treat unsupported flows as manual until confirmed",
            body: (
              <Typography variant="body2">
                If a required REKKI use case is not covered by the published
                supplier API, leave it in a partner/manual state instead of
                assuming API support.
              </Typography>
            ),
          },
        ],
        copyFields: [
          {
            label: "Scoped row ID",
            value: rowId,
            caption:
              "Use this when validating supplier-scoped credentials and site mappings.",
          },
        ],
        footer: (
          <Typography variant="body2" color="text.secondary">
            Help:{" "}
            <Link
              href="https://api.rekki.com/swagger/index.html"
              target="_blank"
              rel="noreferrer"
            >
              REKKI supplier API docs
            </Link>
          </Typography>
        ),
        alert: (
          <Alert severity="info" sx={{ borderRadius: 2 }}>
            <Typography variant="body2">
              REKKI public docs are supplier-centric. If the customer needs a
              buyer-side integration that is not publicly documented, confirm it
              with REKKI before enabling more than read-only setup.
            </Typography>
          </Alert>
        ),
      };
    case "vitamojo":
      return {
        heroTitle: "Connect Vita Mojo",
        heroDescription: (
          <>
            Partner-managed setup for orders, menu data, and reporting feeds.
            Public Vita Mojo API documentation is not broadly exposed, so setup
            should follow the customer’s Vita Mojo implementation path.
          </>
        ),
        heroChips: ["Partner access", "Orders + menu", "Implementation-led"],
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Confirm the Vita Mojo product scope",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Check whether the venue needs ordering, menu, reporting, or
                  site-level data.
                </li>
                <li>
                  Verify whether Vita Mojo or the implementation partner is
                  providing the credentials and integration contract.
                </li>
                <li>
                  Do not assume public API parity across all Vita Mojo modules.
                </li>
              </Box>
            ),
            action: PROVIDER_DOC_LINKS.vitamojo,
          },
          {
            icon: <AppRegistrationIcon />,
            title: "Collect the agreed environment details",
            body: (
              <Typography variant="body2">
                Enter the supplied base URL, environment, and venue identifiers
                in <strong>Config</strong>. Use sandbox or test details first if
                the implementation team provides them.
              </Typography>
            ),
          },
          {
            icon: <KeyIcon />,
            title: "Save API credentials or partner secrets",
            body: (
              <Typography variant="body2">
                Store any API key, client secret, or webhook secret in the
                secure fields only. Leave the exact auth method aligned with the
                credentials provided by Vita Mojo or the partner.
              </Typography>
            ),
          },
          {
            icon: <LinkIcon />,
            title: "Configure webhooks only when supplied",
            body: (
              <Typography variant="body2">
                If the implementation includes event callbacks, use the 1Stop
                webhook endpoint below and save the paired webhook secret.
                Otherwise keep the integration pull-based until a callback
                contract is confirmed.
              </Typography>
            ),
          },
          {
            icon: <RestaurantIcon />,
            title: "Test one dataset first",
            body: (
              <Box
                component="ol"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>Save credentials.</li>
                <li>
                  Use the <strong>Data</strong> tab to test the first agreed
                  endpoint or pull path.
                </li>
                <li>
                  Only enable broader menu or availability write-back after the
                  partner confirms the payload contract.
                </li>
              </Box>
            ),
          },
          {
            icon: <LockIcon />,
            title: "Keep the guide implementation-led",
            body: (
              <Typography variant="body2">
                Because public API detail is limited, this setup should stay
                explicitly partner-confirmed rather than presenting unsupported
                self-serve steps.
              </Typography>
            ),
          },
        ],
        copyFields: [
          {
            label: "Webhook endpoint",
            value: webhookUrl,
            caption:
              "Only use if the Vita Mojo implementation includes a callback or event feed.",
          },
          {
            label: "Scoped row ID",
            value: rowId,
            caption:
              "Use this when validating venue-specific credentials and configuration.",
          },
        ],
        footer: (
          <Typography variant="body2" color="text.secondary">
            Help:{" "}
            <Link
              href="https://www.vitamojo.com/integration-partners-for-qsr/"
              target="_blank"
              rel="noreferrer"
            >
              Vita Mojo integration partners
            </Link>
          </Typography>
        ),
        alert: (
          <Alert severity="info" sx={{ borderRadius: 2 }}>
            <Typography variant="body2">
              Public Vita Mojo integration detail is limited. Treat credentials,
              endpoints, and webhook setup as implementation-specific unless the
              customer has confirmed the contract.
            </Typography>
          </Alert>
        ),
      };
    case "marketman":
      return {
        heroTitle: "Connect MarketMan",
        heroDescription: (
          <>
            Direct API connection for inventory, suppliers, orders, counts, and
            related stock workflows. MarketMan has a clearer documented API path
            than most hospitality inventory platforms.
          </>
        ),
        heroChips: ["API token flow", "Inventory + purchasing", "Direct API"],
        steps: [
          {
            icon: <SecurityIcon />,
            title: "Get MarketMan API credentials",
            body: (
              <Typography variant="body2">
                Request the venue’s MarketMan API partner credentials. Public
                docs reference an <strong>APIKey</strong> and{" "}
                <strong>APIPassword</strong> used to obtain an access token.
              </Typography>
            ),
            action: PROVIDER_DOC_LINKS.marketman,
          },
          {
            icon: <KeyIcon />,
            title: "Save APIKey and APIPassword securely",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Enter any label or account hint in the visible Config fields.
                </li>
                <li>
                  Store the real MarketMan secret values in the secure fields
                  only.
                </li>
                <li>
                  Use <strong>production</strong> unless MarketMan has provided
                  a separate test environment.
                </li>
              </Box>
            ),
          },
          {
            icon: <BusinessIcon />,
            title: "Choose the buyer or location scope",
            body: (
              <Typography variant="body2">
                MarketMan APIs commonly operate against buyer GUIDs or related
                account identifiers. Save that value in{" "}
                <strong>External location/account ID</strong> so the connector
                can target the right tenant.
              </Typography>
            ),
          },
          {
            icon: <ShoppingCartIcon />,
            title: "Start with read-only inventory datasets",
            body: (
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Begin with inventory items, suppliers, purchase orders, or
                  counts.
                </li>
                <li>
                  Validate IDs and timestamps before enabling scheduled sync.
                </li>
                <li>
                  Keep write-back settings disabled until the customer confirms
                  which buyer/location data 1Stop can update.
                </li>
              </Box>
            ),
          },
          {
            icon: <RestaurantIcon />,
            title: "Run a targeted pull test",
            body: (
              <Box
                component="ol"
                sx={{
                  m: 0,
                  pl: 2.25,
                  "& li": { mb: 0.75, typography: "body2" },
                }}
              >
                <li>
                  Save credentials in <strong>Config</strong>.
                </li>
                <li>
                  Use the <strong>Data</strong> tab to pull one confirmed
                  MarketMan endpoint first.
                </li>
                <li>
                  Check the mirrored result, then enable auto sync if the data
                  shape matches expectations.
                </li>
              </Box>
            ),
          },
          {
            icon: <SyncIcon />,
            title: "Watch the rate limits",
            body: (
              <Typography variant="body2">
                MarketMan’s public API docs mention call limits. Keep sync
                schedules conservative and avoid broad high-frequency polling
                unless the customer’s allowed volume is confirmed.
              </Typography>
            ),
          },
        ],
        copyFields: [
          {
            label: "Scoped row ID",
            value: rowId,
            caption:
              "Useful when matching MarketMan buyer GUIDs to the current company/site scope.",
          },
        ],
        footer: (
          <Typography variant="body2" color="text.secondary">
            Help:{" "}
            <Link
              href="https://api-doc.marketman.com/"
              target="_blank"
              rel="noreferrer"
            >
              MarketMan API docs
            </Link>
          </Typography>
        ),
        alert: (
          <Alert severity="warning" sx={{ borderRadius: 2 }}>
            <Typography variant="body2">
              Check the buyer GUID or equivalent account scope carefully before
              running production syncs. A valid token alone is not enough to
              target the correct MarketMan tenant.
            </Typography>
          </Alert>
        ),
      };
    default:
      return {
        heroTitle: `Connect ${id}`,
        heroDescription: (
          <>
            Set up the provider credentials, mapping, and test sync for this
            hospitality integration.
          </>
        ),
        heroChips: ["Config", "Data", "Settings"],
        steps: [],
      };
  }
};

const getConfigCopy = (id: HospitalityIntegrationId) => {
  switch (id) {
    case "deliverect":
      return {
        baseUrlPlaceholder: "https://api.staging.deliverect.com",
        baseUrlHelp:
          "Use Deliverect staging first, then switch to production after webhook and order tests pass.",
        webhookLabel: "Registered Deliverect webhook URL / path",
        webhookPlaceholder: "Partner webhook route or registration path",
        webhookHelp:
          "Optional internal reference for the Deliverect webhook registration you are using.",
        externalIdLabel: "Deliverect account / location / channel-link ID",
        externalNameLabel: "Deliverect location / brand name",
        clientIdLabel: "Client ID / app ID",
        usernameLabel: "Partner account / username",
        apiKeyLabelLabel: "API key label",
        apiKeySecretLabel: "API key / bearer token",
        clientSecretLabel: "Client secret",
        webhookSecretLabel: "Webhook secret / signature key",
      };
    case "fourth":
      return {
        baseUrlPlaceholder: "https://your-fourth-instance.example.com",
        baseUrlHelp:
          "Use the exact Fourth module base URL provided for this customer and product area.",
        webhookLabel: "Callback / webhook URL or path",
        webhookPlaceholder: "Only if Fourth requires callbacks",
        webhookHelp:
          "Many Fourth integrations are pull-based, so this may stay blank unless the implementation requires it.",
        externalIdLabel: "Fourth property / location / account ID",
        externalNameLabel: "Fourth property / outlet name",
        clientIdLabel: "Client ID / API app ID",
        usernameLabel: "API username / account",
        apiKeyLabelLabel: "API key label",
        apiKeySecretLabel: "API key",
        clientSecretLabel: "Client secret / password",
        webhookSecretLabel: "Webhook secret",
      };
    case "harri":
      return {
        baseUrlPlaceholder: "https://api.harri.example.com",
        baseUrlHelp:
          "Use the Harri tenant or partner base URL supplied for the customer environment.",
        webhookLabel: "Webhook URL / path",
        webhookPlaceholder: "Only if Harri provides callbacks",
        webhookHelp:
          "Leave blank unless the Harri implementation includes an event callback path.",
        externalIdLabel: "Harri tenant / employer / account ID",
        externalNameLabel: "Harri employer / site name",
        clientIdLabel: "Client ID / application ID",
        usernameLabel: "API username / account",
        apiKeyLabelLabel: "API key label",
        apiKeySecretLabel: "API key",
        clientSecretLabel: "Client secret",
        webhookSecretLabel: "Webhook secret",
      };
    case "mapal-one":
      return {
        baseUrlPlaceholder: "https://api.workforce.mapal-os.com/sales",
        baseUrlHelp:
          "MAPAL public examples reference the Workforce sales API domain; use the tenant-specific base URL provided.",
        webhookLabel: "Webhook URL / path",
        webhookPlaceholder: "Usually not required for MAPAL sales import",
        webhookHelp:
          "Most MAPAL setup here is server-to-server and import-oriented.",
        externalIdLabel: "MAPAL business unit / external location ID",
        externalNameLabel: "MAPAL business unit name",
        clientIdLabel: "Client ID",
        usernameLabel: "Username / account",
        apiKeyLabelLabel: "API key label",
        apiKeySecretLabel: "Password / API key",
        clientSecretLabel: "Client secret",
        webhookSecretLabel: "Webhook secret",
      };
    case "rekki":
      return {
        baseUrlPlaceholder: "https://api.rekki.com/api",
        baseUrlHelp:
          "Use the REKKI API base path agreed for the supplier or partner workflow.",
        webhookLabel: "Webhook URL / path",
        webhookPlaceholder: "Usually not required",
        webhookHelp:
          "REKKI setup is typically token-based and resource-driven rather than webhook-first.",
        externalIdLabel: "REKKI supplier / account ID",
        externalNameLabel: "REKKI supplier / account name",
        clientIdLabel: "Client ID / integration ID",
        usernameLabel: "Account / contact",
        apiKeyLabelLabel: "Token label",
        apiKeySecretLabel: "Bearer token",
        clientSecretLabel: "Client secret",
        webhookSecretLabel: "Webhook secret",
      };
    case "vitamojo":
      return {
        baseUrlPlaceholder: "https://api.vitamojo.example.com",
        baseUrlHelp:
          "Use the Vita Mojo environment details supplied by the implementation or partner team.",
        webhookLabel: "Webhook URL / path",
        webhookPlaceholder: "Only if Vita Mojo provides callbacks",
        webhookHelp:
          "Leave blank unless the customer’s implementation includes an event callback contract.",
        externalIdLabel: "Vita Mojo site / account ID",
        externalNameLabel: "Vita Mojo site / brand name",
        clientIdLabel: "Client ID / application ID",
        usernameLabel: "API username / account",
        apiKeyLabelLabel: "API key label",
        apiKeySecretLabel: "API key",
        clientSecretLabel: "Client secret",
        webhookSecretLabel: "Webhook secret",
      };
    case "marketman":
      return {
        baseUrlPlaceholder: "https://api.marketman.com",
        baseUrlHelp:
          "Use the MarketMan API base URL and the buyer/account scope agreed for this tenant.",
        webhookLabel: "Webhook URL / path",
        webhookPlaceholder: "Usually not required",
        webhookHelp:
          "MarketMan setup is usually token-based rather than webhook-led.",
        externalIdLabel: "Buyer GUID / account ID",
        externalNameLabel: "Buyer / location name",
        clientIdLabel: "Partner key label / app ID",
        usernameLabel: "Account / integration user",
        apiKeyLabelLabel: "API key label",
        apiKeySecretLabel: "APIKey",
        clientSecretLabel: "APIPassword / client secret",
        webhookSecretLabel: "Webhook secret",
      };
    default:
      return {
        baseUrlPlaceholder: "https://api.provider.example.com",
        baseUrlHelp: "Use the provider base URL for the selected environment.",
        webhookLabel: "Webhook URL / path",
        webhookPlaceholder: "Provider webhook path",
        webhookHelp:
          "Store any callback or webhook path reference used by this provider.",
        externalIdLabel: "External location / account ID",
        externalNameLabel: "External location / account name",
        clientIdLabel: "Client ID / application ID",
        usernameLabel: "Username / account",
        apiKeyLabelLabel: "API key label",
        apiKeySecretLabel: "API key",
        clientSecretLabel: "Client secret",
        webhookSecretLabel: "Webhook secret",
      };
  }
};

const HospitalityIntegrationPhaseOnePanel: React.FC<Props> = ({
  draft,
  companyId,
  siteId,
  subsiteId,
  onChange,
}) => {
  const spec =
    getHospitalityIntegrationSpec(draft.id) ||
    getHospitalityIntegrationSpec("deliverect")!;
  const [testingMirror, setTestingMirror] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [credentialStatus, setCredentialStatus] =
    useState<HospitalityCredentialStatus | null>(null);
  const [credentialLoading, setCredentialLoading] = useState(false);
  const [credentialMessage, setCredentialMessage] = useState<string | null>(
    null,
  );
  const [credentialError, setCredentialError] = useState<string | null>(null);
  const [apiKeySecret, setApiKeySecret] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [pullPath, setPullPath] = useState("");
  const [pullSection, setPullSection] = useState<string>("");
  const [pullEntityType, setPullEntityType] = useState("provider-record");
  const [pullLoading, setPullLoading] = useState(false);
  const [pullMessage, setPullMessage] = useState<string | null>(null);
  const [pullError, setPullError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<0 | 1 | 2 | 3>(0);

  const config: HospitalityConfigView = {
    ...defaultHospitalityIntegrationConfig(spec.id as HospitalityIntegrationId),
    ...(draft.config || {}),
    credentials: {
      ...(defaultHospitalityIntegrationConfig(
        spec.id as HospitalityIntegrationId,
      ).credentials || {}),
      ...((((draft.config as Record<string, unknown> | undefined) || {})
        .credentials as Record<string, unknown>) || {}),
    },
  };
  const configCopy = getConfigCopy(spec.id as HospitalityIntegrationId);

  const updateConfig = (nextConfig: Record<string, unknown>) => {
    onChange({ ...draft, config: nextConfig });
  };

  const update = (path: string[], value: unknown) => {
    updateConfig(setPath(config, path, value));
  };

  const rowId = companyId
    ? `${spec.provider}:${companyId}:${siteId || "company"}:${subsiteId || "none"}`
    : `${spec.provider}:company:site:subsite`;
  const webhookUrl = `${getHospitalityConnectorEdgeBaseUrl(spec.id as HospitalityIntegrationId)}/webhook`;
  const guide = getProviderGuide(
    spec.id as HospitalityIntegrationId,
    webhookUrl,
    rowId,
  );

  const loadCredentialStatus = async () => {
    if (!companyId) {
      setCredentialStatus(null);
      return;
    }
    try {
      setCredentialError(null);
      const status = await getHospitalityCredentialStatus({
        integrationId: spec.id as HospitalityIntegrationId,
        companyId,
        siteId: siteId || null,
        subsiteId: subsiteId || null,
      });
      setCredentialStatus(status);
    } catch (e: unknown) {
      setCredentialError(
        e instanceof Error ? e.message : "Failed to load credential status",
      );
    }
  };

  useEffect(() => {
    void loadCredentialStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyId, siteId, subsiteId, spec?.id]);

  const sendTestMirror = async () => {
    if (!companyId) {
      setTestError("Select a company before sending a test mirror.");
      return;
    }
    try {
      setTestingMirror(true);
      setTestError(null);
      setTestResult(null);
      const result = await sendHospitalityConnectorTestMirror({
        integrationId: spec.id as HospitalityIntegrationId,
        provider: spec.provider,
        companyId,
        siteId: siteId || null,
        subsiteId: subsiteId || null,
        section: spec.sections[0]!,
        externalLocationId: config.externalLocationId || "",
        externalLocationName: config.externalLocationName || "",
      });
      setTestResult(
        `Mirrored ${result.mirrored} test record. Sync run: ${result.syncRunId}`,
      );
    } catch (e: unknown) {
      setTestError(
        e instanceof Error ? e.message : "Failed to send test mirror",
      );
    } finally {
      setTestingMirror(false);
    }
  };

  const saveSecrets = async () => {
    if (!companyId) {
      setCredentialError("Select a company before saving credentials.");
      return;
    }
    try {
      setCredentialLoading(true);
      setCredentialError(null);
      setCredentialMessage(null);
      const status = await saveHospitalityCredentials({
        integrationId: spec.id as HospitalityIntegrationId,
        companyId,
        siteId: siteId || null,
        subsiteId: subsiteId || null,
        clientId: config.credentials.clientId || "",
        username: config.credentials.username || "",
        accountId: config.credentials.accountId || "",
        apiKeyLabel: config.credentials.apiKeyLabel || "",
        apiKey: apiKeySecret,
        clientSecret,
        webhookSecret,
        baseUrl: config.baseUrl || "",
        environment: config.environment || spec.defaultEnvironment,
        authMethod: config.authMethod || spec.defaultAuthMethod,
      });
      setCredentialStatus(status);
      setApiKeySecret("");
      setClientSecret("");
      setWebhookSecret("");
      updateConfig({
        ...config,
        credentials: {
          ...(config.credentials || {}),
          hasApiKey: status.hasApiKey,
          hasClientSecret: status.hasClientSecret,
          hasWebhookSecret: status.hasWebhookSecret,
        },
      });
      setCredentialMessage("Secure credentials saved.");
    } catch (e: unknown) {
      setCredentialError(
        e instanceof Error ? e.message : "Failed to save secure credentials",
      );
    } finally {
      setCredentialLoading(false);
    }
  };

  const deleteSecrets = async () => {
    if (!companyId) return;
    try {
      setCredentialLoading(true);
      setCredentialError(null);
      setCredentialMessage(null);
      await deleteHospitalityCredentials({
        integrationId: spec.id as HospitalityIntegrationId,
        companyId,
        siteId: siteId || null,
        subsiteId: subsiteId || null,
      });
      setCredentialStatus(null);
      updateConfig({
        ...config,
        credentials: {
          ...(config.credentials || {}),
          hasApiKey: false,
          hasClientSecret: false,
          hasWebhookSecret: false,
        },
      });
      setCredentialMessage("Secure credentials deleted.");
    } catch (e: unknown) {
      setCredentialError(
        e instanceof Error ? e.message : "Failed to delete secure credentials",
      );
    } finally {
      setCredentialLoading(false);
    }
  };

  const runPullTest = async () => {
    if (!companyId) {
      setPullError("Select a company before pulling provider data.");
      return;
    }
    if (!pullPath.trim()) {
      setPullError("Enter a provider pull path first.");
      return;
    }
    try {
      setPullLoading(true);
      setPullError(null);
      setPullMessage(null);
      const result = await runHospitalityConnectorPull({
        integrationId: spec.id as HospitalityIntegrationId,
        companyId,
        siteId: siteId || null,
        subsiteId: subsiteId || null,
        section: (pullSection ||
          spec.sections[0]!) as (typeof spec.sections)[number],
        entityType: pullEntityType || "provider-record",
        path: pullPath,
        authMode: config.authMethod || spec.defaultAuthMethod,
      });
      setPullMessage(
        `Pulled ${result.pulled} records and mirrored ${result.mirrored}. Sync run: ${result.syncRunId}`,
      );
    } catch (e: unknown) {
      setPullError(
        e instanceof Error ? e.message : "Failed to pull provider data",
      );
    } finally {
      setPullLoading(false);
    }
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Tabs
        value={activeTab}
        onChange={(_, value) => setActiveTab(value as 0 | 1 | 2 | 3)}
        aria-label={`${spec.name} integration tabs`}
        variant="scrollable"
        scrollButtons="auto"
        sx={integrationTabsSx}
      >
        <Tab label="Guide" />
        <Tab label="Config" />
        <Tab label="Data" />
        <Tab label="Settings" />
      </Tabs>

      {activeTab === 0 ? (
        <IntegrationConnectionGuideLayout
          hero={
            <GuideHero
              icon={<LockIcon />}
              title={guide.heroTitle}
              description={guide.heroDescription}
              chips={
                guide.heroChips.length
                  ? guide.heroChips
                  : spec.sections.map((section) => section.toUpperCase())
              }
            />
          }
          steps={guide.steps}
          footer={guide.footer}
        >
          {guide.copyFields?.length ? (
            <Grid container spacing={2}>
              {guide.copyFields.map((field) => (
                <Grid
                  key={field.label}
                  item
                  xs={12}
                  md={guide.copyFields && guide.copyFields.length > 1 ? 6 : 12}
                >
                  <GuideCopyField
                    label={field.label}
                    value={field.value}
                    caption={field.caption}
                    monospace={field.monospace}
                  />
                </Grid>
              ))}
            </Grid>
          ) : null}
          {guide.alert || null}
        </IntegrationConnectionGuideLayout>
      ) : activeTab === 1 ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <Alert severity="info">
            Raw API keys, client secrets, and webhook secrets are encrypted by
            the Edge Function and are never saved in Stock Settings.
          </Alert>

          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <Typography component="span" sx={integrationFieldLabelSx}>
                Scope
              </Typography>
              <TextField
                fullWidth
                size="small"
                value={rowId}
                InputProps={{ readOnly: true }}
                helperText="Settings are isolated by company, site, and subsite."
              />
            </Grid>
            <Grid item xs={12} md={3}>
              <Typography component="span" sx={integrationFieldLabelSx}>
                Environment
              </Typography>
              <FormControl fullWidth size="small">
                <Select
                  value={config.environment || spec.defaultEnvironment}
                  onChange={(e) => update(["environment"], e.target.value)}
                >
                  {spec.environments.map((env) => (
                    <MenuItem key={env} value={env}>
                      {env}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={3}>
              <Typography component="span" sx={integrationFieldLabelSx}>
                Auth method
              </Typography>
              <FormControl fullWidth size="small">
                <Select
                  value={config.authMethod || spec.defaultAuthMethod}
                  onChange={(e) => update(["authMethod"], e.target.value)}
                >
                  {spec.authMethods.map((method) => (
                    <MenuItem key={method} value={method}>
                      {method}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          </Grid>

          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                size="small"
                label="Base URL"
                value={config.baseUrl || ""}
                onChange={(e) => update(["baseUrl"], e.target.value)}
                placeholder={configCopy.baseUrlPlaceholder}
                helperText={configCopy.baseUrlHelp}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                size="small"
                label={configCopy.webhookLabel}
                value={config.webhookUrl || ""}
                onChange={(e) => update(["webhookUrl"], e.target.value)}
                placeholder={configCopy.webhookPlaceholder}
                helperText={configCopy.webhookHelp}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                size="small"
                label={configCopy.externalIdLabel}
                value={config.externalLocationId || ""}
                onChange={(e) => update(["externalLocationId"], e.target.value)}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                size="small"
                label={configCopy.externalNameLabel}
                value={config.externalLocationName || ""}
                onChange={(e) =>
                  update(["externalLocationName"], e.target.value)
                }
              />
            </Grid>
          </Grid>

          <Divider />

          <Grid container spacing={2}>
            <Grid item xs={12} md={4}>
              <TextField
                fullWidth
                size="small"
                label={configCopy.clientIdLabel}
                value={config.credentials?.clientId || ""}
                onChange={(e) =>
                  update(["credentials", "clientId"], e.target.value)
                }
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <TextField
                fullWidth
                size="small"
                label={configCopy.usernameLabel}
                value={config.credentials?.username || ""}
                onChange={(e) =>
                  update(["credentials", "username"], e.target.value)
                }
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <TextField
                fullWidth
                size="small"
                label={configCopy.apiKeyLabelLabel}
                value={config.credentials?.apiKeyLabel || ""}
                onChange={(e) =>
                  update(["credentials", "apiKeyLabel"], e.target.value)
                }
                helperText="Label only, not the secret."
              />
            </Grid>
          </Grid>

          <Grid container spacing={2}>
            <Grid item xs={12} md={3}>
              <TextField
                fullWidth
                size="small"
                type="password"
                label={configCopy.apiKeySecretLabel}
                value={apiKeySecret}
                onChange={(e) => setApiKeySecret(e.target.value)}
                helperText={
                  credentialStatus?.hasApiKey
                    ? "Stored. Enter a new value to replace it."
                    : "Encrypted server-side."
                }
                autoComplete="off"
              />
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                fullWidth
                size="small"
                type="password"
                label={configCopy.clientSecretLabel}
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                helperText={
                  credentialStatus?.hasClientSecret
                    ? "Stored. Enter a new value to replace it."
                    : "Encrypted server-side."
                }
                autoComplete="off"
              />
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                fullWidth
                size="small"
                type="password"
                label={configCopy.webhookSecretLabel}
                value={webhookSecret}
                onChange={(e) => setWebhookSecret(e.target.value)}
                helperText={
                  credentialStatus?.hasWebhookSecret
                    ? "Stored. Enter a new value to replace it."
                    : "Used for webhook auth."
                }
                autoComplete="off"
              />
            </Grid>
            <Grid item xs={12} md={3}>
              <Stack spacing={1}>
                <Button
                  size="small"
                  variant="contained"
                  onClick={saveSecrets}
                  disabled={credentialLoading || !companyId}
                  startIcon={
                    credentialLoading ? <CircularProgress size={14} /> : null
                  }
                >
                  Save secure credentials
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  color="error"
                  onClick={deleteSecrets}
                  disabled={credentialLoading || !credentialStatus?.stored}
                >
                  Delete secure credentials
                </Button>
              </Stack>
            </Grid>
          </Grid>

          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
            <Chip
              size="small"
              label={
                credentialStatus?.stored ? "Secure row saved" : "No secure row"
              }
              color={credentialStatus?.stored ? "success" : "default"}
            />
            <Chip
              size="small"
              label={
                credentialStatus?.hasApiKey ? "API key stored" : "No API key"
              }
            />
            <Chip
              size="small"
              label={
                credentialStatus?.hasClientSecret
                  ? "Client secret stored"
                  : "No client secret"
              }
            />
            <Chip
              size="small"
              label={
                credentialStatus?.hasWebhookSecret
                  ? "Webhook secret stored"
                  : "No webhook secret"
              }
            />
            {credentialStatus?.baseUrl ? (
              <Chip size="small" label="Base URL stored" />
            ) : null}
            {credentialStatus?.updatedAt ? (
              <Chip
                size="small"
                label={`Updated ${new Date(credentialStatus.updatedAt).toLocaleString()}`}
              />
            ) : null}
          </Stack>
          {credentialMessage ? (
            <Alert severity="success">{credentialMessage}</Alert>
          ) : null}
          {credentialError ? (
            <Alert severity="error">{credentialError}</Alert>
          ) : null}
        </Box>
      ) : activeTab === 2 ? (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              gap: 1,
              flexWrap: "wrap",
            }}
          >
            <Button
              size="small"
              variant="outlined"
              onClick={sendTestMirror}
              disabled={testingMirror || !companyId}
              startIcon={testingMirror ? <CircularProgress size={14} /> : null}
            >
              Send test mirror
            </Button>
            <Typography variant="caption" color="text.secondary">
              Sends one scoped sample record through the {spec.name} Edge
              Function.
            </Typography>
          </Box>
          {testResult ? <Alert severity="success">{testResult}</Alert> : null}
          {testError ? <Alert severity="error">{testError}</Alert> : null}

          <Grid container spacing={2} alignItems="flex-start">
            <Grid item xs={12} md={3}>
              <FormControl fullWidth size="small">
                <InputLabel>Pull section</InputLabel>
                <Select
                  label="Pull section"
                  value={pullSection || spec.sections[0] || ""}
                  onChange={(e) => setPullSection(e.target.value)}
                >
                  {spec.sections.map((section) => (
                    <MenuItem key={section} value={section}>
                      {section.toUpperCase()}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                fullWidth
                size="small"
                label="Entity type"
                value={pullEntityType}
                onChange={(e) => setPullEntityType(e.target.value)}
                placeholder="orders, employees, products"
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <TextField
                fullWidth
                size="small"
                label="Pull path"
                value={pullPath}
                onChange={(e) => setPullPath(e.target.value)}
                placeholder="/orders"
                helperText="Uses the encrypted base URL and saved provider credentials."
              />
            </Grid>
            <Grid item xs={12} md={2}>
              <Button
                fullWidth
                size="small"
                variant="outlined"
                onClick={runPullTest}
                disabled={pullLoading || !companyId}
                startIcon={pullLoading ? <CircularProgress size={14} /> : null}
              >
                Pull test data
              </Button>
            </Grid>
          </Grid>
          {pullMessage ? <Alert severity="success">{pullMessage}</Alert> : null}
          {pullError ? <Alert severity="error">{pullError}</Alert> : null}

          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <Typography component="span" sx={integrationFieldLabelSx}>
                Pull into 1Stop
              </Typography>
              <IntegrationSettingChips
                options={boolEntries(config.pull, spec.pullData, true).map(
                  (option) => ({
                    ...option,
                    primaryWhenActive: false,
                    onToggle: () =>
                      update(["pull", option.label], !option.active),
                  }),
                )}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <Typography component="span" sx={integrationFieldLabelSx}>
                Send from 1Stop
              </Typography>
              <IntegrationSettingChips
                options={boolEntries(config.push, spec.pushData, false).map(
                  (option) => ({
                    ...option,
                    primaryWhenActive: false,
                    onToggle: () =>
                      update(["push", option.label], !option.active),
                  }),
                )}
              />
            </Grid>
          </Grid>
        </Box>
      ) : (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
            <FormControlLabel
              control={
                <Switch
                  checked={Boolean(draft.enabled)}
                  onChange={(e) =>
                    onChange({ ...draft, enabled: e.target.checked })
                  }
                />
              }
              label="Enabled for this scope"
            />
            <FormControlLabel
              control={
                <Switch
                  checked={Boolean(config.credentials?.hasApiKey)}
                  onChange={(e) =>
                    update(["credentials", "hasApiKey"], e.target.checked)
                  }
                />
              }
              label="API key stored separately"
            />
            <FormControlLabel
              control={
                <Switch
                  checked={Boolean(config.credentials?.hasClientSecret)}
                  onChange={(e) =>
                    update(["credentials", "hasClientSecret"], e.target.checked)
                  }
                />
              }
              label="Client secret stored separately"
            />
            <FormControlLabel
              control={
                <Switch
                  checked={Boolean(config.autoSyncEnabled)}
                  onChange={(e) =>
                    update(["autoSyncEnabled"], e.target.checked)
                  }
                />
              }
              label="Auto sync planned"
            />
          </Stack>
          <TextField
            fullWidth
            label="Implementation notes"
            value={config.notes || spec.phaseOneNotes}
            onChange={(e) => update(["notes"], e.target.value)}
            multiline
            minRows={3}
          />
        </Box>
      )}
    </Box>
  );
};

export default HospitalityIntegrationPhaseOnePanel;
