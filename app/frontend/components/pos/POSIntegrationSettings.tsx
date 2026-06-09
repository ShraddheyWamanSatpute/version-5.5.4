/**
 * POS Integration Settings Component
 * Manages POS system integrations (Lightspeed, Square, Toast, etc.)
 */

"use client"

import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  Box,
  Card,
  CardContent,
  CardHeader,
  Typography,
  Button,
  Switch,
  FormControlLabel,
  Alert,
  CircularProgress,
  Divider,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  Checkbox,
  ListItemText,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  IconButton,
  Tooltip,
  Snackbar,
  Paper,
  Tab,
  Tabs,
  TextField,
} from '@mui/material'
import {
  Sync as SyncIcon,
  CheckCircle as CheckCircleIcon,
  Link as LinkIcon,
  Settings as SettingsIcon,
  Help as HelpIcon,
  ContentCopy as CopyIcon,
  ExpandMore as ExpandMoreIcon,
  Check as CheckIcon,
} from '@mui/icons-material'
import { useCompany } from '../../../backend/context/CompanyContext'
import { APP_KEYS, getLightspeedKEdgeBaseUrl } from '../../../backend/config/keys'
import { LightspeedSettings } from '../../../backend/services/pos-integration/types'
import { auth } from '../../../backend/services/Firebase'
import { supabase } from "../../../backend/services/Supabase"
import LightspeedKSeriesConnectionGuide from "./LightspeedKSeriesConnectionGuide"
import {
  integrationFieldLabelSx,
  integrationSectionPaperSx,
  integrationTabsSx,
} from "../reusable/integrationConnectionGuideLayout"
import PosIntegrationAuditPanel from "./PosIntegrationAuditPanel"
import PosProductMappingPanel from "./PosProductMappingPanel"
import PosSyncResultPanel, { type PosSyncResult } from "./PosSyncResultPanel"
import {
  LIGHTSPEED_K_DEFAULT_SCOPES,
  LIGHTSPEED_K_KNOWN_SCOPES,
  lightspeedKOauthScopesToString,
  normalizeLightspeedKOauthScopes,
  parseLightspeedKOauthScopeList,
} from "../../constants/lightspeedK"

interface POSIntegrationSettingsProps {
  companyId?: string
  siteId?: string
  subsiteId?: string
  /** Path + query Lightspeed should redirect to after OAuth (same host). Defaults to current URL. */
  oauthReturnPath?: string
  /** When true, after OAuth success in the URL, run one snapshot sync then call `onPostOAuthSyncDone`. */
  autoSyncAfterOAuthReturn?: boolean
  /** Current `location.search` from parent (used once per unique value for post-OAuth snapshot). */
  oauthReturnSearchKey?: string
  onPostOAuthSyncDone?: () => void
  /** When false, connection guide is shown by parent (e.g. Stock Settings Guide tab). */
  embedGuide?: boolean
}

