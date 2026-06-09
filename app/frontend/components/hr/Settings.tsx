"use client"

import React, { useMemo, useState, useEffect, useCallback, useRef, forwardRef, useImperativeHandle } from "react"
import {
  Box,
  Tabs,
  Tab,
  TextField,
  Button,
  Switch,
  FormControlLabel,
  Grid,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Alert,
  Snackbar,
  Typography,
  Tooltip,
  Chip,
} from "@mui/material"
import {
  Save as SaveIcon,
  Edit as EditIcon,
  AutoAwesome as AutoSaveIcon,
  Settings as SettingsIcon,
  Gavel as ComplianceIcon,
  IntegrationInstructions as IntegrationIcon,
} from "@mui/icons-material"
import { useHR } from "../../../backend/context/HRContext"
import { useCompany } from "../../../backend/context/CompanyContext"
import HMRCSettingsTab from "./settings/HMRCSettingsTab"
import RTISubmissionTab from "./settings/RTISubmissionTab"
import FormSection from "../reusable/FormSection"
import CRUDModal, { isCrudModalHardDismiss } from "../reusable/CRUDModal"
import GmailMailboxIntegrationSettings, {
  type MailboxAccount,
} from "../reusable/GmailMailboxIntegrationSettings"
import EditableHospitalityIntegrationsPanel from "../reusable/EditableHospitalityIntegrationsPanel"
import type { Integration } from "../reusable/IntegrationManager"

