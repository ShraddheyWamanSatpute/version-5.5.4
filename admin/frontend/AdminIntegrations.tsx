import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useLocation, useNavigate } from "react-router-dom"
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
  Snackbar,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from "@mui/material"
import {
  AccountBalance as FinanceIcon,
  Assessment as AnalyticsIcon,
  Business as CompanyIcon,
  CalendarMonth as BookingsIcon,
  Check as CheckIcon,
  CheckCircle as CheckCircleIcon,
  ContentCopy as CopyIcon,
  Dashboard as DashboardIcon,
  ExpandMore as ExpandMoreIcon,
  Help as HelpIcon,
  Inventory as StockIcon,
  Link as LinkIcon,
  LocalShipping as SupplyIcon,
  Message as MessengerIcon,
  People as HRIcon,
  PointOfSale as POSIcon,
  Refresh as RefreshIcon,
  Settings as SettingsIcon,
} from "@mui/icons-material"
import CollapsibleTabHeader from "../../app/frontend/components/reusable/CollapsibleTabHeader"
import { APP_KEYS, getLightspeedKEdgeBaseUrl } from "../backend/config/keys"
import { themeConfig } from "../../app/backend/context/AppTheme"
import { auth } from "../backend/services/Firebase"
import { AdminPageShell, AdminSectionCard } from "./shared/AdminPageShell"
import SquareAdminStockSection from "./components/integrations/SquareAdminStockSection"

type ScopeValue = "items" | "orders-api" | "financial-api" | "offline_access"
type CompanyRow = { id: string; name: string }
type SiteRow = { id: string; name: string }
type SubsiteRow = { id: string; name: string }
type PreviewRow = {
  businesses?: Array<{ businessLocationId: number; businessName: string; businessLocationName: string }>
  selectedBusinessLocationId?: number | null
  selectedBusinessLocationName?: string | null
  itemCount?: number
  financialCount?: number
}
type StatusRow = {
  settingsPath?: string
  settings?: any
  audit?: Array<any>
}

const DEFAULT_SCOPES: ScopeValue[] = ["items", "orders-api", "financial-api", "offline_access"]

async function readJson(resp: Response) {
  const text = await resp.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`Unexpected response from ${resp.url}`)
  }
}

async function authedLightspeedFetch(url: string, options: RequestInit = {}) {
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
  const resp = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  })
  const data = await readJson(resp).catch(() => null)
  if (!resp.ok) throw new Error((data as any)?.error || `Request failed (${resp.status})`)
  if (data && typeof data === "object" && (data as any).ok === false && (data as any).error) {
    throw new Error(String((data as any).error))
  }
  return data
}

function IntegrationModulePlaceholder({ title }: { title: string }) {
  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 720 }}>
      <Typography variant="h6" fontWeight={700} gutterBottom>
        {title}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        Admin integrations for this app area are not configured yet. Use the Stock tab for Lightspeed Restaurant (K-Series).
      </Typography>
    </Box>
  )
}