const POSIntegrationSettings: React.FC<POSIntegrationSettingsProps> = ({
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

  const lightspeedEdgeBase = useMemo(() => getLightspeedKEdgeBaseUrl().replace(/\/+$/, ''), [])
  const lightspeedOAuthCallbackUrl = useMemo(
    () => (lightspeedEdgeBase ? `${lightspeedEdgeBase}/callback` : ''),
    [lightspeedEdgeBase],
  )

  const [settings, setSettings] = useState<LightspeedSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [guideExpanded, setGuideExpanded] = useState(true)
  const [copied, setCopied] = useState(false)

  // Form state
  const [syncProducts, setSyncProducts] = useState(true)
  const [syncSales, setSyncSales] = useState(true)
  const [settingsInnerTab, setSettingsInnerTab] = useState(0)
  const [syncFrom, setSyncFrom] = useState("")
  const [syncTo, setSyncTo] = useState("")
  const [lastSyncResult, setLastSyncResult] = useState<PosSyncResult>(null)
  const [syncInventory, setSyncInventory] = useState(true)
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(false)
  const [autoSyncInterval, setAutoSyncInterval] = useState(60) // minutes
  /** When false: no sync, no mirror merge, OAuth tokens may remain until disconnect. */
  const [integrationEnabled, setIntegrationEnabled] = useState(false)
  /** Lightspeed OAuth app — stored server-side via `save-credentials`; keep secret out of `settings`. */
  const [oauthClientId, setOauthClientId] = useState('')
  const [oauthClientSecret, setOauthClientSecret] = useState('')
  const [locations, setLocations] = useState<
    Array<{ businessLocationId: number; businessName?: string; businessLocationName?: string }>
  >([])
  const [locationsLoading, setLocationsLoading] = useState(false)
  const [selectedLocationId, setSelectedLocationId] = useState('')
  /** Space-separated OAuth scopes sent to Lightspeed (normalized on save / connect). */
  const [oauthScopeInput, setOauthScopeInput] = useState(LIGHTSPEED_K_DEFAULT_SCOPES)

  // Dialog states
  const [disconnectDialogOpen, setDisconnectDialogOpen] = useState(false)
  const processedOAuthSearchRef = useRef<string | null>(null)

  useEffect(() => {
    const sp = new URLSearchParams(oauthReturnSearchKey || "")
    if (sp.get("success") !== "true" || sp.get("provider") !== "lightspeed") {
      processedOAuthSearchRef.current = null
    }
  }, [oauthReturnSearchKey])

  // Load settings
  useEffect(() => {
    const now = new Date()
    const from = new Date(now)
    from.setDate(from.getDate() - 30)
    const fmt = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
    setSyncFrom(fmt(from))
    setSyncTo(fmt(now))
  }, [])

  useEffect(() => {
    if (companyId) {
      loadSettings()
    }
  }, [companyId, siteId, subsiteId])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('provider') === 'lightspeed' && params.get('success') === 'true') {
      setSuccess('Successfully connected to Lightspeed!')
      setTimeout(() => setSuccess(null), 3000)
    }
  }, [])

  // Get settings path based on company/site/subsite level
  const getSettingsPath = () => {
    if (!companyId) return null
    let path = `companies/${companyId}`
    
    if (subsiteId && siteId) {
      // Subsite level
      path = `companies/${companyId}/sites/${siteId}/subsites/${subsiteId}/settings/lightspeedIntegration`
    } else if (siteId) {
      // Site level
      path = `companies/${companyId}/sites/${siteId}/settings/lightspeedIntegration`
    } else {
      // Company level
      path = `companies/${companyId}/settings/lightspeedIntegration`
    }
    
    return path
  }

  const settingsRowId = () => {
    if (!companyId) return null
    const sid = siteId || "company"
    const ssid = subsiteId || "none"
    return `lightspeed:${companyId}:${sid}:${ssid}`
  }

  const buildSettingsPayload = (currentSettings: LightspeedSettings | null): Record<string, any> => {
    const source = currentSettings || settings
    const scopeNorm = normalizeLightspeedKOauthScopes(oauthScopeInput || String(source?.scope || '') || LIGHTSPEED_K_DEFAULT_SCOPES)
    const payload: Record<string, any> = {
      ...(source || {}),
      provider: 'lightspeed',
      clientId: oauthClientId.trim() || undefined,
      redirectUri: lightspeedOAuthCallbackUrl || undefined,
      scope: scopeNorm,
      isEnabled: integrationEnabled,
      syncProducts,
      syncSales,
      syncInventory,
      autoSyncEnabled: integrationEnabled ? autoSyncEnabled : false,
      autoSyncInterval,
      overrideStockDataOnSync: (source as any)?.overrideStockDataOnSync !== false,
      overridePosBillDataOnSync: (source as any)?.overridePosBillDataOnSync !== false,
      overrideFinanceDataOnSync: (source as any)?.overrideFinanceDataOnSync !== false,
      updatedAt: Date.now(),
    }

    ;[
      'clientSecret',
      'accessToken',
      'refreshToken',
      'oauthState',
      'oauthStateExpiry',
    ].forEach((key) => {
      delete payload[key]
    })

    Object.keys(payload).forEach((key) => {
      if (payload[key] === undefined) {
        delete payload[key]
      }
    })

    return payload
  }

  const getAuthToken = async () => {
    const user = auth.currentUser
    if (!user) {
      throw new Error('You must be signed in to manage Lightspeed')
    }
    return user.getIdToken()
  }

  const secureRequest = async (op: string, init?: RequestInit) => {
    const token = await getAuthToken()
    const anon = String(APP_KEYS.supabase?.anonKey || '').trim()
    if (!lightspeedEdgeBase) {
      throw new Error('Supabase URL is not configured (APP_KEYS.supabase.url).')
    }
    if (!anon) {
      throw new Error('Supabase anon key is not configured.')
    }
    const url = `${lightspeedEdgeBase}?op=${encodeURIComponent(op)}`
    const headers: Record<string, string> = {
      apikey: anon,
      Authorization: `Bearer ${anon}`,
      'X-Firebase-Authorization': `Bearer ${token}`,
    }
    if (init?.body) {
      headers['Content-Type'] = 'application/json'
    }
    const response = await fetch(url, {
      ...init,
      headers: {
        ...headers,
        ...(init?.headers as Record<string, string> | undefined),
      },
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

      const { data, error } = await supabase
        .from("pos_integration_settings")
        .select("value")
        .eq("id", rowId)
        .maybeSingle()
      if (error) throw error

      if (data?.value) {
        const raw = data.value || {}
        setOauthClientId(String(raw.clientId || '').trim())
        setOauthScopeInput(
          normalizeLightspeedKOauthScopes(String(raw.scope || '') || LIGHTSPEED_K_DEFAULT_SCOPES),
        )
        const {
          clientId: _clientId,
          clientSecret: _clientSecret,
          accessToken: _accessToken,
          refreshToken: _refreshToken,
          oauthState: _oauthState,
          oauthStateExpiry: _oauthStateExpiry,
          scope: _scopeOmit,
          ...safeData
        } = raw
        setSettings(safeData)
        setSyncProducts(safeData.syncProducts !== undefined ? safeData.syncProducts : true)
        setSyncSales(safeData.syncSales !== undefined ? safeData.syncSales : true)
        setSyncInventory(safeData.syncInventory !== undefined ? safeData.syncInventory : true)
        setIntegrationEnabled(safeData.isEnabled === true)
        setAutoSyncEnabled(safeData.autoSyncEnabled !== undefined ? safeData.autoSyncEnabled : false)
        setAutoSyncInterval(safeData.autoSyncInterval || 60)
        const bl = Number(safeData.businessLocationId || 0)
        setSelectedLocationId(Number.isFinite(bl) && bl > 0 ? String(bl) : '')
      } else {
        // Initialize default settings
        const defaultSettings: LightspeedSettings = {
          provider: 'lightspeed',
          isEnabled: false,
          isConnected: false,
          syncStatus: 'idle',
          redirectUri: lightspeedOAuthCallbackUrl || undefined,
          environment: 'production',
          scope: LIGHTSPEED_K_DEFAULT_SCOPES,
          autoSyncEnabled: false,
          autoSyncInterval: 60,
          syncProducts: true,
          syncSales: true,
          syncInventory: true,
          overrideStockDataOnSync: true,
          overridePosBillDataOnSync: true,
          overrideFinanceDataOnSync: true,
          createdAt: Date.now(),
        }
        setSettings(defaultSettings)
        setIntegrationEnabled(false)
        setOauthClientId('')
        setOauthScopeInput(LIGHTSPEED_K_DEFAULT_SCOPES)
      }
      setOauthClientSecret('')
    } catch (err: any) {
      console.error('Error loading settings:', err)
      setError(err.message || 'Failed to load settings')
    } finally {
      setLoading(false)
    }
  }

  const saveSettings = async () => {
    if (!companyId || !settings) return

    try {
      setSaving(true)
      setError(null)
      const updatedSettings = buildSettingsPayload(settings)

      const rowId = settingsRowId()
      if (!rowId) return

      const now = Date.now()
      const { data: existingRow } = await supabase
        .from("pos_integration_settings")
        .select("created_at")
        .eq("id", rowId)
        .maybeSingle()
      const prevCreated = (existingRow as { created_at?: number } | null)?.created_at
      const { error } = await supabase.from("pos_integration_settings").upsert({
        id: rowId,
        company_id: companyId,
        site_id: siteId || null,
        subsite_id: subsiteId || null,
        provider: "lightspeed",
        value: updatedSettings,
        updated_at: now,
        created_at: typeof prevCreated === "number" && Number.isFinite(prevCreated) ? prevCreated : now,
      } as any)
      if (error) throw error

      setSettings(updatedSettings)
      setSuccess('Settings saved successfully')
      setTimeout(() => setSuccess(null), 3000)
    } catch (err: any) {
      console.error('Error saving settings:', err)
      setError(err.message || 'Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  const handleConnect = async () => {
    if (!companyId || !settings) return

    try {
      setSaving(true)
      setError(null)

      const idTrim = (oauthClientId.trim() || String(settings.clientId || '').trim())
      const hasStoredCreds = Boolean(idTrim) || Boolean(settings.hasServerSecret && settings.clientId)

      if (!hasStoredCreds) {
        throw new Error(
          'Enter your Lightspeed OAuth Client ID (and Client Secret once) above, then click Connect again.',
        )
      }

      if (idTrim) {
        if (!oauthClientSecret.trim() && !settings.hasServerSecret) {
          throw new Error(
            'Enter your OAuth Client Secret from the Lightspeed Developer Portal (paste once—it is saved server-side), or confirm your tenant already has credentials configured.',
          )
        }

        await secureRequest('save-credentials', {
          method: 'POST',
          body: JSON.stringify({
            companyId,
            ...(siteId ? { siteId } : {}),
            ...(subsiteId ? { subsiteId } : {}),
            clientId: idTrim,
            ...(oauthClientSecret.trim() ? { clientSecret: oauthClientSecret.trim() } : {}),
            redirectUri: lightspeedOAuthCallbackUrl || undefined,
            scope: normalizeLightspeedKOauthScopes(oauthScopeInput || LIGHTSPEED_K_DEFAULT_SCOPES),
            environment: settings.environment === 'trial' ? 'trial' : 'production',
          }),
        })
        if (oauthClientSecret.trim()) {
          setSettings((prev) => (prev ? { ...prev, hasServerSecret: true, clientId: idTrim } : prev))
        }
        setOauthClientSecret('')
      }

      await saveSettings()

      if (!lightspeedEdgeBase) {
        throw new Error('Supabase URL is not configured (APP_KEYS.supabase.url).')
      }

      const returnPath =
        (oauthReturnPath && oauthReturnPath.trim()) ||
        `${window.location.pathname}${window.location.search || ""}`
      const scopeForOAuth = normalizeLightspeedKOauthScopes(oauthScopeInput || LIGHTSPEED_K_DEFAULT_SCOPES)
      const params = new URLSearchParams({
        company_id: companyId,
        return_path: returnPath,
        return_origin: window.location.origin,
        scope: scopeForOAuth,
      })
      if (siteId) params.set('site_id', siteId)
      if (subsiteId) params.set('subsite_id', subsiteId)
      if (settings.environment === 'trial') params.set('environment', 'trial')

      window.location.href = `${lightspeedEdgeBase}?op=oauth&${params.toString()}`
    } catch (err: any) {
      console.error('Error starting Lightspeed OAuth:', err)
      setError(err.message || 'Failed to start Lightspeed connection')
      setSaving(false)
    }
  }

  const handleDiscoverLocations = async () => {
    if (!companyId) return
    try {
      setLocationsLoading(true)
      setError(null)
      const data = await secureRequest('businesses', {
        method: 'POST',
        body: JSON.stringify({
          companyId,
          ...(siteId ? { siteId } : {}),
          ...(subsiteId ? { subsiteId } : {}),
        }),
      })
      const list = Array.isArray(data?.locations) ? data.locations : []
      setLocations(list)
      if (!list.length) {
        setError('No Lightspeed business locations found for this account.')
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load locations')
    } finally {
      setLocationsLoading(false)
    }
  }

  const handleSaveLocation = async () => {
    if (!companyId || !selectedLocationId) return
    try {
      setSaving(true)
      setError(null)
      await secureRequest('save-location', {
        method: 'POST',
        body: JSON.stringify({
          companyId,
          ...(siteId ? { siteId } : {}),
          ...(subsiteId ? { subsiteId } : {}),
          businessLocationId: Number(selectedLocationId),
        }),
      })
      const match = locations.find((l) => String(l.businessLocationId) === selectedLocationId)
      setSettings((prev) =>
        prev
          ? {
              ...prev,
              businessLocationId: Number(selectedLocationId),
              businessLocationName: match?.businessLocationName || prev.businessLocationName,
            }
          : prev,
      )
      setSuccess('Business location saved')
      setTimeout(() => setSuccess(null), 3000)
    } catch (err: any) {
      setError(err.message || 'Failed to save location')
    } finally {
      setSaving(false)
    }
  }

  const handleDisconnect = async () => {
    if (!companyId) return

    try {
      setLoading(true)
      setError(null)

      await secureRequest('disconnect', {
        method: 'POST',
        body: JSON.stringify({
          companyId,
          ...(siteId ? { siteId } : {}),
          ...(subsiteId ? { subsiteId } : {}),
        }),
      })

      await loadSettings()
      setSuccess('Disconnected from Lightspeed')
      setTimeout(() => setSuccess(null), 3000)
      setDisconnectDialogOpen(false)
    } catch (err: any) {
      console.error('Error disconnecting:', err)
      setError(err.message || 'Failed to disconnect')
    } finally {
      setLoading(false)
    }
  }

  const handleIntegrationEnabledChange = async (enabled: boolean) => {
    setIntegrationEnabled(enabled)
    if (!enabled) setAutoSyncEnabled(false)
    setSettings((prev) =>
      prev ? { ...prev, isEnabled: enabled, autoSyncEnabled: enabled ? prev.autoSyncEnabled : false } : prev,
    )
    if (!companyId || !settings) return
    try {
      setSaving(true)
      const rowId = settingsRowId()
      if (!rowId) return
      const updated = buildSettingsPayload({ ...settings, isEnabled: enabled, autoSyncEnabled: enabled ? autoSyncEnabled : false })
      const now = Date.now()
      const { data: existingRow } = await supabase.from("pos_integration_settings").select("created_at").eq("id", rowId).maybeSingle()
      const prevCreated = (existingRow as { created_at?: number } | null)?.created_at
      await supabase.from("pos_integration_settings").upsert({
        id: rowId,
        company_id: companyId,
        site_id: siteId || null,
        subsite_id: subsiteId || null,
        provider: "lightspeed",
        value: updated,
        updated_at: now,
        created_at: typeof prevCreated === "number" ? prevCreated : now,
      } as any)
      setSettings(updated)
    } catch (err: any) {
      setError(err.message || "Failed to update integration status")
    } finally {
      setSaving(false)
    }
  }

  const handleSync = async () => {
    if (!companyId || !settings) return
    if (!integrationEnabled) {
      setError("Lightspeed is disabled. Turn on Integration enabled to sync.")
      return
    }

    try {
      setSyncing(true)
      setError(null)

      await saveSettings()

      const syncPayload = await secureRequest('sync', {
        method: 'POST',
        body: JSON.stringify({
          companyId,
          ...(siteId ? { siteId } : {}),
          ...(subsiteId ? { subsiteId } : {}),
          syncProducts,
          syncSales,
          syncInventory,
          ...(settings.businessLocationId ? { businessLocationId: settings.businessLocationId } : {}),
          ...(syncFrom ? { startDate: new Date(syncFrom).toISOString() } : {}),
          ...(syncTo ? { endDate: new Date(syncTo).toISOString() } : {}),
        }),
      })
      setLastSyncResult(syncPayload as PosSyncResult)

      await loadSettings()
      setSuccess('Sync completed successfully!')
      setTimeout(() => setSuccess(null), 5000)
    } catch (err: any) {
      console.error('Error syncing:', err)
      setError(err.message || 'Failed to sync')
      await loadSettings().catch(() => {})
    } finally {
      setSyncing(false)
    }
  }

  const syncTogglesRef = useRef({ syncProducts, syncSales, syncInventory, syncFrom, syncTo })
  syncTogglesRef.current = { syncProducts, syncSales, syncInventory, syncFrom, syncTo }

  useEffect(() => {
    if (!autoSyncAfterOAuthReturn || !companyId || !oauthReturnSearchKey) return
    const sp = new URLSearchParams(oauthReturnSearchKey)
    if (sp.get("success") !== "true" || sp.get("provider") !== "lightspeed") return
    if (processedOAuthSearchRef.current === oauthReturnSearchKey) return
    if (!settings?.isConnected) return

    processedOAuthSearchRef.current = oauthReturnSearchKey
    let cancelled = false
    ;(async () => {
      try {
        setSyncing(true)
        setError(null)
        const toggles = syncTogglesRef.current
        const s = settings
        if (!s) return
        await saveSettings()
        const syncPayload = await secureRequest("sync", {
          method: "POST",
          body: JSON.stringify({
            companyId,
            ...(siteId ? { siteId } : {}),
            ...(subsiteId ? { subsiteId } : {}),
            syncProducts: toggles.syncProducts,
            syncSales: toggles.syncSales,
            syncInventory: toggles.syncInventory,
            ...(s.businessLocationId ? { businessLocationId: s.businessLocationId } : {}),
            ...(toggles.syncFrom ? { startDate: new Date(toggles.syncFrom).toISOString() } : {}),
            ...(toggles.syncTo ? { endDate: new Date(toggles.syncTo).toISOString() } : {}),
          }),
        })
        setLastSyncResult(syncPayload as PosSyncResult)
        await loadSettings()
        if (!cancelled) {
          setSuccess("Lightspeed connected. Snapshot sync finished.")
          setTimeout(() => setSuccess(null), 6000)
        }
      } catch (err: any) {
        if (!cancelled) {
          console.error("Post-OAuth snapshot sync:", err)
          setError(
            err.message ||
              "Connected, but snapshot sync failed. Choose a business location in Lightspeed settings, then run Sync.",
          )
        }
      } finally {
        if (!cancelled) {
          setSyncing(false)
          onPostOAuthSyncDone?.()
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [
    autoSyncAfterOAuthReturn,
    oauthReturnSearchKey,
    companyId,
    settings?.isConnected,
    onPostOAuthSyncDone,
  ])

  const selectedScopes = useMemo(() => parseLightspeedKOauthScopeList(oauthScopeInput), [oauthScopeInput])
  const scopeOptions = useMemo(() => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const s of [...LIGHTSPEED_K_KNOWN_SCOPES, ...selectedScopes]) {
      const k = s.toLowerCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push(s)
    }
    return out
  }, [selectedScopes])

  if (loading && !settings) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
        <CircularProgress />
      </Box>
    )
  }

  const isConnected = settings?.isConnected || false
  const integrationActive = integrationEnabled && isConnected

  const scopeLabelTrailing = (
    <Button
      size="small"
      sx={{ textTransform: "none", minHeight: 0, py: 0, flexShrink: 0 }}
      onClick={() => setOauthScopeInput(LIGHTSPEED_K_DEFAULT_SCOPES)}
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
            setOauthScopeInput(lightspeedKOauthScopesToString(list))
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

  const statusChip =
    isConnected ? (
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
              {embedGuide ? (
                <Accordion expanded={guideExpanded} onChange={() => setGuideExpanded(!guideExpanded)} sx={{ mb: 3 }}>
                  <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <HelpIcon color="primary" />
                      <Typography variant="h6">Step-by-Step Connection Guide</Typography>
                    </Box>
                  </AccordionSummary>
                  <AccordionDetails>
                    <LightspeedKSeriesConnectionGuide lightspeedOAuthCallbackUrl={lightspeedOAuthCallbackUrl || ''} />
                  </AccordionDetails>
                </Accordion>
              ) : null}

              <Box
                sx={
                  embedGuide
                    ? { ...integrationSectionPaperSx, mb: 2, p: 2 }
                    : { mb: 2, display: 'flex', flexDirection: 'column', gap: 2 }
                }
              >
                {embedGuide || statusChip ? (
                  <Box
                    sx={{
                      display: 'flex',
                      justifyContent: embedGuide ? 'space-between' : 'flex-end',
                      alignItems: 'flex-start',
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
                          Paste Client ID and secret from Lightspeed Developer, then connect.
                        </Typography>
                      </Box>
                    ) : null}
                    {statusChip}
                  </Box>
                ) : null}

              <Grid container spacing={2} alignItems="flex-start">
                <Grid item xs={12} sm={6}>
                  <Typography component="label" sx={integrationFieldLabelSx}>
                    Client ID
                  </Typography>
                  <TextField
                    value={oauthClientId}
                    onChange={(e) => setOauthClientId(e.target.value)}
                    fullWidth
                    size="small"
                    autoComplete="off"
                    placeholder="Your Lightspeed OAuth client ID"
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <Typography component="label" sx={integrationFieldLabelSx}>
                    Client secret
                  </Typography>
                  <TextField
                    value={oauthClientSecret}
                    onChange={(e) => setOauthClientSecret(e.target.value)}
                    type="password"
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
                  {configFieldLabelRow("API environment")}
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
                      <MenuItem value="trial">Trial</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} sm={6} sx={{ display: "flex", flexDirection: "column" }}>
                  {scopeMultiselect}
                </Grid>
              </Grid>

              {embedGuide ? (
                <>
                  <Typography variant="h6" gutterBottom sx={{ mt: 1, mb: 2 }}>
                    Redirect URI &amp; connect
                  </Typography>

                  <Grid container spacing={2} sx={{ mb: 3 }}>
                    <Grid item xs={12}>
                      <Alert severity="info" sx={{ '& .MuiAlert-message': { width: '100%' } }}>
                        <Typography variant="body2" sx={{ mb: 1 }}>
                          Redirect URI is fixed for this deployment. Register this exact URL in your Lightspeed app, then connect:
                        </Typography>
                        <Paper
                          variant="outlined"
                          sx={{
                            p: 1.5,
                            bgcolor: 'background.default',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 1,
                          }}
                        >
                          <Typography
                            variant="body2"
                            component="code"
                            sx={{ fontFamily: 'monospace', fontSize: '0.8rem', wordBreak: 'break-all', flex: 1 }}
                          >
                            {lightspeedOAuthCallbackUrl || '(Configure APP_KEYS.supabase.url)'}
                          </Typography>
                          <Tooltip title="Copy redirect URI">
                            <IconButton
                              size="small"
                              onClick={() => {
                                navigator.clipboard.writeText(lightspeedOAuthCallbackUrl || '')
                                setCopied(true)
                                setTimeout(() => setCopied(false), 2000)
                              }}
                            >
                              {copied ? <CheckIcon color="success" /> : <CopyIcon />}
                            </IconButton>
                          </Tooltip>
                        </Paper>
                      </Alert>
                    </Grid>
                    <Grid item xs={12}>
                      <Alert severity="info">
                        The Client Secret never stays in browser storage—you supply it briefly and it is written to secured
                        server storage for OAuth token exchange.
                      </Alert>
                    </Grid>
                  </Grid>
                </>
              ) : null}

              <Box sx={{ display: "flex", justifyContent: "center", mt: 2.5, pt: 1 }}>
                <Button
                  variant="contained"
                  color="primary"
                  onClick={handleConnect}
                  disabled={saving}
                  startIcon={<LinkIcon />}
                  size={embedGuide ? "large" : "medium"}
                  sx={{ minWidth: { xs: "100%", sm: 240 }, maxWidth: 320 }}
                >
                  {saving ? "Connecting…" : "Connect to Lightspeed"}
                </Button>
              </Box>
              </Box>

              {embedGuide ? (
                <Alert severity="info" sx={{ mt: 3 }}>
                  <Typography variant="body2">
                    <strong>Need help?</strong> Click the guide above for detailed step-by-step instructions.
                    If you encounter issues, make sure your redirect URI matches exactly in both places.
                  </Typography>
                </Alert>
              ) : null}
            </>
          ) : (
            <>
              <Box
                sx={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  columnGap: 1.5,
                  rowGap: 0.5,
                  mb: 1.5,
                  typography: 'caption',
                  color: 'text.secondary',
                }}
              >
                <Typography component="span" variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                  {settings?.businessLocationName || settings?.businessName || 'Lightspeed'}
                </Typography>
                <Typography component="span" variant="caption" aria-hidden>
                  ·
                </Typography>
                <Typography component="span" variant="caption">
                  {subsiteId ? 'Subsite' : siteId ? 'Site' : 'Company'}
                </Typography>
                {settings?.environment && (
                  <>
                    <Typography component="span" variant="caption" aria-hidden>
                      ·
                    </Typography>
                    <Typography component="span" variant="caption">
                      {settings.environment === 'trial' ? 'Trial' : 'Prod'}
                    </Typography>
                  </>
                )}
                {settings?.lastSyncAt && (
                  <>
                    <Typography component="span" variant="caption" aria-hidden>
                      ·
                    </Typography>
                    <Typography component="span" variant="caption" sx={{ whiteSpace: 'nowrap' }}>
                      Last: {new Date(settings.lastSyncAt).toLocaleString()}
                    </Typography>
                  </>
                )}
                {settings?.syncStatus === 'syncing' && (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, ml: { xs: 0, sm: 0.5 } }}>
                    <CircularProgress size={12} />
                    <Typography component="span" variant="caption">
                      Syncing…
                    </Typography>
                  </Box>
                )}
              </Box>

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
                  Disabled: sync and auto-sync are off. Mirrored Lightspeed products and bills are hidden until you
                  enable again. OAuth stays connected until you disconnect.
                </Alert>
              )}

              <Divider sx={{ my: 2 }} />

              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>
                Business location
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                Choose which Lightspeed venue to sync. Required before the first sync.
              </Typography>
              <Grid container spacing={2} alignItems="flex-end" sx={{ mb: 2 }}>
                <Grid item xs={12} md={7}>
                  <Typography component="label" sx={integrationFieldLabelSx}>
                    Venue
                  </Typography>
                  <FormControl fullWidth size="small" disabled={!locations.length}>
                    <Select
                      value={selectedLocationId}
                      onChange={(e) => setSelectedLocationId(String(e.target.value))}
                      displayEmpty
                    >
                      <MenuItem value="">
                        <em>{locations.length ? "Select venue…" : "Discover locations first"}</em>
                      </MenuItem>
                      {locations.map((loc) => (
                        <MenuItem key={loc.businessLocationId} value={String(loc.businessLocationId)}>
                          {[loc.businessName, loc.businessLocationName].filter(Boolean).join(" / ") ||
                            loc.businessLocationId}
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
                    Save venue
                  </Button>
                </Grid>
              </Grid>
              {!settings?.businessLocationId && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                  No venue saved yet. Discover locations, pick your restaurant, then Save location before syncing.
                </Alert>
              )}

              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5 }}>
                Sync options
              </Typography>

              <Grid container spacing={2} alignItems="flex-start" sx={{ mb: 2 }}>
                <Grid item xs={12} sm={6} sx={{ display: "flex", flexDirection: "column" }}>
                  {configFieldLabelRow("API environment")}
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
                      <MenuItem value="trial">Trial</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} sm={6} sx={{ display: "flex", flexDirection: "column" }}>
                  {scopeMultiselect}
                </Grid>
              </Grid>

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
              <Grid container spacing={0.5} alignItems="center" sx={{ mb: 1.5 }}>
                <Grid item xs={4} sx={{ minWidth: 0 }}>
                  <Tooltip title="Import products from Lightspeed into your stock system">
                    <FormControlLabel
                      sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: '0.75rem' } }}
                      control={
                        <Switch
                          size="small"
                          checked={syncProducts}
                          onChange={(e) => setSyncProducts(e.target.checked)}
                        />
                      }
                      label="Products"
                    />
                  </Tooltip>
                </Grid>
                <Grid item xs={4} sx={{ minWidth: 0 }}>
                  <Tooltip title="Import sales transactions from Lightspeed into your POS system">
                    <FormControlLabel
                      sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: '0.75rem' } }}
                      control={
                        <Switch size="small" checked={syncSales} onChange={(e) => setSyncSales(e.target.checked)} />
                      }
                      label="Sales"
                    />
                  </Tooltip>
                </Grid>
                <Grid item xs={4} sx={{ minWidth: 0 }}>
                  <Tooltip title="Update inventory levels from Lightspeed">
                    <FormControlLabel
                      sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: '0.75rem' } }}
                      control={
                        <Switch
                          size="small"
                          checked={syncInventory}
                          onChange={(e) => setSyncInventory(e.target.checked)}
                        />
                      }
                      label="Inventory"
                    />
                  </Tooltip>
                </Grid>
              </Grid>

              <Grid container spacing={2} sx={{ mb: 2 }}>
                <Grid item xs={12} sm={6}>
                  <Typography component="label" sx={integrationFieldLabelSx}>
                    Sales from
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
                    Sales to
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

              <Divider sx={{ my: 2 }} />

              <Grid container spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                <Grid item xs={12} sm="auto">
                  <Tooltip title='Server checks about every 15 minutes; interval is the minimum time between successful runs. Save after changing.'>
                    <FormControlLabel
                      sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: '0.8125rem' } }}
                      control={
                        <Switch
                          size="small"
                          checked={autoSyncEnabled}
                          onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                          disabled={!integrationEnabled}
                        />
                      }
                      label="Auto sync"
                    />
                  </Tooltip>
                </Grid>
                {integrationEnabled && autoSyncEnabled && (
                  <Grid item xs={12} sm={4} md={3}>
                    <FormControl size="small" fullWidth sx={{ maxWidth: 220 }}>
                      <InputLabel id="ls-auto-interval">Interval</InputLabel>
                      <Select
                        labelId="ls-auto-interval"
                        value={autoSyncInterval}
                        onChange={(e) => setAutoSyncInterval(e.target.value as number)}
                        label="Interval"
                      >
                        <MenuItem value={15}>15 min</MenuItem>
                        <MenuItem value={30}>30 min</MenuItem>
                        <MenuItem value={60}>1 hr</MenuItem>
                        <MenuItem value={240}>4 hr</MenuItem>
                        <MenuItem value={1440}>Daily</MenuItem>
                      </Select>
                    </FormControl>
                  </Grid>
                )}
              </Grid>

              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.5 }}>
                <Button
                  variant="contained"
                  color="primary"
                  size="small"
                  onClick={handleSync}
                  disabled={syncing || !companyId || !integrationActive}
                  startIcon={syncing ? <CircularProgress size={16} /> : <SyncIcon />}
                >
                  {syncing ? 'Syncing...' : 'Sync Now'}
                </Button>

                <Button variant="outlined" size="small" onClick={saveSettings} disabled={saving}>
                  {saving ? 'Saving...' : 'Save'}
                </Button>

                <Button variant="outlined" size="small" color="error" onClick={() => setDisconnectDialogOpen(true)}>
                  Disconnect
                </Button>
              </Box>

              <PosSyncResultPanel result={lastSyncResult} title="Last sync" />
                </>
              )}

              {settingsInnerTab === 1 && (
                <PosIntegrationAuditPanel settingsRowId={settingsRowId()} />
              )}

              {settingsInnerTab === 2 && companyId && (
                <PosProductMappingPanel
                  provider="lightspeed"
                  edgeBase={lightspeedEdgeBase}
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
    <Box sx={{ p: embedGuide ? 3 : 0 }}>
      {embedGuide ? (
        <Card>
          <CardHeader
            title="Lightspeed Restaurant (K-Series)"
            subheader="Connect Lightspeed Restaurant (LSK) to sync products, sales, inventory, and financial data for this company/site."
            avatar={<SettingsIcon />}
            action={statusChip}
          />
          <CardContent>{body}</CardContent>
        </Card>
      ) : (
        body
      )}

      {/* Disconnect Confirmation Dialog */}
      <Dialog open={disconnectDialogOpen} onClose={() => setDisconnectDialogOpen(false)}>
        <DialogTitle>Disconnect Lightspeed?</DialogTitle>
        <DialogContent>
          <Typography>
            Are you sure you want to disconnect from Lightspeed? You'll need to reconnect and re-authorize to sync data again.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDisconnectDialogOpen(false)}>Cancel</Button>
          <Button onClick={handleDisconnect} color="error" variant="contained">
            Disconnect
          </Button>
        </DialogActions>
      </Dialog>

      {/* Copy Success Snackbar */}
      <Snackbar
        open={copied}
        autoHideDuration={2000}
        onClose={() => setCopied(false)}
        message="Redirect URI copied to clipboard!"
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </Box>
  )
}

export default POSIntegrationSettings
