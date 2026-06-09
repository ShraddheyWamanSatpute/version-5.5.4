import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from "react"
import { Box, FormControl, Grid, InputLabel, MenuItem, Select, TextField, Typography } from "@mui/material"
import type { CRUDModalFormRef } from "../../../../app/frontend/components/reusable/CRUDModal"
import type { OpsEnvironmentKey, OpsServiceKey, VersionPayload } from "../opsTypes"

export type OpsReleaseDeploymentFormValues = {
  environment: OpsEnvironmentKey
  service: OpsServiceKey
  branchName: string
  branchLabel: string
  branchGroup: string
  branchType: string
  baseUrl: string
  version: string
  gitSha: string
  buildTime: string
  notes: string
}

type PrefillOption = {
  label: string
  payload?: VersionPayload
  environment?: OpsEnvironmentKey
  service?: OpsServiceKey
  baseUrl?: string
}

type Props = {
  devBaseUrl: string
  prodBaseUrl: string
  prefills?: PrefillOption[]
  branches?: Array<{
    name: string
    label: string
    groupName?: string
    branchType?: string
  }>
  onSave: (values: OpsReleaseDeploymentFormValues) => void | Promise<void>
}

const RELEASE_SERVICES: Array<{ value: OpsServiceKey; label: string }> = [
  { value: "main-site", label: "Main Site" },
  { value: "app", label: "App" },
  { value: "admin", label: "Admin" },
  { value: "mobile", label: "Mobile" },
  { value: "api", label: "API" },
  { value: "all", label: "All" },
]

function normalizeBaseUrl(raw: string): string {
  return String(raw || "").trim().replace(/\/+$/, "")
}

