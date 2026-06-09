import React from "react"
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  Link,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material"
import DownloadIcon from "@mui/icons-material/Download"
import EditIcon from "@mui/icons-material/Edit"
import OpenInNewIcon from "@mui/icons-material/OpenInNew"
import RefreshIcon from "@mui/icons-material/Refresh"
import CompareArrowsIcon from "@mui/icons-material/CompareArrows"
import { adminRootUpdate, adminSet, adminSubscribe } from "../shared/adminStore"
import { authedBlobFetch, authedFetch } from "./opsApi"
import OpsActions from "./OpsActions"

type GitHubBranchRow = { name: string; sha: string | null; fullSha: string | null }

type GitHubBranchesResponse = {
  ok: boolean
  configured?: boolean
  owner?: string
  repo?: string
  defaultRef?: string
  branches?: GitHubBranchRow[]
  error?: string
}

type GitHubCompareResponse = {
  ok: boolean
  html_url?: string | null
  status?: string | null
  ahead_by?: number
  behind_by?: number
  total_commits?: number
  files?: Array<{ filename: string; status: string; additions: number; deletions: number }>
  error?: string
}

type GitHubStatus = {
  configured: boolean
  owner: string | null
  repo: string | null
  lastError?: null | { at: number; message: string }
}

type OpsGitRepoSettings = {
  repoAlias?: string
  repoUrl?: string
  notes?: string
}

type BranchType = "version" | "update"

type GitBranchMeta = {
  branchName: string
  displayName?: string
  branchType?: BranchType
  groupName?: string
  notes?: string
  linkedReleaseIds?: string[]
  updatedAt?: number
  updatedByEmail?: string
}

type ReleaseOption = {
  id: string
  version: string
  branchName?: string
  branchLabel?: string
}

type BranchEditorState = {
  branchName: string
  displayName: string
  branchType: BranchType
  groupName: string
  notes: string
  linkedReleaseIds: string[]
}

function branchMetaKey(branchName: string) {
  return encodeURIComponent(String(branchName || "").trim())
}

function normalizeRepoUrl(raw: string) {
  return String(raw || "").trim().replace(/\/+$/, "")
}

function toReleaseOptions(value: any): ReleaseOption[] {
  return Object.entries(value || {})
    .map(([id, raw]: any) => ({
      id,
      version: String(raw?.version || "").trim(),
      branchName: raw?.branchName ? String(raw.branchName) : undefined,
      branchLabel: raw?.branchLabel ? String(raw.branchLabel) : undefined,
    }))
    .filter((row) => row.version)
    .sort((a, b) => a.version.localeCompare(b.version, undefined, { numeric: true, sensitivity: "base" }))
}

function chipColor(branchType?: BranchType) {
  return branchType === "version" ? "primary" : "secondary"
}

