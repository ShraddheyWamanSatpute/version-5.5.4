import React, { useCallback, useEffect, useMemo, useState } from "react"
import { alpha } from "@mui/material/styles"
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  CircularProgress,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material"
import {
  CheckCircle as CheckCircleIcon,
  ContentCopy as CopyIcon,
  ExpandMore as ExpandMoreIcon,
  Help as HelpIcon,
  Link as LinkIcon,
  Refresh as RefreshIcon,
  Settings as SettingsIcon,
} from "@mui/icons-material"
import { APP_KEYS, getSquareKEdgeBaseUrl } from "../../../backend/config/keys"
import { themeConfig } from "../../../../app/backend/context/AppTheme"
import { auth } from "../../../backend/services/Firebase"
import { SQUARE_K_DEFAULT_SCOPES } from "../../../../app/frontend/constants/squareK"

type CompanyRow = { id: string; name: string }
type SiteRow = { id: string; name: string }
type SubsiteRow = { id: string; name: string }
type PreviewRow = {
  locations?: Array<{ squareLocationId: string; locationName?: string }>
  selectedSquareLocationId?: string | null
  selectedLocationName?: string | null
  itemCount?: number
  orderCount?: number
}
type StatusRow = {
  settingsPath?: string
  settings?: Record<string, unknown>
  audit?: Array<{ ts?: number; action?: string }>
}

async function readJson(resp: Response) {
  const text = await resp.text()
  if (!text) return null
  return JSON.parse(text)
}

async function authedSquareFetch(url: string, options: RequestInit = {}) {
  const token = await auth.currentUser?.getIdToken()
  if (!token) throw new Error("Not signed in")
  const anon = String(APP_KEYS.supabase?.anonKey || "").trim()
  if (!anon) throw new Error("Supabase anon key is not configured")
  const headers: Record<string, string> = {
    apikey: anon,
    Authorization: `Bearer ${anon}`,
    "X-Firebase-Authorization": `Bearer ${token}`,
  }
  if (options.body) headers["Content-Type"] = "application/json"
  const resp = await fetch(url, { ...options, headers: { ...headers, ...(options.headers as Record<string, string>) } })
  const data = await readJson(resp).catch(() => null)
  if (!resp.ok) throw new Error((data as { error?: string })?.error || `Request failed (${resp.status})`)
  if (data && typeof data === "object" && (data as { ok?: boolean }).ok === false && (data as { error?: string }).error) {
    throw new Error(String((data as { error: string }).error))
  }
  return data
}

