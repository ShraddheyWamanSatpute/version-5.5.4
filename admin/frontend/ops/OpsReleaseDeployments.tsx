import React from "react"
import {
  Box,
  Button,
  Chip,
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Stack,
  Typography,
} from "@mui/material"
import ContentCopyIcon from "@mui/icons-material/ContentCopy"
import RefreshIcon from "@mui/icons-material/Refresh"
import { adminGet, adminPush, adminSet, adminSubscribe } from "../shared/adminStore"
import { useAdmin } from "../../backend/context/AdminContext"
import DataHeader from "../../../app/frontend/components/reusable/DataHeader"
import CRUDModal from "../../../app/frontend/components/reusable/CRUDModal"
import type { CRUDModalFormRef } from "../../../app/frontend/components/reusable/CRUDModal"
import { authedFetch } from "./opsApi"
import type { OpsEnvironmentKey, OpsServiceKey, VersionPayload } from "./opsTypes"
import OpsReleaseDeploymentCRUDForm, { type OpsReleaseDeploymentFormValues } from "./forms/OpsReleaseDeploymentCRUDForm"

type UnifiedRelease = {
  id: string
  sourceCollection: "releases" | "deployments"
  version?: string
  gitSha?: string
  notes?: string
  createdAt: number
  deployTime?: number
  buildTime?: string
  environment?: OpsEnvironmentKey
  service?: OpsServiceKey
  baseUrl?: string
  source?: string
  actionId?: string
  deploymentId?: string
  executionUrl?: string
  actor?: {
    uid?: string
    email?: string
  }
  jiraKeys?: string[]
  branchName?: string
  branchLabel?: string
  branchGroup?: string
  branchType?: string
}

type GitHubBranchRow = { name: string; sha: string | null; fullSha: string | null }

type GitBranchMeta = {
  branchName: string
  displayName?: string
  branchType?: string
  groupName?: string
  notes?: string
  linkedReleaseIds?: string[]
}

type GitHubBranchesResponse = {
  ok: boolean
  branches?: GitHubBranchRow[]
  error?: string
}

function normalizeBaseUrl(raw: string): string {
  const s = String(raw || "").trim()
  if (!s) return ""
  return s.replace(/\/+$/, "")
}

