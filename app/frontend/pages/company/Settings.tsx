/* eslint-disable @typescript-eslint/no-explicit-any */
"use client"

import React, { useEffect, useMemo, useState } from "react"
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControl,
  FormControlLabel,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Snackbar,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material"
import { Alert as MuiAlert } from "@mui/material"
import {
  AutoAwesome as AutoSaveIcon,
  Edit as EditIcon,
  IntegrationInstructions as IntegrationIcon,
  Save as SaveIcon,
  Settings as SettingsIcon,
} from "@mui/icons-material"
import { Tooltip } from "@mui/material"
import FormSection from "../../components/reusable/FormSection"
import CRUDModal from "../../components/reusable/CRUDModal"
import type { Integration } from "../../components/reusable/IntegrationManager"
import EditableHospitalityIntegrationsPanel from "../../components/reusable/EditableHospitalityIntegrationsPanel"
import GenericIntegrationModalContent from "../../components/reusable/integration-guides/GenericIntegrationModalContent"
import { useCompany } from "../../../backend/context/CompanyContext"
import { fetchIntegrationsFromPath, saveIntegrationToPath } from "../../../backend/data/Settings"

type ReportSectionKey = "shift" | "finance" | "bookings" | "maintenance" | "stock"

// Shift report is always enabled (not configurable)
const CONFIGURABLE_REPORT_SECTIONS: Array<{ key: Exclude<ReportSectionKey, "shift">; label: string }> = [
  { key: "finance", label: "Finance report" },
  { key: "bookings", label: "Bookings report" },
  { key: "maintenance", label: "Maintenance report" },
  { key: "stock", label: "Stock report" },
]

const defaultReportSectionVisibility = (): Record<ReportSectionKey, boolean> => ({
  shift: true,
  finance: true,
  bookings: true,
  maintenance: true,
  stock: true,
})

