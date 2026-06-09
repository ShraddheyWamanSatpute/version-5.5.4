import React from "react"
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  IconButton,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material"
import type { ChipProps } from "@mui/material"
import BugReportIcon from "@mui/icons-material/BugReport"
import ContentCopyIcon from "@mui/icons-material/ContentCopy"
import CloudSyncIcon from "@mui/icons-material/CloudSync"
import CodeIcon from "@mui/icons-material/Code"
import DashboardIcon from "@mui/icons-material/Dashboard"
import IntegrationInstructionsIcon from "@mui/icons-material/IntegrationInstructions"
import MailOutlineIcon from "@mui/icons-material/MailOutline"
import OpenInNewIcon from "@mui/icons-material/OpenInNew"
import RefreshIcon from "@mui/icons-material/Refresh"
import { adminPush, adminSet, adminSubscribe } from "./shared/adminStore"
import { useAdmin } from "../backend/context/AdminContext"
import OpsReleaseDeployments from "./ops/OpsReleaseDeployments"
import OpsIntegrations from "./ops/OpsIntegrations"
import OpsAuthEmails from "./ops/OpsAuthEmails"
import OpsGitCode from "./ops/OpsGitCode"
import BugReportsPanel from "./reports/BugReportsPanel"
import { authedFetch } from "./ops/opsApi"
import type { OpsActionStatus, VersionPayload } from "./ops/opsTypes"
import CollapsibleTabHeader from "../../app/frontend/components/reusable/CollapsibleTabHeader"
import { AdminPageShell, AdminSectionCard } from "./shared/AdminPageShell"
import { BUG_REPORTS_ADMIN_PATH, type BugReportSeverity, type BugReportStatus } from "../../app/backend/shared/BugReports"

type CheckResult = {
  status: "idle" | "loading" | "ok" | "error"
  ms?: number
  url?: string
  data?: VersionPayload
  error?: string
}

type OverviewActionRow = {
  id: string
  status: OpsActionStatus
  environment?: string
  service?: string
  requestedAt?: number
  requestedByEmail?: string
  version?: string
}

type OverviewReleaseRow = {
  id: string
  version?: string
  environment?: string
  service?: string
  createdAt?: number
  branchLabel?: string
  branchName?: string
  source?: string
}

type OverviewBugRow = {
  status?: BugReportStatus
  severity?: BugReportSeverity
  createdAt?: number
}

function normalizeBaseUrl(raw: string): string {
  const s = String(raw || "").trim()
  if (!s) return ""
  return s.replace(/\/+$/, "")
}

function safeParseUrl(maybeUrl: string): URL | null {
  try {
    return new URL(maybeUrl)
  } catch {
    return null
  }
}

function isLikelyFirebaseProjectId(s: string | undefined): boolean {
  if (!s) return false
  const v = s.trim()
  if (!v) return false
  return /^[a-z0-9-]+$/i.test(v)
}

async function copyToClipboard(text: string) {
  const t = String(text || "")
  if (!t) return
  try {
    await navigator.clipboard.writeText(t)
  } catch {
    const el = document.createElement("textarea")
    el.value = t
    el.style.position = "fixed"
    el.style.left = "-9999px"
    document.body.appendChild(el)
    el.select()
    try {
      document.execCommand("copy")
    } finally {
      document.body.removeChild(el)
    }
  }
}

async function fetchJsonWithTiming(url: string, timeoutMs = 8000): Promise<{ ms: number; data: any }> {
  const controller = new AbortController()
  const t0 = performance.now()
  const timer = window.setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" },
    })
    const ms = performance.now() - t0
    if (!res.ok) {
      const text = await res.text().catch(() => "")
      throw new Error(`HTTP ${res.status}${text ? `: ${text.slice(0, 120)}` : ""}`)
    }
    const data = await res.json()
    return { ms, data }
  } finally {
    window.clearTimeout(timer)
  }
}

function readLocalOpsConfig() {
  try {
    return {
      devBaseUrl: localStorage.getItem("adminOps.devBaseUrl") || "",
      prodBaseUrl: localStorage.getItem("adminOps.prodBaseUrl") || "",
      auditEnabled: localStorage.getItem("adminOps.auditEnabled") === "true",
    }
  } catch {
    return { devBaseUrl: "", prodBaseUrl: "", auditEnabled: false }
  }
}

function writeLocalOpsConfig(next: { devBaseUrl?: string; prodBaseUrl?: string; auditEnabled?: boolean }) {
  try {
    if (typeof next.devBaseUrl === "string") localStorage.setItem("adminOps.devBaseUrl", next.devBaseUrl)
    if (typeof next.prodBaseUrl === "string") localStorage.setItem("adminOps.prodBaseUrl", next.prodBaseUrl)
    if (typeof next.auditEnabled === "boolean") localStorage.setItem("adminOps.auditEnabled", String(next.auditEnabled))
  } catch {
    // ignore
  }
}

function formatDateTime(timestamp?: number) {
  if (!timestamp) return "Not recorded"
  try {
    return new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(timestamp))
  } catch {
    return String(timestamp)
  }
}

function actionStatusColor(status?: OpsActionStatus): ChipProps["color"] {
  if (status === "succeeded") return "success"
  if (status === "running" || status === "approved") return "info"
  if (status === "requested") return "warning"
  if (status === "failed") return "error"
  return "default"
}