type HRSettingsSaveHandle = {
  save: () => Promise<void>
}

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
      id={`hr-settings-tabpanel-${index}`}
      aria-labelledby={`hr-settings-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ pt: 3, pb: 2, width: "100%" }}>{children}</Box>}
    </div>
  )
}

function a11yProps(index: number) {
  return {
    id: `hr-settings-tab-${index}`,
    'aria-controls': `hr-settings-tabpanel-${index}`,
  }
}

const HRSettings: React.FC = () => {
  const [activeTab, setActiveTab] = useState(0)
  const [editMode, setEditMode] = useState(false)
  const [saving, setSaving] = useState(false)
  const generalTabRef = useRef<HRSettingsSaveHandle>(null)
  const complianceTabRef = useRef<HRSettingsSaveHandle>(null)

  useEffect(() => {
    setEditMode(false)
  }, [activeTab])

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setActiveTab(newValue)
  }

  const tabs = useMemo(
    () => [
      { label: "General", icon: <SettingsIcon /> },
      { label: "Integrations", icon: <IntegrationIcon /> },
      { label: "Compliance", icon: <ComplianceIcon /> },
    ],
    [],
  )

  const handleHeaderAction = async () => {
    if (activeTab === 1) return
    if (!editMode) {
      setEditMode(true)
      return
    }
    setSaving(true)
    try {
      if (activeTab === 0) await generalTabRef.current?.save()
      if (activeTab === 2) await complianceTabRef.current?.save()
      setEditMode(false)
    } catch {
      // Child sets error snackbar
    } finally {
      setSaving(false)
    }
  }

  return (
    <Box sx={{ width: "100%", pt: 1 }}>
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
            onChange={handleTabChange}
            aria-label="HR settings tabs"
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
              onClick={() => void handleHeaderAction()}
              disabled={saving}
            >
              {saving ? "Saving..." : editMode ? "Save" : "Edit"}
            </Button>
          )}
        </Box>

        <TabPanel value={activeTab} index={0}>
          <GeneralHRSettingsTab ref={generalTabRef} editMode={activeTab === 0 && editMode} />
        </TabPanel>
        <TabPanel value={activeTab} index={1}>
          <IntegrationsSettingsTab />
        </TabPanel>
        <TabPanel value={activeTab} index={2}>
          <ComplianceSettingsTab ref={complianceTabRef} editMode={activeTab === 2 && editMode} />
        </TabPanel>
      </Box>
    </Box>
  )
}

// General HR Settings Tab Component
const GeneralHRSettingsTab = forwardRef<HRSettingsSaveHandle, { editMode: boolean }>(function GeneralHRSettingsTab(
  { editMode },
  ref,
) {
  const { loadHRSettingsSection, saveHRSettingsSection } = useHR()
  const [success, setSuccess] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [settings, setSettings] = useState({
    // Notifications
    documentExpiryNotifications: true,
    rightToWorkExpiryNotifications: true,

    // Payroll defaults
    defaultPaymentFrequency: "monthly" as "weekly" | "fortnightly" | "four_weekly" | "monthly",
    defaultPayDay: 25,
    defaultTaxCode: "1257L",
    defaultNICategory: "A",
    defaultPensionScheme: "",
    defaultPensionSchemeReference: "",
    autoEnrolmentPostponement: 0,
    payrollProcessingOption: "manual" as "manual" | "assisted" | "automatic",

    // Holidays / work week
    holidayYearStart: "2026-01-01",
    holidayYearEnd: "2026-12-31",
    defaultWorkWeekHours: 40,
    defaultHolidayEntitlement: 28,
    probationPeriodDays: 90,

    // Scheduling
    salaryDividedByDay: false,
    splitSalaryAndHourlyCosts: false,
  })

  useEffect(() => {
    const load = async () => {
      try {
        const val = await loadHRSettingsSection("general")
        if (val) setSettings((prev) => ({ ...prev, ...val }))
      } catch (err: any) {
        console.error("Error loading HR general settings:", err)
      }
    }
    load()
  }, [loadHRSettingsSection])

  const saveSettings = useCallback(async () => {
    setError(null)
    try {
      await saveHRSettingsSection("general", settings as any)
      setSuccess("Settings saved successfully")
    } catch (err: any) {
      console.error("Error saving HR general settings:", err)
      setError("Failed to save settings")
      throw err
    }
  }, [saveHRSettingsSection, settings])

  useImperativeHandle(ref, () => ({ save: saveSettings }), [saveSettings])

  return (
    <Box sx={{ px: 2 }}>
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
        autoHideDuration={6000}
        onClose={() => setError(null)}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert onClose={() => setError(null)} severity="error">
          {error}
        </Alert>
      </Snackbar>

      <Grid container spacing={2}>
        <Grid item xs={12}>
          <FormSection variant="plain" title="Payroll Defaults">
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth>
                  <InputLabel>Default payment frequency</InputLabel>
                  <Select
                    value={settings.defaultPaymentFrequency}
                    label="Default payment frequency"
                    onChange={(e) =>
                      setSettings({ ...settings, defaultPaymentFrequency: e.target.value as any })
                    }
                    disabled={!editMode}
                  >
                    <MenuItem value="weekly">Weekly</MenuItem>
                    <MenuItem value="fortnightly">Fortnightly</MenuItem>
                    <MenuItem value="four_weekly">Four weekly</MenuItem>
                    <MenuItem value="monthly">Monthly</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  type="number"
                  label="Default pay day"
                  value={settings.defaultPayDay}
                  onChange={(e) => setSettings({ ...settings, defaultPayDay: parseInt(e.target.value) || 1 })}
                  inputProps={{ min: 1, max: 31 }}
                  helperText="1–31 for monthly, or 1–7 for weekly"
                  disabled={!editMode}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Default tax code"
                  value={settings.defaultTaxCode}
                  onChange={(e) => setSettings({ ...settings, defaultTaxCode: e.target.value })}
                  disabled={!editMode}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth>
                  <InputLabel>Default NI category</InputLabel>
                  <Select
                    value={settings.defaultNICategory}
                    label="Default NI category"
                    onChange={(e) => setSettings({ ...settings, defaultNICategory: e.target.value })}
                    disabled={!editMode}
                  >
                    <MenuItem value="A">A - Standard</MenuItem>
                    <MenuItem value="B">B - Married Women</MenuItem>
                    <MenuItem value="C">C - Over State Pension Age</MenuItem>
                    <MenuItem value="H">H - Apprentice Under 25</MenuItem>
                    <MenuItem value="M">M - Under 21</MenuItem>
                    <MenuItem value="Z">Z - Under 21 Deferred</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Default pension scheme"
                  value={settings.defaultPensionScheme}
                  onChange={(e) => setSettings({ ...settings, defaultPensionScheme: e.target.value })}
                  disabled={!editMode}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Pension scheme reference (PSTR)"
                  value={settings.defaultPensionSchemeReference}
                  onChange={(e) => setSettings({ ...settings, defaultPensionSchemeReference: e.target.value })}
                  disabled={!editMode}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  type="number"
                  label="Auto-enrolment postponement (months)"
                  value={settings.autoEnrolmentPostponement}
                  onChange={(e) => setSettings({ ...settings, autoEnrolmentPostponement: parseInt(e.target.value) || 0 })}
                  inputProps={{ min: 0, max: 3 }}
                  disabled={!editMode}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth>
                  <InputLabel>Payroll processing option</InputLabel>
                  <Select
                    value={settings.payrollProcessingOption}
                    label="Payroll processing option"
                    onChange={(e) => setSettings({ ...settings, payrollProcessingOption: e.target.value as any })}
                    disabled={!editMode}
                  >
                    <MenuItem value="manual">Manual</MenuItem>
                    <MenuItem value="assisted">Assisted</MenuItem>
                    <MenuItem value="automatic">Automatic</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
            </Grid>
          </FormSection>
        </Grid>

        <Grid item xs={12}>
          <FormSection
            variant="plain"
            title="Holidays & Work Week"
            subtitle="Holiday year dates, default holidays, and probation period."
          >
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6} md={3}>
                <TextField
                  fullWidth
                  label="Holiday year start"
                  type="date"
                  value={settings.holidayYearStart}
                  onChange={(e) => setSettings({ ...settings, holidayYearStart: e.target.value })}
                  InputLabelProps={{ shrink: true }}
                  disabled={!editMode}
                />
              </Grid>
              <Grid item xs={12} sm={6} md={3}>
                <TextField
                  fullWidth
                  label="Holiday year end"
                  type="date"
                  value={settings.holidayYearEnd}
                  onChange={(e) => setSettings({ ...settings, holidayYearEnd: e.target.value })}
                  InputLabelProps={{ shrink: true }}
                  disabled={!editMode}
                />
              </Grid>
              <Grid item xs={12} sm={6} md={2}>
                <TextField
                  fullWidth
                  label="Default work week (hours)"
                  type="number"
                  value={settings.defaultWorkWeekHours}
                  onChange={(e) => setSettings({ ...settings, defaultWorkWeekHours: parseInt(e.target.value) || 0 })}
                  inputProps={{ min: 0, max: 80 }}
                  disabled={!editMode}
                />
              </Grid>
              <Grid item xs={12} sm={6} md={2}>
                <TextField
                  fullWidth
                  label="Default holidays (days)"
                  type="number"
                  value={settings.defaultHolidayEntitlement}
                  onChange={(e) => setSettings({ ...settings, defaultHolidayEntitlement: parseInt(e.target.value) || 0 })}
                  inputProps={{ min: 0, max: 60 }}
                  disabled={!editMode}
                />
              </Grid>
              <Grid item xs={12} sm={6} md={2}>
                <TextField
                  fullWidth
                  label="Probation (days)"
                  type="number"
                  value={settings.probationPeriodDays}
                  onChange={(e) => setSettings({ ...settings, probationPeriodDays: parseInt(e.target.value) || 0 })}
                  inputProps={{ min: 0, max: 365 }}
                  disabled={!editMode}
                />
              </Grid>
            </Grid>
          </FormSection>
        </Grid>

        <Grid item xs={12}>
          <FormSection variant="plain" title="Scheduling">
            <FormControlLabel
              control={
                <Switch
                  checked={settings.salaryDividedByDay}
                  onChange={(e) => setSettings({ ...settings, salaryDividedByDay: e.target.checked })}
                  disabled={!editMode}
                />
              }
              label="Salary divided by day"
              sx={{ display: "block", mb: 1 }}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={settings.splitSalaryAndHourlyCosts}
                  onChange={(e) => setSettings({ ...settings, splitSalaryAndHourlyCosts: e.target.checked })}
                  disabled={!editMode}
                />
              }
              label="Split salary and hourly costs"
              sx={{ display: "block" }}
            />
          </FormSection>
        </Grid>
      </Grid>
    </Box>
  )
})

const ComplianceSettingsTab = forwardRef<HRSettingsSaveHandle, { editMode: boolean }>(function ComplianceSettingsTab(
  { editMode },
  ref,
) {
  const { loadHRSettingsSection, saveHRSettingsSection } = useHR()
  const [success, setSuccess] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [settings, setSettings] = useState({
    requireRightToWork: true,
    requireContractSigned: true,
    requireNINumber: true,
    requireTaxCode: true,
    trackDocumentExpiry: true,
    minimumAge: 16,
  })

  useEffect(() => {
    const load = async () => {
      try {
        const val = await loadHRSettingsSection("compliance")
        if (val) setSettings((prev) => ({ ...prev, ...val }))
      } catch (err: any) {
        console.error("Error loading HR compliance settings:", err)
        // silent - no loading UI
      }
    }
    load()
  }, [loadHRSettingsSection])

  const save = useCallback(async () => {
    setError(null)
    try {
      await saveHRSettingsSection("compliance", settings as any)
      setSuccess("Settings saved successfully")
    } catch (err: any) {
      console.error("Error saving HR compliance settings:", err)
      setError("Failed to save settings")
      throw err
    }
  }, [saveHRSettingsSection, settings])

  useImperativeHandle(ref, () => ({ save }), [save])

  return (
    <Box sx={{ px: 2 }}>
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
        autoHideDuration={6000}
        onClose={() => setError(null)}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert onClose={() => setError(null)} severity="error">
          {error}
        </Alert>
      </Snackbar>

      <Grid container spacing={2}>
        <Grid item xs={12} md={6}>
          <FormSection variant="plain" title="Onboarding Requirements">
            <FormControlLabel
              control={
                <Switch
                  checked={settings.requireRightToWork}
                  onChange={(e) => setSettings({ ...settings, requireRightToWork: e.target.checked })}
                  disabled={!editMode}
                />
              }
              label="Require right to work evidence"
              sx={{ display: "block" }}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={settings.requireContractSigned}
                  onChange={(e) => setSettings({ ...settings, requireContractSigned: e.target.checked })}
                  disabled={!editMode}
                />
              }
              label="Require signed contract"
              sx={{ display: "block" }}
            />
          </FormSection>
        </Grid>

        <Grid item xs={12} md={6}>
          <FormSection variant="plain" title="Payroll Checks">
            <FormControlLabel
              control={
                <Switch
                  checked={settings.requireNINumber}
                  onChange={(e) => setSettings({ ...settings, requireNINumber: e.target.checked })}
                  disabled={!editMode}
                />
              }
              label="Require NI number"
              sx={{ display: "block" }}
            />
            <FormControlLabel
              control={
                <Switch
                  checked={settings.requireTaxCode}
                  onChange={(e) => setSettings({ ...settings, requireTaxCode: e.target.checked })}
                  disabled={!editMode}
                />
              }
              label="Require tax code"
              sx={{ display: "block" }}
            />
          </FormSection>
        </Grid>

        <Grid item xs={12} md={6}>
          <FormSection variant="plain" title="Document Tracking">
            <FormControlLabel
              control={
                <Switch
                  checked={settings.trackDocumentExpiry}
                  onChange={(e) => setSettings({ ...settings, trackDocumentExpiry: e.target.checked })}
                  disabled={!editMode}
                />
              }
              label="Track document expiry"
              sx={{ display: "block" }}
            />
          </FormSection>
        </Grid>

        <Grid item xs={12} md={6}>
          <FormSection variant="plain" title="Minimum Age">
            <TextField
              fullWidth
              label="Minimum age"
              type="number"
              value={settings.minimumAge}
              onChange={(e) => setSettings({ ...settings, minimumAge: Number(e.target.value) || 0 })}
              disabled={!editMode}
            />
          </FormSection>
        </Grid>
      </Grid>
    </Box>
  )
})

type HrIntegrationTileId = "gmail" | "hmrc"

const IntegrationsSettingsTab: React.FC = () => {
  const { loadHRIntegrations } = useHR()
  const { state: companyState } = useCompany()
  const [hrIntegrationMap, setHrIntegrationMap] = useState<Record<string, any>>({})
  const [selectedIntegrationId, setSelectedIntegrationId] = useState<HrIntegrationTileId | null>(null)
  const [integrationModalOpen, setIntegrationModalOpen] = useState(false)
  const [mailboxAccounts, setMailboxAccounts] = useState<MailboxAccount[]>([])
  const [mailboxError, setMailboxError] = useState<string | null>(null)

  const refreshHrIntegrations = useCallback(async () => {
    try {
      const m = await loadHRIntegrations()
      setHrIntegrationMap(m && typeof m === "object" ? m : {})
    } catch {
      setHrIntegrationMap({})
    }
  }, [loadHRIntegrations])

  useEffect(() => {
    void refreshHrIntegrations()
  }, [refreshHrIntegrations])

  const integrationTiles = useMemo(() => {
    const hmrc = hrIntegrationMap?.hmrc || {}
    const defaultMailbox = mailboxAccounts.find((m) => m.isDefault) || mailboxAccounts[0]
    const gmailEnabled = mailboxAccounts.length > 0
    const gmailConnected = Boolean(defaultMailbox?.hasAppPassword && defaultMailbox?.email)
    return [
      {
        id: "gmail" as const,
        name: "Gmail",
        description: "HR outbound email; mailbox and app password stored securely on the server.",
        logoUrl: "/integrations/logos/gmail.svg",
        icon: "📧",
        enabled: gmailEnabled,
        connected: gmailConnected,
      },
      {
        id: "hmrc" as const,
        name: "HMRC",
        description: "Payroll RTI submissions and HMRC configuration.",
        logoUrl: "/integrations/logos/hmrc.svg",
        icon: "🏛️",
        enabled: Boolean(hmrc.enabled),
        connected: Boolean(hmrc.connected),
      },
    ] satisfies Array<Integration & { id: HrIntegrationTileId }>
  }, [hrIntegrationMap, mailboxAccounts])

  const openIntegrationModal = useCallback((id: HrIntegrationTileId) => {
    setSelectedIntegrationId(id)
    setIntegrationModalOpen(true)
  }, [])

  const tile = integrationTiles.find((t) => t.id === selectedIntegrationId)

  return (
    <Box sx={{ px: 0 }}>
      {mailboxError && !integrationModalOpen ? (
        <Box sx={{ px: { xs: 1, sm: 2 }, mb: 1.5 }}>
          <Alert severity="error" onClose={() => setMailboxError(null)}>
            {mailboxError}
          </Alert>
        </Box>
      ) : null}

      <EditableHospitalityIntegrationsPanel
        section="hr"
        title=""
        extraIntegrations={integrationTiles}
        onExtraIntegrationClick={(integration) => openIntegrationModal(integration.id as HrIntegrationTileId)}
      />

      <CRUDModal
        open={integrationModalOpen}
        onClose={(reason) => {
          setIntegrationModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setSelectedIntegrationId(null)
          }
          void refreshHrIntegrations()
        }}
        workspaceFormShortcut={{
          crudEntity: "settingsModal1",
          crudMode: "edit",
          id: selectedIntegrationId ?? undefined,
          itemLabel: tile?.name,
        }}
        title={tile?.name || "Integration"}
        subtitle={
          selectedIntegrationId === "gmail"
            ? "Configure Gmail for HR mail (stored server-side)."
            : "Setup and manage the integration."
        }
        icon={<IntegrationIcon />}
        mode="edit"
        onSave={() => setIntegrationModalOpen(false)}
        saveButtonText={selectedIntegrationId === "gmail" ? "Done" : "Close"}
        cancelButtonText={undefined}
        hideCloseButton={selectedIntegrationId === "hmrc"}
        hideCloseAction={selectedIntegrationId === "hmrc"}
        maxWidth={selectedIntegrationId === "gmail" ? "md" : undefined}
        fullWidth={selectedIntegrationId === "gmail"}
      >
        {selectedIntegrationId === "hmrc" ? (
          <>
            <HMRCSettingsTab embedded />
            <Box sx={{ height: 16 }} />
            <RTISubmissionTab embedded />
          </>
        ) : selectedIntegrationId === "gmail" && companyState.companyID ? (
          <GmailMailboxIntegrationSettings
            configType="hr"
            companyId={companyState.companyID}
            siteId={companyState.selectedSiteID || "default"}
            subsiteId={companyState.selectedSubsiteID || "default"}
            defaultSenderName="1Stop HR"
            onAccountsChange={setMailboxAccounts}
          />
        ) : (
          <Alert severity="info">Select an integration.</Alert>
        )}
      </CRUDModal>
    </Box>
  )
}

export default HRSettings
