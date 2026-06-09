"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import { Alert, Box, Chip, CircularProgress, Grid, Stack, Typography } from "@mui/material"
import { useCompany } from "../../../backend/context/CompanyContext"
import { supabase } from "../../../backend/services/Supabase"
import {
  HOSPITALITY_INTEGRATIONS,
  type HospitalityIntegrationSection,
} from "../stock/hospitalityIntegrations"

type Props = {
  section: HospitalityIntegrationSection
  title?: string
  excludedProviders?: string[]
}

type SectionIntegrationSpec = (typeof HOSPITALITY_INTEGRATIONS)[number]
const DEFAULT_EXCLUDED_PROVIDERS: string[] = []

const CORE_POS_FEEDS: SectionIntegrationSpec[] = [
  {
    id: "square" as any,
    provider: "square",
    name: "Square",
    icon: "SQ",
    logoUrl: "https://logo.clearbit.com/squareup.com",
    description: "Square catalogue, inventory, orders, payments, and sales feed.",
    authMethods: ["oauth"],
    defaultAuthMethod: "oauth",
    environments: ["production", "sandbox"],
    defaultEnvironment: "production",
    sections: ["pos", "stock", "finance", "analytics", "bookings", "company"],
    pullData: ["Products", "Inventory", "Orders", "Payments", "Sales"],
    pushData: [],
    phaseOneNotes: "Configured from Stock or POS settings.",
  },
  {
    id: "lightspeed-k" as any,
    provider: "lightspeed",
    name: "Lightspeed Restaurant (K-Series)",
    icon: "LS",
    logoUrl: "https://logo.clearbit.com/lightspeedhq.com",
    description: "Lightspeed products, inventory, sales, business locations, and POS bills feed.",
    authMethods: ["oauth"],
    defaultAuthMethod: "oauth",
    environments: ["production"],
    defaultEnvironment: "production",
    sections: ["pos", "stock", "finance", "analytics", "bookings", "company"],
    pullData: ["Products", "Inventory", "Sales", "Bills", "Business locations"],
    pushData: [],
    phaseOneNotes: "Configured from Stock or POS settings.",
  },
]

type IntegrationRow = {
  id: string
  provider: string
  value: Record<string, any>
}

const isMissingMirrorTableError = (error: unknown) => {
  const code = typeof error === "object" && error && "code" in error ? String((error as any).code || "") : ""
  const message =
    typeof error === "object" && error && "message" in error ? String((error as any).message || "") : ""
  return code === "42P01" || message.toLowerCase().includes("integration_mirror_records")
}

const fmtStatus = (value: Record<string, any>) => {
  if (value.isConnected === true) return { label: "Connected", color: "success" as const }
  if (value.isEnabled === true) return { label: "Enabled", color: "info" as const }
  return { label: "Disabled", color: "default" as const }
}