export default function SquareAdminStockSection() {
  const formUid = React.useId().replace(/:/g, "")
  const sqEdgeBase = useMemo(() => getSquareKEdgeBaseUrl().replace(/\/+$/, ""), [])
  const sqOAuthCallback = useMemo(() => (sqEdgeBase ? `${sqEdgeBase}/callback` : ""), [sqEdgeBase])

  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [guideExpanded, setGuideExpanded] = useState(true)
  const [copied, setCopied] = useState(false)

  const [companies, setCompanies] = useState<CompanyRow[]>([])
  const [sites, setSites] = useState<SiteRow[]>([])
  const [subsites, setSubsites] = useState<SubsiteRow[]>([])
  const [companyId, setCompanyId] = useState("")
  const [siteId, setSiteId] = useState("default")
  const [subsiteId, setSubsiteId] = useState("default")

  const [env, setEnv] = useState<"production" | "trial">("production")
  const [clientId, setClientId] = useState("")
  const [clientSecret, setClientSecret] = useState("")
  const [scopeInput, setScopeInput] = useState(SQUARE_K_DEFAULT_SCOPES)
  const [ordersFrom, setOrdersFrom] = useState("")
  const [ordersTo, setOrdersTo] = useState("")
  const [squareLocationId, setSquareLocationId] = useState("")

  const [status, setStatus] = useState<StatusRow | null>(null)
  const [preview, setPreview] = useState<PreviewRow | null>(null)

  const scope = useMemo(
    () => ({ company_id: companyId, site_id: siteId || "default", subsite_id: subsiteId || "default" }),
    [companyId, siteId, subsiteId],
  )

  const canLoad = Boolean(companyId)
  const canSaveCredentials = Boolean(companyId && clientId && clientSecret)
  const isConnected = Boolean(status?.settings?.isConnected)

  useEffect(() => {
    const now = new Date()
    const from = new Date(now)
    from.setDate(from.getDate() - 30)
    const fmt = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
    setOrdersFrom(fmt(from))
    setOrdersTo(fmt(now))
  }, [])

  useEffect(() => {
    if (!sqEdgeBase) {
      setError("Supabase URL is not configured. Square admin uses the square-k Edge Function.")
      return
    }
    ;(async () => {
      try {
        setBusy("companies")
        const data = await authedSquareFetch(`${sqEdgeBase}?op=admin-list-companies`)
        setCompanies(Array.isArray(data?.companies) ? data.companies : [])
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Failed to load companies")
      } finally {
        setBusy(null)
      }
    })()
  }, [sqEdgeBase])

  useEffect(() => {
    if (!companyId || !sqEdgeBase) {
      setSites([])
      setSiteId("default")
      return
    }
    ;(async () => {
      try {
        setBusy("sites")
        const data = await authedSquareFetch(
          `${sqEdgeBase}?op=admin-list-sites&company_id=${encodeURIComponent(companyId)}`,
        )
        setSites(Array.isArray(data?.sites) ? data.sites : [])
        setSiteId("default")
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Failed to load sites")
      } finally {
        setBusy(null)
      }
    })()
  }, [companyId, sqEdgeBase])

  useEffect(() => {
    if (!companyId || siteId === "default" || !sqEdgeBase) {
      setSubsites([])
      setSubsiteId("default")
      return
    }
    ;(async () => {
      try {
        setBusy("subsites")
        const data = await authedSquareFetch(
          `${sqEdgeBase}?op=admin-list-subsites&company_id=${encodeURIComponent(companyId)}&site_id=${encodeURIComponent(siteId)}`,
        )
        setSubsites(Array.isArray(data?.subsites) ? data.subsites : [])
        setSubsiteId("default")
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Failed to load subsites")
      } finally {
        setBusy(null)
      }
    })()
  }, [companyId, siteId, sqEdgeBase])

  const loadStatus = async () => {
    if (!canLoad || !sqEdgeBase) return
    try {
      setBusy("status")
      setError(null)
      const data = await authedSquareFetch(
        `${sqEdgeBase}?op=admin-status&company_id=${encodeURIComponent(scope.company_id)}&site_id=${encodeURIComponent(scope.site_id)}&subsite_id=${encodeURIComponent(scope.subsite_id)}`,
      )
      setStatus(data)
      const settings = data?.settings || {}
      setEnv(settings.env === "trial" ? "trial" : "production")
      setClientId(String(settings.clientId || ""))
      setSquareLocationId(settings.squareLocationId ? String(settings.squareLocationId) : "")
      setScopeInput(String(settings.scope || SQUARE_K_DEFAULT_SCOPES))
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load status")
    } finally {
      setBusy(null)
    }
  }

  const loadPreview = async () => {
    if (!canLoad || !sqEdgeBase) return
    try {
      setBusy("preview")
      setError(null)
      const q = new URLSearchParams({
        company_id: scope.company_id,
        site_id: scope.site_id,
        subsite_id: scope.subsite_id,
        orders_from: new Date(ordersFrom).toISOString(),
        orders_to: new Date(ordersTo).toISOString(),
      })
      if (squareLocationId) q.set("square_location_id", squareLocationId)
      const data = await authedSquareFetch(`${sqEdgeBase}?op=admin-preview&${q.toString()}`)
      setPreview(data)
      if (data?.selectedSquareLocationId) setSquareLocationId(String(data.selectedSquareLocationId))
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load preview")
    } finally {
      setBusy(null)
    }
  }

  const postSquareOp = async (op: string, body: Record<string, unknown>, message: string) => {
    if (!sqEdgeBase) {
      setError("Supabase URL is not configured.")
      return null
    }
    try {
      setBusy(op)
      setError(null)
      setSuccess(null)
      const data = await authedSquareFetch(`${sqEdgeBase}?op=${encodeURIComponent(op)}`, {
        method: "POST",
        body: JSON.stringify(body),
      })
      setSuccess(message)
      return data
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Action failed")
      return null
    } finally {
      setBusy(null)
    }
  }

  const handleCopyRedirect = useCallback(async () => {
    if (!sqOAuthCallback) {
      setError("Supabase URL is not configured.")
      return
    }
    try {
      await navigator.clipboard.writeText(sqOAuthCallback)
      setCopied(true)
    } catch {
      setError("Failed to copy redirect URI")
    }
  }, [sqOAuthCallback])

  return (
    <Card variant="outlined">
      <CardHeader
        avatar={<SettingsIcon color="primary" />}
        title="Square Integration"
        subheader="Admin credentials, location selection, and catalog/order sync for stock and POS."
        action={
          isConnected ? (
            <Chip icon={<CheckCircleIcon />} label="Connected" color="success" variant="outlined" />
          ) : (
            <Chip label="Not connected" variant="outlined" />
          )
        }
      />
      <CardContent>
        {error ? (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
            {error}
          </Alert>
        ) : null}
        {success ? (
          <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>
            {success}
          </Alert>
        ) : null}

        {!isConnected ? (
          <Accordion expanded={guideExpanded} onChange={() => setGuideExpanded((v) => !v)} sx={{ mb: 2 }}>
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <HelpIcon color="primary" />
                <Typography variant="h6">Connection guide</Typography>
              </Box>
            </AccordionSummary>
            <AccordionDetails>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Register this redirect URI in your Square application OAuth settings:
              </Typography>
              <Paper variant="outlined" sx={{ p: 1.5, display: "flex", gap: 1, alignItems: "center" }}>
                <Typography variant="body2" component="code" sx={{ flex: 1, wordBreak: "break-all", fontSize: "0.8rem" }}>
                  {sqOAuthCallback || "(Set APP_KEYS.supabase.url)"}
                </Typography>
                <Button size="small" variant="outlined" startIcon={<CopyIcon />} onClick={() => void handleCopyRedirect()}>
                  {copied ? "Copied" : "Copy"}
                </Button>
              </Paper>
            </AccordionDetails>
          </Accordion>
        ) : (
          <Alert severity="success" sx={{ mb: 2 }}>
            Square is connected for this scope. Refresh status, preview data, and run sync actions below.
          </Alert>
        )}

        <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
          Scope
        </Typography>
        <Grid container spacing={1} sx={{ mb: 2 }}>
          <Grid item xs={12} md={4}>
            <FormControl fullWidth size="small" disabled={busy === "companies"}>
              <InputLabel>Company</InputLabel>
              <Select value={companyId} label="Company" onChange={(e) => setCompanyId(String(e.target.value || ""))}>
                <MenuItem value="">
                  <em>Select…</em>
                </MenuItem>
                {companies.map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.name} ({c.id})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={4}>
            <FormControl fullWidth size="small" disabled={!companyId || busy === "sites"}>
              <InputLabel>Site</InputLabel>
              <Select value={siteId} label="Site" onChange={(e) => setSiteId(String(e.target.value || "default"))}>
                <MenuItem value="default">Company default</MenuItem>
                {sites.map((s) => (
                  <MenuItem key={s.id} value={s.id}>
                    {s.name} ({s.id})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={4}>
            <FormControl fullWidth size="small" disabled={!companyId || siteId === "default" || busy === "subsites"}>
              <InputLabel>Subsite</InputLabel>
              <Select value={subsiteId} label="Subsite" onChange={(e) => setSubsiteId(String(e.target.value || "default"))}>
                <MenuItem value="default">Site default</MenuItem>
                {subsites.map((s) => (
                  <MenuItem key={s.id} value={s.id}>
                    {s.name} ({s.id})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
        </Grid>

        <Paper variant="outlined" sx={{ p: 1.5, mb: 2, borderColor: alpha(themeConfig.brandColors.navy, 0.12) }}>
          <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" gap={1} sx={{ mb: 1.25 }}>
            <Box>
              <Typography fontWeight={800}>Credentials</Typography>
              <Typography variant="body2" color="text.secondary">
                Save Square application ID, secret, environment, and OAuth scopes.
              </Typography>
            </Box>
            <Button
              variant="outlined"
              size="small"
              startIcon={busy === "status" ? <CircularProgress size={16} /> : <RefreshIcon />}
              onClick={() => void loadStatus()}
              disabled={!canLoad}
            >
              Refresh
            </Button>
          </Stack>
          <Grid container spacing={1}>
            <Grid item xs={12} sm={4}>
              <FormControl fullWidth size="small">
                <InputLabel>Environment</InputLabel>
                <Select value={env} label="Environment" onChange={(e) => setEnv(e.target.value as "production" | "trial")}>
                  <MenuItem value="production">Production</MenuItem>
                  <MenuItem value="trial">Sandbox</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={8}>
              <TextField size="small" fullWidth label="Application ID" value={clientId} onChange={(e) => setClientId(e.target.value)} />
            </Grid>
            <Grid item xs={12}>
              <TextField
                size="small"
                fullWidth
                type="password"
                label="Application secret"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                helperText="Required when saving credentials."
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                size="small"
                fullWidth
                label="OAuth scopes"
                value={scopeInput}
                onChange={(e) => setScopeInput(e.target.value)}
                multiline
                minRows={2}
              />
            </Grid>
          </Grid>
          <Box sx={{ mt: 1.5 }}>
            <Button
              size="small"
              variant="contained"
              startIcon={<LinkIcon />}
              disabled={!canSaveCredentials}
              onClick={() =>
                void postSquareOp(
                  "admin-save-credentials",
                  {
                    ...scope,
                    env,
                    client_id: clientId,
                    client_secret: clientSecret,
                    scope: scopeInput,
                    ...(sqOAuthCallback ? { redirect_uri: sqOAuthCallback } : {}),
                  },
                  "Credentials saved",
                )
              }
            >
              Save credentials
            </Button>
          </Box>
        </Paper>

        <Paper variant="outlined" sx={{ p: 1.5, mb: 2, borderColor: alpha(themeConfig.brandColors.navy, 0.12) }}>
          <Typography fontWeight={800} sx={{ mb: 0.5 }}>
            Preview / sync
          </Typography>
          <Grid container spacing={1}>
            <Grid item xs={12} sm={6} md={4}>
              <TextField
                size="small"
                fullWidth
                type="datetime-local"
                label="Orders from"
                value={ordersFrom}
                onChange={(e) => setOrdersFrom(e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12} sm={6} md={4}>
              <TextField
                size="small"
                fullWidth
                type="datetime-local"
                label="Orders to"
                value={ordersTo}
                onChange={(e) => setOrdersTo(e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl fullWidth size="small" disabled={!preview?.locations?.length}>
                <InputLabel>Square location</InputLabel>
                <Select
                  value={squareLocationId}
                  label="Square location"
                  onChange={(e) => setSquareLocationId(String(e.target.value || ""))}
                >
                  <MenuItem value="">
                    <em>Select…</em>
                  </MenuItem>
                  {(preview?.locations || []).map((row) => (
                    <MenuItem key={row.squareLocationId} value={row.squareLocationId}>
                      {row.locationName || row.squareLocationId}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          </Grid>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mt: 1.5 }}>
            <Button size="small" variant="outlined" disabled={!canLoad} onClick={() => void loadPreview()}>
              {busy === "preview" ? "Loading…" : "Load preview"}
            </Button>
            <Button
              size="small"
              variant="outlined"
              disabled={!squareLocationId}
              onClick={() =>
                void postSquareOp(
                  "admin-save-location",
                  { ...scope, square_location_id: squareLocationId },
                  "Location saved",
                )
              }
            >
              Save location
            </Button>
            <Button
              size="small"
              variant="contained"
              disabled={!squareLocationId}
              onClick={() =>
                void postSquareOp(
                  "admin-sync-catalog",
                  { ...scope, square_location_id: squareLocationId },
                  "Catalog sync finished",
                )
              }
            >
              Sync catalog
            </Button>
            <Button
              size="small"
              variant="contained"
              color="secondary"
              disabled={!squareLocationId}
              onClick={() =>
                void postSquareOp(
                  "admin-sync-orders",
                  {
                    ...scope,
                    square_location_id: squareLocationId,
                    orders_from: new Date(ordersFrom).toISOString(),
                    orders_to: new Date(ordersTo).toISOString(),
                  },
                  "Orders sync finished",
                )
              }
            >
              Sync orders
            </Button>
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
            Location: <strong>{preview?.selectedLocationName || "None"}</strong> · Items:{" "}
            <strong>{Number(preview?.itemCount || 0)}</strong> · Orders: <strong>{Number(preview?.orderCount || 0)}</strong>
          </Typography>
        </Paper>

        <Paper variant="outlined" sx={{ p: 1.5, borderColor: alpha(themeConfig.brandColors.navy, 0.12) }}>
          <Typography fontWeight={800} sx={{ mb: 0.5 }}>
            Activity
          </Typography>
          {!status ? (
            <Typography variant="body2" color="text.secondary">
              Click Refresh to load status.
            </Typography>
          ) : (
            <>
              <Typography variant="caption" color="text.secondary">
                Path: {status.settingsPath || "—"} · Connected: {String(Boolean(status.settings?.isConnected))}
              </Typography>
              <Box sx={{ mt: 0.75 }}>
                {(status.audit || []).slice(0, 8).map((event, idx) => (
                  <Typography key={idx} variant="caption" sx={{ fontFamily: "monospace", display: "block" }}>
                    {new Date(Number(event.ts || 0)).toLocaleString()} — {String(event.action || "event")}
                  </Typography>
                ))}
              </Box>
            </>
          )}
        </Paper>
      </CardContent>
    </Card>
  )
}