function healthTone(okCount: number, totalCount: number): { label: string; color: ChipProps["color"] } {
  if (totalCount === 0) return { label: "Not configured", color: "default" }
  if (okCount === totalCount) return { label: "Healthy", color: "success" }
  if (okCount === 0) return { label: "Down", color: "error" }
  return { label: "Partial", color: "warning" }
}

export default function AdminOps() {
  const { state } = useAdmin()
  const userAny = state.user as any
  const isAdmin = Boolean(userAny?.isAdmin)
  const opsPerms = (userAny?.adminStaff?.permissions?.ops || userAny?.adminStaff?.permissions?.Ops || null) as any
  const canManageAuthEmails = isAdmin || Boolean(opsPerms?.manageAuthEmails)

  const [devBaseUrl, setDevBaseUrl] = React.useState(() => readLocalOpsConfig().devBaseUrl)
  const [prodBaseUrl, setProdBaseUrl] = React.useState(() => readLocalOpsConfig().prodBaseUrl)
  const [auditEnabled, setAuditEnabled] = React.useState(() => readLocalOpsConfig().auditEnabled)
  const [configLoading, setConfigLoading] = React.useState(false)
  const [configSaving, setConfigSaving] = React.useState(false)
  const [configMessage, setConfigMessage] = React.useState<string | null>(null)
  const [opsCatalog, setOpsCatalog] = React.useState<any>(null)

  const [devFrontend, setDevFrontend] = React.useState<CheckResult>({ status: "idle" })
  const [devApi, setDevApi] = React.useState<CheckResult>({ status: "idle" })
  const [prodFrontend, setProdFrontend] = React.useState<CheckResult>({ status: "idle" })
  const [prodApi, setProdApi] = React.useState<CheckResult>({ status: "idle" })
  const [overviewActions, setOverviewActions] = React.useState<OverviewActionRow[]>([])
  const [overviewReleases, setOverviewReleases] = React.useState<OverviewReleaseRow[]>([])
  const [overviewBugs, setOverviewBugs] = React.useState<OverviewBugRow[]>([])

  const [tab, setTab] = React.useState<
    | "overview"
    | "releaseDeployments"
    | "integrations"
    | "bugReports"
    | "git"
    | "authEmails"
  >(() => {
    try {
      const v = localStorage.getItem("adminOps.tab") || ""
      if (v === "gitCode" || v === "actions") return "git"
      if (v === "releaseDeployments" || v === "integrations" || v === "bugReports" || v === "overview" || v === "git" || v === "authEmails") {
        return v as any
      }
    } catch {
      // ignore
    }
    return "overview"
  })
  const [isTabsExpanded, setIsTabsExpanded] = React.useState(true)

  React.useEffect(() => {
    try {
      localStorage.setItem("adminOps.tab", tab)
    } catch {
      // ignore
    }
  }, [tab])

  const runChecks = React.useCallback(async () => {
    const dev = normalizeBaseUrl(devBaseUrl)
    const prod = normalizeBaseUrl(prodBaseUrl)

    const setLoading = (setter: React.Dispatch<React.SetStateAction<CheckResult>>, url: string) => setter({ status: "loading", url })

    const runOne = async (setter: React.Dispatch<React.SetStateAction<CheckResult>>, url: string) => {
      setLoading(setter, url)
      try {
        const { ms, data } = await fetchJsonWithTiming(url)
        setter({ status: "ok", url, ms, data })
      } catch (e: any) {
        setter({ status: "error", url, error: e?.message || "Request failed" })
      }
    }

    const tasks: Array<Promise<void>> = []
    if (dev) {
      tasks.push(runOne(setDevFrontend, `${dev}/version.json`))
      tasks.push(runOne(setDevApi, `${dev}/api/version`))
    } else {
      setDevFrontend({ status: "idle" })
      setDevApi({ status: "idle" })
    }
    if (prod) {
      tasks.push(runOne(setProdFrontend, `${prod}/version.json`))
      tasks.push(runOne(setProdApi, `${prod}/api/version`))
    } else {
      setProdFrontend({ status: "idle" })
      setProdApi({ status: "idle" })
    }

    await Promise.allSettled(tasks)
  }, [devBaseUrl, prodBaseUrl])

  React.useEffect(() => {
    writeLocalOpsConfig({ devBaseUrl, prodBaseUrl, auditEnabled })
  }, [devBaseUrl, prodBaseUrl, auditEnabled])

  React.useEffect(() => {
    let active = true
    if (!state.user) return () => {}
    setConfigLoading(true)
    authedFetch("/config", { method: "GET" })
      .then((data: any) => {
        if (!active) return
        const next = data?.config || {}
        setDevBaseUrl((prev) => normalizeBaseUrl(next?.devBaseUrl || prev))
        setProdBaseUrl((prev) => normalizeBaseUrl(next?.prodBaseUrl || prev))
        setOpsCatalog(data?.catalog || null)
      })
      .catch((e: any) => {
        if (!active) return
        setConfigMessage(e?.message || "Failed to load shared Ops config")
      })
      .finally(() => {
        if (active) setConfigLoading(false)
      })
    return () => {
      active = false
    }
  }, [state.user])

  React.useEffect(() => {
    if (!auditEnabled) return
    const currentUser = state.user as any
    const uid = currentUser?.uid || ""
    const email = currentUser?.email || ""
    if (!uid) return
    const at = Date.now()
    adminPush("admin/ops/audit/views").then((p) =>
      adminSet(`admin/ops/audit/views/${p.key}`, {
      uid,
      email,
      at,
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
      }).catch(() => {}),
    )
  }, [auditEnabled, state.user])

  React.useEffect(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : ""
    const isLocal = origin.includes("localhost") || origin.includes("127.0.0.1")
    if (!devBaseUrl && origin && !isLocal) {
      setDevBaseUrl(origin)
    }
  }, [devBaseUrl])

  React.useEffect(() => {
    runChecks()
  }, [runChecks])

  React.useEffect(() => {
    const unsubActions = adminSubscribe("admin/ops/actions", (val) => {
      const rows = Object.entries(val || {})
        .map(([id, raw]: any) => ({
          id,
          status: String(raw?.status || "requested") as OpsActionStatus,
          environment: raw?.environment ? String(raw.environment) : "",
          service: raw?.service ? String(raw.service) : "",
          requestedAt: Number(raw?.requestedAt || 0),
          requestedByEmail: raw?.requestedBy?.email ? String(raw.requestedBy.email) : "",
          version: raw?.desired?.version ? String(raw.desired.version) : "",
        }))
        .sort((a, b) => Number(b.requestedAt || 0) - Number(a.requestedAt || 0))
      setOverviewActions(rows)
    })

    const unsubReleases = adminSubscribe("admin/ops/releases", (val) => {
      const rows = Object.entries(val || {})
        .map(([id, raw]: any) => ({
          id,
          version: raw?.version ? String(raw.version) : "",
          environment: raw?.environment ? String(raw.environment) : "",
          service: raw?.service ? String(raw.service) : "",
          createdAt: Number(raw?.createdAt || raw?.deployTime || 0),
          branchLabel: raw?.branchLabel ? String(raw.branchLabel) : "",
          branchName: raw?.branchName ? String(raw.branchName) : "",
          source: raw?.source ? String(raw.source) : "",
        }))
        .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
      setOverviewReleases(rows)
    })

    const unsubBugs = adminSubscribe(BUG_REPORTS_ADMIN_PATH, (val) => {
      const rows = Object.entries(val || {}).map(([_id, raw]: any) => ({
        status: raw?.status ? (String(raw.status) as BugReportStatus) : undefined,
        severity: raw?.severity ? (String(raw.severity) as BugReportSeverity) : undefined,
        createdAt: Number(raw?.createdAt || 0),
      }))
      setOverviewBugs(rows)
    })

    return () => {
      unsubActions()
      unsubReleases()
      unsubBugs()
    }
  }, [])

  React.useEffect(() => {
    if (!canManageAuthEmails && tab === "authEmails") setTab("overview")
  }, [canManageAuthEmails, tab])

  const opsHeaderTabs = React.useMemo(() => {
    const rows: Array<{ label: string; slug: typeof tab; icon: React.ReactElement }> = [
      { label: "Overview", slug: "overview", icon: <DashboardIcon /> },
      { label: "Releases", slug: "releaseDeployments", icon: <CloudSyncIcon /> },
      { label: "Integrations", slug: "integrations", icon: <IntegrationInstructionsIcon /> },
      { label: "Bug reports", slug: "bugReports", icon: <BugReportIcon /> },
    ]
    if (canManageAuthEmails) rows.push({ label: "Auth Emails", slug: "authEmails", icon: <MailOutlineIcon /> })
    rows.push({ label: "Git", slug: "git", icon: <CodeIcon /> })
    return rows
  }, [canManageAuthEmails])

  const activeTabIndex = React.useMemo(() => {
    const i = opsHeaderTabs.findIndex((row) => row.slug === tab)
    return i >= 0 ? i : 0
  }, [opsHeaderTabs, tab])

  React.useEffect(() => {
    if (opsHeaderTabs.findIndex((row) => row.slug === tab) < 0) setTab("overview")
  }, [opsHeaderTabs, tab])

  const handleOpsTabChange = (_e: React.SyntheticEvent, newValue: number) => {
    const row = opsHeaderTabs[newValue]
    if (row) setTab(row.slug)
  }

  const saveSharedConfig = React.useCallback(async () => {
    setConfigSaving(true)
    setConfigMessage(null)
    try {
      const data = await authedFetch("/config", {
        method: "POST",
        body: JSON.stringify({
          devBaseUrl: normalizeBaseUrl(devBaseUrl),
          prodBaseUrl: normalizeBaseUrl(prodBaseUrl),
        }),
      })
      const next = data?.config || {}
      setDevBaseUrl(normalizeBaseUrl(next?.devBaseUrl || ""))
      setProdBaseUrl(normalizeBaseUrl(next?.prodBaseUrl || ""))
      setOpsCatalog(data?.catalog || null)
      setConfigMessage("Shared Ops config saved.")
    } catch (e: any) {
      setConfigMessage(e?.message || "Failed to save shared Ops config")
    } finally {
      setConfigSaving(false)
    }
  }, [devBaseUrl, prodBaseUrl])

  const renderStatusChip = (r: CheckResult) => {
    if (r.status === "loading") return <Chip size="small" label="Checking..." />
    if (r.status === "ok") return <Chip size="small" color="success" label={`${Math.round(r.ms || 0)}ms`} />
    if (r.status === "error") return <Chip size="small" color="error" label="Error" />
    return <Chip size="small" variant="outlined" label="Not set" />
  }

  const prefillDeploymentLog = React.useCallback(
    (environment: "dev" | "prod", service: "frontend" | "api", payload?: VersionPayload) => {
      try {
        localStorage.setItem(
          "adminOps.deployPrefill",
          JSON.stringify({
            environment,
            service,
            payload: payload
              ? {
                  version: payload.version || "",
                  gitSha: payload.gitSha || "",
                  buildTime: payload.buildTime || "",
                }
              : undefined,
          }),
        )
      } catch {
        // ignore
      }
      setTab("releaseDeployments")
    },
    [],
  )

  const envCard = (label: string, baseUrl: string, frontend: CheckResult, api: CheckResult) => {
    const base = normalizeBaseUrl(baseUrl)
    const frontendProject = frontend.data?.environment
    const apiProject = api.data?.environment
    const projectId = (isLikelyFirebaseProjectId(apiProject) && apiProject) || (isLikelyFirebaseProjectId(frontendProject) && frontendProject) || ""
    const siteUrl = base || ""
    const consoleUrl = projectId ? `https://console.firebase.google.com/project/${encodeURIComponent(projectId)}/overview` : ""

    const frontendSha = frontend.data?.gitSha || ""
    const apiSha = api.data?.gitSha || ""
    const envKey = label.toLowerCase() === "prod" ? "prod" : "dev"

    return (
      <Card variant="outlined" sx={{ height: "100%" }}>
        <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2}>
            <Box>
              <Typography variant="h6" fontWeight={800}>
                {label}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {base || "Set a base URL to enable checks."}
              </Typography>
            </Box>
            <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="flex-end">
              {siteUrl ? (
                <Tooltip title="Open site">
                  <IconButton onClick={() => window.open(siteUrl, "_blank", "noopener,noreferrer")}>
                    <OpenInNewIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              ) : null}
              {consoleUrl ? (
                <Tooltip title="Open Firebase Console">
                  <IconButton onClick={() => window.open(consoleUrl, "_blank", "noopener,noreferrer")}>
                    <OpenInNewIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              ) : null}
            </Stack>
          </Stack>

          <Divider sx={{ my: 1.5 }} />

          <Stack gap={1.5}>
            <Box>
              <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2}>
                <Typography fontWeight={700}>Frontend</Typography>
                {renderStatusChip(frontend)}
              </Stack>
              {frontend.status === "error" ? (
                <Typography variant="body2" color="error" sx={{ mt: 0.5 }}>
                  {frontend.error || "Failed"}
                </Typography>
              ) : null}
              {frontend.status === "ok" ? (
                <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mt: 0.5 }}>
                  <Chip size="small" label={`v ${frontend.data?.version || "unknown"}`} />
                  <Chip size="small" variant="outlined" label={`sha ${frontend.data?.gitSha || "unknown"}`} />
                  {frontendSha ? (
                    <Tooltip title="Copy SHA">
                      <IconButton size="small" onClick={() => copyToClipboard(frontendSha)}>
                        <ContentCopyIcon fontSize="inherit" />
                      </IconButton>
                    </Tooltip>
                  ) : null}
                  <Button size="small" variant="text" onClick={() => prefillDeploymentLog(envKey, "frontend", frontend.data)}>
                    Log release
                  </Button>
                  <Typography variant="caption" color="text.secondary">
                    {frontend.data?.buildTime ? `build ${frontend.data.buildTime}` : ""}
                  </Typography>
                </Stack>
              ) : null}
            </Box>

            <Box>
              <Stack direction="row" alignItems="center" justifyContent="space-between" gap={2}>
                <Typography fontWeight={700}>API</Typography>
                {renderStatusChip(api)}
              </Stack>
              {api.status === "error" ? (
                <Typography variant="body2" color="error" sx={{ mt: 0.5 }}>
                  {api.error || "Failed"}
                </Typography>
              ) : null}
              {api.status === "ok" ? (
                <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{ mt: 0.5 }}>
                  <Chip size="small" label={`v ${api.data?.version || "unknown"}`} />
                  <Chip size="small" variant="outlined" label={`sha ${api.data?.gitSha || "unknown"}`} />
                  {apiSha ? (
                    <Tooltip title="Copy SHA">
                      <IconButton size="small" onClick={() => copyToClipboard(apiSha)}>
                        <ContentCopyIcon fontSize="inherit" />
                      </IconButton>
                    </Tooltip>
                  ) : null}
                  <Button size="small" variant="text" onClick={() => prefillDeploymentLog(envKey, "api", api.data)}>
                    Log release
                  </Button>
                  <Typography variant="caption" color="text.secondary">
                    {api.data?.buildTime ? `build ${api.data.buildTime}` : ""}
                  </Typography>
                </Stack>
              ) : null}
            </Box>
          </Stack>
        </CardContent>
      </Card>
    )
  }

  const devUrlOk = Boolean(safeParseUrl(normalizeBaseUrl(devBaseUrl)))
  const prodUrlOk = Boolean(safeParseUrl(normalizeBaseUrl(prodBaseUrl)))

  const actor = React.useMemo(() => {
    const currentUser = state.user as any
    return { uid: currentUser?.uid || "", email: currentUser?.email || "" }
  }, [state.user])

  const catalogUrls = React.useMemo(() => {
    const mk = (base: string) => {
      const clean = normalizeBaseUrl(base)
      return {
        mainSite: clean || "",
        app: clean ? `${clean}/App` : "",
        admin: clean ? `${clean}/Admin` : "",
        mobile: clean ? `${clean}/Mobile` : "",
        apiVersion: clean ? `${clean}/api/version` : "",
      }
    }
    return {
      dev: opsCatalog?.urls?.dev || mk(devBaseUrl),
      prod: opsCatalog?.urls?.prod || mk(prodBaseUrl),
    }
  }, [devBaseUrl, opsCatalog, prodBaseUrl])

  const healthChecks = React.useMemo(
    () => [
      { label: "Dev Frontend", result: devFrontend },
      { label: "Dev API", result: devApi },
      { label: "Prod Frontend", result: prodFrontend },
      { label: "Prod API", result: prodApi },
    ],
    [devApi, devFrontend, prodApi, prodFrontend],
  )
  const okCheckCount = React.useMemo(() => healthChecks.filter((item) => item.result.status === "ok").length, [healthChecks])
  const healthSummary = React.useMemo(() => healthTone(okCheckCount, healthChecks.length), [okCheckCount, healthChecks.length])
  const openActionCount = React.useMemo(() => overviewActions.filter((item) => item.status === "requested" || item.status === "approved" || item.status === "running").length, [overviewActions])
  const failedActionCount = React.useMemo(() => overviewActions.filter((item) => item.status === "failed").length, [overviewActions])
  const resolvedBugCount = React.useMemo(() => overviewBugs.filter((item) => item.status === "resolved").length, [overviewBugs])
  const openBugCount = React.useMemo(() => overviewBugs.filter((item) => item.status !== "resolved").length, [overviewBugs])
  const criticalBugCount = React.useMemo(() => overviewBugs.filter((item) => item.severity === "critical").length, [overviewBugs])
  const latestRelease = overviewReleases[0]
  const latestAction = overviewActions[0]
  const recentReleases = React.useMemo(() => overviewReleases.slice(0, 5), [overviewReleases])
  const recentActions = React.useMemo(() => overviewActions.slice(0, 6), [overviewActions])

  const overviewContent = (
    <Stack gap={1.5}>
      <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" gap={1}>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Chip size="small" color={healthSummary.color} label={`Runtime ${healthSummary.label}`} />
          <Chip size="small" variant="outlined" label={`Open Actions ${openActionCount}`} />
          <Chip size="small" variant="outlined" label={`Releases ${overviewReleases.length}`} />
          <Chip size="small" color={criticalBugCount > 0 ? "error" : "default"} variant="outlined" label={`Critical Bugs ${criticalBugCount}`} />
        </Stack>
        <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="flex-end">
          <Button size="small" variant="outlined" startIcon={<RefreshIcon />} onClick={() => void runChecks()}>
            Refresh checks
          </Button>
          {isAdmin ? (
            <Button
              size="small"
              variant="contained"
              onClick={saveSharedConfig}
              disabled={configSaving || configLoading || (Boolean(devBaseUrl) && !devUrlOk) || (Boolean(prodBaseUrl) && !prodUrlOk)}
            >
              {configSaving ? "Saving..." : "Save config"}
            </Button>
          ) : null}
        </Stack>
      </Stack>

      <Grid container spacing={1.5}>
        <Grid item xs={12} sm={6} xl={3}>
          <Card variant="outlined">
            <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
              <Typography variant="caption" color="text.secondary">Platform health</Typography>
              <Typography variant="h5" fontWeight={900} sx={{ mt: 0.5 }}>{okCheckCount}/{healthChecks.length}</Typography>
              <Typography variant="body2" color="text.secondary">Checks responding across dev and prod.</Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} xl={3}>
          <Card variant="outlined">
            <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
              <Typography variant="caption" color="text.secondary">Releases tracked</Typography>
              <Typography variant="h5" fontWeight={900} sx={{ mt: 0.5 }}>{overviewReleases.length}</Typography>
              <Typography variant="body2" color="text.secondary">
                {latestRelease?.version ? `Latest ${latestRelease.version}` : "No releases logged yet."}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} xl={3}>
          <Card variant="outlined">
            <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
              <Typography variant="caption" color="text.secondary">Deployment queue</Typography>
              <Typography variant="h5" fontWeight={900} sx={{ mt: 0.5 }}>{openActionCount}</Typography>
              <Typography variant="body2" color="text.secondary">
                {failedActionCount > 0 ? `${failedActionCount} failed action${failedActionCount === 1 ? "" : "s"} need review.` : "No failed actions queued."}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} xl={3}>
          <Card variant="outlined">
            <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
              <Typography variant="caption" color="text.secondary">Bug pressure</Typography>
              <Typography variant="h5" fontWeight={900} sx={{ mt: 0.5 }}>{openBugCount}</Typography>
              <Typography variant="body2" color="text.secondary">
                {resolvedBugCount} resolved, {criticalBugCount} critical.
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Grid container spacing={1.5}>
        <Grid item xs={12} xl={7}>
          <Card variant="outlined" sx={{ mb: 1.5 }}>
            <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
              <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" gap={1} sx={{ mb: 1.25 }}>
                <Box>
                  <Typography fontWeight={900} sx={{ fontSize: "0.95rem" }}>Ops pulse</Typography>
                  <Typography variant="caption" color="text.secondary">Latest release, queue state, and live runtime health.</Typography>
                </Box>
                <Stack direction="row" gap={1} flexWrap="wrap">
                  {latestAction ? <Chip size="small" color={actionStatusColor(latestAction.status)} label={`Latest Action ${String(latestAction.status).toUpperCase()}`} /> : null}
                  {latestRelease?.source ? <Chip size="small" variant="outlined" label={`Source ${latestRelease.source}`} /> : null}
                </Stack>
              </Stack>

              <Grid container spacing={1.25}>
                <Grid item xs={12} md={6}>
                  <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.5, p: 1.25, height: "100%" }}>
                    <Typography variant="caption" color="text.secondary">Latest release</Typography>
                    <Typography fontWeight={800} sx={{ mt: 0.5 }}>{latestRelease?.version || "No release logged"}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                      {latestRelease ? `${latestRelease.environment || "unknown"} / ${latestRelease.service || "unknown"}` : "Create or import release records to track rollout history."}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
                      {latestRelease ? `${formatDateTime(latestRelease.createdAt)}${latestRelease.branchLabel || latestRelease.branchName ? ` | ${latestRelease.branchLabel || latestRelease.branchName}` : ""}` : ""}
                    </Typography>
                  </Box>
                </Grid>
                <Grid item xs={12} md={6}>
                  <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.5, p: 1.25, height: "100%" }}>
                    <Typography variant="caption" color="text.secondary">Latest action</Typography>
                    <Stack direction="row" gap={1} alignItems="center" sx={{ mt: 0.5 }} flexWrap="wrap">
                      <Typography fontWeight={800}>{latestAction ? `${latestAction.environment || "unknown"} / ${latestAction.service || "unknown"}` : "No action requested"}</Typography>
                      {latestAction ? <Chip size="small" color={actionStatusColor(latestAction.status)} label={String(latestAction.status).toUpperCase()} /> : null}
                    </Stack>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                      {latestAction?.version ? `Requested version ${latestAction.version}` : "Deployment requests, approvals, and runs surface here first."}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
                      {latestAction ? `${formatDateTime(latestAction.requestedAt)}${latestAction.requestedByEmail ? ` | ${latestAction.requestedByEmail}` : ""}` : ""}
                    </Typography>
                  </Box>
                </Grid>
              </Grid>
            </CardContent>
          </Card>

          <Grid container spacing={1.5}>
            <Grid item xs={12} md={6}>
              {envCard("Dev", devBaseUrl, devFrontend, devApi)}
            </Grid>
            <Grid item xs={12} md={6}>
              {envCard("Prod", prodBaseUrl, prodFrontend, prodApi)}
            </Grid>
          </Grid>
        </Grid>

        <Grid item xs={12} xl={5}>
          <Stack gap={1.5}>
            <Card variant="outlined">
              <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
                <Typography fontWeight={900} sx={{ mb: 1, fontSize: "0.95rem" }}>Recent releases</Typography>
                {recentReleases.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">No releases logged yet.</Typography>
                ) : (
                  <Stack gap={0.75}>
                    {recentReleases.map((release) => (
                      <Box key={release.id} sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.5, p: 1 }}>
                        <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" gap={0.75}>
                          <Stack direction="row" gap={0.75} flexWrap="wrap" alignItems="center">
                            <Typography fontWeight={700}>{release.version || "Untitled release"}</Typography>
                            {release.environment ? <Chip size="small" variant="outlined" label={release.environment.toUpperCase()} /> : null}
                            {release.service ? <Chip size="small" variant="outlined" label={release.service} /> : null}
                          </Stack>
                          <Typography variant="caption" color="text.secondary">{formatDateTime(release.createdAt)}</Typography>
                        </Stack>
                        {release.branchLabel || release.branchName ? (
                          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                            Branch: {release.branchLabel || release.branchName}
                          </Typography>
                        ) : null}
                      </Box>
                    ))}
                  </Stack>
                )}
              </CardContent>
            </Card>

            <Card variant="outlined">
              <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
                <Typography fontWeight={900} sx={{ mb: 1, fontSize: "0.95rem" }}>Action queue</Typography>
                {recentActions.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">No actions logged yet.</Typography>
                ) : (
                  <Stack gap={0.75}>
                    {recentActions.map((action) => (
                      <Box key={action.id} sx={{ border: "1px solid", borderColor: "divider", borderRadius: 1.5, p: 1 }}>
                        <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" gap={0.75}>
                          <Stack direction="row" gap={0.75} flexWrap="wrap" alignItems="center">
                            <Typography fontWeight={700}>{`${action.environment || "unknown"} / ${action.service || "unknown"}`}</Typography>
                            <Chip size="small" color={actionStatusColor(action.status)} label={String(action.status).toUpperCase()} />
                            {action.version ? <Chip size="small" variant="outlined" label={action.version} /> : null}
                          </Stack>
                          <Typography variant="caption" color="text.secondary">{formatDateTime(action.requestedAt)}</Typography>
                        </Stack>
                        {action.requestedByEmail ? (
                          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                            Requested by {action.requestedByEmail}
                          </Typography>
                        ) : null}
                      </Box>
                    ))}
                  </Stack>
                )}
              </CardContent>
            </Card>
          </Stack>
        </Grid>
      </Grid>

      <Card variant="outlined">
        <CardContent sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}>
          <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" gap={1} sx={{ mb: 1.25 }}>
            <Box>
              <Typography fontWeight={900} sx={{ fontSize: "0.95rem" }}>Environment and runtime config</Typography>
              <Typography variant="caption" color="text.secondary">Shared URLs and platform wiring for the Ops team.</Typography>
            </Box>
            <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
              <Typography variant="caption" color="text.secondary">Audit viewed Ops page</Typography>
              <Switch checked={auditEnabled} onChange={(_e, v) => setAuditEnabled(v)} />
            </Stack>
          </Stack>

          <Grid container spacing={1.5} sx={{ mb: 1.5 }}>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Dev base URL"
                value={devBaseUrl}
                onChange={(e) => setDevBaseUrl(e.target.value)}
                placeholder="https://your-dev-site.web.app"
                error={Boolean(devBaseUrl) && !devUrlOk}
                helperText={Boolean(devBaseUrl) && !devUrlOk ? "Invalid URL" : "Example: https://stop-test-8025f.web.app"}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Prod base URL"
                value={prodBaseUrl}
                onChange={(e) => setProdBaseUrl(e.target.value)}
                placeholder="https://your-prod-site.web.app"
                error={Boolean(prodBaseUrl) && !prodUrlOk}
                helperText={Boolean(prodBaseUrl) && !prodUrlOk ? "Invalid URL" : "Example: https://onestop-f493a.web.app"}
              />
            </Grid>
          </Grid>

          <Stack direction={{ xs: "column", md: "row" }} gap={1} justifyContent="space-between" sx={{ mb: 1.5 }}>
            <Stack direction="row" gap={1} flexWrap="wrap">
              <Button size="small" variant="text" onClick={() => setDevBaseUrl(window.location.origin)} disabled={typeof window === "undefined"}>
                Use current as Dev
              </Button>
              <Button
                size="small"
                variant="text"
                onClick={() => {
                  setDevBaseUrl("")
                  setProdBaseUrl("")
                }}
              >
                Clear
              </Button>
            </Stack>
            <Stack direction="row" gap={1} flexWrap="wrap">
              <Chip size="small" variant="outlined" label={opsCatalog?.ops?.executionEnabled ? "Execution enabled" : "Execution disabled"} />
              <Chip size="small" variant="outlined" label={`Approvals ${String(opsCatalog?.ops?.approvalsRequired?.dev ?? "1")}/${String(opsCatalog?.ops?.approvalsRequired?.prod ?? "1")}`} />
              <Chip size="small" variant="outlined" label={opsCatalog?.ops?.allowSelfApprove ? "Self approve on" : "Self approve off"} />
            </Stack>
          </Stack>

          {configLoading ? (
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
              Loading shared Ops config...
            </Typography>
          ) : null}
          {configMessage ? (
            <Typography variant="caption" color={configMessage.includes("saved") ? "text.secondary" : "error"} sx={{ display: "block", mb: 1 }}>
              {configMessage}
            </Typography>
          ) : null}

          <Grid container spacing={1.5}>
            <Grid item xs={12} md={4}>
              <Typography fontWeight={700} sx={{ mb: 0.75 }}>Deploy targets</Typography>
              <Stack gap={0.75}>
                {(opsCatalog?.services || []).map((service: any) => (
                  <Typography key={String(service?.key || "")} variant="body2" color="text.secondary">
                    {String(service?.label || service?.key || "")}: {String(service?.buildCommand || "")} {"->"} {String(service?.deployOnly || "")}
                  </Typography>
                ))}
              </Stack>
            </Grid>
            <Grid item xs={12} md={4}>
              <Typography fontWeight={700} sx={{ mb: 0.75 }}>Test URLs</Typography>
              <Stack gap={0.75}>
                <Typography variant="body2" color="text.secondary">Main Site: {catalogUrls.dev.mainSite || "Not set"}</Typography>
                <Typography variant="body2" color="text.secondary">App: {catalogUrls.dev.app || "Not set"}</Typography>
                <Typography variant="body2" color="text.secondary">Admin: {catalogUrls.dev.admin || "Not set"}</Typography>
                <Typography variant="body2" color="text.secondary">Mobile: {catalogUrls.dev.mobile || "Not set"}</Typography>
                <Typography variant="body2" color="text.secondary">API: {catalogUrls.dev.apiVersion || "Not set"}</Typography>
              </Stack>
            </Grid>
            <Grid item xs={12} md={4}>
              <Typography fontWeight={700} sx={{ mb: 0.75 }}>Production URLs</Typography>
              <Stack gap={0.75}>
                <Typography variant="body2" color="text.secondary">Main Site: {catalogUrls.prod.mainSite || "Not set"}</Typography>
                <Typography variant="body2" color="text.secondary">App: {catalogUrls.prod.app || "Not set"}</Typography>
                <Typography variant="body2" color="text.secondary">Admin: {catalogUrls.prod.admin || "Not set"}</Typography>
                <Typography variant="body2" color="text.secondary">Mobile: {catalogUrls.prod.mobile || "Not set"}</Typography>
                <Typography variant="body2" color="text.secondary">API: {catalogUrls.prod.apiVersion || "Not set"}</Typography>
              </Stack>
            </Grid>
            <Grid item xs={12} md={4}>
              <Typography fontWeight={700} sx={{ mb: 0.75 }}>Firebase</Typography>
              <Stack gap={0.75}>
                <Typography variant="body2" color="text.secondary">
                  Test: {opsCatalog?.firebase?.dev?.projectId || "Not set"} / target {opsCatalog?.firebase?.dev?.hostingTarget || "Not set"}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Sites: main {opsCatalog?.firebase?.dev?.sites?.mainSite || "Not set"}, app {opsCatalog?.firebase?.dev?.sites?.app || "Not set"}, admin {opsCatalog?.firebase?.dev?.sites?.admin || "Not set"}, mobile {opsCatalog?.firebase?.dev?.sites?.mobile || "Not set"}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Prod: {opsCatalog?.firebase?.prod?.projectId || "Not set"} / target {opsCatalog?.firebase?.prod?.hostingTarget || "Not set"}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Sites: main {opsCatalog?.firebase?.prod?.sites?.mainSite || "Not set"}, app {opsCatalog?.firebase?.prod?.sites?.app || "Not set"}, admin {opsCatalog?.firebase?.prod?.sites?.admin || "Not set"}, mobile {opsCatalog?.firebase?.prod?.sites?.mobile || "Not set"}
                </Typography>
                <Typography variant="body2" color="text.secondary">Functions region: {opsCatalog?.firebase?.functionsRegion || "Not set"}</Typography>
              </Stack>
            </Grid>
            <Grid item xs={12} md={4}>
              <Typography fontWeight={700} sx={{ mb: 0.75 }}>GitHub</Typography>
              <Stack gap={0.75}>
                <Typography variant="body2" color="text.secondary">
                  Repo: {opsCatalog?.github?.owner && opsCatalog?.github?.repo ? `${opsCatalog.github.owner}/${opsCatalog.github.repo}` : "Not set"}
                </Typography>
                <Typography variant="body2" color="text.secondary">Workflow: {opsCatalog?.github?.workflow || "Not set"}</Typography>
                <Typography variant="body2" color="text.secondary">Default ref: {opsCatalog?.github?.ref || "main"}</Typography>
                <Typography variant="body2" color="text.secondary">
                  Download latest: {opsCatalog?.github?.downloadLatestConfigured ? "Configured" : "Missing config"}
                </Typography>
              </Stack>
            </Grid>
            <Grid item xs={12} md={4}>
              <Typography fontWeight={700} sx={{ mb: 0.75 }}>Checks</Typography>
              <Stack gap={0.75}>
                {healthChecks.map((check) => (
                  <Stack key={check.label} direction="row" justifyContent="space-between" gap={1}>
                    <Typography variant="body2" color="text.secondary">{check.label}</Typography>
                    {renderStatusChip(check.result)}
                  </Stack>
                ))}
              </Stack>
            </Grid>
          </Grid>
        </CardContent>
      </Card>
    </Stack>
  )

  const tabBodyPadding = { px: { xs: 2, md: 2.5 }, pb: 2, pt: 2 } as const

  const renderScrollableTabBody = (children: React.ReactNode) => (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        minHeight: 0,
        height: "100%",
        overflow: "hidden",
      }}
    >
      <Box
        sx={{
          ...tabBodyPadding,
          flex: 1,
          minHeight: 0,
          overflow: "auto",
        }}
      >
        {children}
      </Box>
    </Box>
  )

  return (
    <AdminPageShell title="Ops" sx={{ height: "100%" }}>
      <AdminSectionCard flush sx={{ flex: 1 }}>
        <CollapsibleTabHeader
          layout="dataHeaderGap"
          tabs={opsHeaderTabs}
          activeTab={activeTabIndex}
          onTabChange={handleOpsTabChange}
          isExpanded={isTabsExpanded}
          onToggleExpanded={() => setIsTabsExpanded((v) => !v)}
        />

        <Box sx={{ flexGrow: 1, overflow: "auto", width: "100%", minHeight: 0 }}>
          {opsHeaderTabs.map((row) => (
            <Box
              key={row.slug}
              sx={{
                display: tab === row.slug ? "flex" : "none",
                flexDirection: "column",
                flex: 1,
                height: "100%",
                minHeight: 0,
                overflow: "hidden",
              }}
            >
              {row.slug === "releaseDeployments"
                ? renderScrollableTabBody(
                    <OpsReleaseDeployments
                      actor={actor}
                      devBaseUrl={devBaseUrl}
                      prodBaseUrl={prodBaseUrl}
                      devFrontend={devFrontend.data}
                      devApi={devApi.data}
                      prodFrontend={prodFrontend.data}
                      prodApi={prodApi.data}
                    />,
                  )
                : null}

              {row.slug === "integrations" ? renderScrollableTabBody(<OpsIntegrations />) : null}

              {row.slug === "bugReports" ? (
                <Box sx={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, height: "100%" }}>
                  <BugReportsPanel embedded />
                </Box>
              ) : null}

              {row.slug === "authEmails" && canManageAuthEmails ? renderScrollableTabBody(<OpsAuthEmails />) : null}

              {row.slug === "git" ? renderScrollableTabBody(<OpsGitCode />) : null}

              {row.slug === "overview" ? renderScrollableTabBody(overviewContent) : null}
            </Box>
          ))}
        </Box>
      </AdminSectionCard>
    </AdminPageShell>
  )
}
