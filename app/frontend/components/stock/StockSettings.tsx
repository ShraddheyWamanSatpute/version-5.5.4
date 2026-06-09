/* eslint-disable @typescript-eslint/no-explicit-any */
"use client"
import { useLocation, useNavigate } from "react-router-dom"

import React, { useState, useEffect, useCallback, useMemo } from "react"
import {
  Box,
  Tabs,
  Tab,
  Button,
  Switch,
  FormControlLabel,
  Grid,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Alert,
  Snackbar,
  Typography,
  TextField,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Chip,
  Tooltip,
  Divider,
} from "@mui/material"
import {
  Settings as SettingsIcon,
  IntegrationInstructions as IntegrationIcon,
  Save as SaveIcon,
  Flag as TargetsIcon,
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  AutoAwesome as AutoSaveIcon,
} from "@mui/icons-material"
import { useStock } from "../../../backend/context/StockContext"
import { useCompany } from "../../../backend/context/CompanyContext"
import { supabase } from "../../../backend/services/Supabase"
import IntegrationManager from "../reusable/IntegrationManager"
import POSIntegrationSettings from "../pos/POSIntegrationSettings"
import SquareIntegrationSettings from "../pos/SquareIntegrationSettings"
import SquareConnectionGuide from "../pos/SquareConnectionGuide"
import LightspeedKSeriesConnectionGuide from "../pos/LightspeedKSeriesConnectionGuide"
import { getLightspeedKEdgeBaseUrl, getSquareKEdgeBaseUrl } from "../../../backend/config/keys"
import { integrationTabsSx } from "../reusable/integrationConnectionGuideLayout"
import { debugWarn } from "../../../utils/debugLog"
import FormSection from "../reusable/FormSection"
import GmailMailboxIntegrationSettings, {
  type MailboxAccount,
} from "../reusable/GmailMailboxIntegrationSettings"
import { callCallableProxy } from "../../../backend/services/callableProxy"
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../reusable/CRUDModal"
import { LIGHTSPEED_K_DEFAULT_SCOPES, normalizeLightspeedKOauthScopes } from "../../constants/lightspeedK"
import LightspeedKIntegrationDataPanel from "../pos/LightspeedKIntegrationDataPanel"
import LightspeedKStockSettingsPanel from "../pos/LightspeedKStockSettingsPanel"
import SquareKIntegrationDataPanel from "../pos/SquareKIntegrationDataPanel"
import IntegrationSettingChips from "../reusable/IntegrationSettingChips"
import { integrationFieldLabelSx } from "../reusable/integrationConnectionGuideLayout"
import { SQUARE_K_DEFAULT_SCOPES, normalizeSquareKOauthScopes } from "../../constants/squareK"
import HospitalityIntegrationPhaseOnePanel from "./HospitalityIntegrationPhaseOnePanel"
import {
  HOSPITALITY_INTEGRATIONS,
  defaultHospitalityIntegrationConfig,
  getHospitalityIntegrationSpec,
  isHospitalityIntegrationId,
  type HospitalityIntegrationId,
} from "./hospitalityIntegrations"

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
      id={`stock-settings-tabpanel-${index}`}
      aria-labelledby={`stock-settings-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ pt: 3, pb: 2, width: "100%" }}>{children}</Box>}
    </div>
  )
}

function a11yProps(index: number) {
  return {
    id: `stock-settings-tab-${index}`,
    "aria-controls": `stock-settings-tabpanel-${index}`,
  }
}

interface StockSettingsState {
  // General (only fields requested)
  lowStockAlert: boolean
  outOfStockAlert: boolean
  allowNegativeStock: boolean
  autoReorderEnabled: boolean
  stockDecimalPlaces: 1 | 2 | 3
}

type StockTargetType = "purchasing" | "stockCount"

interface StockTarget {
  id: string
  type: StockTargetType
  gpPercent: number
  purchasingMaxGBP?: number
  stockCountVarianceMaxPercent?: number
  notes?: string
  createdAt: number
  updatedAt: number
}

type StockIntegrationId = "square" | "lightspeed-k" | "gmail" | HospitalityIntegrationId
type StockIntegration = {
  id: StockIntegrationId
  name: string
  description: string
  icon?: string
  logoUrl?: string
  enabled: boolean
  connected?: boolean
  config?: Record<string, any>
}

const IntegrationLogo: React.FC<{ integration: StockIntegration }> = ({ integration }) => (
  <Box
    sx={{
      width: 34,
      height: 34,
      flex: "0 0 auto",
      borderRadius: 1,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
      position: "relative",
    }}
  >
    <Typography
      variant="caption"
      sx={{ position: "absolute", fontWeight: 800, fontSize: "0.68rem", color: "text.secondary" }}
    >
      {integration.icon || "IN"}
    </Typography>
    {integration.logoUrl ? (
      <Box
        component="img"
        src={integration.logoUrl}
        alt={`${integration.name} logo`}
        loading="lazy"
        onError={(e) => {
          e.currentTarget.style.display = "none"
        }}
        sx={{
          position: "relative",
          width: "78%",
          height: "78%",
          objectFit: "contain",
        }}
      />
    ) : null}
  </Box>
)

const LS_STOCK_OAUTH_RETURN = "/Stock/Settings?tab=1&integration=lightspeed-k&oauth=1"
const SQ_STOCK_OAUTH_RETURN = "/Stock/Settings?tab=1&integration=square&oauth=1"

const GP_PERCENT_OPTIONS = [...Array(21)].map((_, i) => i * 5)
const PURCHASING_TARGET_OPTIONS = [5000, 7500, 10000, 15000, 20000, 30000, 50000]
const VARIANCE_TARGET_OPTIONS = [0.5, 1, 2, 3, 5, 10]

const bubbleChipSx = (selected: boolean, disabled = false) => ({
  height: 28,
  fontSize: "0.8rem",
  fontWeight: 700,
  borderRadius: 999,
  px: 0.5,
  ...(selected
    ? {
        bgcolor: "primary.main",
        color: "primary.contrastText",
        borderColor: "primary.main",
        "&:hover": { bgcolor: "primary.dark" },
      }
    : {
        bgcolor: "background.paper",
        color: "text.primary",
        borderColor: "divider",
      }),
  opacity: disabled ? 0.5 : 1,
  cursor: disabled ? "not-allowed" : "pointer",
})

const displayBubbleChipSx = (tone: "info" | "secondary" | "default" = "default") => {
  if (tone === "info") {
    return {
      height: 26,
      fontSize: "0.75rem",
      fontWeight: 700,
      borderRadius: 999,
      bgcolor: "info.main",
      color: "info.contrastText",
    }
  }
  if (tone === "secondary") {
    return {
      height: 26,
      fontSize: "0.75rem",
      fontWeight: 700,
      borderRadius: 999,
      bgcolor: "secondary.main",
      color: "secondary.contrastText",
    }
  }
  return {
    height: 26,
    fontSize: "0.75rem",
    fontWeight: 700,
    borderRadius: 999,
    bgcolor: "action.selected",
    color: "text.primary",
  }
}

type BubbleChipProps = {
  label: string
  selected?: boolean
  onClick?: () => void
  disabled?: boolean
  displayTone?: "info" | "secondary" | "default"
}

const BubbleChip: React.FC<BubbleChipProps> = ({
  label,
  selected = false,
  onClick,
  disabled = false,
  displayTone = "default",
}) => {
  if (!onClick) {
    return <Chip size="small" label={label} sx={displayBubbleChipSx(displayTone)} />
  }
  return (
    <Chip
      size="small"
      label={label}
      clickable={!disabled}
      onClick={disabled ? undefined : onClick}
      variant={selected ? "filled" : "outlined"}
      sx={bubbleChipSx(selected, disabled)}
    />
  )
}

const BubbleChipField: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <Box sx={{ mb: 2 }}>
    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.75, fontWeight: 700 }}>
      {label}
    </Typography>
    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>{children}</Box>
  </Box>
)

const StockSettings: React.FC = () => {
  const location = useLocation()
  const navigate = useNavigate()
  const { state: companyState } = useCompany()
  const {
    loadStockSettings,
    saveStockSettings,
    fetchStockTargets,
    saveStockTarget,
    deleteStockTarget,
    loadStockIntegrations,
    saveStockIntegration,
  } = useStock()
  const [activeTab, setActiveTab] = useState(0)
  // Loading state removed - UI renders instantly, data fills as it arrives (like HR section)
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editMode, setEditMode] = useState(false)

  const integrationCatalog: StockIntegration[] = [
    {
      id: "square",
      name: "Square",
      description: "OAuth and read-only sync for Square catalog, inventory, orders, and payments",
      logoUrl: "/integrations/logos/square.svg",
      icon: "📱",
      enabled: true,
    },
    {
      id: "lightspeed-k",
      name: "Lightspeed Restaurant (K-Series)",
      description: "OAuth, sync, and integration state for Lightspeed Restaurant (LSK).",
      logoUrl: "/integrations/logos/lightspeed.svg",
      icon: "🍽️",
      enabled: true,
    },
    {
      id: "gmail",
      name: "Gmail",
      description: "Multiple mailboxes with app passwords for stock order emails (send and receive).",
      logoUrl: "/integrations/logos/gmail.svg",
      icon: "📧",
      enabled: false,
    },
    ...HOSPITALITY_INTEGRATIONS.filter((spec) => spec.sections.includes("stock")).map((spec) => ({
      id: spec.id,
      name: spec.name,
      description: spec.description,
      icon: spec.icon,
      logoUrl: spec.logoUrl,
      enabled: false,
      connected: false,
      config: defaultHospitalityIntegrationConfig(spec.id),
    })),
  ]

  const [integrations, setIntegrations] = useState<StockIntegration[]>(integrationCatalog)
  const [integrationModalOpen, setIntegrationModalOpen] = useState(false)
  const [selectedIntegrationId, setSelectedIntegrationId] = useState<StockIntegrationId>("square")
  const [integrationDraft, setIntegrationDraft] = useState<StockIntegration | null>(null)
  const [kSeriesTab, setKSeriesTab] = useState<0 | 1 | 2 | 3>(0)
  /** After Lightspeed OAuth redirect, run one snapshot sync in embedded POS settings. */
  const [lightspeedPostOAuthSnapshot, setLightspeedPostOAuthSnapshot] = useState(false)
  const [squarePostOAuthSnapshot, setSquarePostOAuthSnapshot] = useState(false)
  const [gmailMailboxAccounts, setGmailMailboxAccounts] = useState<MailboxAccount[]>([])

  const handleGmailAccountsChange = useCallback((accounts: MailboxAccount[]) => {
    setGmailMailboxAccounts(accounts)
    const def = accounts.find((m) => m.isDefault) || accounts[0]
    setIntegrations((prev) =>
      prev.map((i) =>
        i.id === "gmail"
          ? {
              ...i,
              enabled: accounts.length > 0,
              connected: Boolean(def?.hasAppPassword && def?.email),
            }
          : i,
      ),
    )
  }, [])
  const lightspeedOAuthHandledRef = React.useRef<string | null>(null)
  const squareOAuthHandledRef = React.useRef<string | null>(null)

  const squareOAuthCallbackUrl = useMemo(() => {
    const base = getSquareKEdgeBaseUrl().replace(/\/+$/, "")
    return base ? `${base}/callback` : ""
  }, [])

  const lightspeedOAuthCallbackUrl = useMemo(() => {
    const base = getLightspeedKEdgeBaseUrl().replace(/\/+$/, "")
    return base ? `${base}/callback` : ""
  }, [])

  const integrationModalMaxWidth =
    integrationDraft?.id === "gmail" ||
    integrationDraft?.id === "square" ||
    integrationDraft?.id === "lightspeed-k" ||
    (integrationDraft?.id ? isHospitalityIntegrationId(integrationDraft.id) : false)
      ? "md"
      : "sm"

  const [settings, setSettings] = useState<StockSettingsState>({
    lowStockAlert: true,
    outOfStockAlert: true,
    allowNegativeStock: false,
    autoReorderEnabled: false,
    stockDecimalPlaces: 2,
  })

  const [targets, setTargets] = useState<StockTarget[]>([])

  // Targets modal state
  const [targetModalOpen, setTargetModalOpen] = useState(false)
  const [targetMode, setTargetMode] = useState<"create" | "edit">("create")
  const [selectedTarget, setSelectedTarget] = useState<StockTarget | null>(null)
  const [targetForm, setTargetForm] = useState<{
    type: StockTargetType
    gpPercent: number
    purchasingMaxGBP: number
    stockCountVarianceMaxPercent: number
    notes: string
  }>({
    type: "purchasing",
    gpPercent: 10,
    purchasingMaxGBP: 10000,
    stockCountVarianceMaxPercent: 2,
    notes: "",
  })

  useEffect(() => {
    loadSettings()
    loadTargets()
  }, [loadStockSettings, fetchStockTargets])

  const loadSettings = async () => {
    try {
      const val = (await loadStockSettings()) || {}
        setSettings((prev) => ({
          ...prev,
          lowStockAlert: val.lowStockAlert ?? prev.lowStockAlert,
          outOfStockAlert: val.outOfStockAlert ?? prev.outOfStockAlert,
          allowNegativeStock: val.allowNegativeStock ?? prev.allowNegativeStock,
          autoReorderEnabled: val.autoReorderEnabled ?? prev.autoReorderEnabled,
          stockDecimalPlaces: (val.stockDecimalPlaces === 1 || val.stockDecimalPlaces === 2 || val.stockDecimalPlaces === 3)
            ? val.stockDecimalPlaces
            : prev.stockDecimalPlaces,
        }))
    } catch (err: any) {
      debugWarn("Error loading stock settings:", err)
      setError("Failed to load settings")
    }
  }

  const loadTargets = async () => {
    try {
      const rawList = (await fetchStockTargets()) || []
      const list: StockTarget[] = rawList.map((t: any) => ({
        id: String(t.id),
        type: t.type === "stockCount" ? "stockCount" : "purchasing",
        gpPercent: Number(t.gpPercent ?? 0),
        purchasingMaxGBP: t.purchasingMaxGBP !== undefined ? Number(t.purchasingMaxGBP) : undefined,
        stockCountVarianceMaxPercent:
          t.stockCountVarianceMaxPercent !== undefined ? Number(t.stockCountVarianceMaxPercent) : undefined,
        notes: t.notes || "",
        createdAt: Number(t.createdAt ?? Date.now()),
        updatedAt: Number(t.updatedAt ?? Date.now()),
      }))

      // newest first
      list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
      setTargets(list)
    } catch (err: any) {
      debugWarn("Error loading stock targets:", err)
      setError("Failed to load targets")
    }
  }

  const saveSettings = async () => {
    try {
      setSaving(true)
      setError(null)
      await saveStockSettings(settings as any)
      setSuccess("Settings saved successfully")
      setEditMode(false)
    } catch (err: any) {
      debugWarn("Error saving stock settings:", err)
      setError("Failed to save settings")
    } finally {
      setSaving(false)
    }
  }

  const handleChange = (field: keyof StockSettingsState, value: any) => {
    setSettings((prev) => ({ ...prev, [field]: value }))
  }

  const openCreateTarget = () => {
    setSelectedTarget(null)
    setTargetMode("create")
    setTargetForm({
      type: "purchasing",
      gpPercent: 10,
      purchasingMaxGBP: 10000,
      stockCountVarianceMaxPercent: 2,
      notes: "",
    })
    setTargetModalOpen(true)
  }

  const openEditTarget = (target: StockTarget) => {
    setSelectedTarget(target)
    setTargetMode("edit")
    setTargetForm({
      type: target.type,
      gpPercent: target.gpPercent ?? 0,
      purchasingMaxGBP: target.purchasingMaxGBP ?? 0,
      stockCountVarianceMaxPercent: target.stockCountVarianceMaxPercent ?? 0,
      notes: target.notes || "",
    })
    setTargetModalOpen(true)
  }

  const closeTargetModal = () => {
    setTargetModalOpen(false)
    setSelectedTarget(null)
  }

  const validateTargetForm = () => {
    const gp = Number(targetForm.gpPercent)
    if (!Number.isFinite(gp) || gp < 0 || gp > 100) {
      setError("GP% must be between 0 and 100")
      return false
    }

    if (targetForm.type === "purchasing") {
      const max = Number(targetForm.purchasingMaxGBP)
      if (!Number.isFinite(max) || max < 0) {
        setError("Purchasing target must be a valid non-negative number")
        return false
      }
    } else {
      const maxVar = Number(targetForm.stockCountVarianceMaxPercent)
      if (!Number.isFinite(maxVar) || maxVar < 0 || maxVar > 100) {
        setError("Stock count variance target must be between 0 and 100")
        return false
      }
    }

    return true
  }

  const saveTarget = async () => {
    if (!validateTargetForm()) return

    try {
      const now = Date.now()
      const id =
        targetMode === "edit" && selectedTarget?.id
          ? selectedTarget.id
          : `t_${now}_${Math.random().toString(16).slice(2)}`

      const payload: Omit<StockTarget, "id"> = {
        type: targetForm.type,
        gpPercent: Number(targetForm.gpPercent),
        purchasingMaxGBP:
          targetForm.type === "purchasing" ? Number(targetForm.purchasingMaxGBP) : undefined,
        stockCountVarianceMaxPercent:
          targetForm.type === "stockCount" ? Number(targetForm.stockCountVarianceMaxPercent) : undefined,
        notes: targetForm.notes?.trim() || "",
        createdAt: targetMode === "edit" ? (selectedTarget?.createdAt || now) : now,
        updatedAt: now,
      }

      await saveStockTarget(id, payload as any)
      closeTargetModal()
      await loadTargets()
      setSuccess(targetMode === "edit" ? "Target updated" : "Target created")
    } catch (err: any) {
      debugWarn("Error saving stock target:", err)
      setError("Failed to save target")
    }
  }

  const deleteTarget = async (target: StockTarget) => {
    if (!window.confirm("Delete this target?")) return

    try {
      await deleteStockTarget(target.id)
      await loadTargets()
      setSuccess("Target deleted")
    } catch (err: any) {
      debugWarn("Error deleting stock target:", err)
      setError("Failed to delete target")
    }
  }

  const loadIntegrationsOverride = useCallback(async () => {
    return await loadStockIntegrations()
  }, [loadStockIntegrations])

  const saveIntegrationOverride = useCallback(async (integration: any) => {
    await saveStockIntegration(integration)
  }, [saveStockIntegration])

  /** Push Stock → Integrations config into Supabase `pos_integration_settings` so lightspeed-k sync honors it. */
  const mergeLightspeedPosFromStockDraft = useCallback(
    async (draft: StockIntegration) => {
      const companyId = companyState.companyID
      if (!companyId || draft.id !== "lightspeed-k") return
      const siteId = companyState.selectedSiteID
      const subsiteId = companyState.selectedSubsiteID
      const sid = siteId || "company"
      const ssid = subsiteId || "none"
      const rowId = `lightspeed:${companyId}:${sid}:${ssid}`
      const cfg = (draft.config || {}) as Record<string, any>
      const sync = (cfg.sync || {}) as Record<string, boolean | undefined>

      const { data: existing, error: selErr } = await supabase
        .from("pos_integration_settings")
        .select("value, created_at")
        .eq("id", rowId)
        .maybeSingle()
      if (selErr) throw selErr

      const prev =
        existing?.value && typeof existing.value === "object" && !Array.isArray(existing.value)
          ? (existing.value as Record<string, unknown>)
          : {}
      const now = Date.now()
      const interval = Number(cfg.syncIntervalMinutes)
      const nextValue: Record<string, unknown> = {
        ...prev,
        isEnabled: draft.enabled === true,
        syncProducts: sync.products !== false,
        syncInventory: sync.inventory !== false,
        syncSales: sync.sales !== false,
        syncPrices: sync.prices === true,
        syncCustomers: sync.customers === true,
        pushProducts: (cfg.push as any)?.products === true,
        pushInventory: (cfg.push as any)?.inventory === true,
        pushPrices: (cfg.push as any)?.prices === true,
        autoSyncEnabled: draft.enabled === true && cfg.autoSyncEnabled === true,
        autoSyncInterval: Number.isFinite(interval) && interval > 0 ? Math.floor(interval) : 60,
        scope: normalizeLightspeedKOauthScopes(
          String(cfg.oauthScopes ?? prev.scope ?? LIGHTSPEED_K_DEFAULT_SCOPES),
        ),
        overrideStockDataOnSync: cfg.overrideStockDataOnSync !== false,
        overridePosBillDataOnSync: cfg.overridePosBillDataOnSync !== false,
        overrideFinanceDataOnSync: cfg.overrideFinanceDataOnSync !== false,
        updatedAt: now,
      }

      const prevCreated = (existing as { created_at?: number })?.created_at
      const { error: upErr } = await supabase.from("pos_integration_settings").upsert(
        {
          id: rowId,
          company_id: companyId,
          site_id: siteId || null,
          subsite_id: subsiteId || null,
          provider: "lightspeed",
          value: nextValue,
          updated_at: now,
          created_at: typeof prevCreated === "number" && Number.isFinite(prevCreated) ? prevCreated : now,
        } as any,
      )
      if (upErr) throw upErr
    },
    [companyState.companyID, companyState.selectedSiteID, companyState.selectedSubsiteID],
  )

  const mergeSquarePosFromStockDraft = useCallback(
    async (draft: StockIntegration) => {
      const companyId = companyState.companyID
      if (!companyId || draft.id !== "square") return
      const siteId = companyState.selectedSiteID
      const subsiteId = companyState.selectedSubsiteID
      const sid = siteId || "company"
      const ssid = subsiteId || "none"
      const rowId = `square:${companyId}:${sid}:${ssid}`
      const cfg = (draft.config || {}) as Record<string, any>
      const sync = (cfg.sync || {}) as Record<string, boolean | undefined>

      const { data: existing, error: selErr } = await supabase
        .from("pos_integration_settings")
        .select("value, created_at")
        .eq("id", rowId)
        .maybeSingle()
      if (selErr) throw selErr

      const prev =
        existing?.value && typeof existing.value === "object" && !Array.isArray(existing.value)
          ? (existing.value as Record<string, unknown>)
          : {}
      const now = Date.now()
      const interval = Number(cfg.syncIntervalMinutes)
      const nextValue: Record<string, unknown> = {
        ...prev,
        isEnabled: draft.enabled === true,
        syncProducts: sync.products !== false,
        syncInventory: sync.inventory !== false,
        syncSales: sync.orders !== false,
        syncPayments: sync.payments !== false,
        autoSyncEnabled: draft.enabled === true ? (prev as any).autoSyncEnabled === true : false,
        autoSyncInterval: Number.isFinite(interval) && interval > 0 ? Math.floor(interval) : 60,
        scope: normalizeSquareKOauthScopes(String(cfg.oauthScopes ?? prev.scope ?? SQUARE_K_DEFAULT_SCOPES)),
        overrideStockDataOnSync: cfg.overrideStockDataOnSync !== false,
        overridePosBillDataOnSync: cfg.overridePosBillDataOnSync !== false,
        pushProducts: (cfg.push as any)?.products === true,
        pushInventory: (cfg.push as any)?.inventory === true,
        pushCatalog: (cfg.push as any)?.catalog === true,
        updatedAt: now,
      }

      const prevCreated = (existing as { created_at?: number })?.created_at
      const { error: upErr } = await supabase.from("pos_integration_settings").upsert(
        {
          id: rowId,
          company_id: companyId,
          site_id: siteId || null,
          subsite_id: subsiteId || null,
          provider: "square",
          value: nextValue,
          updated_at: now,
          created_at: typeof prevCreated === "number" && Number.isFinite(prevCreated) ? prevCreated : now,
        } as any,
      )
      if (upErr) throw upErr
    },
    [companyState.companyID, companyState.selectedSiteID, companyState.selectedSubsiteID],
  )

  const mergeHospitalityPosFromStockDraft = useCallback(
    async (draft: StockIntegration) => {
      const companyId = companyState.companyID
      if (!companyId || !isHospitalityIntegrationId(draft.id)) return
      const spec = getHospitalityIntegrationSpec(draft.id)
      if (!spec) return
      const siteId = companyState.selectedSiteID
      const subsiteId = companyState.selectedSubsiteID
      const sid = siteId || "company"
      const ssid = subsiteId || "none"
      const rowId = `${spec.provider}:${companyId}:${sid}:${ssid}`
      const defaults = defaultHospitalityIntegrationConfig(draft.id)
      const cfg = { ...defaults, ...(draft.config || {}) }
      const now = Date.now()

      const { data: existing, error: selErr } = await supabase
        .from("pos_integration_settings")
        .select("value, created_at")
        .eq("id", rowId)
        .maybeSingle()
      if (selErr) throw selErr

      const prev =
        existing?.value && typeof existing.value === "object" && !Array.isArray(existing.value)
          ? (existing.value as Record<string, unknown>)
          : {}

      const nextValue: Record<string, unknown> = {
        ...prev,
        provider: spec.provider,
        providerName: spec.name,
        phase: 1,
        isEnabled: draft.enabled === true,
        isConnected: false,
        syncStatus: "not_configured",
        authMethod: cfg.authMethod,
        environment: cfg.environment,
        baseUrl: cfg.baseUrl || undefined,
        webhookUrl: cfg.webhookUrl || undefined,
        externalLocationId: cfg.externalLocationId || undefined,
        externalLocationName: cfg.externalLocationName || undefined,
        syncIntervalMinutes: Number(cfg.syncIntervalMinutes) > 0 ? Number(cfg.syncIntervalMinutes) : 60,
        autoSyncEnabled: draft.enabled === true && cfg.autoSyncEnabled === true,
        inboundEnabled: cfg.inboundEnabled !== false,
        outboundEnabled: cfg.outboundEnabled === true,
        pull: cfg.pull || {},
        push: cfg.push || {},
        sections: cfg.sections || {},
        credentials: {
          clientId: cfg.credentials?.clientId || "",
          username: cfg.credentials?.username || "",
          accountId: cfg.credentials?.accountId || "",
          apiKeyLabel: cfg.credentials?.apiKeyLabel || "",
          hasApiKey: cfg.credentials?.hasApiKey === true,
          hasClientSecret: cfg.credentials?.hasClientSecret === true,
        },
        notes: cfg.notes || spec.phaseOneNotes,
        updatedAt: now,
      }

      const prevCreated = (existing as { created_at?: number })?.created_at
      const { error: upErr } = await supabase.from("pos_integration_settings").upsert(
        {
          id: rowId,
          company_id: companyId,
          site_id: siteId || null,
          subsite_id: subsiteId || null,
          provider: spec.provider,
          value: nextValue,
          updated_at: now,
          created_at: typeof prevCreated === "number" && Number.isFinite(prevCreated) ? prevCreated : now,
        } as any,
      )
      if (upErr) throw upErr
    },
    [companyState.companyID, companyState.selectedSiteID, companyState.selectedSubsiteID],
  )

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      try {
        const saved = (await loadIntegrationsOverride()) || {}
        if (cancelled) return
        setIntegrations((prev) =>
          prev.map((i) => {
            const patch = saved[i.id] || {}
            return { ...i, ...patch }
          }),
        )
      } catch (e) {
        // ignore; integrations can be configured later
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [loadIntegrationsOverride])

  /** Reflect `pos_integration_settings.isEnabled` / `isConnected` on integration cards. */
  useEffect(() => {
    const companyId = companyState.companyID
    if (!companyId) return
    let cancelled = false
    const refresh = async () => {
      const siteId = companyState.selectedSiteID
      const subsiteId = companyState.selectedSubsiteID
      const sid = siteId || "company"
      const ssid = subsiteId || "none"
      const specs: Array<{ id: StockIntegrationId; prefix: string }> = [
        { id: "lightspeed-k", prefix: "lightspeed" },
        { id: "square", prefix: "square" },
        ...HOSPITALITY_INTEGRATIONS.map((spec) => ({ id: spec.id, prefix: spec.provider })),
      ]
      for (const spec of specs) {
        const rowId = `${spec.prefix}:${companyId}:${sid}:${ssid}`
        const { data } = await supabase.from("pos_integration_settings").select("value").eq("id", rowId).maybeSingle()
        if (cancelled) return
        const v = data?.value as Record<string, unknown> | undefined
        setIntegrations((prev) =>
          prev.map((i) =>
            i.id === spec.id
              ? {
                  ...i,
                  enabled: v?.isEnabled === true,
                  connected: v?.isConnected === true,
                }
              : i,
          ),
        )
      }
    }
    void refresh()
    return () => {
      cancelled = true
    }
  }, [companyState.companyID, companyState.selectedSiteID, companyState.selectedSubsiteID])

  useEffect(() => {
    let cancelled = false
    const refreshGmail = async () => {
      if (!companyState.companyID) return
      try {
        const result = await callCallableProxy("listMailboxAccounts", {
          companyId: companyState.companyID,
          siteId: companyState.selectedSiteID || "default",
          subsiteId: companyState.selectedSubsiteID || "default",
          configType: "stock",
        })
        if (cancelled) return
        const data = (result.data || {}) as { mailboxes?: MailboxAccount[] }
        const list = Array.isArray(data.mailboxes) ? data.mailboxes : []
        setGmailMailboxAccounts(list)
        const def = list.find((m) => m.isDefault) || list[0]
        const connected = Boolean(def?.hasAppPassword && def?.email)
        setIntegrations((prev) =>
          prev.map((i) =>
            i.id === "gmail" ? { ...i, enabled: list.length > 0, connected } : i,
          ),
        )
      } catch {
        if (!cancelled) {
          setGmailMailboxAccounts([])
        }
      }
    }
    void refreshGmail()
    return () => {
      cancelled = true
    }
  }, [companyState.companyID, companyState.selectedSiteID, companyState.selectedSubsiteID])

  const defaultLightspeedKStockConfig = (): Record<string, any> => ({
    sync: { products: true, inventory: true, sales: true, prices: false, customers: false },
    push: { products: false, inventory: false, prices: false },
    oauthScopes: LIGHTSPEED_K_DEFAULT_SCOPES,
    syncIntervalMinutes: 60,
    autoSyncEnabled: false,
    overrideStockDataOnSync: true,
    overridePosBillDataOnSync: true,
    overrideFinanceDataOnSync: true,
  })

  const defaultSquareStockConfig = (): Record<string, any> => ({
    sync: { products: true, inventory: true, orders: true, payments: true, sales: true },
    push: { products: false, inventory: false, catalog: false },
    oauthScopes: SQUARE_K_DEFAULT_SCOPES,
    syncIntervalMinutes: 60,
    overrideStockDataOnSync: true,
    overridePosBillDataOnSync: true,
  })

  const openIntegrationModal = useCallback(
    async (id: StockIntegrationId, opts?: { modalTab?: 0 | 1 | 2 | 3 }) => {
      setSelectedIntegrationId(id)
      const current = integrations.find((i) => i.id === id) || integrationCatalog.find((i) => i.id === id)!
      const fromFirebase = ((current as any)?.config || {}) as Record<string, any>
      if (id === "gmail") {
        setIntegrationDraft({
          ...current,
          id: "gmail",
          enabled: gmailMailboxAccounts.length > 0,
          connected: Boolean(
            (gmailMailboxAccounts.find((m) => m.isDefault) || gmailMailboxAccounts[0])?.hasAppPassword,
          ),
        })
        setIntegrationModalOpen(true)
        return
      }

      if (isHospitalityIntegrationId(id)) {
        const spec = getHospitalityIntegrationSpec(id)
        let config = {
          ...defaultHospitalityIntegrationConfig(id),
          ...fromFirebase,
          credentials: {
            ...(defaultHospitalityIntegrationConfig(id).credentials || {}),
            ...((fromFirebase.credentials || {}) as Record<string, any>),
          },
        }
        let enabled = Boolean((current as any)?.enabled)
        let connected = Boolean((current as any)?.connected)

        if (spec && companyState.companyID) {
          try {
            const companyId = companyState.companyID
            const siteId = companyState.selectedSiteID
            const subsiteId = companyState.selectedSubsiteID
            const sid = siteId || "company"
            const ssid = subsiteId || "none"
            const rowId = `${spec.provider}:${companyId}:${sid}:${ssid}`
            const { data, error } = await supabase.from("pos_integration_settings").select("value").eq("id", rowId).maybeSingle()
            if (!error && data?.value && typeof data.value === "object" && !Array.isArray(data.value)) {
              const v = data.value as Record<string, any>
              config = {
                ...config,
                authMethod: v.authMethod || config.authMethod,
                environment: v.environment || config.environment,
                baseUrl: v.baseUrl || "",
                webhookUrl: v.webhookUrl || "",
                externalLocationId: v.externalLocationId || "",
                externalLocationName: v.externalLocationName || "",
                syncIntervalMinutes: Number(v.syncIntervalMinutes) > 0 ? Number(v.syncIntervalMinutes) : 60,
                autoSyncEnabled: v.autoSyncEnabled === true,
                inboundEnabled: v.inboundEnabled !== false,
                outboundEnabled: v.outboundEnabled === true,
                pull: v.pull || config.pull,
                push: v.push || config.push,
                sections: v.sections || config.sections,
                credentials: {
                  ...(config.credentials || {}),
                  ...(v.credentials || {}),
                },
                notes: v.notes || config.notes,
              }
              enabled = v.isEnabled === true
              connected = v.isConnected === true
            }
          } catch {
            /* keep stock settings config */
          }
        }

        setIntegrationDraft({
          ...current,
          enabled,
          connected,
          config,
        })
        setIntegrationModalOpen(true)
        return
      }

      const defaults = id === "square" ? defaultSquareStockConfig() : defaultLightspeedKStockConfig()
      let config: Record<string, any> = {
        ...defaults,
        ...fromFirebase,
        sync: {
          ...defaults.sync,
          ...(fromFirebase.sync || {}),
        },
      }
      let enabled = Boolean((current as any)?.enabled)
      let connected = Boolean((current as any)?.connected)

      if (id === "square" && companyState.companyID) {
        try {
          const companyId = companyState.companyID
          const siteId = companyState.selectedSiteID
          const subsiteId = companyState.selectedSubsiteID
          const sid = siteId || "company"
          const ssid = subsiteId || "none"
          const rowId = `square:${companyId}:${sid}:${ssid}`
          const { data, error } = await supabase.from("pos_integration_settings").select("value").eq("id", rowId).maybeSingle()
          if (!error && data?.value && typeof data.value === "object" && !Array.isArray(data.value)) {
            const v = data.value as Record<string, any>
            config = {
              ...defaultSquareStockConfig(),
              sync: {
                products: v.syncProducts !== false,
                inventory: v.syncInventory !== false,
                orders: v.syncSales !== false,
                payments: v.syncPayments !== false,
              },
              oauthScopes: normalizeSquareKOauthScopes(String(v.scope || "") || SQUARE_K_DEFAULT_SCOPES),
              syncIntervalMinutes: Number(v.autoSyncInterval) > 0 ? Number(v.autoSyncInterval) : 60,
              overrideStockDataOnSync: v.overrideStockDataOnSync !== false,
              overridePosBillDataOnSync: v.overridePosBillDataOnSync !== false,
              push: {
                products: v.pushProducts === true,
                inventory: v.pushInventory === true,
                catalog: v.pushCatalog === true,
              },
            }
            enabled = v.isEnabled === true
            connected = v.isConnected === true
          }
        } catch {
          /* keep merged config */
        }
      }

      if (id === "lightspeed-k" && companyState.companyID) {
        try {
          const companyId = companyState.companyID
          const siteId = companyState.selectedSiteID
          const subsiteId = companyState.selectedSubsiteID
          const sid = siteId || "company"
          const ssid = subsiteId || "none"
          const rowId = `lightspeed:${companyId}:${sid}:${ssid}`
          const { data, error } = await supabase.from("pos_integration_settings").select("value").eq("id", rowId).maybeSingle()
          if (!error && data?.value && typeof data.value === "object" && !Array.isArray(data.value)) {
            const v = data.value as Record<string, any>
            config = {
              ...defaultLightspeedKStockConfig(),
              sync: {
                products: v.syncProducts !== false,
                inventory: v.syncInventory !== false,
                sales: v.syncSales !== false,
                prices: v.syncPrices === true,
                customers: v.syncCustomers === true,
              },
              oauthScopes: normalizeLightspeedKOauthScopes(String(v.scope || "") || LIGHTSPEED_K_DEFAULT_SCOPES),
              syncIntervalMinutes: Number(v.autoSyncInterval) > 0 ? Number(v.autoSyncInterval) : 60,
              autoSyncEnabled: v.autoSyncEnabled === true,
              overrideStockDataOnSync: v.overrideStockDataOnSync !== false,
              overridePosBillDataOnSync: v.overridePosBillDataOnSync !== false,
              overrideFinanceDataOnSync: v.overrideFinanceDataOnSync !== false,
              push: {
                products: v.pushProducts === true,
                inventory: v.pushInventory === true,
                prices: v.pushPrices === true,
              },
            }
            enabled = v.isEnabled === true
            connected = v.isConnected === true
          }
        } catch {
          /* keep merged config */
        }
      }

      setIntegrationDraft({
        ...current,
        enabled,
        connected,
        config,
      })
      setKSeriesTab(opts?.modalTab ?? 0)
      setIntegrationModalOpen(true)
    },
    [integrations, gmailMailboxAccounts, companyState.companyID, companyState.selectedSiteID, companyState.selectedSubsiteID],
  )

  const handleLightspeedPostOAuthDone = useCallback(() => {
    const sp = new URLSearchParams(window.location.search)
    sp.delete("success")
    sp.delete("provider")
    sp.delete("oauth")
    if (!sp.get("tab")) sp.set("tab", "1")
    const q = sp.toString()
    navigate(`${location.pathname}${q ? `?${q}` : ""}`, { replace: true })
    setLightspeedPostOAuthSnapshot(false)
    lightspeedOAuthHandledRef.current = null
  }, [location.pathname, navigate])

  const handleSquarePostOAuthDone = useCallback(() => {
    const sp = new URLSearchParams(window.location.search)
    sp.delete("success")
    sp.delete("provider")
    sp.delete("oauth")
    if (!sp.get("tab")) sp.set("tab", "1")
    const q = sp.toString()
    navigate(`${location.pathname}${q ? `?${q}` : ""}`, { replace: true })
    setSquarePostOAuthSnapshot(false)
    squareOAuthHandledRef.current = null
  }, [location.pathname, navigate])

  const saveIntegrationDraft = async () => {
    if (!integrationDraft) return
    if (integrationDraft.id === "gmail") {
      setIntegrationModalOpen(false)
      return
    }
    try {
      if (integrationDraft.id === "lightspeed-k") {
        await mergeLightspeedPosFromStockDraft(integrationDraft)
      }
      if (integrationDraft.id === "square") {
        await mergeSquarePosFromStockDraft(integrationDraft)
      }
      if (isHospitalityIntegrationId(integrationDraft.id)) {
        await mergeHospitalityPosFromStockDraft(integrationDraft)
      }
      await saveIntegrationOverride(integrationDraft)
      setIntegrations((prev) =>
        prev.map((i) =>
          i.id === integrationDraft.id
            ? {
                ...integrationDraft,
                enabled: integrationDraft.enabled,
                connected: integrationDraft.connected,
              }
            : i,
        ),
      )
      setSuccess("Integration saved")
      setIntegrationModalOpen(false)
    } catch (_e) {
      setError("Failed to save integration")
    }
  }

  useEffect(() => {
    const sp = new URLSearchParams(location.search)
    const tab = sp.get("tab")
    if (tab === "0" || tab === "1" || tab === "2") setActiveTab(Number(tab))
  }, [location.search])

  useEffect(() => {
    if (!location.pathname.includes("Stock/Settings")) return
    const sp = new URLSearchParams(location.search)
    if (sp.get("success") !== "true" || sp.get("provider") !== "lightspeed") return
    const key = `${location.pathname}${location.search}`
    if (lightspeedOAuthHandledRef.current === key) return
    lightspeedOAuthHandledRef.current = key

    setActiveTab(1)
    setLightspeedPostOAuthSnapshot(true)
    void openIntegrationModal("lightspeed-k", { modalTab: 1 })
    setSuccess("Lightspeed connected. Syncing a snapshot…")
  }, [location.pathname, location.search, openIntegrationModal])

  useEffect(() => {
    if (!location.pathname.includes("Stock/Settings")) return
    const sp = new URLSearchParams(location.search)
    if (sp.get("success") !== "true" || sp.get("provider") !== "square") return
    const key = `${location.pathname}${location.search}`
    if (squareOAuthHandledRef.current === key) return
    squareOAuthHandledRef.current = key
    setActiveTab(1)
    setSquarePostOAuthSnapshot(true)
    void openIntegrationModal("square", { modalTab: 1 })
    setSuccess("Square connected. Syncing a snapshot…")
  }, [location.pathname, location.search, openIntegrationModal])

  const tabs = [
    {
      label: "General",
      icon: <SettingsIcon />,
    },
    {
      label: "Integrations",
      icon: <IntegrationIcon />,
    },
    {
      label: "Targets",
      icon: <TargetsIcon />,
    },
  ]

  // No loading indicators — UI renders and fills as data arrives (like HR section)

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
        autoHideDuration={6000}
        onClose={() => setError(null)}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert onClose={() => setError(null)} severity="error">
          {error}
        </Alert>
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
            onChange={(_, newValue) => setActiveTab(newValue)}
            aria-label="Stock settings tabs"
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
                key={index}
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
              onClick={() => {
                if (editMode) saveSettings()
                else setEditMode(true)
              }}
              disabled={saving}
            >
              {saving ? "Saving..." : editMode ? "Save" : "Edit"}
            </Button>
          )}
        </Box>

        {/* General Tab */}
        <TabPanel value={activeTab} index={0}>
          <Box sx={{ px: 2 }}>
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}>
                <FormSection
                  variant="plain"
                  title="Notifications"
                  subtitle="Notify on stock status changes (low stock and no stock)."
                >
                  <FormControlLabel
                    control={
                      <Switch
                        checked={settings.lowStockAlert}
                        onChange={(e) => handleChange("lowStockAlert", e.target.checked)}
                        disabled={!editMode}
                      />
                    }
                    label="Notify on low stock"
                    sx={{ display: "block", mb: 1 }}
                  />
                  <FormControlLabel
                    control={
                      <Switch
                        checked={settings.outOfStockAlert}
                        onChange={(e) => handleChange("outOfStockAlert", e.target.checked)}
                        disabled={!editMode}
                      />
                    }
                    label="Notify on no stock"
                    sx={{ display: "block" }}
                  />
                </FormSection>
              </Grid>

              <Grid item xs={12} md={6}>
                <FormSection
                  variant="plain"
                  title="Stock behaviour"
                  subtitle="Control how stock quantities behave and display."
                >
                  <FormControlLabel
                    control={
                      <Switch
                        checked={settings.allowNegativeStock}
                        onChange={(e) => handleChange("allowNegativeStock", e.target.checked)}
                        disabled={!editMode}
                      />
                    }
                    label="Allow negative stock"
                    sx={{ display: "block", mb: 1 }}
                  />

                  <FormControl fullWidth sx={{ mb: 2 }}>
                    <InputLabel>Stock decimal places</InputLabel>
                    <Select
                      value={settings.stockDecimalPlaces}
                      onChange={(e) =>
                        handleChange("stockDecimalPlaces", Number(e.target.value) as 1 | 2 | 3)
                      }
                      label="Stock decimal places"
                      disabled={!editMode}
                    >
                      <MenuItem value={1}>1</MenuItem>
                      <MenuItem value={2}>2</MenuItem>
                      <MenuItem value={3}>3</MenuItem>
                    </Select>
                  </FormControl>

                  <FormControlLabel
                    control={
                      <Switch
                        checked={settings.autoReorderEnabled}
                        onChange={(e) => handleChange("autoReorderEnabled", e.target.checked)}
                        disabled={!editMode}
                      />
                    }
                    label="Automatic reordering (auto reorder)"
                    sx={{ display: "block" }}
                  />
                </FormSection>
              </Grid>
            </Grid>
          </Box>
        </TabPanel>

        {/* Integrations Tab */}
        <TabPanel value={activeTab} index={1}>
          <Box sx={{ px: 0 }}>
            <Grid container spacing={1.5}>
              {integrations.map((i) => (
                <Grid key={i.id} item xs={12} sm={6} md={4} lg={3}>
                  <Box
                    role="button"
                    tabIndex={0}
                    onClick={() => void openIntegrationModal(i.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault()
                        void openIntegrationModal(i.id)
                      }
                    }}
                    sx={{
                      height: "100%",
                      p: 1.5,
                      borderRadius: 1,
                      border: 1,
                      borderColor: "divider",
                      cursor: "pointer",
                      transition: "background-color 0.15s ease, border-color 0.15s ease",
                      "&:hover": {
                        bgcolor: "action.hover",
                        borderColor: "action.selected",
                      },
                    }}
                  >
                    <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}>
                      <Box sx={{ display: "flex", gap: 1, minWidth: 0, "& > :nth-of-type(2)": { display: "none" } }}>
                        <IntegrationLogo integration={i} />
                        <Box sx={{ fontSize: 22, lineHeight: 1 }}>{i.icon || "🔌"}</Box>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="subtitle1" sx={{ fontWeight: 900 }} noWrap>
                            {i.name}
                          </Typography>
                          <Typography variant="body2" color="text.secondary" sx={{ fontSize: "0.8rem" }}>
                            {i.description}
                          </Typography>
                        </Box>
                      </Box>
                      <Chip
                        size="small"
                        variant="outlined"
                        label={i.enabled ? (i.connected ? "Connected" : "Enabled") : "Disabled"}
                        color={i.enabled ? (i.connected ? "success" : "info") : "default"}
                      />
                    </Box>
                  </Box>
                </Grid>
              ))}
            </Grid>

            <CRUDModal
              open={integrationModalOpen}
              onClose={() => setIntegrationModalOpen(false)}
              title={integrations.find((i) => i.id === selectedIntegrationId)?.name || "Integration"}
              subtitle="Configure this integration."
              icon={<IntegrationIcon />}
              mode="edit"
              onSave={saveIntegrationDraft}
              saveButtonText={integrationDraft?.id === "gmail" ? "Done" : "Save"}
              maxWidth={integrationModalMaxWidth}
              fullWidth
            >
              {integrationDraft?.id === "gmail" && companyState.companyID ? (
                <GmailMailboxIntegrationSettings
                  configType="stock"
                  companyId={companyState.companyID}
                  siteId={companyState.selectedSiteID || "default"}
                  subsiteId={companyState.selectedSubsiteID || "default"}
                  defaultSenderName="1Stop Stock"
                  onAccountsChange={handleGmailAccountsChange}
                />
              ) : integrationDraft?.id === "square" ? (
                <Box>
                  <Tabs
                    value={kSeriesTab}
                    onChange={(_, v) => setKSeriesTab(v as 0 | 1 | 2 | 3)}
                    aria-label="square tabs"
                    variant="scrollable"
                    scrollButtons="auto"
                    sx={integrationTabsSx}
                  >
                    <Tab label="Guide" />
                    <Tab label="Config" />
                    <Tab label="Data" />
                    <Tab label="Settings" />
                  </Tabs>
                  {kSeriesTab === 0 ? (
                    <SquareConnectionGuide squareOAuthCallbackUrl={squareOAuthCallbackUrl} />
                  ) : kSeriesTab === 1 ? (
                    <SquareIntegrationSettings
                      embedGuide={false}
                      oauthReturnPath={SQ_STOCK_OAUTH_RETURN}
                      autoSyncAfterOAuthReturn={squarePostOAuthSnapshot}
                      oauthReturnSearchKey={location.search}
                      onPostOAuthSyncDone={handleSquarePostOAuthDone}
                    />
                  ) : kSeriesTab === 2 && companyState.companyID ? (
                    <SquareKIntegrationDataPanel
                      companyId={companyState.companyID}
                      siteId={companyState.selectedSiteID}
                      subsiteId={companyState.selectedSubsiteID}
                    />
                  ) : integrationDraft?.id === "square" ? (
                    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <Box>
                        <Typography component="span" sx={integrationFieldLabelSx}>
                          Enable
                        </Typography>
                        <IntegrationSettingChips
                          options={[
                            {
                              id: "enabled",
                              label: "Enabled",
                              active: Boolean(integrationDraft.enabled),
                              primaryWhenActive: true,
                              onToggle: () =>
                                setIntegrationDraft((prev) =>
                                  prev ? { ...prev, enabled: !prev.enabled } : prev,
                                ),
                            },
                          ]}
                        />
                      </Box>

                      <Box>
                        <Typography component="span" sx={integrationFieldLabelSx}>
                          Sync
                        </Typography>
                        <IntegrationSettingChips
                          options={[
                            {
                              id: "products",
                              label: "Products",
                              active: integrationDraft.config?.sync?.products !== false,
                              primaryWhenActive: false,
                              onToggle: () =>
                                setIntegrationDraft((prev) => {
                                  if (!prev) return prev
                                  const on = prev.config?.sync?.products !== false
                                  return {
                                    ...prev,
                                    config: {
                                      ...(prev.config || {}),
                                      sync: { ...((prev.config as any)?.sync || {}), products: !on },
                                    },
                                  }
                                }),
                            },
                            {
                              id: "inventory",
                              label: "Inventory",
                              active: integrationDraft.config?.sync?.inventory !== false,
                              primaryWhenActive: false,
                              onToggle: () =>
                                setIntegrationDraft((prev) => {
                                  if (!prev) return prev
                                  const on = prev.config?.sync?.inventory !== false
                                  return {
                                    ...prev,
                                    config: {
                                      ...(prev.config || {}),
                                      sync: { ...((prev.config as any)?.sync || {}), inventory: !on },
                                    },
                                  }
                                }),
                            },
                            {
                              id: "orders",
                              label: "Orders",
                              active: integrationDraft.config?.sync?.orders !== false,
                              primaryWhenActive: false,
                              onToggle: () =>
                                setIntegrationDraft((prev) => {
                                  if (!prev) return prev
                                  const on = prev.config?.sync?.orders !== false
                                  return {
                                    ...prev,
                                    config: {
                                      ...(prev.config || {}),
                                      sync: {
                                        ...((prev.config as any)?.sync || {}),
                                        orders: !on,
                                        sales: !on,
                                      },
                                    },
                                  }
                                }),
                            },
                            {
                              id: "payments",
                              label: "Payments",
                              active: integrationDraft.config?.sync?.payments !== false,
                              primaryWhenActive: false,
                              onToggle: () =>
                                setIntegrationDraft((prev) => {
                                  if (!prev) return prev
                                  const on = prev.config?.sync?.payments !== false
                                  return {
                                    ...prev,
                                    config: {
                                      ...(prev.config || {}),
                                      sync: { ...((prev.config as any)?.sync || {}), payments: !on },
                                    },
                                  }
                                }),
                            },
                          ]}
                        />
                      </Box>

                      <Box>
                        <Typography component="span" sx={integrationFieldLabelSx}>
                          Overwrite 1Stop
                        </Typography>
                        <IntegrationSettingChips
                          options={[
                            {
                              id: "overwrite",
                              label: "Overwrite 1Stop",
                              active:
                                integrationDraft.config?.overrideStockDataOnSync !== false &&
                                integrationDraft.config?.overridePosBillDataOnSync !== false,
                              primaryWhenActive: false,
                              onToggle: () =>
                                setIntegrationDraft((prev) => {
                                  if (!prev) return prev
                                  const on =
                                    prev.config?.overrideStockDataOnSync !== false &&
                                    prev.config?.overridePosBillDataOnSync !== false
                                  const next = !on
                                  return {
                                    ...prev,
                                    config: {
                                      ...(prev.config || {}),
                                      overrideStockDataOnSync: next,
                                      overridePosBillDataOnSync: next,
                                    },
                                  }
                                }),
                            },
                          ]}
                        />
                      </Box>

                      <Box>
                        <Typography component="span" sx={integrationFieldLabelSx}>
                          Push to Square
                        </Typography>
                        <IntegrationSettingChips
                          options={[
                            {
                              id: "push-products",
                              label: "Products",
                              active: (integrationDraft.config?.push as any)?.products === true,
                              primaryWhenActive: false,
                              onToggle: () =>
                                setIntegrationDraft((prev) => {
                                  if (!prev) return prev
                                  const push = { ...((prev.config as any)?.push || {}) }
                                  push.products = !push.products
                                  return { ...prev, config: { ...(prev.config || {}), push } }
                                }),
                            },
                            {
                              id: "push-inventory",
                              label: "Inventory",
                              active: (integrationDraft.config?.push as any)?.inventory === true,
                              primaryWhenActive: false,
                              onToggle: () =>
                                setIntegrationDraft((prev) => {
                                  if (!prev) return prev
                                  const push = { ...((prev.config as any)?.push || {}) }
                                  push.inventory = !push.inventory
                                  return { ...prev, config: { ...(prev.config || {}), push } }
                                }),
                            },
                            {
                              id: "push-catalog",
                              label: "Catalog",
                              active: (integrationDraft.config?.push as any)?.catalog === true,
                              primaryWhenActive: false,
                              onToggle: () =>
                                setIntegrationDraft((prev) => {
                                  if (!prev) return prev
                                  const push = { ...((prev.config as any)?.push || {}) }
                                  push.catalog = !push.catalog
                                  return { ...prev, config: { ...(prev.config || {}), push } }
                                }),
                            },
                          ]}
                        />
                      </Box>
                    </Box>
                  ) : null}
                </Box>
              ) : integrationDraft?.id === "lightspeed-k" ? (
                <Box>
                  <Tabs
                    value={kSeriesTab}
                    onChange={(_, v) => setKSeriesTab(v as 0 | 1 | 2 | 3)}
                    aria-label="k-series tabs"
                    variant="scrollable"
                    scrollButtons="auto"
                    sx={integrationTabsSx}
                  >
                    <Tab label="Guide" />
                    <Tab label="Config" />
                    <Tab label="Data" />
                    <Tab label="Settings" />
                  </Tabs>

                  {kSeriesTab === 0 ? (
                    <LightspeedKSeriesConnectionGuide lightspeedOAuthCallbackUrl={lightspeedOAuthCallbackUrl} />
                  ) : kSeriesTab === 1 ? (
                    <POSIntegrationSettings
                      embedGuide={false}
                      oauthReturnPath={LS_STOCK_OAUTH_RETURN}
                      autoSyncAfterOAuthReturn={lightspeedPostOAuthSnapshot}
                      oauthReturnSearchKey={location.search}
                      onPostOAuthSyncDone={handleLightspeedPostOAuthDone}
                    />
                  ) : kSeriesTab === 2 && companyState.companyID ? (
                    <LightspeedKIntegrationDataPanel
                      companyId={companyState.companyID}
                      siteId={companyState.selectedSiteID}
                      subsiteId={companyState.selectedSubsiteID}
                    />
                  ) : kSeriesTab === 3 ? (
                    <LightspeedKStockSettingsPanel
                      enabled={Boolean(integrationDraft.enabled)}
                      config={(integrationDraft.config || {}) as Record<string, any>}
                      onEnabledChange={(enabled) =>
                        setIntegrationDraft((prev) => (prev ? { ...prev, enabled } : prev))
                      }
                      onConfigChange={(config) =>
                        setIntegrationDraft((prev) => (prev ? { ...prev, config } : prev))
                      }
                    />
                  ) : null}
                </Box>
              ) : integrationDraft && isHospitalityIntegrationId(integrationDraft.id) ? (
                <HospitalityIntegrationPhaseOnePanel
                  draft={integrationDraft}
                  companyId={companyState.companyID}
                  siteId={companyState.selectedSiteID}
                  subsiteId={companyState.selectedSubsiteID}
                  onChange={(draft) => setIntegrationDraft(draft as StockIntegration)}
                />
              ) : integrationDraft ? (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <FormControlLabel
                    control={
                      <Switch
                        checked={Boolean(integrationDraft.enabled)}
                        onChange={(e) =>
                          setIntegrationDraft((prev) => (prev ? { ...prev, enabled: e.target.checked } : prev))
                        }
                      />
                    }
                    label="Enabled"
                  />
                  <TextField
                    label="Configuration (JSON)"
                    value={JSON.stringify(integrationDraft.config || {}, null, 2)}
                    onChange={(e) => {
                      try {
                        const parsed = JSON.parse(e.target.value || "{}")
                        setIntegrationDraft((prev) => (prev ? { ...prev, config: parsed } : prev))
                      } catch {
                        // keep editing; JSON validated on save by parse above
                      }
                    }}
                    fullWidth
                    multiline
                    minRows={6}
                  />
                  <Typography variant="caption" color="text.secondary">
                    Tip: paste key/value settings here if required by your integration.
                  </Typography>
                </Box>
              ) : null}
            </CRUDModal>
          </Box>
        </TabPanel>

        {/* Targets Tab */}
        <TabPanel value={activeTab} index={2}>
          <Box sx={{ px: 0 }}>
            <TableContainer sx={{ overflowX: "auto" }}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Type</TableCell>
                      <TableCell>GP%</TableCell>
                      <TableCell>Target</TableCell>
                      <TableCell>Notes</TableCell>
                      <TableCell align="right">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {targets.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5}>
                          <Typography variant="body2" color="text.secondary">
                            No targets yet. Use <strong>Add Target</strong> below to create one.
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      targets.map((t) => {
                        const typeLabel = t.type === "purchasing" ? "Purchasing" : "Stock Count"
                        const targetLabel =
                          t.type === "purchasing"
                            ? `Purchasing ≤ £${Number(t.purchasingMaxGBP ?? 0).toLocaleString()}`
                            : `Variance ≤ ${Number(t.stockCountVarianceMaxPercent ?? 0)}%`

                        return (
                          <TableRow key={t.id} hover>
                            <TableCell>
                              <BubbleChip
                                label={typeLabel}
                                displayTone={t.type === "purchasing" ? "info" : "secondary"}
                              />
                            </TableCell>
                            <TableCell>
                              <BubbleChip label={`${Number(t.gpPercent ?? 0)}%`} />
                            </TableCell>
                            <TableCell>
                              <BubbleChip label={targetLabel} />
                            </TableCell>
                            <TableCell sx={{ maxWidth: 320 }}>
                              <Typography variant="body2" noWrap title={t.notes || ""}>
                                {t.notes || "—"}
                              </Typography>
                            </TableCell>
                            <TableCell align="right">
                              <Tooltip title="Edit">
                                <IconButton size="small" onClick={() => openEditTarget(t)} disabled={!editMode}>
                                  <EditIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Delete">
                                <IconButton size="small" color="error" onClick={() => deleteTarget(t)} disabled={!editMode}>
                                  <DeleteIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            </TableCell>
                          </TableRow>
                        )
                      })
                    )}
                  </TableBody>
                </Table>
              </TableContainer>

            <Box sx={{ display: "flex", justifyContent: "center", mt: 2 }}>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={openCreateTarget}
                disabled={!editMode}
              >
                Add Target
              </Button>
            </Box>

            <CRUDModal
              open={targetModalOpen}
              onClose={(reason) => {
                setTargetModalOpen(false)
                if (isCrudModalHardDismiss(reason)) {
                  const __workspaceOnClose = closeTargetModal
                  if (typeof __workspaceOnClose === "function") {
                    __workspaceOnClose(reason)
                  }
                }
              }}
              workspaceFormShortcut={{
                crudEntity: "stockSettingsModal1",
                crudMode: targetMode,
              }}
              title={targetMode === "create" ? "Add Target" : "Edit Target"}
              subtitle="Targets save automatically"
              icon={<TargetsIcon />}
              mode={targetMode}
              onSave={async (...args) => {
                const __workspaceOnSave = saveTarget
                if (typeof __workspaceOnSave !== "function") return undefined
                const result = await __workspaceOnSave(...args)
                removeWorkspaceFormDraft(location.pathname, {
                  crudEntity: "stockSettingsModal1",
                  crudMode: targetMode,
                })
                return result
              }}
            >
              <Grid container spacing={2}>
                <Grid item xs={12}>
                  <BubbleChipField label="Type">
                    <BubbleChip
                      label="Purchasing"
                      selected={targetForm.type === "purchasing"}
                      onClick={() => setTargetForm((p) => ({ ...p, type: "purchasing" }))}
                    />
                    <BubbleChip
                      label="Stock Count"
                      selected={targetForm.type === "stockCount"}
                      onClick={() => setTargetForm((p) => ({ ...p, type: "stockCount" }))}
                    />
                  </BubbleChipField>
                </Grid>

                <Grid item xs={12}>
                  <BubbleChipField label="GP%">
                    {GP_PERCENT_OPTIONS.map((val) => (
                      <BubbleChip
                        key={val}
                        label={`${val}%`}
                        selected={Number(targetForm.gpPercent) === val}
                        onClick={() => setTargetForm((p) => ({ ...p, gpPercent: val }))}
                      />
                    ))}
                  </BubbleChipField>
                </Grid>

                <Grid item xs={12}>
                  {targetForm.type === "purchasing" ? (
                    <BubbleChipField label="Purchasing target">
                      {PURCHASING_TARGET_OPTIONS.map((v) => (
                        <BubbleChip
                          key={v}
                          label={`≤ £${v.toLocaleString()}`}
                          selected={Number(targetForm.purchasingMaxGBP) === v}
                          onClick={() => setTargetForm((p) => ({ ...p, purchasingMaxGBP: v }))}
                        />
                      ))}
                    </BubbleChipField>
                  ) : (
                    <BubbleChipField label="Max variance">
                      {VARIANCE_TARGET_OPTIONS.map((v) => (
                        <BubbleChip
                          key={v}
                          label={`≤ ${v}%`}
                          selected={Number(targetForm.stockCountVarianceMaxPercent) === v}
                          onClick={() =>
                            setTargetForm((p) => ({ ...p, stockCountVarianceMaxPercent: v }))
                          }
                        />
                      ))}
                    </BubbleChipField>
                  )}
                </Grid>

                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Notes (optional)"
                    value={targetForm.notes}
                    onChange={(e) => setTargetForm((p) => ({ ...p, notes: e.target.value }))}
                    placeholder='e.g. "Monthly purchasing target"'
                  />
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
                    Tip: You can create multiple targets for different GP% bands.
                  </Typography>
                </Grid>
              </Grid>
            </CRUDModal>
          </Box>
        </TabPanel>
      </Box>
    </Box>
  )
}

export default StockSettings