function toPascalCase(value: string) {
  return String(value || "")
    .trim()
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ")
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

function toUnifiedFromDeployments(val: any): UnifiedRelease[] {
  const entries = Object.entries(val || {}) as Array<[string, any]>
  return entries
    .map(([id, raw]) => ({
      id,
      sourceCollection: "deployments" as const,
      environment: (raw?.environment || "dev") as OpsEnvironmentKey,
      service: (raw?.service || "frontend") as OpsServiceKey,
      baseUrl: raw?.baseUrl ? String(raw.baseUrl) : undefined,
      version: raw?.version ? String(raw.version) : undefined,
      gitSha: raw?.gitSha ? String(raw.gitSha) : undefined,
      buildTime: raw?.buildTime ? String(raw.buildTime) : undefined,
      deployTime: raw?.deployTime ? Number(raw.deployTime) : undefined,
      createdAt: Number(raw?.createdAt || 0),
      source: raw?.source ? String(raw.source) : undefined,
      actionId: raw?.actionId ? String(raw.actionId) : undefined,
      executionUrl: raw?.executionUrl ? String(raw.executionUrl) : undefined,
      actor: raw?.actor || undefined,
      notes: raw?.notes ? String(raw.notes) : undefined,
      jiraKeys: Array.isArray(raw?.jiraKeys) ? raw.jiraKeys.map((k: any) => String(k || "").trim()).filter(Boolean) : undefined,
    }))
    .filter((row) => row.createdAt)
}

function toUnifiedFromReleases(val: any): UnifiedRelease[] {
  const entries = Object.entries(val || {}) as Array<[string, any]>
  return entries
    .map(([id, raw]) => ({
      id,
      sourceCollection: "releases" as const,
      version: raw?.version ? String(raw.version) : undefined,
      gitSha: raw?.gitSha ? String(raw.gitSha) : undefined,
      notes: raw?.notes ? String(raw.notes) : undefined,
      createdAt: Number(raw?.createdAt || 0),
      deployTime: raw?.deployTime ? Number(raw.deployTime) : undefined,
      buildTime: raw?.buildTime ? String(raw.buildTime) : undefined,
      environment: raw?.environment ? (String(raw.environment) as OpsEnvironmentKey) : undefined,
      service: raw?.service ? (String(raw.service) as OpsServiceKey) : undefined,
      baseUrl: raw?.baseUrl ? String(raw.baseUrl) : undefined,
      source: raw?.source ? String(raw.source) : undefined,
      actionId: raw?.actionId ? String(raw.actionId) : undefined,
      deploymentId: raw?.deploymentId ? String(raw.deploymentId) : undefined,
      executionUrl: raw?.executionUrl ? String(raw.executionUrl) : undefined,
      actor: raw?.actor || undefined,
      jiraKeys: Array.isArray(raw?.jiraKeys) ? raw.jiraKeys.map((k: any) => String(k || "").trim()).filter(Boolean) : undefined,
      branchName: raw?.branchName ? String(raw.branchName) : undefined,
      branchLabel: raw?.branchLabel ? String(raw.branchLabel) : undefined,
      branchGroup: raw?.branchGroup ? String(raw.branchGroup) : undefined,
      branchType: raw?.branchType ? String(raw.branchType) : undefined,
    }))
    .filter((row) => row.version || row.gitSha || row.notes)
}

function envChipColor(env?: OpsEnvironmentKey) {
  return env === "prod" ? "error" : "info"
}

function serviceChipColor(service?: OpsServiceKey) {
  if (service === "api") return "warning"
  if (service === "all") return "secondary"
  if (service === "admin") return "primary"
  return "success"
}

export default function OpsReleaseDeployments({
  actor,
  devBaseUrl,
  prodBaseUrl,
  devFrontend,
  devApi,
  prodFrontend,
  prodApi,
}: {
  actor: { uid?: string; email?: string }
  devBaseUrl: string
  prodBaseUrl: string
  devFrontend?: VersionPayload
  devApi?: VersionPayload
  prodFrontend?: VersionPayload
  prodApi?: VersionPayload
}) {
  const { state } = useAdmin()
  const userAny = state.user as any
  const isAdmin = Boolean(userAny?.isAdmin)
  const opsPerms = (userAny?.adminStaff?.permissions?.ops || userAny?.adminStaff?.permissions?.Ops || null) as any
  const canRequest = isAdmin || Boolean(opsPerms?.request)

  const formRef = React.useRef<CRUDModalFormRef | null>(null)

  const [releases, setReleases] = React.useState<UnifiedRelease[]>([])
  const [loading, setLoading] = React.useState(true)
  const [crudOpen, setCrudOpen] = React.useState(false)
  const [filtersExpanded, setFiltersExpanded] = React.useState(false)
  const [query, setQuery] = React.useState("")
  const [environments, setEnvironments] = React.useState<string[]>([])
  const [services, setServices] = React.useState<string[]>([])
  const [sources, setSources] = React.useState<string[]>([])
  const [saving, setSaving] = React.useState(false)
  const [actionMessage, setActionMessage] = React.useState<string | null>(null)
  const [jiraBaseUrl, setJiraBaseUrl] = React.useState<string>("")
  const [branchMeta, setBranchMeta] = React.useState<Record<string, GitBranchMeta>>({})
  const [gitBranches, setGitBranches] = React.useState<GitHubBranchRow[]>([])
  const [changelogOpen, setChangelogOpen] = React.useState(false)
  const [changelogLoading, setChangelogLoading] = React.useState(false)
  const [changelogError, setChangelogError] = React.useState<string | null>(null)
  const [changelog, setChangelog] = React.useState<any>(null)
  const [selectedRelease, setSelectedRelease] = React.useState<UnifiedRelease | null>(null)

  const loadAll = React.useCallback(async () => {
    setLoading(true)
    try {
      const [deploymentsVal, releasesVal, jiraVal] = await Promise.all([
        adminGet("admin/ops/deployments"),
        adminGet("admin/ops/releases"),
        adminGet("admin/ops/providers/jira/config/baseUrl"),
      ])

      const merged = [...toUnifiedFromReleases(releasesVal), ...toUnifiedFromDeployments(deploymentsVal)].sort(
        (a, b) => (b.deployTime || b.createdAt || 0) - (a.deployTime || a.createdAt || 0),
      )

      setReleases(merged)
      setJiraBaseUrl(String(jiraVal || ""))
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    let deploymentValue: any = {}
    let releaseValue: any = {}

    const recompute = () => {
      const merged = [...toUnifiedFromReleases(releaseValue), ...toUnifiedFromDeployments(deploymentValue)].sort(
        (a, b) => (b.deployTime || b.createdAt || 0) - (a.deployTime || a.createdAt || 0),
      )
      setReleases(merged)
      setLoading(false)
    }

    const unsubDeployments = adminSubscribe("admin/ops/deployments", (val) => {
      deploymentValue = val || {}
      recompute()
    })

    const unsubReleases = adminSubscribe("admin/ops/releases", (val) => {
      releaseValue = val || {}
      recompute()
    })

    const unsubJira = adminSubscribe("admin/ops/providers/jira/config/baseUrl", (val) => {
      setJiraBaseUrl(String(val || ""))
    })

    const unsubBranchMeta = adminSubscribe("admin/ops/github/branchMeta", (val) => {
      setBranchMeta((val || {}) as Record<string, GitBranchMeta>)
    })

    return () => {
      unsubDeployments()
      unsubReleases()
      unsubJira()
      unsubBranchMeta()
    }
  }, [])

  React.useEffect(() => {
    let active = true
    authedFetch("/github/branches?per_page=100", { method: "GET" })
      .then((response) => {
        if (!active) return
        const data = response as GitHubBranchesResponse
        if (data?.ok) {
          setGitBranches(Array.isArray(data.branches) ? data.branches : [])
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const prefillOptions = React.useMemo(
    () =>
      [
        {
          label: "Dev frontend",
          payload: devFrontend,
          environment: "dev" as OpsEnvironmentKey,
          service: "app" as OpsServiceKey,
          baseUrl: devBaseUrl,
        },
        {
          label: "Dev API",
          payload: devApi,
          environment: "dev" as OpsEnvironmentKey,
          service: "api" as OpsServiceKey,
          baseUrl: devBaseUrl,
        },
        {
          label: "Prod frontend",
          payload: prodFrontend,
          environment: "prod" as OpsEnvironmentKey,
          service: "app" as OpsServiceKey,
          baseUrl: prodBaseUrl,
        },
        {
          label: "Prod API",
          payload: prodApi,
          environment: "prod" as OpsEnvironmentKey,
          service: "api" as OpsServiceKey,
          baseUrl: prodBaseUrl,
        },
      ].filter((option) => option.payload?.version || option.payload?.gitSha || option.payload?.buildTime),
    [devApi, devBaseUrl, devFrontend, prodApi, prodBaseUrl, prodFrontend],
  )

  const filteredReleases = React.useMemo(() => {
    return releases.filter((release) => {
      if (environments.length && !environments.includes(String(release.environment || ""))) return false
      if (services.length && !services.includes(String(release.service || ""))) return false
      if (sources.length && !sources.includes(String(release.sourceCollection))) return false
      if (query.trim()) {
        const q = query.trim().toLowerCase()
        const fields = [
          release.version,
          release.gitSha,
          release.baseUrl,
          release.source,
          release.notes,
          release.actionId,
          release.executionUrl,
          release.actor?.email,
          release.environment,
          release.service,
          ...(release.jiraKeys || []),
        ]
        if (!fields.some((value) => String(value || "").toLowerCase().includes(q))) return false
      }
      return true
    })
  }, [environments, query, releases, services, sources])

  const handleSave = async (values: OpsReleaseDeploymentFormValues) => {
    setSaving(true)
    setActionMessage(null)
    try {
      const at = Date.now()
      const node = await adminPush("admin/ops/releases")
      await adminSet(`admin/ops/releases/${node.key}`, {
        version: values.version || null,
        gitSha: values.gitSha || null,
        environment: values.environment,
        service: values.service,
        branchName: values.branchName || null,
        branchLabel: values.branchLabel || null,
        branchGroup: values.branchGroup || null,
        branchType: values.branchType || null,
        baseUrl: normalizeBaseUrl(values.baseUrl) || null,
        buildTime: values.buildTime || null,
        deployTime: at,
        createdAt: at,
        source: "manual",
        actor: actor || null,
        notes: values.notes || null,
      })
      setCrudOpen(false)
    } finally {
      setSaving(false)
    }
  }

  const branchOptions = React.useMemo(
    () =>
      gitBranches
        .map((branch) => {
          const meta = branchMeta[encodeURIComponent(branch.name)] || null
          return {
            name: branch.name,
            label: meta?.displayName || branch.name,
            groupName: meta?.groupName,
            branchType: meta?.branchType,
          }
        })
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" })),
    [branchMeta, gitBranches],
  )

  const requestRollback = async (release: UnifiedRelease) => {
    if (!canRequest || !release.environment || !release.service) return
    setActionMessage(null)
    try {
      await authedFetch("/actions/request", {
        method: "POST",
        body: JSON.stringify({
          environment: release.environment,
          service: release.service,
          desired: {
            version: release.version || "",
            gitSha: release.gitSha || "",
            notes: `Rollback requested from release ${release.id}${release.notes ? ` | ${release.notes}` : ""}`,
          },
        }),
      })
      setActionMessage(`Rollback request created for release ${release.id}.`)
    } catch (e: any) {
      setActionMessage(e?.message || "Failed to request rollback")
    }
  }

  const openChangelog = async (release: UnifiedRelease) => {
    setSelectedRelease(release)
    setChangelogOpen(true)
    setChangelogLoading(true)
    setChangelogError(null)
    setChangelog(null)
    try {
      const v = await adminGet(`admin/ops/changelogs/${release.id}`)
      setChangelog(v || null)
    } catch (e: any) {
      setChangelogError(e?.message || "Failed to load changelog")
    } finally {
      setChangelogLoading(false)
    }
  }

  return (
    <Box>
      <DataHeader
        showDateControls={false}
        showDateTypeSelector={false}
        searchTerm={query}
        onSearchChange={setQuery}
        searchPlaceholder="Search version, sha, action, Jira, environment, service..."
        filters={[
          {
            label: "Environment",
            options: [
              { id: "dev", name: "Dev" },
              { id: "prod", name: "Prod" },
            ],
            selectedValues: environments.map((value) => toPascalCase(value)),
            onSelectionChange: (values) => setEnvironments(values.map((value) => value.toLowerCase())),
          },
          {
            label: "Service",
            options: [
              { id: "main-site", name: "Main Site" },
              { id: "app", name: "App" },
              { id: "admin", name: "Admin" },
              { id: "mobile", name: "Mobile" },
              { id: "api", name: "Api" },
              { id: "all", name: "All" },
            ],
            selectedValues: services.map((value) => (value === "main-site" ? "Main Site" : toPascalCase(value))),
            onSelectionChange: (values) =>
              setServices(
                values.map((value) => {
                  const normalized = value.toLowerCase()
                  if (normalized === "main site") return "main-site"
                  return normalized as string
                }),
              ),
          },
          {
            label: "Source",
            options: [
              { id: "releases", name: "Releases" },
              { id: "deployments", name: "Deployments" },
            ],
            selectedValues: sources.map((value) => toPascalCase(value)),
            onSelectionChange: (values) => setSources(values.map((value) => value.toLowerCase())),
          },
        ]}
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded((v) => !v)}
        onCreateNew={() => setCrudOpen(true)}
        createButtonLabel="Create release"
        additionalButtons={[
          {
            label: "Refresh",
            icon: <RefreshIcon />,
            onClick: () => {
              void loadAll()
            },
          },
        ]}
      />

      {actionMessage ? (
        <Typography variant="body2" color={actionMessage.includes("created") ? "text.secondary" : "error"} sx={{ mb: 1.5 }}>
          {actionMessage}
        </Typography>
      ) : null}

      {loading ? (
        <Typography variant="body2" color="text.secondary">
          Loading...
        </Typography>
      ) : filteredReleases.length === 0 ? (
        <Typography variant="body2" color="text.secondary">
          No releases found.
        </Typography>
      ) : (
        <Stack gap={1.25}>
          {filteredReleases.slice(0, 200).map((release) => (
            <Box key={`${release.sourceCollection}-${release.id}`} sx={{ p: 1.25, border: "1px solid", borderColor: "divider", borderRadius: 1.5 }}>
              <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" gap={1} alignItems={{ xs: "stretch", md: "center" }}>
                <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
                  {release.environment ? <Chip size="small" color={envChipColor(release.environment)} label={release.environment.toUpperCase()} /> : null}
                  {release.service ? <Chip size="small" color={serviceChipColor(release.service)} label={release.service.toUpperCase()} /> : null}
                  {release.version ? <Chip size="small" variant="outlined" label={`v ${release.version}`} /> : null}
                  {release.gitSha ? <Chip size="small" variant="outlined" label={`sha ${release.gitSha}`} /> : null}
                  {release.sourceCollection ? <Chip size="small" variant="outlined" label={release.sourceCollection} /> : null}
                  {release.branchLabel || release.branchName ? <Chip size="small" variant="outlined" label={release.branchLabel || release.branchName || ""} /> : null}
                  {release.branchType ? <Chip size="small" variant="outlined" label={release.branchType} /> : null}
                  {release.branchGroup ? <Chip size="small" variant="outlined" label={release.branchGroup} /> : null}
                  {Array.isArray(release.jiraKeys) && release.jiraKeys.length
                    ? release.jiraKeys.slice(0, 5).map((key) => (
                        <Chip
                          key={`${release.id}-${key}`}
                          size="small"
                          variant="outlined"
                          label={key}
                          onClick={
                            jiraBaseUrl
                              ? () => window.open(`${jiraBaseUrl.replace(/\/+$/, "")}/browse/${encodeURIComponent(key)}`, "_blank", "noopener,noreferrer")
                              : undefined
                          }
                        />
                      ))
                    : null}
                </Stack>
                <Typography variant="caption" color="text.secondary">
                  {new Date(release.deployTime || release.createdAt).toLocaleString()}
                  {release.actor?.email ? ` | ${release.actor.email}` : ""}
                </Typography>
              </Stack>

              <Stack direction={{ xs: "column", md: "row" }} gap={1} justifyContent="space-between" alignItems={{ xs: "stretch", md: "center" }} sx={{ mt: 1 }}>
                <Box>
                  <Typography fontWeight={900}>{release.version || "Unversioned release"}</Typography>
                  {release.baseUrl ? (
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>
                      {release.baseUrl}
                    </Typography>
                  ) : null}
                  {release.branchName && release.branchLabel !== release.branchName ? (
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>
                      Branch: {release.branchName}
                    </Typography>
                  ) : null}
                  {release.buildTime ? (
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>
                      Build time: {release.buildTime}
                    </Typography>
                  ) : null}
                </Box>

                <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="flex-end" alignItems="center">
                  <Button size="small" variant="text" onClick={() => openChangelog(release)}>
                    View changelog
                  </Button>
                  {release.gitSha ? (
                    <>
                      <Typography variant="body2" sx={{ fontFamily: "monospace" }}>
                        {release.gitSha}
                      </Typography>
                      <IconButton size="small" onClick={() => copyToClipboard(release.gitSha || "")}>
                        <ContentCopyIcon fontSize="inherit" />
                      </IconButton>
                    </>
                  ) : null}
                  {canRequest && release.version && release.gitSha && release.environment && release.service ? (
                    <Button size="small" variant="outlined" onClick={() => requestRollback(release)}>
                      Request rollback
                    </Button>
                  ) : null}
                </Stack>
              </Stack>

              {release.notes ? (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, whiteSpace: "pre-wrap" }}>
                  {release.notes}
                </Typography>
              ) : null}
              {release.actionId || release.deploymentId || release.executionUrl ? (
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
                  {release.actionId ? `Action ${release.actionId}` : ""}
                  {release.actionId && release.deploymentId ? " | " : ""}
                  {release.deploymentId ? `Deployment ${release.deploymentId}` : ""}
                  {release.executionUrl ? ` | ${release.executionUrl}` : ""}
                </Typography>
              ) : null}
            </Box>
          ))}
        </Stack>
      )}

      <CRUDModal
        open={crudOpen}
        onClose={() => setCrudOpen(false)}
        title="Create release"
        mode="create"
        onSave={() => formRef.current?.submit()}
        saveButtonText="Save"
        loading={saving}
      >
        <OpsReleaseDeploymentCRUDForm
          ref={formRef}
          devBaseUrl={devBaseUrl}
          prodBaseUrl={prodBaseUrl}
          prefills={prefillOptions}
          branches={branchOptions}
          onSave={handleSave}
        />
      </CRUDModal>

      <Dialog open={changelogOpen} onClose={() => setChangelogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>Changelog {selectedRelease?.version ? `| ${selectedRelease.version}` : ""}</DialogTitle>
        <DialogContent>
          {changelogLoading ? (
            <Typography variant="body2" color="text.secondary">
              Loading...
            </Typography>
          ) : changelogError ? (
            <Typography variant="body2" color="error">
              {changelogError}
            </Typography>
          ) : !changelog ? (
            <Typography variant="body2" color="text.secondary">
              No changelog found for this release yet.
            </Typography>
          ) : (
            <Stack gap={2}>
              <Box>
                <Typography fontWeight={900} sx={{ mb: 0.5 }}>
                  Jira issues
                </Typography>
                {Array.isArray(changelog.issues) && changelog.issues.length ? (
                  <Stack gap={0.75}>
                    {changelog.issues.slice(0, 50).map((issue: any) => (
                      <Typography key={String(issue.key)} variant="body2">
                        <strong>{String(issue.key)}</strong>
                        {issue.status ? ` | ${String(issue.status)}` : ""}
                        {issue.summary ? ` | ${String(issue.summary)}` : ""}
                      </Typography>
                    ))}
                  </Stack>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    No issues linked.
                  </Typography>
                )}
              </Box>

              <Divider />

              <Box>
                <Typography fontWeight={900} sx={{ mb: 0.5 }}>
                  Commits
                </Typography>
                {Array.isArray(changelog.commits) && changelog.commits.length ? (
                  <Stack gap={0.75}>
                    {changelog.commits.slice(0, 50).map((commit: any, index: number) => (
                      <Typography key={`${String(commit.sha || "c")}-${index}`} variant="body2" sx={{ fontFamily: "monospace" }}>
                        {String(commit.sha || "").slice(0, 8)}{" "}
                        <span style={{ fontFamily: "inherit" }}>{String(commit.message || "").split("\\n")[0]}</span>
                      </Typography>
                    ))}
                  </Stack>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    No commits recorded.
                  </Typography>
                )}
              </Box>
            </Stack>
          )}
        </DialogContent>
      </Dialog>
    </Box>
  )
}