const activeLabels = (value: Record<string, any>, key: "pull" | "push", spec?: SectionIntegrationSpec) => {
  const raw = value[key]
  if ((!raw || typeof raw !== "object" || Array.isArray(raw)) && key === "pull") {
    const labels: string[] = []
    if (value.syncProducts === true) labels.push("Products")
    if (value.syncInventory === true) labels.push("Inventory")
    if (value.syncSales === true) labels.push("Sales")
    if (value.syncPayments === true) labels.push("Payments")
    return labels.length ? labels : spec?.pullData || []
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return []
  return Object.entries(raw)
    .filter(([, enabled]) => enabled === true)
    .map(([label]) => label)
}

const HospitalityLogo: React.FC<{ spec: (typeof HOSPITALITY_INTEGRATIONS)[number] }> = ({ spec }) => (
  <Box
    sx={{
      width: 34,
      height: 34,
      flex: "0 0 auto",
      borderRadius: 1,
      border: 1,
      borderColor: "divider",
      bgcolor: "background.paper",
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
      {spec.icon}
    </Typography>
    <Box
      component="img"
      src={spec.logoUrl}
      alt={`${spec.name} logo`}
      loading="lazy"
      onError={(e) => {
        e.currentTarget.style.display = "none"
      }}
      sx={{
        position: "relative",
        width: "78%",
        height: "78%",
        objectFit: "contain",
        bgcolor: "background.paper",
      }}
    />
  </Box>
)

const ScopedHospitalityIntegrationsPanel: React.FC<Props> = ({
  section,
  title = "Connected section integrations",
  excludedProviders = DEFAULT_EXCLUDED_PROVIDERS,
}) => {
  const { state: companyState } = useCompany()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rows, setRows] = useState<IntegrationRow[]>([])
  const [mirrorCounts, setMirrorCounts] = useState<Record<string, number>>({})

  const specs = useMemo(
    () =>
      [...CORE_POS_FEEDS, ...HOSPITALITY_INTEGRATIONS].filter(
        (spec) => spec.sections.includes(section) && !excludedProviders.includes(spec.provider),
      ),
    [excludedProviders, section],
  )

  const load = useCallback(async () => {
    const companyId = companyState.companyID
    if (!companyId) {
      setRows([])
      setMirrorCounts({})
      return
    }
    setLoading(true)
    setError(null)
    try {
      const siteId = companyState.selectedSiteID || null
      const subsiteId = companyState.selectedSubsiteID || null
      const providers = specs.map((spec) => spec.provider)
      if (!providers.length) {
        setRows([])
        setMirrorCounts({})
        return
      }
      let q = supabase
        .from("pos_integration_settings")
        .select("id, provider, value")
        .eq("company_id", companyId)
        .in("provider", providers)

      q = siteId ? q.eq("site_id", siteId) : q.is("site_id", null)
      q = subsiteId ? q.eq("subsite_id", subsiteId) : q.is("subsite_id", null)

      const { data, error: loadError } = await q
      if (loadError) throw loadError
      setRows(
        (data || []).map((row: any) => ({
          id: String(row.id || ""),
          provider: String(row.provider || ""),
          value: row.value && typeof row.value === "object" && !Array.isArray(row.value) ? row.value : {},
        })),
      )

      let mirrorQ = supabase
        .from("integration_mirror_records")
        .select("provider")
        .eq("company_id", companyId)
        .eq("section", section)
        .in("provider", providers)
        .limit(10000)

      mirrorQ = mirrorQ.eq("site_key", siteId || "default")
      mirrorQ = mirrorQ.eq("subsite_key", subsiteId || "default")

      const { data: mirrorRows, error: mirrorError } = await mirrorQ
      if (mirrorError) {
        if (!isMissingMirrorTableError(mirrorError)) console.warn("Failed to load integration mirror counts", mirrorError)
        setMirrorCounts({})
      } else {
        const counts: Record<string, number> = {}
        for (const row of mirrorRows || []) {
          const provider = String((row as any).provider || "")
          if (!provider) continue
          counts[provider] = (counts[provider] || 0) + 1
        }
        setMirrorCounts(counts)
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load integration status")
      setRows([])
      setMirrorCounts({})
    } finally {
      setLoading(false)
    }
  }, [companyState.companyID, companyState.selectedSiteID, companyState.selectedSubsiteID, specs])

  useEffect(() => {
    void load()
  }, [load])

  const rowByProvider = useMemo(() => {
    const map = new Map<string, IntegrationRow>()
    for (const row of rows) map.set(row.provider, row)
    return map
  }, [rows])

  if (!specs.length) return null

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
        <Box>
          <Typography variant="subtitle2" sx={{ fontWeight: 900 }}>
            {title}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Read-only view of integrations scoped to this company, site, and subsite.
          </Typography>
        </Box>
      </Box>

      {loading ? (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, py: 1 }}>
          <CircularProgress size={18} />
          <Typography variant="body2" color="text.secondary">
            Loading integrations...
          </Typography>
        </Box>
      ) : error ? (
        <Alert severity="error">{error}</Alert>
      ) : (
        <Grid container spacing={1.5}>
          {specs.map((spec) => {
            const row = rowByProvider.get(spec.provider)
            const value = row?.value || {}
            const status = fmtStatus(value)
            const pull = activeLabels(value, "pull", spec)
            const push = activeLabels(value, "push", spec)
            const mirroredRecords = mirrorCounts[spec.provider] || 0
            return (
              <Grid key={spec.id} item xs={12} md={6}>
                <Box
                  sx={{
                    height: "100%",
                    p: 1.5,
                    border: 1,
                    borderColor: "divider",
                    borderRadius: 1,
                    bgcolor: "background.paper",
                  }}
                >
                  <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, mb: 1 }}>
                    <Box sx={{ display: "flex", gap: 1, minWidth: 0 }}>
                      <HospitalityLogo spec={spec} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="subtitle2" sx={{ fontWeight: 900 }} noWrap>
                          {spec.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {value.externalLocationName || value.externalLocationId || "No external location saved"}
                        </Typography>
                      </Box>
                    </Box>
                    <Chip size="small" label={status.label} color={status.color} variant="outlined" />
                  </Box>
                  <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" sx={{ mb: 1 }}>
                    <Chip size="small" label={String(value.environment || spec.defaultEnvironment)} />
                    <Chip size="small" label={String(value.authMethod || spec.defaultAuthMethod)} />
                    <Chip size="small" label={`Phase ${Number(value.phase || 1)}`} />
                  </Stack>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    Pull: {pull.length ? pull.join(", ") : "None enabled"}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    Push: {push.length ? push.join(", ") : "None enabled"}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                    Mirrored records: {mirroredRecords}
                  </Typography>
                </Box>
              </Grid>
            )
          })}
        </Grid>
      )}
    </Box>
  )
}

export default ScopedHospitalityIntegrationsPanel
