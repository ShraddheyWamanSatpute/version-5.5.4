"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Checkbox,
  ListItemText,
  Paper,
  Select,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material"
import {
  Check as CheckIcon,
  CheckCircle as CheckCircleIcon,
  ContentCopy as CopyIcon,
  Link as LinkIcon,
  Settings as SettingsIcon,
  Sync as SyncIcon,
} from "@mui/icons-material"
import { useCompany } from "../../../backend/context/CompanyContext"
import { APP_KEYS, getSquareKEdgeBaseUrl } from "../../../backend/config/keys"
import { auth } from "../../../backend/services/Firebase"
import { supabase } from "../../../backend/services/Supabase"
import {
  SQUARE_K_DEFAULT_SCOPES,
  SQUARE_K_KNOWN_SCOPES,
  normalizeSquareKOauthScopes,
  parseSquareKOauthScopeList,
  squareKOauthScopesToString,
} from "../../constants/squareK"
import SquareConnectionGuide from "./SquareConnectionGuide"
import {
  integrationFieldLabelSx,
  integrationSectionPaperSx,
  integrationTabsSx,
} from "../reusable/integrationConnectionGuideLayout"
import PosIntegrationAuditPanel from "./PosIntegrationAuditPanel"
import PosProductMappingPanel from "./PosProductMappingPanel"
import PosSyncResultPanel, { type PosSyncResult } from "./PosSyncResultPanel"

type SquareSettings = Record<string, unknown> & {
  isConnected?: boolean
  squareLocationId?: string
  squareLocationName?: string
  environment?: "production" | "trial"
  hasServerSecret?: boolean
  clientId?: string
}

type LocationRow = { squareLocationId: string; locationName?: string }

interface SquareIntegrationSettingsProps {
  companyId?: string
  siteId?: string
  subsiteId?: string
  oauthReturnPath?: string
  autoSyncAfterOAuthReturn?: boolean
  oauthReturnSearchKey?: string
  onPostOAuthSyncDone?: () => void
  /** When false, connection guide is shown by parent (e.g. Stock Settings Guide tab). */
  embedGuide?: boolean
}