export default function AdminIntegrations() {
  const location = useLocation()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState(0)
  const [stockProviderTab, setStockProviderTab] = useState(0)
  const [isTabsExpanded, setIsTabsExpanded] = useState(true)
  const lastRouteSyncPathRef = useRef("")
  const suppressRouteSyncOnceRef = useRef("")
  const lsFormUid = React.useId().replace(/:/g, "")
  const lsEdgeBase = useMemo(() => getLightspeedKEdgeBaseUrl().replace(/\/+$/, ""), [])
  const lsOAuthCallback = useMemo(() => (lsEdgeBase ? `${lsEdgeBase}/callback` : ""), [lsEdgeBase])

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
  const [scopes, setScopes] = useState<ScopeValue[]>(DEFAULT_SCOPES)
  const [financialFrom, setFinancialFrom] = useState("")
  const [financialTo, setFinancialTo] = useState("")
  const [businessLocationId, setBusinessLocationId] = useState("")

  const [status, setStatus] = useState<StatusRow | null>(null)
  const [preview, setPreview] = useState<PreviewRow | null>(null)

  const scope = useMemo(
    () => ({ company_id: companyId, site_id: siteId || "default", subsite_id: subsiteId || "default" }),
    [companyId, siteId, subsiteId],
  )

  const canLoad = Boolean(companyId)
  const canSaveCredentials = Boolean(companyId && clientId && clientSecret)
  const isConnected = Boolean(status?.settings?.isConnected)

  const handleCopyRedirectUri = useCallback(async () => {
    if (!lsOAuthCallback) {
      setError("Supabase URL is not configured (APP_KEYS.supabase.url).")
      return
    }
    try {
      await navigator.clipboard.writeText(lsOAuthCallback)
      setCopied(true)
    } catch {
      setError("Failed to copy redirect URI")
    }
  }, [lsOAuthCallback])

  useEffect(() => {
    const now = new Date()
    const from = new Date(now)
    from.setDate(from.getDate() - 30)
    const fmt = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
    setFinancialFrom(fmt(from))
    setFinancialTo(fmt(now))
  }, [])

  useEffect(() => {
    if (!lsEdgeBase) {
      setError("Supabase URL is not configured (APP_KEYS.supabase.url). Lightspeed admin uses the lightspeed-k Edge Function.")
      setCompanies([])
      return
    }
    const loadCompanies = async () => {
      try {
        setBusy("companies")
        const data = await authedLightspeedFetch(`${lsEdgeBase}?op=admin-list-companies`)
        setCompanies(Array.isArray(data?.companies) ? data.companies : [])
      } catch (e: any) {
        setError(e?.message || "Failed to load companies")
      } finally {
        setBusy(null)
      }
    }
    loadCompanies()
  }, [lsEdgeBase])

  useEffect(() => {
    if (!companyId) {
      setSites([])
      setSiteId("default")
      return
    }
    if (!lsEdgeBase) return
    const loadSites = async () => {
      try {
        setBusy("sites")
        const data = await authedLightspeedFetch(
          `${lsEdgeBase}?op=admin-list-sites&company_id=${encodeURIComponent(companyId)}`,
        )
        setSites(Array.isArray(data?.sites) ? data.sites : [])
        setSiteId("default")
      } catch (e: any) {
        setError(e?.message || "Failed to load sites")
      } finally {
        setBusy(null)
      }
    }
    loadSites()
  }, [companyId, lsEdgeBase])

  useEffect(() => {
    if (!companyId || siteId === "default") {
      setSubsites([])
      setSubsiteId("default")
      return
    }
    if (!lsEdgeBase) return
    const loadSubsites = async () => {
      try {
        setBusy("subsites")
        const data = await authedLightspeedFetch(
          `${lsEdgeBase}?op=admin-list-subsites&company_id=${encodeURIComponent(companyId)}&site_id=${encodeURIComponent(siteId)}`,
        )
        setSubsites(Array.isArray(data?.subsites) ? data.subsites : [])
        setSubsiteId("default")
      } catch (e: any) {
        setError(e?.message || "Failed to load subsites")
      } finally {
        setBusy(null)
      }
    }
    loadSubsites()
  }, [companyId, siteId, lsEdgeBase])

  const loadStatus = async () => {
    if (!canLoad || !lsEdgeBase) return
    try {
      setBusy("status")
      setError(null)
      const data = await authedLightspeedFetch(
        `${lsEdgeBase}?op=admin-status&company_id=${encodeURIComponent(scope.company_id)}&site_id=${encodeURIComponent(scope.site_id)}&subsite_id=${encodeURIComponent(scope.subsite_id)}`,
      )
      setStatus(data)
      const settings = data?.settings || {}
      setEnv(settings.env === "trial" ? "trial" : "production")
      setClientId(String(settings.clientId || ""))
      setBusinessLocationId(settings.businessLocationId ? String(settings.businessLocationId) : "")
      const rawScopes = String(settings.scope || "").trim()
      const allowed: ScopeValue[] = ["items", "orders-api", "financial-api", "offline_access"]
      const parsed = rawScopes.split(/\s+/g).filter((x): x is ScopeValue => allowed.includes(x as ScopeValue))
      setScopes(parsed.length ? parsed : DEFAULT_SCOPES)
    } catch (e: any) {
      setError(e?.message || "Failed to load status")
    } finally {
      setBusy(null)
    }
  }

  const loadPreview = async () => {
    if (!canLoad || !lsEdgeBase) return
    try {
      setBusy("preview")
      setError(null)
      const data = await authedLightspeedFetch(
        `${lsEdgeBase}?op=admin-preview&company_id=${encodeURIComponent(scope.company_id)}&site_id=${encodeURIComponent(scope.site_id)}&subsite_id=${encodeURIComponent(scope.subsite_id)}&financial_from=${encodeURIComponent(new Date(financialFrom).toISOString())}&financial_to=${encodeURIComponent(new Date(financialTo).toISOString())}${businessLocationId ? `&business_location_id=${encodeURIComponent(businessLocationId)}` : ""}`,
      )
      setPreview(data)
      if (data?.selectedBusinessLocationId) {
        setBusinessLocationId(String(data.selectedBusinessLocationId))
      }
    } catch (e: any) {
      setError(e?.message || "Failed to load preview")
    } finally {
      setBusy(null)
    }
  }

  const postLightspeedOp = async (op: string, body: Record<string, unknown>, message: string) => {
    if (!lsEdgeBase) {
      setError("Supabase URL is not configured (APP_KEYS.supabase.url).")
      return null
    }
    try {
      setBusy(op)
      setError(null)
      setSuccess(null)
      const data = await authedLightspeedFetch(`${lsEdgeBase}?op=${encodeURIComponent(op)}`, {
        method: "POST",
        body: JSON.stringify(body),
      })
      setSuccess(data?.error ? String(data.error) : message)
      return data
    } catch (e: any) {
      setError(e?.message || "Action failed")
      return null
    } finally {
      setBusy(null)
    }
  }

  const cleanSearch = useMemo(() => {
    const params = new URLSearchParams(location.search || "")
    params.delete("tab")
    const s = params.toString()
    return s ? `?${s}` : ""
  }, [location.search])

  const canonicalSegmentForSlug = useCallback((slug: string) => {
    const raw = String(slug || "").trim()
    if (!raw) return ""
    return raw.charAt(0).toUpperCase() + raw.slice(1)
  }, [])

  const tabs = useMemo(
    () => [
      { id: 0, label: "Dashboard", slug: "dashboard", icon: <DashboardIcon /> },
      { id: 1, label: "Company", slug: "company", icon: <CompanyIcon /> },
      { id: 2, label: "Stock", slug: "stock", icon: <StockIcon /> },
      { id: 3, label: "HR", slug: "hr", icon: <HRIcon /> },
      { id: 4, label: "Bookings", slug: "bookings", icon: <BookingsIcon /> },
      { id: 5, label: "POS", slug: "pos", icon: <POSIcon /> },
      { id: 6, label: "Finance", slug: "finance", icon: <FinanceIcon /> },
      { id: 7, label: "Messenger", slug: "messenger", icon: <MessengerIcon /> },
      { id: 8, label: "Supply", slug: "supply", icon: <SupplyIcon /> },
      { id: 9, label: "Analytics", slug: "analytics", icon: <AnalyticsIcon /> },
      { id: 10, label: "Settings", slug: "settings", icon: <SettingsIcon /> },
    ],
    [],
  )

  useEffect(() => {
    if (activeTab >= tabs.length) {
      setActiveTab(0)
    }
  }, [tabs.length, activeTab])

  useEffect(() => {
    if (!tabs.length) {
      return
    }

    const pathWithoutTrailingSlash = location.pathname.replace(/\/+$/, "")
    const pathLower = pathWithoutTrailingSlash.toLowerCase()
    const routeKey = `${pathLower}${location.search || ""}`.toLowerCase()

    const isSuppressed = suppressRouteSyncOnceRef.current === routeKey
    if (isSuppressed) {
      suppressRouteSyncOnceRef.current = ""
    }

    if (lastRouteSyncPathRef.current === routeKey) {
      return
    }
    lastRouteSyncPathRef.current = routeKey

    const parts = pathWithoutTrailingSlash.split("/").filter(Boolean)
    const idx = parts.findIndex((p) => p.toLowerCase() === "integrations")
    const tabFromPath = idx !== -1 ? String(parts[idx + 1] || "") : ""
    const tabNorm = tabFromPath.toLowerCase().replace(/-/g, "")

    if (tabFromPath) {
      const desiredSegment = canonicalSegmentForSlug(tabFromPath)
      const desiredPath = idx !== -1 ? `/Integrations/${desiredSegment}` : ""
      const desiredKey = `${desiredPath}${cleanSearch}`.toLowerCase()
      const currentKey = `${pathWithoutTrailingSlash}${location.search || ""}`.toLowerCase()
      if (desiredPath && currentKey !== desiredKey && tabFromPath !== desiredSegment) {
        suppressRouteSyncOnceRef.current = desiredKey
        navigate(`${desiredPath}${cleanSearch}`, { replace: true })
        return
      }
    }

    if (tabFromPath) {
      const matchedIndex = tabs.findIndex(
        (tab) => tab.slug.toLowerCase() === tabNorm || tab.slug.toLowerCase() === tabFromPath.toLowerCase(),
      )
      if (matchedIndex !== -1 && matchedIndex !== activeTab) {
        setActiveTab(matchedIndex)
        return
      }
    }

    if (!tabFromPath) {
      const defaultPath = `/Integrations/${canonicalSegmentForSlug(tabs[0].slug)}${cleanSearch}`
      const defaultKey = defaultPath.toLowerCase()
      if (!isSuppressed && routeKey !== defaultKey) {
        suppressRouteSyncOnceRef.current = defaultKey
        navigate(defaultPath, { replace: true })
      }
      if (activeTab !== 0) setActiveTab(0)
    }
  }, [activeTab, canonicalSegmentForSlug, cleanSearch, location.pathname, location.search, navigate, tabs])

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setActiveTab(newValue)
    const selectedTab = tabs[newValue]
    if (!selectedTab?.slug) {
      return
    }
    const targetPath = `/Integrations/${canonicalSegmentForSlug(selectedTab.slug)}${cleanSearch}`
    const currentPath = location.pathname.replace(/\/+$/, "")
    const currentKey = `${currentPath}${location.search || ""}`.toLowerCase()
    const targetKey = targetPath.toLowerCase()
    if (currentKey !== targetKey) {
      suppressRouteSyncOnceRef.current = targetKey
      navigate(targetPath)
    }
  }

  const stockTabBody = (
    <Card variant="outlined">
      <CardHeader
        avatar={<SettingsIcon color="primary" />}
        title="Lightspeed Restaurant Integration"
        subheader="Match the app-side stock integration experience while keeping admin credential, preview, and sync controls."
        action={isConnected ? <Chip icon={<CheckCircleIcon />} label="Connected" color="success" variant="outlined" /> : <Chip label="Not connected" variant="outlined" />}
      />
      <CardContent>
        {!isConnected ? (
          <>
            <Accordion expanded={guideExpanded} onChange={() => setGuideExpanded((v) => !v)} sx={{ mb: 3 }}>
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <HelpIcon color="primary" />
                  <Typography variant="h6">Step-by-Step Connection Guide</Typography>
                </Box>
              </AccordionSummary>
              <AccordionDetails>
                <Stack spacing={2}>
                  <Box>
                    <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                      1. Choose the company scope
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Pick the company first, then optionally target a site or subsite before saving credentials.
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                      2. Register the redirect URI in Lightspeed
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                      Add this exact callback URL in your Lightspeed developer application:
                    </Typography>
                    <Paper
                      variant="outlined"
                      sx={{
                        p: 1.5,
                        bgcolor: "background.default",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 1,
                      }}
                    >
                      <Typography variant="body2" component="code" sx={{ fontFamily: "monospace", fontSize: "0.8rem", wordBreak: "break-all", flex: 1 }}>
                        {lsOAuthCallback || "(Set APP_KEYS.supabase.url to show the Edge callback URL.)"}
                      </Typography>
                      <Button size="small" variant="outlined" startIcon={copied ? <CheckIcon /> : <CopyIcon />} onClick={handleCopyRedirectUri}>
                        {copied ? "Copied" : "Copy"}
                      </Button>
                    </Paper>
                  </Box>
                  <Box>
                    <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                      3. Save credentials
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Enter the environment, client ID, client secret, and scopes, then save them to the selected scope.
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                      4. Preview data and run syncs
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Load preview data, select the business location, and then run stock or financial sync actions.
                    </Typography>
                  </Box>
                </Stack>
              </AccordionDetails>
            </Accordion>

            <Alert severity="info" sx={{ mb: 2 }}>
              Register the redirect URI first, then save credentials for the chosen company scope and refresh status.
            </Alert>
          </>
        ) : (
          <>
            <Box
              sx={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                columnGap: 1.5,
                rowGap: 0.5,
                mb: 1.5,
                typography: "caption",
                color: "text.secondary",
              }}
            >
              <Typography component="span" variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                {preview?.selectedBusinessLocationName || status?.settings?.businessLocationName || "Lightspeed"}
              </Typography>
              <Typography component="span" variant="caption" aria-hidden>
                |
              </Typography>
              <Typography component="span" variant="caption">
                {subsiteId !== "default" ? "Subsite" : siteId !== "default" ? "Site" : "Company"}
              </Typography>
              <Typography component="span" variant="caption" aria-hidden>
                |
              </Typography>
              <Typography component="span" variant="caption">
                {env === "trial" ? "Trial" : "Production"}
              </Typography>
              {status?.audit?.[0]?.ts ? (
                <>
                  <Typography component="span" variant="caption" aria-hidden>
                    |
                  </Typography>
                  <Typography component="span" variant="caption" sx={{ whiteSpace: "nowrap" }}>
                    Last: {new Date(Number(status.audit[0].ts)).toLocaleString()}
                  </Typography>
                </>
              ) : null}
              {busy ? (
                <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, ml: { xs: 0, sm: 0.5 } }}>
                  <CircularProgress size={12} />
                  <Typography component="span" variant="caption">
                    Working...
                  </Typography>
                </Box>
              ) : null}
            </Box>

            <Alert severity="success" sx={{ mb: 2 }}>
              Connection is active for this scope. You can refresh status, preview data, and run sync actions below.
            </Alert>
          </>
        )}

        <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
          Scope
        </Typography>
        <Grid container spacing={1} sx={{ mb: 2 }}>
          <Grid item xs={12} md={4}>
            <FormControl fullWidth size="small" disabled={busy === "companies"}>
              <InputLabel>Company</InputLabel>
              <Select value={companyId} label="Company" onChange={(e) => setCompanyId(String(e.target.value || ""))} inputProps={{ autoComplete: "off", id: `ls_company_${lsFormUid}` }}>
                <MenuItem value="">
                  <em>Select...</em>
                </MenuItem>
                {companies.map((company) => (
                  <MenuItem key={company.id} value={company.id}>
                    {company.name} ({company.id})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={4}>
            <FormControl fullWidth size="small" disabled={!companyId || busy === "sites"}>
              <InputLabel>Site</InputLabel>
              <Select value={siteId} label="Site" onChange={(e) => setSiteId(String(e.target.value || "default"))} inputProps={{ autoComplete: "off", id: `ls_site_${lsFormUid}` }}>
                <MenuItem value="default">Company default</MenuItem>
                {sites.map((site) => (
                  <MenuItem key={site.id} value={site.id}>
                    {site.name} ({site.id})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={4}>
            <FormControl fullWidth size="small" disabled={!companyId || siteId === "default" || busy === "subsites"}>
              <InputLabel>Subsite</InputLabel>
              <Select value={subsiteId} label="Subsite" onChange={(e) => setSubsiteId(String(e.target.value || "default"))} inputProps={{ autoComplete: "off", id: `ls_subsite_${lsFormUid}` }}>
                <MenuItem value="default">Site default</MenuItem>
                {subsites.map((subsite) => (
                  <MenuItem key={subsite.id} value={subsite.id}>
                    {subsite.name} ({subsite.id})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
        </Grid>

        <Paper
          variant="outlined"
          sx={{
            p: 1.5,
            mb: 2,
            borderColor: alpha(themeConfig.brandColors.navy, 0.12),
            borderRadius: 1.5,
          }}
        >
          <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" gap={1} sx={{ mb: 1.25 }}>
            <Box>
              <Typography fontWeight={800}>Credentials</Typography>
              <Typography variant="body2" color="text.secondary">
                Save Lightspeed environment, OAuth client details, and scopes for the selected scope.
              </Typography>
            </Box>
            <Button
              variant="outlined"
              size="small"
              startIcon={busy === "status" ? <CircularProgress size={16} /> : <RefreshIcon />}
              onClick={loadStatus}
              disabled={!canLoad}
            >
              Refresh
            </Button>
          </Stack>

          <Grid container spacing={1}>
            <Grid item xs={12} sm={6} md={2}>
              <FormControl fullWidth size="small">
                <InputLabel>Environment</InputLabel>
                <Select value={env} label="Environment" onChange={(e) => setEnv(e.target.value as "production" | "trial")} inputProps={{ autoComplete: "off", id: `ls_env_${lsFormUid}` }}>
                  <MenuItem value="production">Production</MenuItem>
                  <MenuItem value="trial">Trial</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6} md={4}>
              <TextField
                size="small"
                fullWidth
                label="Client ID"
                name={`ls_oauth_client_id_${lsFormUid}`}
                id={`ls_oauth_client_id_${lsFormUid}`}
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                autoComplete="off"
                inputProps={{
                  autoComplete: "off",
                  "data-lpignore": "true",
                  "data-1p-ignore": "true",
                  "data-bwignore": "true",
                }}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <Alert severity="info" sx={{ py: 0.75 }}>
                <Typography variant="caption" component="div" sx={{ wordBreak: "break-all" }}>
                  Redirect URI:{" "}
                  <Box component="span" sx={{ fontFamily: "monospace" }}>
                    {lsOAuthCallback || "(Set APP_KEYS.supabase.url to show the Edge callback URL.)"}
                  </Box>
                </Typography>
              </Alert>
            </Grid>
            <Grid item xs={12} md={6}>
              <FormControl fullWidth size="small">
                <InputLabel>Scopes</InputLabel>
                <Select
                  multiple
                  value={scopes}
                  label="Scopes"
                  onChange={(e) => setScopes((typeof e.target.value === "string" ? e.target.value.split(",") : e.target.value) as ScopeValue[])}
                  inputProps={{ autoComplete: "off", id: `ls_scopes_${lsFormUid}` }}
                  renderValue={(selected) => (selected as string[]).join(" ")}
                >
                  {DEFAULT_SCOPES.map((s) => (
                    <MenuItem key={s} value={s}>
                      {s}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12}>
              <TextField
                size="small"
                fullWidth
                type="password"
                label="Client Secret"
                name={`ls_oauth_client_secret_${lsFormUid}`}
                id={`ls_oauth_client_secret_${lsFormUid}`}
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                helperText="Required when saving credentials."
                autoComplete="new-password"
                inputProps={{
                  autoComplete: "new-password",
                  "data-lpignore": "true",
                  "data-1p-ignore": "true",
                  "data-bwignore": "true",
                }}
              />
            </Grid>
          </Grid>

          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mt: 1.5 }}>
            <Button
              size="small"
              variant="contained"
              startIcon={<LinkIcon />}
              disabled={!canSaveCredentials}
              onClick={() =>
                postLightspeedOp(
                  "admin-save-credentials",
                  {
                    ...scope,
                    env,
                    client_id: clientId,
                    client_secret: clientSecret,
                    scope: scopes.join(" "),
                    ...(lsOAuthCallback ? { redirect_uri: lsOAuthCallback } : {}),
                  },
                  "Credentials saved",
                )
              }
            >
              Save credentials
            </Button>
          </Box>
        </Paper>

        <Paper
          variant="outlined"
          sx={{
            p: 1.5,
            mb: 2,
            borderColor: alpha(themeConfig.brandColors.navy, 0.12),
            borderRadius: 1.5,
          }}
        >
          <Typography fontWeight={800} sx={{ mb: 0.5 }}>
            Full data / sync
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.25 }}>
            Load preview data, choose the business location, then sync items or financials into stock and POS.
          </Typography>

          <Grid container spacing={1}>
            <Grid item xs={12} sm={6} md={4}>
              <TextField
                size="small"
                fullWidth
                type="datetime-local"
                label="Financial from"
                name={`ls_fin_from_${lsFormUid}`}
                value={financialFrom}
                onChange={(e) => setFinancialFrom(e.target.value)}
                InputLabelProps={{ shrink: true }}
                autoComplete="off"
                inputProps={{ autoComplete: "off", "data-lpignore": "true" }}
              />
            </Grid>
            <Grid item xs={12} sm={6} md={4}>
              <TextField
                size="small"
                fullWidth
                type="datetime-local"
                label="Financial to"
                name={`ls_fin_to_${lsFormUid}`}
                value={financialTo}
                onChange={(e) => setFinancialTo(e.target.value)}
                InputLabelProps={{ shrink: true }}
                autoComplete="off"
                inputProps={{ autoComplete: "off", "data-lpignore": "true" }}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl fullWidth size="small" disabled={!preview?.businesses?.length}>
                <InputLabel>Business location</InputLabel>
                <Select
                  value={businessLocationId}
                  label="Business location"
                  onChange={(e) => setBusinessLocationId(String(e.target.value || ""))}
                  inputProps={{ autoComplete: "off", id: `ls_bizloc_${lsFormUid}` }}
                >
                  <MenuItem value="">
                    <em>Select...</em>
                  </MenuItem>
                  {(preview?.businesses || []).map((row) => (
                    <MenuItem key={row.businessLocationId} value={String(row.businessLocationId)}>
                      {row.businessName} / {row.businessLocationName}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          </Grid>

          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mt: 1.5, mb: 1 }}>
            <Button size="small" variant="outlined" disabled={!canLoad} onClick={loadPreview}>
              {busy === "preview" ? "Loading..." : "Load full data"}
            </Button>
            <Button
              size="small"
              variant="outlined"
              disabled={!businessLocationId}
              onClick={() =>
                postLightspeedOp(
                  "admin-save-location",
                  { ...scope, business_location_id: Number(businessLocationId) },
                  "Business location saved",
                )
              }
            >
              Save location
            </Button>
            <Button
              size="small"
              variant="contained"
              disabled={!businessLocationId}
              onClick={() =>
                postLightspeedOp(
                  "admin-sync-items",
                  { ...scope, business_location_id: Number(businessLocationId) },
                  "Item sync started",
                )
              }
            >
              Sync items to stock
            </Button>
            <Button
              size="small"
              variant="contained"
              color="secondary"
              disabled={!businessLocationId}
              onClick={() =>
                postLightspeedOp(
                  "admin-sync-financials",
                  {
                    ...scope,
                    business_location_id: Number(businessLocationId),
                    financial_from: new Date(financialFrom).toISOString(),
                    financial_to: new Date(financialTo).toISOString(),
                  },
                  "Financial sync started",
                )
              }
            >
              Sync financials to POS
            </Button>
          </Box>

          <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.45 }}>
            Selected: <strong>{preview?.selectedBusinessLocationName || "None"}</strong>
            {" | "}
            Items: <strong>{Number(preview?.itemCount || 0)}</strong>
            {" | "}
            Financial rows: <strong>{Number(preview?.financialCount || 0)}</strong>
          </Typography>
        </Paper>

        <Paper
          variant="outlined"
          sx={{
            p: 1.5,
            borderColor: alpha(themeConfig.brandColors.navy, 0.12),
            borderRadius: 1.5,
          }}
        >
          <Typography fontWeight={800} sx={{ mb: 0.5 }}>
            Activity / status
          </Typography>
          {!status ? (
            <Typography variant="body2" color="text.secondary">
              Click Refresh to load current status.
            </Typography>
          ) : (
            <>
              <Typography variant="caption" color="text.secondary" component="div" sx={{ lineHeight: 1.45 }}>
                Path: <strong>{status.settingsPath || "-"}</strong>
                {" | "}
                Connected: <strong>{String(Boolean(status.settings?.isConnected))}</strong>
                {" | "}
                Secret: <strong>{String(Boolean(status.settings?.hasServerSecret))}</strong>
              </Typography>
              <Box sx={{ mt: 0.75 }}>
                {(status.audit || []).slice(0, 8).map((event, idx) => (
                  <Typography key={idx} variant="caption" sx={{ fontFamily: "monospace", display: "block", lineHeight: 1.5 }}>
                    {new Date(Number(event.ts || 0)).toLocaleString()} - {String(event.action || "event")}
                  </Typography>
                ))}
                {!status.audit?.length ? (
                  <Typography variant="caption" color="text.secondary">
                    No events logged yet.
                  </Typography>
                ) : null}
              </Box>
            </>
          )}
        </Paper>
      </CardContent>
    </Card>
  )

  return (
    <AdminPageShell title="Integrations" sx={{ height: "100%" }}>
      <AdminSectionCard flush sx={{ flex: 1 }}>
        <CollapsibleTabHeader
          layout="dataHeaderGap"
          tabs={tabs}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          isExpanded={isTabsExpanded}
          onToggleExpanded={() => setIsTabsExpanded((v) => !v)}
        />

        <Box
          sx={{
            flexGrow: 1,
            overflow: "auto",
            width: "100%",
            minHeight: 0,
            p: { xs: 2, md: 2.5 },
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          {error ? (
            <Alert severity="error" onClose={() => setError(null)}>
              {error}
            </Alert>
          ) : null}
          {success ? (
            <Alert severity="success" onClose={() => setSuccess(null)}>
              {success}
            </Alert>
          ) : null}

          {tabs.map((tab, index) => (
            <Box key={tab.slug} sx={{ display: index === activeTab ? "block" : "none", height: "100%" }}>
              {tab.slug === "stock" ? (
                <>
                  <Tabs
                    value={stockProviderTab}
                    onChange={(_, v) => setStockProviderTab(v)}
                    sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}
                  >
                    <Tab label="Lightspeed K" />
                    <Tab label="Square" />
                  </Tabs>
                  {stockProviderTab === 0 ? (
                    <Box
                      component="form"
                      id={`admin-ls-kseries-${lsFormUid}`}
                      autoComplete="off"
                      noValidate
                      onSubmit={(e) => e.preventDefault()}
                    >
                      {stockTabBody}
                    </Box>
                  ) : (
                    <SquareAdminStockSection />
                  )}
                </>
              ) : (
                <IntegrationModulePlaceholder title={tab.label} />
              )}
            </Box>
          ))}
        </Box>
      </AdminSectionCard>
      <Snackbar
        open={copied}
        autoHideDuration={2000}
        onClose={() => setCopied(false)}
        message="Redirect URI copied to clipboard"
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </AdminPageShell>
  )
}