export default function OpsGitCode() {
  const [status, setStatus] = React.useState<GitHubStatus | null>(null)
  const [defaultRef, setDefaultRef] = React.useState("main")
  const [downloadRef, setDownloadRef] = React.useState("")
  const [branches, setBranches] = React.useState<GitHubBranchRow[]>([])
  const [branchMeta, setBranchMeta] = React.useState<Record<string, GitBranchMeta>>({})
  const [releaseOptions, setReleaseOptions] = React.useState<ReleaseOption[]>([])
  const [repoSettings, setRepoSettings] = React.useState<OpsGitRepoSettings>({})
  const [branchesLoading, setBranchesLoading] = React.useState(false)
  const [branchesError, setBranchesError] = React.useState<string | null>(null)
  const [repoSaving, setRepoSaving] = React.useState(false)
  const [repoMessage, setRepoMessage] = React.useState<string | null>(null)

  const [compareBase, setCompareBase] = React.useState("")
  const [compareHead, setCompareHead] = React.useState("")
  const [compareResult, setCompareResult] = React.useState<GitHubCompareResponse | null>(null)
  const [compareLoading, setCompareLoading] = React.useState(false)
  const [compareError, setCompareError] = React.useState<string | null>(null)

  const [downloadWorking, setDownloadWorking] = React.useState(false)
  const [downloadError, setDownloadError] = React.useState<string | null>(null)
  const [branchQuery, setBranchQuery] = React.useState("")
  const [branchTypeFilter, setBranchTypeFilter] = React.useState<string>("all")
  const [branchGroupFilter, setBranchGroupFilter] = React.useState<string>("all")
  const [editorOpen, setEditorOpen] = React.useState(false)
  const [editorSaving, setEditorSaving] = React.useState(false)
  const [editorMessage, setEditorMessage] = React.useState<string | null>(null)
  const [editorState, setEditorState] = React.useState<BranchEditorState | null>(null)

  const loadStatus = React.useCallback(async () => {
    try {
      const [st, cfg] = await Promise.all([
        authedFetch("/github/status", { method: "GET" }) as Promise<GitHubStatus>,
        authedFetch("/config", { method: "GET" }) as Promise<any>,
      ])
      setStatus(st)
      const refValue = cfg?.catalog?.github?.ref
      if (typeof refValue === "string" && refValue) {
        setDefaultRef(refValue)
        setDownloadRef((cur) => (cur ? cur : refValue))
        setCompareBase((cur) => (cur ? cur : refValue))
      }
    } catch {
      setStatus({ configured: false, owner: null, repo: null })
    }
  }, [])

  React.useEffect(() => {
    loadStatus()
  }, [loadStatus])

  React.useEffect(() => {
    const unsubRepo = adminSubscribe("admin/ops/github/settings", (val) => {
      setRepoSettings((val || {}) as OpsGitRepoSettings)
    })
    const unsubMeta = adminSubscribe("admin/ops/github/branchMeta", (val) => {
      setBranchMeta((val || {}) as Record<string, GitBranchMeta>)
    })
    const unsubReleases = adminSubscribe("admin/ops/releases", (val) => {
      setReleaseOptions(toReleaseOptions(val))
    })

    return () => {
      unsubRepo()
      unsubMeta()
      unsubReleases()
    }
  }, [])

  const loadBranches = async () => {
    setBranchesLoading(true)
    setBranchesError(null)
    try {
      const r = (await authedFetch("/github/branches?per_page=100", { method: "GET" })) as GitHubBranchesResponse
      if (!r?.ok) throw new Error(r?.error || "Failed")
      setBranches(r.branches || [])
      if (r.defaultRef && !downloadRef) setDownloadRef(r.defaultRef)
    } catch (e: any) {
      setBranchesError(e?.message || "Failed to load branches")
      setBranches([])
    } finally {
      setBranchesLoading(false)
    }
  }

  const runCompare = async () => {
    setCompareLoading(true)
    setCompareError(null)
    setCompareResult(null)
    try {
      const qs = new URLSearchParams({ base: compareBase.trim(), head: compareHead.trim() })
      const r = (await authedFetch(`/github/compare?${qs.toString()}`, { method: "GET" })) as GitHubCompareResponse
      if (!r?.ok) throw new Error(r?.error || "Compare failed")
      setCompareResult(r)
    } catch (e: any) {
      setCompareError(e?.message || "Compare failed")
    } finally {
      setCompareLoading(false)
    }
  }

  const downloadZip = async () => {
    const branchRef = downloadRef.trim() || defaultRef
    setDownloadWorking(true)
    setDownloadError(null)
    try {
      const { blob, contentDisposition } = await authedBlobFetch(`/github/downloadLatest?ref=${encodeURIComponent(branchRef)}`)
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      const m = /filename="?([^";]+)"?/i.exec(contentDisposition)
      a.download = m?.[1]?.trim() || `repo-${branchRef}.zip`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e: any) {
      setDownloadError(e?.message || "Download failed")
    } finally {
      setDownloadWorking(false)
    }
  }

  const saveRepoSettings = async () => {
    setRepoSaving(true)
    setRepoMessage(null)
    try {
      await adminSet("admin/ops/github/settings", {
        repoAlias: repoSettings.repoAlias || "",
        repoUrl: normalizeRepoUrl(repoSettings.repoUrl || ""),
        notes: repoSettings.notes || "",
      })
      setRepoMessage("Repository settings saved.")
    } catch (e: any) {
      setRepoMessage(e?.message || "Failed to save repository settings")
    } finally {
      setRepoSaving(false)
    }
  }

  const openBranchEditor = (branch: GitHubBranchRow) => {
    const meta = branchMeta[branchMetaKey(branch.name)] || null
    setEditorMessage(null)
    setEditorState({
      branchName: branch.name,
      displayName: meta?.displayName || "",
      branchType: meta?.branchType || "update",
      groupName: meta?.groupName || "",
      notes: meta?.notes || "",
      linkedReleaseIds: Array.isArray(meta?.linkedReleaseIds) ? meta.linkedReleaseIds : [],
    })
    setEditorOpen(true)
  }

  const saveBranchEditor = async () => {
    if (!editorState) return
    setEditorSaving(true)
    setEditorMessage(null)
    try {
      const key = branchMetaKey(editorState.branchName)
      const payload: GitBranchMeta = {
        branchName: editorState.branchName,
        displayName: editorState.displayName.trim() || undefined,
        branchType: editorState.branchType,
        groupName: editorState.groupName.trim() || undefined,
        notes: editorState.notes.trim() || undefined,
        linkedReleaseIds: editorState.linkedReleaseIds,
        updatedAt: Date.now(),
        updatedByEmail: status?.owner && status?.repo ? `${status.owner}/${status.repo}` : undefined,
      }

      await adminSet(`admin/ops/github/branchMeta/${key}`, payload)

      const updates: Record<string, any> = {}
      releaseOptions.forEach((release) => {
        const isLinked = editorState.linkedReleaseIds.includes(release.id)
        const currentlyOnThisBranch = release.branchName === editorState.branchName
        if (isLinked) {
          updates[`admin/ops/releases/${release.id}/branchName`] = editorState.branchName
          updates[`admin/ops/releases/${release.id}/branchLabel`] = editorState.displayName.trim() || editorState.branchName
          updates[`admin/ops/releases/${release.id}/branchGroup`] = editorState.groupName.trim() || null
          updates[`admin/ops/releases/${release.id}/branchType`] = editorState.branchType
        } else if (currentlyOnThisBranch) {
          updates[`admin/ops/releases/${release.id}/branchName`] = null
          updates[`admin/ops/releases/${release.id}/branchLabel`] = null
          updates[`admin/ops/releases/${release.id}/branchGroup`] = null
          updates[`admin/ops/releases/${release.id}/branchType`] = null
        }
      })

      if (Object.keys(updates).length) {
        await adminRootUpdate(updates)
      }

      setEditorMessage("Branch details saved.")
      setEditorOpen(false)
    } catch (e: any) {
      setEditorMessage(e?.message || "Failed to save branch details")
    } finally {
      setEditorSaving(false)
    }
  }

  const repoWebUrl = status?.owner && status?.repo ? `https://github.com/${status.owner}/${status.repo}` : null
  const effectiveRepoUrl = normalizeRepoUrl(repoSettings.repoUrl || "") || repoWebUrl || ""

  const branchGroups = React.useMemo(() => {
    const values = Object.values(branchMeta)
      .map((item) => String(item?.groupName || "").trim())
      .filter(Boolean)
    return Array.from(new Set(values)).sort((a, b) => a.localeCompare(b))
  }, [branchMeta])

  const branchRows = React.useMemo(() => {
    return branches
      .map((branch) => {
        const meta = branchMeta[branchMetaKey(branch.name)] || null
        const linkedReleases = releaseOptions.filter((release) => Array.isArray(meta?.linkedReleaseIds) && meta.linkedReleaseIds.includes(release.id))
        return {
          branch,
          meta,
          linkedReleases,
          displayName: meta?.displayName || branch.name,
        }
      })
      .filter((row) => {
        if (branchTypeFilter !== "all" && row.meta?.branchType !== branchTypeFilter) return false
        if (branchGroupFilter !== "all" && String(row.meta?.groupName || "") !== branchGroupFilter) return false
        if (branchQuery.trim()) {
          const q = branchQuery.trim().toLowerCase()
          const fields = [
            row.branch.name,
            row.displayName,
            row.meta?.groupName,
            row.meta?.notes,
            row.branch.sha,
            ...row.linkedReleases.map((release) => release.version),
          ]
          if (!fields.some((field) => String(field || "").toLowerCase().includes(q))) return false
        }
        return true
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }))
  }, [branchGroupFilter, branchMeta, branchQuery, branchTypeFilter, branches, releaseOptions])

  return (
    <Box>
      <Card variant="outlined" sx={{ mb: 2 }}>
        <CardHeader
          title="Git"
          subheader="Branches, versions, deployments, compare, and download tools."
          action={
            <Stack direction="row" gap={1} flexWrap="wrap">
              <Button size="small" variant="outlined" startIcon={<RefreshIcon />} onClick={loadStatus}>
                Refresh
              </Button>
              <Button size="small" variant="outlined" startIcon={<RefreshIcon />} onClick={loadBranches} disabled={branchesLoading || !status?.configured}>
                {branchesLoading ? "Loading..." : "Branches"}
              </Button>
            </Stack>
          }
        />
        <CardContent sx={{ pt: 0, pb: 1.25 }}>
          <Stack direction="row" gap={1} flexWrap="wrap">
            <Chip size="small" label={repoSettings.repoAlias || (status?.owner && status?.repo ? `${status.owner}/${status.repo}` : "Not linked")} />
            <Chip size="small" variant="outlined" label={`Branches ${branches.length}`} />
            <Chip size="small" variant="outlined" label={`Linked ${releaseOptions.filter((r) => r.branchName).length}`} />
          </Stack>
        </CardContent>
      </Card>

      {!status?.configured ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          GitHub is not configured for this project. Set <code>GITHUB_OWNER</code>, <code>GITHUB_REPO</code>, and <code>GITHUB_TOKEN</code> on Firebase Functions first.
        </Alert>
      ) : null}

      {status?.lastError ? (
        <Alert severity="error" sx={{ mb: 2 }}>
          Last provider error: {status.lastError.message}
        </Alert>
      ) : null}

      <Grid container spacing={1.5}>
        <Grid item xs={12} xl={4}>
          <Card variant="outlined" sx={{ height: "100%" }}>
            <CardContent sx={{ p: 1.25, "&:last-child": { pb: 1.25 } }}>
              <Typography fontWeight={900} sx={{ mb: 0.75, fontSize: "0.95rem" }}>
                Repository
              </Typography>
              <Stack gap={1}>
                <TextField
                  size="small"
                  fullWidth
                  label="Repo label"
                  value={repoSettings.repoAlias || ""}
                  onChange={(e) => setRepoSettings((prev) => ({ ...prev, repoAlias: e.target.value }))}
                  placeholder={status?.owner && status?.repo ? `${status.owner}/${status.repo}` : "Repository"}
                />
                <TextField
                  size="small"
                  fullWidth
                  label="Repo URL"
                  value={repoSettings.repoUrl || ""}
                  onChange={(e) => setRepoSettings((prev) => ({ ...prev, repoUrl: e.target.value }))}
                  placeholder={repoWebUrl || "https://github.com/owner/repo"}
                />
                <TextField
                  size="small"
                  fullWidth
                  multiline
                  minRows={2}
                  label="Repo notes"
                  value={repoSettings.notes || ""}
                  onChange={(e) => setRepoSettings((prev) => ({ ...prev, notes: e.target.value }))}
                />
                <Typography variant="caption" color="text.secondary">
                  Active repo: {status?.owner && status?.repo ? `${status.owner}/${status.repo}` : "Not linked"} | default ref <code>{defaultRef}</code>
                </Typography>
                <Stack direction="row" gap={1} flexWrap="wrap">
                  {effectiveRepoUrl ? (
                    <Button size="small" component={Link} href={effectiveRepoUrl} target="_blank" rel="noreferrer" endIcon={<OpenInNewIcon />}>
                      Open repo
                    </Button>
                  ) : null}
                  <Button size="small" variant="contained" onClick={saveRepoSettings} disabled={repoSaving}>
                    {repoSaving ? "Saving..." : "Save"}
                  </Button>
                </Stack>
                {repoMessage ? (
                  <Typography variant="caption" color={repoMessage.includes("saved") ? "text.secondary" : "error"}>
                    {repoMessage}
                  </Typography>
                ) : null}
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} xl={8}>
          <Card variant="outlined" sx={{ height: "100%" }}>
            <CardContent sx={{ p: 1.25, "&:last-child": { pb: 1.25 } }}>
              <Typography fontWeight={900} sx={{ mb: 0.75, fontSize: "0.95rem" }}>
                Tools
              </Typography>
              <Grid container spacing={1.25}>
                <Grid item xs={12} md={4}>
                  <Stack gap={0.75}>
                    <Typography variant="caption" color="text.secondary">
                      Download source
                    </Typography>
                    <TextField size="small" label="Branch or tag" value={downloadRef} onChange={(e) => setDownloadRef(e.target.value)} placeholder={defaultRef} />
                    <Button size="small" variant="contained" startIcon={<DownloadIcon />} onClick={downloadZip} disabled={downloadWorking || !status?.configured}>
                      Download ZIP
                    </Button>
                    {downloadError ? (
                      <Typography color="error" variant="caption">
                        {downloadError}
                      </Typography>
                    ) : null}
                  </Stack>
                </Grid>
                <Grid item xs={12} md={5}>
                  <Stack gap={0.75}>
                    <Typography variant="caption" color="text.secondary">
                      Compare revisions
                    </Typography>
                    <Stack direction={{ xs: "column", sm: "row" }} gap={1}>
                      <TextField size="small" fullWidth label="Base" value={compareBase} onChange={(e) => setCompareBase(e.target.value)} placeholder="main" />
                      <TextField size="small" fullWidth label="Head" value={compareHead} onChange={(e) => setCompareHead(e.target.value)} placeholder="feature/xyz" />
                    </Stack>
                    <Stack direction={{ xs: "column", sm: "row" }} gap={1} alignItems={{ sm: "center" }}>
                      <Button size="small" variant="contained" startIcon={<CompareArrowsIcon />} onClick={runCompare} disabled={compareLoading || !compareBase.trim() || !compareHead.trim() || !status?.configured}>
                        Compare
                      </Button>
                      {compareResult ? (
                        <Typography variant="caption" color="text.secondary">
                          {compareResult.status || "-"} | +{compareResult.ahead_by ?? 0} / -{compareResult.behind_by ?? 0} | commits {compareResult.total_commits ?? 0}
                        </Typography>
                      ) : null}
                    </Stack>
                    {compareError ? (
                      <Typography color="error" variant="caption">
                        {compareError}
                      </Typography>
                    ) : null}
                    {compareResult?.html_url ? (
                      <Button size="small" endIcon={<OpenInNewIcon />} href={compareResult.html_url} target="_blank" rel="noreferrer" component={Link}>
                        Open compare
                      </Button>
                    ) : null}
                  </Stack>
                </Grid>
                <Grid item xs={12} md={3}>
                  <Stack gap={0.75}>
                    <Typography variant="caption" color="text.secondary">Versions</Typography>
                    <Typography variant="caption" color="text.secondary">
                      Branches can be grouped as version or update streams and linked to releases. Deployments below also create versions.
                    </Typography>
                    <Divider />
                    <Chip size="small" variant="outlined" label={`Release Links ${releaseOptions.length}`} />
                  </Stack>
                </Grid>
              </Grid>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12}>
          <Card variant="outlined">
            <CardContent sx={{ p: 1.25, "&:last-child": { pb: 1.25 } }}>
              <Typography fontWeight={900} sx={{ mb: 0.75, fontSize: "0.95rem" }}>
                Branches
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
                GitHub branch names stay read-only here. Rename is handled as a managed alias linked to releases.
              </Typography>

              <Stack direction={{ xs: "column", md: "row" }} gap={1} sx={{ mb: 1 }}>
                <TextField
                  size="small"
                  fullWidth
                  label="Search branches"
                  value={branchQuery}
                  onChange={(e) => setBranchQuery(e.target.value)}
                  placeholder="branch, alias, group, release, sha"
                />
                <FormControl size="small" sx={{ minWidth: 170 }}>
                  <InputLabel>Type</InputLabel>
                  <Select label="Type" value={branchTypeFilter} onChange={(e) => setBranchTypeFilter(String(e.target.value))}>
                    <MenuItem value="all">All</MenuItem>
                    <MenuItem value="version">Version</MenuItem>
                    <MenuItem value="update">Update</MenuItem>
                  </Select>
                </FormControl>
                <FormControl size="small" sx={{ minWidth: 170 }}>
                  <InputLabel>Group</InputLabel>
                  <Select label="Group" value={branchGroupFilter} onChange={(e) => setBranchGroupFilter(String(e.target.value))}>
                    <MenuItem value="all">All</MenuItem>
                    {branchGroups.map((groupName) => (
                      <MenuItem key={groupName} value={groupName}>
                        {groupName}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Stack>

              {branchesError ? (
                <Typography color="error" variant="body2" sx={{ mb: 1 }}>
                  {branchesError}
                </Typography>
              ) : null}

              {branchRows.length > 0 ? (
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Branch</TableCell>
                        <TableCell>Details</TableCell>
                        <TableCell>Linked releases</TableCell>
                        <TableCell>SHA</TableCell>
                        <TableCell align="right">Actions</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {branchRows.map((row) => (
                        <TableRow key={row.branch.name}>
                          <TableCell>
                            <Typography fontWeight={700}>{row.displayName}</Typography>
                            {row.displayName !== row.branch.name ? (
                              <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                                {row.branch.name}
                              </Typography>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <Stack direction="row" gap={0.5} flexWrap="wrap">
                              {row.meta?.branchType ? <Chip size="small" color={chipColor(row.meta.branchType)} label={row.meta.branchType} /> : null}
                              {row.meta?.groupName ? <Chip size="small" variant="outlined" label={row.meta.groupName} /> : null}
                              {row.meta?.notes ? <Chip size="small" variant="outlined" label="notes" /> : null}
                            </Stack>
                          </TableCell>
                          <TableCell>
                            <Stack direction="row" gap={0.5} flexWrap="wrap">
                              {row.linkedReleases.length > 0 ? (
                                row.linkedReleases.slice(0, 4).map((release) => (
                                  <Chip key={`${row.branch.name}-${release.id}`} size="small" variant="outlined" label={release.version} />
                                ))
                              ) : (
                                <Typography variant="caption" color="text.secondary">
                                  None
                                </Typography>
                              )}
                            </Stack>
                          </TableCell>
                          <TableCell sx={{ fontFamily: "monospace" }}>{row.branch.sha || "-"}</TableCell>
                          <TableCell align="right">
                            <Stack direction="row" gap={1} justifyContent="flex-end">
                              <Button
                                size="small"
                                onClick={() => {
                                  setDownloadRef(row.branch.name)
                                  setCompareHead(row.branch.name)
                                }}
                              >
                                Use ref
                              </Button>
                              <Button size="small" startIcon={<EditIcon />} onClick={() => openBranchEditor(row.branch)}>
                                Manage
                              </Button>
                            </Stack>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  Load branches to manage them here.
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12}>
          <OpsActions />
        </Grid>
      </Grid>

      <Dialog open={editorOpen} onClose={() => setEditorOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>Manage branch</DialogTitle>
        <DialogContent>
          {editorState ? (
            <Stack gap={2} sx={{ mt: 1 }}>
              <TextField label="GitHub branch" value={editorState.branchName} disabled fullWidth />
              <Stack direction={{ xs: "column", md: "row" }} gap={2}>
                <TextField
                  fullWidth
                  label="Display name"
                  value={editorState.displayName}
                  onChange={(e) => setEditorState((prev) => (prev ? { ...prev, displayName: e.target.value } : prev))}
                  placeholder="Friendly branch name"
                />
                <FormControl fullWidth>
                  <InputLabel>Type</InputLabel>
                  <Select
                    label="Type"
                    value={editorState.branchType}
                    onChange={(e) => setEditorState((prev) => (prev ? { ...prev, branchType: e.target.value as BranchType } : prev))}
                  >
                    <MenuItem value="version">Version</MenuItem>
                    <MenuItem value="update">Update</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <TextField
                fullWidth
                label="Group"
                value={editorState.groupName}
                onChange={(e) => setEditorState((prev) => (prev ? { ...prev, groupName: e.target.value } : prev))}
                placeholder="Platform, stream, or work group"
              />
              <TextField
                fullWidth
                multiline
                minRows={3}
                label="Update notes"
                value={editorState.notes}
                onChange={(e) => setEditorState((prev) => (prev ? { ...prev, notes: e.target.value } : prev))}
                placeholder="What this branch is for, what changed, or how it should be used"
              />
              <FormControl fullWidth>
                <InputLabel>Linked releases</InputLabel>
                <Select
                  multiple
                  label="Linked releases"
                  value={editorState.linkedReleaseIds}
                  onChange={(e) =>
                    setEditorState((prev) =>
                      prev ? { ...prev, linkedReleaseIds: (Array.isArray(e.target.value) ? e.target.value : []) as string[] } : prev,
                    )
                  }
                  renderValue={(selected) =>
                    (selected as string[])
                      .map((id) => releaseOptions.find((release) => release.id === id)?.version || id)
                      .join(", ")
                  }
                >
                  {releaseOptions.map((release) => (
                    <MenuItem key={release.id} value={release.id}>
                      {release.version}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              {editorMessage ? (
                <Typography variant="body2" color="error">
                  {editorMessage}
                </Typography>
              ) : null}
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditorOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={saveBranchEditor} disabled={editorSaving || !editorState}>
            {editorSaving ? "Saving..." : "Save branch"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