const SquareIntegrationSettings: React.FC<SquareIntegrationSettingsProps> = ({
  companyId: propCompanyId,
  siteId: propSiteId,
  subsiteId: propSubsiteId,
  oauthReturnPath,
  autoSyncAfterOAuthReturn,
  oauthReturnSearchKey,
  onPostOAuthSyncDone,
  embedGuide = true,
}) => {
  const { state: companyState } = useCompany()
  const companyId = propCompanyId || companyState.companyID
  const siteId = propSiteId || companyState.selectedSiteID
  const subsiteId = propSubsiteId || companyState.selectedSubsiteID

  const squareEdgeBase = useMemo(() => getSquareKEdgeBaseUrl().replace(/\/+$/, ""), [])
  const squareOAuthCallbackUrl = useMemo(
    () => (squareEdgeBase ? `${squareEdgeBase}/callback` : ""),
    [squareEdgeBase],
  )

  const [settings, setSettings] = useState<SquareSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [oauthClientId, setOauthClientId] = useState("")
  const [oauthClientSecret, setOauthClientSecret] = useState("")
  const [oauthScopeInput, setOauthScopeInput] = useState(SQUARE_K_DEFAULT_SCOPES)
  const [syncProducts, setSyncProducts] = useState(true)
  const [syncSales, setSyncSales] = useState(true)
  const [syncInventory, setSyncInventory] = useState(true)
  const [syncPayments, setSyncPayments] = useState(true)
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false)
  const [autoSyncInterval, setAutoSyncInterval] = useState(60)
  const [integrationEnabled, setIntegrationEnabled] = useState(false)
  const [locations, setLocations] = useState<LocationRow[]>([])
  const [locationsLoading, setLocationsLoading] = useState(false)
  const [selectedLocationId, setSelectedLocationId] = useState("")
  const [disconnectDialogOpen, setDisconnectDialogOpen] = useState(false)
  const [settingsInnerTab, setSettingsInnerTab] = useState(0)
  const [syncFrom, setSyncFrom] = useState("")
  const [syncTo, setSyncTo] = useState("")
  const [lastSyncResult, setLastSyncResult] = useState<PosSyncResult>(null)
  const processedOAuthSearchRef = useRef<string | null>(null)

  useEffect(() => {
    const now = new Date()
    const from = new Date(now)
    from.setDate(from.getDate() - 30)
    const fmt = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
    setSyncFrom(fmt(from))
    setSyncTo(fmt(now))
  }, [])

  const settingsRowId = () => {
    if (!companyId) return null
    return `square:${companyId}:${siteId || "company"}:${subsiteId || "none"}`
  }

  const getAuthToken = async () => {
    const user = auth.currentUser
    if (!user) throw new Error("You must be signed in to manage Square")
    return user.getIdToken()
  }

  const secureRequest = async (op: string, init?: RequestInit) => {
    const token = await getAuthToken()
    const anon = String(APP_KEYS.supabase?.anonKey || "").trim()
    if (!squareEdgeBase) throw new Error("Supabase URL is not configured.")
    if (!anon) throw new Error("Supabase anon key is not configured.")
    const url = `${squareEdgeBase}?op=${encodeURIComponent(op)}`
    const headers: Record<string, string> = {
      apikey: anon,
      Authorization: `Bearer ${anon}`,
      "X-Firebase-Authorization": `Bearer ${token}`,
    }
    if (init?.body) headers["Content-Type"] = "application/json"
    const response = await fetch(url, {
      ...init,
      headers: { ...headers, ...(init?.headers as Record<string, string> | undefined) },
    })
    const data = await response.json().catch(() => ({}))
    if (!response.ok || data?.ok === false) {
      throw new Error(data?.error || `Request failed (${response.status})`)
    }
    return data
  }

  const loadSettings = async () => {
    if (!companyId) return
    try {
      setLoading(true)
      const rowId = settingsRowId()
      if (!rowId) return
      const { data, error } = await supabase.from("pos_integration_settings").select("value").eq("id", rowId).maybeSingle()
      if (error) throw error
      if (data?.value) {
        const raw = data.value as Record<string, unknown>
        setOauthClientId(String(raw.clientId || "").trim())
        setOauthScopeInput(normalizeSquareKOauthScopes(String(raw.scope || "") || SQUARE_K_DEFAULT_SCOPES))
        const { clientSecret: _s, accessToken: _a, refreshToken: _r, ...safe } = raw
        setSettings(safe)
        setSyncProducts(safe.syncProducts !== false)
        setSyncSales(safe.syncSales !== false)
        setSyncInventory(safe.syncInventory !== false)
        setSyncPayments(safe.syncPayments !== false)
        setIntegrationEnabled(safe.isEnabled === true)
        setAutoSyncEnabled(Boolean(safe.autoSyncEnabled))
        setAutoSyncInterval(Number(safe.autoSyncInterval) > 0 ? Number(safe.autoSyncInterval) : 60)
        setSelectedLocationId(String(safe.squareLocationId || "").trim())
      } else {
        setSettings({
          provider: "square",
          isEnabled: false,
          isConnected: false,
          syncStatus: "idle",
          environment: "production",
          scope: SQUARE_K_DEFAULT_SCOPES,
          syncProducts: true,
          syncSales: true,
          syncInventory: true,
          syncPayments: true,
          autoSyncEnabled: false,
          autoSyncInterval: 60,
          overrideStockDataOnSync: true,
          overridePosBillDataOnSync: true,
          createdAt: Date.now(),
        })
        setOauthClientId("")
        setOauthScopeInput(SQUARE_K_DEFAULT_SCOPES)
      }
      setOauthClientSecret("")
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load settings")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (companyId) loadSettings()
  }, [companyId, siteId, subsiteId])

  const saveSettings = async () => {
    if (!companyId || !settings) return
    try {
      setSaving(true)
      const rowId = settingsRowId()
      if (!rowId) return
      const updated = {
        ...settings,
        provider: "square",
        isEnabled: integrationEnabled,
        clientId: oauthClientId.trim() || undefined,
        redirectUri: squareOAuthCallbackUrl || undefined,
        scope: normalizeSquareKOauthScopes(oauthScopeInput),
        syncProducts,
        syncSales,
        syncInventory,
        syncPayments,
        autoSyncEnabled: integrationEnabled ? autoSyncEnabled : false,
        autoSyncInterval,
        updatedAt: Date.now(),
      }
      const now = Date.now()
      const { data: existingRow } = await supabase.from("pos_integration_settings").select("created_at").eq("id", rowId).maybeSingle()
      const prevCreated = (existingRow as { created_at?: number } | null)?.created_at
      const { error } = await supabase.from("pos_integration_settings").upsert({
        id: rowId,
        company_id: companyId,
        site_id: siteId || null,
        subsite_id: subsiteId || null,
        provider: "square",
        value: updated,
        updated_at: now,
        created_at: typeof prevCreated === "number" ? prevCreated : now,
      } as any)
      if (error) throw error
      setSettings(updated)
      setSuccess("Settings saved")
      setTimeout(() => setSuccess(null), 3000)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save settings")
    } finally {
      setSaving(false)
    }
  }

  const handleConnect = async () => {
    if (!companyId || !settings) return
    try {
      setSaving(true)
      const idTrim = oauthClientId.trim() || String(settings.clientId || "").trim()
      if (!idTrim) {
        throw new Error("Enter your Square Application ID (and Secret once), then Connect.")
      }
      if (!oauthClientSecret.trim() && !settings.hasServerSecret) {
        throw new Error("Enter your Square Application Secret (saved server-side only).")
      }
      await secureRequest("save-credentials", {
        method: "POST",
        body: JSON.stringify({
          companyId,
          ...(siteId ? { siteId } : {}),
          ...(subsiteId ? { subsiteId } : {}),
          clientId: idTrim,
          ...(oauthClientSecret.trim() ? { clientSecret: oauthClientSecret.trim() } : {}),
          redirectUri: squareOAuthCallbackUrl || undefined,
          scope: normalizeSquareKOauthScopes(oauthScopeInput),
          environment: settings.environment === "trial" ? "trial" : "production",
        }),
      })
      setOauthClientSecret("")
      await saveSettings()
      const returnPath =
        (oauthReturnPath && oauthReturnPath.trim()) ||
        `${window.location.pathname}${window.location.search || ""}`
      const params = new URLSearchParams({
        company_id: companyId,
        return_path: returnPath,
        return_origin: window.location.origin,
        scope: normalizeSquareKOauthScopes(oauthScopeInput),
      })
      if (siteId) params.set("site_id", siteId)
      if (subsiteId) params.set("subsite_id", subsiteId)
      if (settings.environment === "trial") params.set("environment", "trial")
      window.location.href = `${squareEdgeBase}?op=oauth&${params.toString()}`
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to connect")
      setSaving(false)
    }
  }

  const handleDiscoverLocations = async () => {
    if (!companyId) return
    try {
      setLocationsLoading(true)
      const data = await secureRequest("businesses", {
        method: "POST",
        body: JSON.stringify({ companyId, ...(siteId ? { siteId } : {}), ...(subsiteId ? { subsiteId } : {}) }),
      })
      const list = Array.isArray(data?.locations) ? data.locations : []
      setLocations(list)
      if (!list.length) setError("No active Square locations found.")
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load locations")
    } finally {
      setLocationsLoading(false)
    }
  }

  const handleSaveLocation = async () => {
    if (!companyId || !selectedLocationId) return
    try {
      setSaving(true)
      await secureRequest("save-location", {
        method: "POST",
        body: JSON.stringify({
          companyId,
          ...(siteId ? { siteId } : {}),
          ...(subsiteId ? { subsiteId } : {}),
          squareLocationId: selectedLocationId,
        }),
      })
      const match = locations.find((l) => l.squareLocationId === selectedLocationId)
      setSettings((prev) =>
        prev
          ? {
              ...prev,
              squareLocationId: selectedLocationId,
              squareLocationName: match?.locationName || prev.squareLocationName,
            }
          : prev,
      )
      setSuccess("Square location saved")
      setTimeout(() => setSuccess(null), 3000)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save location")
    } finally {
      setSaving(false)
    }
  }

  const handleDisconnect = async () => {
    if (!companyId) return
    try {
      setLoading(true)
      await secureRequest("disconnect", {
        method: "POST",
        body: JSON.stringify({ companyId, ...(siteId ? { siteId } : {}), ...(subsiteId ? { subsiteId } : {}) }),
      })
      await loadSettings()
      setDisconnectDialogOpen(false)
      setSuccess("Disconnected from Square")
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to disconnect")
    } finally {
      setLoading(false)
    }
  }

  const handleIntegrationEnabledChange = async (enabled: boolean) => {
    if (!enabled) setAutoSyncEnabled(false)
    setIntegrationEnabled(enabled)
    setSettings((prev) =>
      prev ? { ...prev, isEnabled: enabled, autoSyncEnabled: enabled ? Boolean(prev.autoSyncEnabled) : false } : prev,
    )
    if (!companyId || !settings) return
    try {
      setSaving(true)
      const rowId = settingsRowId()
      if (!rowId) return
      const updated = {
        ...settings,
        isEnabled: enabled,
        autoSyncEnabled: enabled ? autoSyncEnabled : false,
        updatedAt: Date.now(),
      }
      const now = Date.now()
      const { data: existingRow } = await supabase.from("pos_integration_settings").select("created_at").eq("id", rowId).maybeSingle()
      const prevCreated = (existingRow as { created_at?: number } | null)?.created_at
      const { error } = await supabase.from("pos_integration_settings").upsert({
        id: rowId,
        company_id: companyId,
        site_id: siteId || null,
        subsite_id: subsiteId || null,
        provider: "square",
        value: updated,
        updated_at: now,
        created_at: typeof prevCreated === "number" ? prevCreated : now,
      } as any)
      if (error) throw error
      setSettings(updated)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update integration status")
    } finally {
      setSaving(false)
    }
  }

  const handleSync = async () => {
    if (!companyId) return
    if (!integrationEnabled) {
      setError("Square is disabled. Turn on Integration enabled to sync.")
      return
    }
    try {
      setSyncing(true)
      await saveSettings()
      const syncPayload = await secureRequest("sync", {
        method: "POST",
        body: JSON.stringify({
          companyId,
          ...(siteId ? { siteId } : {}),
          ...(subsiteId ? { subsiteId } : {}),
          syncProducts,
          syncSales,
          syncInventory,
          syncPayments,
          ...(settings?.squareLocationId ? { squareLocationId: settings.squareLocationId } : {}),
          ...(syncFrom ? { startDate: new Date(syncFrom).toISOString() } : {}),
          ...(syncTo ? { endDate: new Date(syncTo).toISOString() } : {}),
        }),
      })
      setLastSyncResult(syncPayload as PosSyncResult)
      await loadSettings()
      setSuccess("Sync completed")
      setTimeout(() => setSuccess(null), 5000)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Sync failed")
      await loadSettings().catch(() => {})
    } finally {
      setSyncing(false)
    }
  }

  useEffect(() => {
    if (!autoSyncAfterOAuthReturn || !companyId || !oauthReturnSearchKey) return
    const sp = new URLSearchParams(oauthReturnSearchKey)
    if (sp.get("success") !== "true" || sp.get("provider") !== "square") return
    if (processedOAuthSearchRef.current === oauthReturnSearchKey) return
    if (!settings?.isConnected) return
    processedOAuthSearchRef.current = oauthReturnSearchKey
    void (async () => {
      try {
        setSyncing(true)
        await saveSettings()
        const syncPayload = await secureRequest("sync", {
          method: "POST",
          body: JSON.stringify({
            companyId,
            ...(siteId ? { siteId } : {}),
            ...(subsiteId ? { subsiteId } : {}),
            syncProducts,
            syncSales,
            syncInventory,
            syncPayments,
            ...(syncFrom ? { startDate: new Date(syncFrom).toISOString() } : {}),
            ...(syncTo ? { endDate: new Date(syncTo).toISOString() } : {}),
          }),
        })
        setLastSyncResult(syncPayload as PosSyncResult)
        await loadSettings()
        setSuccess("Square connected. Snapshot sync finished.")
      } catch (err: unknown) {
        setError(
          err instanceof Error
            ? err.message
            : "Connected, but sync failed. Save a Square location, then Sync.",
        )
      } finally {
        setSyncing(false)
        onPostOAuthSyncDone?.()
      }
    })()
  }, [autoSyncAfterOAuthReturn, oauthReturnSearchKey, companyId, settings?.isConnected])

  const selectedScopes = useMemo(() => parseSquareKOauthScopeList(oauthScopeInput), [oauthScopeInput])
  const scopeOptions = useMemo(() => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const s of [...SQUARE_K_KNOWN_SCOPES, ...selectedScopes]) {
      const k = s.toUpperCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push(s)
    }
    return out
  }, [selectedScopes])

  if (loading && !settings) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", p: 3 }}>
        <CircularProgress />
      </Box>
    )
  }

  const isConnected = Boolean(settings?.isConnected)
  const integrationActive = integrationEnabled && isConnected

  const scopeLabelTrailing = (
    <Button
      size="small"
      sx={{ textTransform: "none", minHeight: 0, py: 0, flexShrink: 0 }}
      onClick={() => setOauthScopeInput(SQUARE_K_DEFAULT_SCOPES)}
    >
      Restore defaults
    </Button>
  )

  const configFieldLabelRow = (label: string, trailing?: React.ReactNode) => (
    <Box
      sx={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-end",
        gap: 1,
        mb: 0.5,
        minHeight: 28,
      }}
    >
      <Typography component="label" sx={{ ...integrationFieldLabelSx, mb: 0 }}>
        {label}
      </Typography>
      {trailing ?? (
        <Button
          size="small"
          tabIndex={-1}
          aria-hidden
          disableRipple
          sx={{
            visibility: "hidden",
            pointerEvents: "none",
            textTransform: "none",
            minHeight: 0,
            py: 0,
            flexShrink: 0,
          }}
        >
          Restore defaults
        </Button>
      )}
    </Box>
  )

  const scopeMultiselect = (
    <>
      {configFieldLabelRow("OAuth scopes", scopeLabelTrailing)}
      <FormControl fullWidth size="small">
        <Select
          multiple
          value={selectedScopes}
          onChange={(e) => {
            const v = e.target.value
            const list = typeof v === "string" ? v.split(/\s+/) : (v as string[])
            setOauthScopeInput(squareKOauthScopesToString(list))
          }}
          renderValue={(selected) => (selected as string[]).join(" ")}
          MenuProps={{ PaperProps: { sx: { maxHeight: 320 } } }}
        >
          {scopeOptions.map((scope) => (
            <MenuItem key={scope} value={scope}>
              <Checkbox size="small" checked={selectedScopes.includes(scope)} />
              <ListItemText primary={scope} />
            </MenuItem>
          ))}
        </Select>
      </FormControl>
    </>
  )

  const statusChip = isConnected ? (
    <Chip
      icon={<CheckCircleIcon />}
      label={integrationEnabled ? "Connected" : "Connected (disabled)"}
      color={integrationEnabled ? "success" : "default"}
      variant="outlined"
      size="small"
    />
  ) : null

  const body = (
    <>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
              {error}
            </Alert>
          )}
          {success && (
            <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>
              {success}
            </Alert>
          )}

          {!isConnected ? (
            <>
              {embedGuide ? <SquareConnectionGuide squareOAuthCallbackUrl={squareOAuthCallbackUrl} /> : null}
              {embedGuide ? <Divider sx={{ my: 2 }} /> : null}
              <Box
                sx={
                  embedGuide
                    ? { ...integrationSectionPaperSx, mb: 2, p: 2 }
                    : { mb: 2, display: "flex", flexDirection: "column", gap: 2 }
                }
              >
                {embedGuide || statusChip ? (
                  <Box
                    sx={{
                      display: "flex",
                      justifyContent: embedGuide ? "space-between" : "flex-end",
                      alignItems: "flex-start",
                      gap: 1,
                      mb: embedGuide ? 2 : statusChip ? 1 : 0,
                    }}
                  >
                    {embedGuide ? (
                      <Box>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                          OAuth credentials
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          Paste your Application ID and secret, then connect.
                        </Typography>
                      </Box>
                    ) : null}
                    {statusChip}
                  </Box>
                ) : null}
              <Grid container spacing={2} alignItems="flex-start">
                <Grid item xs={12} sm={6}>
                  <Typography component="label" sx={integrationFieldLabelSx}>
                    Application ID
                  </Typography>
                  <TextField
                    value={oauthClientId}
                    onChange={(e) => setOauthClientId(e.target.value)}
                    fullWidth
                    size="small"
                    autoComplete="off"
                    placeholder="sq0idp-…"
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <Typography component="label" sx={integrationFieldLabelSx}>
                    Application secret
                  </Typography>
                  <TextField
                    type="password"
                    value={oauthClientSecret}
                    onChange={(e) => setOauthClientSecret(e.target.value)}
                    fullWidth
                    size="small"
                    autoComplete="new-password"
                    placeholder={settings?.hasServerSecret ? "Leave blank to keep" : "Paste secret once"}
                    helperText={
                      settings?.hasServerSecret
                        ? "Leave blank to keep the saved secret."
                        : "Stored on our servers only — not kept in the browser."
                    }
                  />
                </Grid>
                <Grid item xs={12} sm={6} sx={{ display: "flex", flexDirection: "column" }}>
                  {configFieldLabelRow("Environment")}
                  <FormControl fullWidth size="small">
                    <Select
                      value={settings?.environment === "trial" ? "trial" : "production"}
                      onChange={(e) =>
                        setSettings((prev) =>
                          prev ? { ...prev, environment: e.target.value as "production" | "trial" } : prev,
                        )
                      }
                    >
                      <MenuItem value="production">Production</MenuItem>
                      <MenuItem value="trial">Sandbox</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} sm={6} sx={{ display: "flex", flexDirection: "column" }}>
                  {scopeMultiselect}
                </Grid>
              </Grid>
              {embedGuide ? (
                <Paper variant="outlined" sx={{ p: 1.5, mt: 2, mb: 2, display: "flex", gap: 1, alignItems: "center" }}>
                  <Typography variant="body2" component="code" sx={{ flex: 1, wordBreak: "break-all", fontSize: "0.8rem" }}>
                    {squareOAuthCallbackUrl || "(Configure Supabase URL)"}
                  </Typography>
                  <IconButton
                    size="small"
                    onClick={() => {
                      void navigator.clipboard.writeText(squareOAuthCallbackUrl || "")
                      setCopied(true)
                      setTimeout(() => setCopied(false), 2000)
                    }}
                  >
                    {copied ? <CheckIcon color="success" /> : <CopyIcon />}
                  </IconButton>
                </Paper>
              ) : null}
              <Box sx={{ display: "flex", justifyContent: "center", mt: 2.5, pt: 1 }}>
                <Button
                  variant="contained"
                  startIcon={<LinkIcon />}
                  onClick={handleConnect}
                  disabled={saving}
                  size={embedGuide ? "large" : "medium"}
                  sx={{ minWidth: { xs: "100%", sm: 240 }, maxWidth: 320 }}
                >
                  {saving ? "Connecting…" : "Connect to Square"}
                </Button>
              </Box>
              </Box>
            </>
          ) : (
            <>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 2 }}>
                {settings?.squareLocationName || "Square"} ·{" "}
                {subsiteId ? "Subsite" : siteId ? "Site" : "Company"}
                {settings?.lastSyncAt
                  ? ` · Last sync: ${new Date(Number(settings.lastSyncAt)).toLocaleString()}`
                  : ""}
              </Typography>

              <FormControlLabel
                control={
                  <Switch
                    checked={integrationEnabled}
                    onChange={(e) => void handleIntegrationEnabledChange(e.target.checked)}
                    disabled={saving}
                  />
                }
                label="Integration enabled"
                sx={{ mb: 1 }}
              />
              {!integrationEnabled && (
                <Alert severity="info" sx={{ mb: 2 }}>
                  Disabled: sync and auto-sync are off. Mirrored Square products and bills are hidden until you enable
                  again. OAuth stays connected until you disconnect.
                </Alert>
              )}

              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>
                Square location
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                Choose which Square location to sync. Required before the first sync.
              </Typography>
              <Grid container spacing={2} alignItems="flex-end" sx={{ mb: 2 }}>
                <Grid item xs={12} md={7}>
                  <Typography component="label" sx={integrationFieldLabelSx}>
                    Location
                  </Typography>
                  <FormControl fullWidth size="small" disabled={!locations.length}>
                    <Select
                      value={selectedLocationId}
                      onChange={(e) => setSelectedLocationId(String(e.target.value))}
                      displayEmpty
                    >
                      <MenuItem value="">
                        <em>{locations.length ? "Select location…" : "Discover locations first"}</em>
                      </MenuItem>
                      {locations.map((loc) => (
                        <MenuItem key={loc.squareLocationId} value={loc.squareLocationId}>
                          {loc.locationName || loc.squareLocationId}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>
                <Grid
                  item
                  xs={12}
                  md={5}
                  sx={{ display: "flex", gap: 1, flexWrap: "wrap", justifyContent: { md: "flex-end" } }}
                >
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={handleDiscoverLocations}
                    disabled={locationsLoading}
                    sx={{ flex: { xs: 1, md: "none" } }}
                  >
                    {locationsLoading ? "Loading…" : "Discover"}
                  </Button>
                  <Button
                    size="small"
                    variant="contained"
                    onClick={handleSaveLocation}
                    disabled={!selectedLocationId || saving}
                    sx={{ flex: { xs: 1, md: "none" } }}
                  >
                    Save location
                  </Button>
                </Grid>
              </Grid>
              {!settings?.squareLocationId && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                  Save a Square location before syncing.
                </Alert>
              )}

              <Tabs
                value={settingsInnerTab}
                onChange={(_, v) => setSettingsInnerTab(v)}
                sx={{ ...integrationTabsSx, mb: 2 }}
              >
                <Tab label="Sync" />
                <Tab label="Audit" />
                <Tab label="Product mapping" />
              </Tabs>

              {settingsInnerTab === 0 && (
                <>
                  <Typography component="label" sx={{ ...integrationFieldLabelSx, display: "block", mb: 1 }}>
                    What to sync
                  </Typography>
                  <Grid container spacing={1} sx={{ mb: 2 }}>
                    {[
                      ["Products", syncProducts, setSyncProducts],
                      ["Inventory", syncInventory, setSyncInventory],
                      ["Orders", syncSales, setSyncSales],
                      ["Payments", syncPayments, setSyncPayments],
                    ].map(([label, checked, setter]) => (
                      <Grid item xs={6} sm={3} key={String(label)}>
                        <FormControlLabel
                          control={
                            <Switch
                              size="small"
                              checked={Boolean(checked)}
                              onChange={(e) => (setter as (v: boolean) => void)(e.target.checked)}
                            />
                          }
                          label={String(label)}
                        />
                      </Grid>
                    ))}
                  </Grid>
                  <Grid container spacing={2} sx={{ mb: 2 }}>
                    <Grid item xs={12} sm={6}>
                      <Typography component="label" sx={integrationFieldLabelSx}>
                        Orders from
                      </Typography>
                      <TextField
                        type="datetime-local"
                        size="small"
                        fullWidth
                        value={syncFrom}
                        onChange={(e) => setSyncFrom(e.target.value)}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography component="label" sx={integrationFieldLabelSx}>
                        Orders to
                      </Typography>
                      <TextField
                        type="datetime-local"
                        size="small"
                        fullWidth
                        value={syncTo}
                        onChange={(e) => setSyncTo(e.target.value)}
                      />
                    </Grid>
                  </Grid>
                  <Grid container spacing={1} alignItems="center" sx={{ mb: 2 }}>
                    <Grid item xs={12} sm="auto">
                      <FormControlLabel
                        control={
                          <Switch
                            size="small"
                            checked={autoSyncEnabled}
                            onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                            disabled={!integrationEnabled}
                          />
                        }
                        label="Auto sync"
                        sx={{ m: 0 }}
                      />
                    </Grid>
                    {integrationEnabled && autoSyncEnabled ? (
                      <Grid item xs={12} sm={4} md={3}>
                        <Typography component="label" sx={integrationFieldLabelSx}>
                          Interval
                        </Typography>
                        <FormControl size="small" fullWidth sx={{ maxWidth: 220 }}>
                          <Select
                            value={autoSyncInterval}
                            onChange={(e) => setAutoSyncInterval(Number(e.target.value))}
                          >
                            <MenuItem value={15}>15 min</MenuItem>
                            <MenuItem value={30}>30 min</MenuItem>
                            <MenuItem value={60}>1 hr</MenuItem>
                            <MenuItem value={240}>4 hr</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                    ) : null}
                  </Grid>

                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                    <Button
                      variant="contained"
                      startIcon={syncing ? <CircularProgress size={16} /> : <SyncIcon />}
                      onClick={handleSync}
                      disabled={syncing || !integrationActive}
                    >
                      {syncing ? "Syncing…" : "Sync now"}
                    </Button>
                    <Button variant="outlined" onClick={saveSettings} disabled={saving}>
                      Save
                    </Button>
                    <Button variant="outlined" color="error" onClick={() => setDisconnectDialogOpen(true)}>
                      Disconnect
                    </Button>
                  </Box>
                  <PosSyncResultPanel result={lastSyncResult} title="Last sync" />
                </>
              )}

              {settingsInnerTab === 1 && <PosIntegrationAuditPanel settingsRowId={settingsRowId()} />}

              {settingsInnerTab === 2 && companyId && (
                <PosProductMappingPanel
                  provider="square"
                  edgeBase={squareEdgeBase}
                  companyId={companyId}
                  siteId={siteId}
                  subsiteId={subsiteId}
                />
              )}
            </>
          )}
    </>
  )

  return (
    <Box sx={{ p: 0 }}>
      {embedGuide ? (
        <Card variant="outlined">
          <CardHeader
            title="Square"
            subheader="Read-only sync: catalog, inventory, orders, and payments for this company/site."
            avatar={<SettingsIcon />}
            action={statusChip}
          />
          <CardContent>{body}</CardContent>
        </Card>
      ) : (
        body
      )}

      <Dialog open={disconnectDialogOpen} onClose={() => setDisconnectDialogOpen(false)}>
        <DialogTitle>Disconnect Square?</DialogTitle>
        <DialogContent>
          <Typography>You will need to reconnect and re-authorize to sync again.</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDisconnectDialogOpen(false)}>Cancel</Button>
          <Button color="error" variant="contained" onClick={handleDisconnect}>
            Disconnect
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

export default SquareIntegrationSettings