interface TabPanelProps {
  children?: React.ReactNode
  index: number
  value: number
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props
  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`company-settings-tabpanel-${index}`}
      aria-labelledby={`company-settings-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ pt: 3, pb: 2, width: "100%" }}>{children}</Box>}
    </div>
  )
}

function a11yProps(index: number) {
  return {
    id: `company-settings-tab-${index}`,
    "aria-controls": `company-settings-tabpanel-${index}`,
  }
}

interface CompanySectionSettingsState {
  enableJoinByCode: boolean
  joinCodeExpiryDays: number
  defaultRole: string
  defaultDepartment: string
  reportsDefaultStatus: "draft" | "published"
  reportSectionVisibility: Record<ReportSectionKey, boolean>
}

const CompanySettings: React.FC = () => {
  const {
    state,
    hasPermission,
    loadCompanySectionSettings,
    saveCompanySectionSettings,
  } = useCompany()

  const canEdit = hasPermission("company", "settings", "edit")

  const [activeTab, setActiveTab] = useState(0)
  const [editMode, setEditMode] = useState(false)
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [settings, setSettings] = useState<CompanySectionSettingsState>({
    enableJoinByCode: true,
    joinCodeExpiryDays: 14,
    defaultRole: "staff",
    defaultDepartment: "front-of-house",
    reportsDefaultStatus: "draft",
    reportSectionVisibility: defaultReportSectionVisibility(),
  })

  const [baselineSettings, setBaselineSettings] = useState<CompanySectionSettingsState | null>(null)

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      if (!state.companyID) return
      try {
        const v = (await loadCompanySectionSettings()) as any
        if (cancelled) return
        setSettings((prev) => {
          const next: CompanySectionSettingsState = {
            ...prev,
            enableJoinByCode: v?.enableJoinByCode ?? prev.enableJoinByCode,
            joinCodeExpiryDays: Number.isFinite(Number(v?.joinCodeExpiryDays))
              ? Math.max(1, Math.min(365, Number(v.joinCodeExpiryDays)))
              : prev.joinCodeExpiryDays,
            defaultRole: String(v?.defaultRole || prev.defaultRole),
            defaultDepartment: String(v?.defaultDepartment || prev.defaultDepartment),
            reportsDefaultStatus: (v?.reportsDefaultStatus === "published" ? "published" : "draft"),
            reportSectionVisibility: {
              ...defaultReportSectionVisibility(),
              ...(v?.reportSectionVisibility || {}),
              // Force: shift is always enabled
              shift: true,
            },
          }
          setBaselineSettings(next)
          return next
        })
      } catch (e: any) {
        setError(e?.message || "Failed to load settings")
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [state.companyID, loadCompanySectionSettings])

  const handleChange = (field: keyof CompanySectionSettingsState, value: any) => {
    setSettings((prev) => ({ ...prev, [field]: value }))
  }

  const setReportSectionVisible = (key: ReportSectionKey, visible: boolean) => {
    if (key === "shift") return
    setSettings((prev) => ({
      ...prev,
      reportSectionVisibility: {
        ...(prev.reportSectionVisibility || defaultReportSectionVisibility()),
        [key]: Boolean(visible),
        shift: true,
      },
    }))
  }

  const save = async () => {
    if (!state.companyID) {
      setError("Select a company first")
      return
    }
    if (!canEdit) {
      setError("You don't have permission to edit company settings.")
      return
    }

    const expiry = Number(settings.joinCodeExpiryDays)
    if (!Number.isFinite(expiry) || expiry < 1 || expiry > 365) {
      setError("Join code expiry must be between 1 and 365 days.")
      return
    }

    setSaving(true)
    try {
      setError(null)
      await saveCompanySectionSettings({
        ...settings,
        joinCodeExpiryDays: Math.round(expiry),
        reportSectionVisibility: {
          ...settings.reportSectionVisibility,
          shift: true,
        },
      })
      setBaselineSettings(settings)
      setSuccess("Settings saved successfully")
      setEditMode(false)
    } catch (e: any) {
      setError(e?.message || "Failed to save settings")
    } finally {
      setSaving(false)
    }
  }

  const tabs = [
    { label: "General", icon: <SettingsIcon /> },
    { label: "Integrations", icon: <IntegrationIcon /> },
  ]

  const availableIntegrations: Integration[] = useMemo(
    () => [
      {
        id: "slack",
        name: "Slack",
        description: "Send company notifications and workflow updates to Slack",
        logoUrl: "/integrations/logos/slack.svg",
        icon: "S",
        enabled: false,
      },
      {
        id: "microsoft-teams",
        name: "Microsoft Teams",
        description: "Share company alerts and updates with Microsoft Teams",
        logoUrl: "/integrations/logos/microsoft-teams.svg",
        icon: "T",
        enabled: false,
      },
      {
        id: "google-workspace",
        name: "Google Workspace",
        description: "Connect company contacts, calendars, and shared directories",
        logoUrl: "/integrations/logos/google-workspace.svg",
        icon: "G",
        enabled: false,
      },
    ],
    [],
  )

  const cancelEdits = () => {
    if (baselineSettings) setSettings(baselineSettings)
    setEditMode(false)
  }

  // --- Integrations (match Stock settings UI) ---
  const [integrations, setIntegrations] = useState<Integration[]>(availableIntegrations)
  const [integrationModalOpen, setIntegrationModalOpen] = useState(false)
  const [selectedIntegrationId, setSelectedIntegrationId] = useState<string | null>(null)
  const [integrationDraft, setIntegrationDraft] = useState<Integration | null>(null)

  const integrationsPath = useMemo(() => {
    if (!state.companyID) return null
    return `companies/${state.companyID}/settings/company/integrations`
  }, [state.companyID])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      if (!integrationsPath) {
        setIntegrations(availableIntegrations)
        return
      }
      try {
        const saved = (await fetchIntegrationsFromPath(integrationsPath)) || {}
        if (cancelled) return
        setIntegrations(
          availableIntegrations.map((i) => ({
            ...i,
            ...(saved?.[i.id] || {}),
          })),
        )
      } catch {
        // non-blocking
        setIntegrations(availableIntegrations)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [availableIntegrations, integrationsPath])

  const openIntegrationModal = (integration: Integration) => {
    setSelectedIntegrationId(integration.id)
    setIntegrationDraft({
      ...integration,
      enabled: Boolean(integration.enabled),
      config: (integration.config || {}) as Record<string, unknown>,
    })
    setIntegrationModalOpen(true)
  }

  const saveIntegrationDraft = async () => {
    if (!integrationDraft || !integrationsPath) return
    const next: Integration = {
      ...integrationDraft,
      updatedAt: Date.now(),
    } as Integration & { updatedAt: number }

    try {
      const cleanIntegration: Record<string, unknown> = {
        id: next.id,
        name: next.name,
        description: next.description,
        enabled: next.enabled,
        updatedAt: next.updatedAt,
      }
      if (next.icon !== undefined) cleanIntegration.icon = next.icon
      if (next.logoUrl !== undefined) cleanIntegration.logoUrl = next.logoUrl
      if (next.connected !== undefined) cleanIntegration.connected = next.connected
      if (next.config !== undefined) cleanIntegration.config = next.config

      await saveIntegrationToPath(integrationsPath, next.id, cleanIntegration as any)
      setIntegrations((prev) => prev.map((i) => (i.id === next.id ? next : i)))
      setSuccess("Integration saved")
      setIntegrationModalOpen(false)
      setIntegrationDraft(null)
      setSelectedIntegrationId(null)
    } catch (e: any) {
      setError(e?.message || "Failed to save integration")
      throw e
    }
  }

  return (
    <Box sx={{ width: "100%", pt: 1 }}>
      <Snackbar
        open={!!success}
        autoHideDuration={6000}
        onClose={() => setSuccess(null)}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert onClose={() => setSuccess(null)} severity="success">
          {success}
        </Alert>
      </Snackbar>

      <Snackbar
        open={!!error}
        autoHideDuration={7000}
        onClose={() => setError(null)}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <MuiAlert onClose={() => setError(null)} severity="error">
          {error}
        </MuiAlert>
      </Snackbar>

      <Box sx={{ width: "100%" }}>
        <Box
          sx={{
            borderBottom: 1,
            borderColor: "divider",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            px: { xs: 1, sm: 2 },
            flexWrap: "wrap",
            gap: 1,
          }}
        >
          <Tabs
            value={activeTab}
            onChange={(_, newValue) => {
              setActiveTab(newValue)
              if (newValue !== 0) setEditMode(false)
            }}
            aria-label="Company settings tabs"
            variant="scrollable"
            scrollButtons="auto"
            sx={{
              flex: 1,
              minWidth: 0,
              "& .MuiTabs-indicator": { height: 3 },
            }}
          >
            {tabs.map((tab, index) => (
              <Tab
                key={tab.label}
                label={tab.label}
                icon={tab.icon}
                iconPosition="start"
                {...a11yProps(index)}
                sx={{
                  textTransform: "none",
                  minHeight: 48,
                  opacity: 1,
                  color: "rgba(0,0,0,0.68)",
                  "& .MuiTab-iconWrapper": { color: "inherit", opacity: 1 },
                  "&.Mui-selected": { color: "primary.main", fontWeight: 800 },
                }}
              />
            ))}
          </Tabs>

          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            {activeTab === 1 ? (
              <Tooltip title="Integrations save automatically">
                <Box sx={{ display: "flex", alignItems: "center", color: "text.secondary" }}>
                  <AutoSaveIcon fontSize="small" />
                </Box>
              </Tooltip>
            ) : (
              <Button
                variant="contained"
                startIcon={editMode ? <SaveIcon /> : <EditIcon />}
                onClick={() => {
                  if (editMode) {
                    void save()
                    return
                  }
                  if (!state.companyID) return setError("Select a company first")
                  if (!canEdit) return setError("You don't have permission to edit company settings.")
                  setEditMode(true)
                }}
                disabled={saving}
              >
                {saving ? "Saving..." : editMode ? "Save" : "Edit"}
              </Button>
            )}
          </Box>
        </Box>

        {/* General Tab */}
        <TabPanel value={activeTab} index={0}>
          <Box sx={{ px: 2, pb: 2 }}>
            {!state.companyID ? (
              <Alert severity="info">Select a company to configure settings.</Alert>
            ) : (
              <Grid container spacing={2}>
                <Grid item xs={12}>
                  <FormSection title="Invites & Defaults">
                    <Grid container spacing={2}>
                      <Grid item xs={12} md={4}>
                        <Box
                          sx={{
                            p: 2,
                            height: "100%",
                            border: "1px solid",
                            borderColor: "divider",
                            borderRadius: 2,
                            bgcolor: "background.paper",
                          }}
                        >
                          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 2 }}>
                            <Box>
                              <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                                Join by code
                              </Typography>
                              <Typography variant="body2" color="text.secondary">
                                Allow company-level invite codes to be accepted.
                              </Typography>
                            </Box>
                            <Switch
                              checked={Boolean(settings.enableJoinByCode)}
                              onChange={(e) => handleChange("enableJoinByCode", e.target.checked)}
                              disabled={!editMode}
                            />
                          </Box>
                        </Box>
                      </Grid>

                      <Grid item xs={12} md={4}>
                        <TextField
                          fullWidth
                          label="Join code expiry (days)"
                          type="number"
                          value={settings.joinCodeExpiryDays}
                          onChange={(e) => handleChange("joinCodeExpiryDays", Number(e.target.value || 0))}
                          disabled={!editMode}
                          inputProps={{ min: 1, max: 365 }}
                        />
                      </Grid>

                      <Grid item xs={12} md={4}>
                        <TextField
                          fullWidth
                          label="Default role"
                          value={settings.defaultRole}
                          onChange={(e) => handleChange("defaultRole", e.target.value)}
                          disabled={!editMode}
                        />
                      </Grid>

                      <Grid item xs={12} md={4}>
                        <TextField
                          fullWidth
                          label="Default department"
                          value={settings.defaultDepartment}
                          onChange={(e) => handleChange("defaultDepartment", e.target.value)}
                          disabled={!editMode}
                        />
                      </Grid>
                    </Grid>
                  </FormSection>
                </Grid>

                <Grid item xs={12}>
                  <FormSection title="Reports">
                      <Box
                        sx={{
                          display: "flex",
                          alignItems: { xs: "stretch", md: "center" },
                          gap: 2,
                          flexWrap: "wrap",
                        }}
                      >
                        <FormControl
                          fullWidth
                          disabled={!editMode}
                          sx={{ flex: { xs: "1 1 100%", md: "0 0 320px" } }}
                        >
                          <InputLabel>Default report status</InputLabel>
                          <Select
                            value={settings.reportsDefaultStatus}
                            label="Default report status"
                            onChange={(e) =>
                              handleChange(
                                "reportsDefaultStatus",
                                e.target.value === "published" ? "published" : "draft",
                              )
                            }
                          >
                            <MenuItem value="draft">Draft</MenuItem>
                            <MenuItem value="published">Published</MenuItem>
                          </Select>
                        </FormControl>

                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 1.5,
                            flexWrap: "wrap",
                            flex: "1 1 420px",
                          }}
                        >
                          {CONFIGURABLE_REPORT_SECTIONS.map((s) => (
                            <Box
                              key={s.key}
                              sx={{
                                display: "flex",
                                alignItems: "center",
                                gap: 1,
                                px: 0,
                                py: 0,
                              }}
                            >
                              <Typography variant="body2" sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                                {s.label}
                              </Typography>
                              <Switch
                                checked={Boolean(settings.reportSectionVisibility?.[s.key])}
                                onChange={(e) => setReportSectionVisible(s.key, e.target.checked)}
                                disabled={!editMode}
                                size="small"
                              />
                            </Box>
                          ))}
                        </Box>
                      </Box>
                  </FormSection>
                </Grid>
              </Grid>
            )}
          </Box>
        </TabPanel>

        {/* Integrations Tab */}
        <TabPanel value={activeTab} index={1}>
          <Box sx={{ px: 0 }}>
            {!state.companyID ? (
              <Alert severity="info">Select a company to configure integrations.</Alert>
            ) : (
              <>
                <EditableHospitalityIntegrationsPanel
                  section="company"
                  title=""
                  extraIntegrations={integrations}
                  onExtraIntegrationClick={(integration) => openIntegrationModal(integration)}
                />
                <CRUDModal
                  open={integrationModalOpen}
                  onClose={() => {
                    setIntegrationModalOpen(false)
                    setIntegrationDraft(null)
                    setSelectedIntegrationId(null)
                  }}
                  title={integrations.find((i) => i.id === selectedIntegrationId)?.name || "Integration"}
                  subtitle="Configure this integration."
                  icon={<IntegrationIcon />}
                  mode="edit"
                  onSave={saveIntegrationDraft}
                  saveButtonText="Save"
                  maxWidth="sm"
                  fullWidth
                >
                  {integrationDraft ? (
                    <GenericIntegrationModalContent
                      integration={integrationDraft}
                      config={(integrationDraft.config || {}) as Record<string, any>}
                      onConfigChange={(updater) =>
                        setIntegrationDraft((prev) =>
                          prev ? { ...prev, config: updater((prev.config || {}) as Record<string, any>) } : prev,
                        )
                      }
                      enabled={Boolean(integrationDraft.enabled)}
                      onEnabledChange={(enabled) =>
                        setIntegrationDraft((prev) => (prev ? { ...prev, enabled } : prev))
                      }
                    />
                  ) : null}
                </CRUDModal>
              </>
            )}
          </Box>
        </TabPanel>
      </Box>
    </Box>
  )
}

export default CompanySettings