const OpsReleaseDeploymentCRUDForm = forwardRef<CRUDModalFormRef, Props>(function OpsReleaseDeploymentCRUDForm(
  { devBaseUrl, prodBaseUrl, prefills = [], branches = [], onSave },
  ref,
) {
  const initial = useMemo(
    () => ({
      environment: "dev" as OpsEnvironmentKey,
      service: "app" as OpsServiceKey,
      branchName: "",
      baseUrl: normalizeBaseUrl(devBaseUrl),
      version: "",
      gitSha: "",
      buildTime: "",
      notes: "",
    }),
    [devBaseUrl],
  )

  const [draft, setDraft] = useState(initial)

  useEffect(() => {
    setDraft(initial)
  }, [initial])

  useEffect(() => {
    setDraft((prev) => {
      const targetBaseUrl = prev.environment === "prod" ? normalizeBaseUrl(prodBaseUrl) : normalizeBaseUrl(devBaseUrl)
      if (!prev.baseUrl || prev.baseUrl === normalizeBaseUrl(devBaseUrl) || prev.baseUrl === normalizeBaseUrl(prodBaseUrl)) {
        return { ...prev, baseUrl: targetBaseUrl }
      }
      return prev
    })
  }, [devBaseUrl, draft.environment, prodBaseUrl])

  const applyPrefill = (prefill: PrefillOption) => {
    setDraft((prev) => ({
      ...prev,
      environment: prefill.environment || prev.environment,
      service: prefill.service || prev.service,
      baseUrl:
        normalizeBaseUrl(prefill.baseUrl || "") ||
        (prefill.environment === "prod" ? normalizeBaseUrl(prodBaseUrl) : prefill.environment === "dev" ? normalizeBaseUrl(devBaseUrl) : prev.baseUrl),
      version: String(prefill.payload?.version || prev.version || ""),
      gitSha: String(prefill.payload?.gitSha || prev.gitSha || ""),
      buildTime: String(prefill.payload?.buildTime || prev.buildTime || ""),
    }))
  }

  const selectedBranch = useMemo(
    () => branches.find((branch) => branch.name === draft.branchName) || null,
    [branches, draft.branchName],
  )

  const submit = async () => {
    await onSave({
      environment: draft.environment,
      service: draft.service,
      branchName: String(draft.branchName || "").trim(),
      branchLabel: String(selectedBranch?.label || draft.branchName || "").trim(),
      branchGroup: String(selectedBranch?.groupName || "").trim(),
      branchType: String(selectedBranch?.branchType || "").trim(),
      baseUrl: normalizeBaseUrl(draft.baseUrl),
      version: String(draft.version || "").trim(),
      gitSha: String(draft.gitSha || "").trim(),
      buildTime: String(draft.buildTime || "").trim(),
      notes: String(draft.notes || "").trim(),
    })
  }

  useImperativeHandle(ref, () => ({ submit }), [draft, onSave])

  return (
    <Box component="form" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Grid container spacing={2}>
        <Grid item xs={12} md={4}>
          <FormControl fullWidth>
            <InputLabel>Environment</InputLabel>
            <Select
              value={draft.environment}
              label="Environment"
              onChange={(e) => setDraft((prev) => ({ ...prev, environment: e.target.value as OpsEnvironmentKey }))}
            >
              <MenuItem value="dev">Dev</MenuItem>
              <MenuItem value="prod">Prod</MenuItem>
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} md={4}>
          <FormControl fullWidth>
            <InputLabel>Service</InputLabel>
            <Select
              value={draft.service}
              label="Service"
              onChange={(e) => setDraft((prev) => ({ ...prev, service: e.target.value as OpsServiceKey }))}
            >
              {RELEASE_SERVICES.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} md={4}>
          <TextField
            label="Build time"
            fullWidth
            value={draft.buildTime}
            onChange={(e) => setDraft((prev) => ({ ...prev, buildTime: e.target.value }))}
            placeholder="2026-02-03T12:34:56Z"
          />
        </Grid>
        <Grid item xs={12}>
          <FormControl fullWidth>
            <InputLabel>Branch</InputLabel>
            <Select
              value={draft.branchName}
              label="Branch"
              onChange={(e) => setDraft((prev) => ({ ...prev, branchName: String(e.target.value || "") }))}
            >
              <MenuItem value="">
                <em>None</em>
              </MenuItem>
              {branches.map((branch) => (
                <MenuItem key={branch.name} value={branch.name}>
                  {branch.label}
                  {branch.label !== branch.name ? ` (${branch.name})` : ""}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>

        <Grid item xs={12} md={6}>
          <TextField
            label="Version"
            fullWidth
            value={draft.version}
            onChange={(e) => setDraft((prev) => ({ ...prev, version: e.target.value }))}
            placeholder="1.2.3"
          />
        </Grid>
        <Grid item xs={12} md={6}>
          <TextField
            label="Git SHA"
            fullWidth
            value={draft.gitSha}
            onChange={(e) => setDraft((prev) => ({ ...prev, gitSha: e.target.value }))}
            placeholder="abc1234"
          />
        </Grid>

        <Grid item xs={12}>
          <TextField
            label="Base URL"
            fullWidth
            value={draft.baseUrl}
            onChange={(e) => setDraft((prev) => ({ ...prev, baseUrl: e.target.value }))}
            placeholder="https://...web.app"
          />
        </Grid>

        <Grid item xs={12}>
          <TextField
            label="Notes"
            fullWidth
            multiline
            minRows={3}
            value={draft.notes}
            onChange={(e) => setDraft((prev) => ({ ...prev, notes: e.target.value }))}
            placeholder="Release notes, deployment details, source, or Jira references"
          />
        </Grid>

        {prefills.length ? (
          <Grid item xs={12}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>
              Quick fill
            </Typography>
            <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
              {prefills.map((prefill) => (
                <TextField
                  key={prefill.label}
                  value={prefill.label}
                  size="small"
                  InputProps={{ readOnly: true }}
                  onClick={() => applyPrefill(prefill)}
                  sx={{
                    width: "auto",
                    minWidth: 140,
                    "& .MuiInputBase-root": { cursor: "pointer" },
                    "& input": { cursor: "pointer" },
                  }}
                />
              ))}
            </Box>
          </Grid>
        ) : null}
      </Grid>
    </Box>
  )
})

export default OpsReleaseDeploymentCRUDForm
