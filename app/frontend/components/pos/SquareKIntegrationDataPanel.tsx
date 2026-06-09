"use client"

import React, { useCallback, useEffect, useState } from "react"
import { Alert, Box, Chip, CircularProgress, Grid, Stack, Typography } from "@mui/material"
import { supabase } from "../../../backend/services/Supabase"
import { integrationFieldLabelSx } from "../reusable/integrationConnectionGuideLayout"

type Props = {
  companyId: string
  siteId?: string
  subsiteId?: string
}

type LiveSnapshot = {
  settings: Record<string, unknown> | null
  productCount: number
  billCount: number
  linkCount: number
}

const statLabelSx = { ...integrationFieldLabelSx, mb: 0.35 }

const yesNo = (v: boolean) => (v ? "Yes" : "No")

const fmtTime = (ms: unknown) => {
  const n = Number(ms)
  return Number.isFinite(n) && n > 0 ? new Date(n).toLocaleString() : "—"
}

const fmtTokenExpiry = (raw: unknown) => {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return "—"
  return new Date(n > 1e12 ? n : n * 1000).toLocaleString()
}

const SquareKIntegrationDataPanel: React.FC<Props> = ({ companyId, siteId, subsiteId }) => {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [snap, setSnap] = useState<LiveSnapshot | null>(null)

  const siteKey = siteId || "default"
  const subsiteKey = subsiteId || "default"
  const rowId = `square:${companyId}:${siteId || "company"}:${subsiteId || "none"}`

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [settingsRes, productsRes, billsRes, linksRes] = await Promise.all([
        supabase.from("pos_integration_settings").select("value").eq("id", rowId).maybeSingle(),
        supabase
          .from("square_stock_products")
          .select("product_id", { count: "exact", head: true })
          .eq("company_id", companyId)
          .eq("site_key", siteKey)
          .eq("subsite_key", subsiteKey),
        supabase
          .from("square_pos_bills")
          .select("bill_id", { count: "exact", head: true })
          .eq("company_id", companyId)
          .eq("site_key", siteKey)
          .eq("subsite_key", subsiteKey),
        supabase
          .from("integration_product_links")
          .select("id", { count: "exact", head: true })
          .eq("provider", "square")
          .eq("company_id", companyId)
          .eq("site_key", siteKey)
          .eq("subsite_key", subsiteKey),
      ])

      if (settingsRes.error) throw settingsRes.error
      if (productsRes.error) throw productsRes.error
      if (billsRes.error) throw billsRes.error
      if (linksRes.error) throw linksRes.error

      const value =
        settingsRes.data?.value && typeof settingsRes.data.value === "object" && !Array.isArray(settingsRes.data.value)
          ? (settingsRes.data.value as Record<string, unknown>)
          : null

      setSnap({
        settings: value,
        productCount: productsRes.count ?? 0,
        billCount: billsRes.count ?? 0,
        linkCount: linksRes.count ?? 0,
      })
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load live data")
      setSnap(null)
    } finally {
      setLoading(false)
    }
  }, [companyId, siteKey, subsiteKey, rowId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  if (loading) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, py: 2 }}>
        <CircularProgress size={20} />
        <Typography variant="body2" color="text.secondary">
          Loading live data…
        </Typography>
      </Box>
    )
  }

  if (error) {
    return <Alert severity="error">{error}</Alert>
  }

  const v = snap?.settings || {}
  const connected = v.isConnected === true
  const enabled = v.isEnabled === true
  const env =
    v.environment === "trial" ? "Sandbox" : v.environment === "production" ? "Production" : "—"
  const syncStatus = String(v.syncStatus || "—")
  const syncError = v.syncError ? String(v.syncError) : null
  const backoffUntil = Number(v.syncBackoffUntil || 0)
  const inBackoff = Number.isFinite(backoffUntil) && backoffUntil > Date.now()
  const location = [v.squareLocationName, v.squareLocationId].filter(Boolean).join(" · ") || "—"
  const merchant = v.merchantId ? String(v.merchantId) : "—"
  const scope = v.scope ? String(v.scope) : "—"
  const audit = Array.isArray(v.integrationAudit) ? (v.integrationAudit as Record<string, unknown>[]) : []
  const recentAudit = [...audit].sort((a, b) => Number(b.ts || 0) - Number(a.ts || 0)).slice(0, 10)

  const syncFlags = [
    v.syncProducts !== false ? "Products" : null,
    v.syncInventory !== false ? "Inventory" : null,
    v.syncSales !== false ? "Orders" : null,
    v.syncPayments !== false ? "Payments" : null,
  ].filter(Boolean) as string[]

  const overwriteFlags = [
    v.overrideStockDataOnSync !== false ? "Stock" : null,
    v.overridePosBillDataOnSync !== false ? "Bills" : null,
  ].filter(Boolean) as string[]

  const pushFlags = [
    v.pushProducts === true ? "Products" : null,
    v.pushInventory === true ? "Inventory" : null,
    v.pushCatalog === true ? "Catalog" : null,
  ].filter(Boolean) as string[]

  const connectedAt = fmtTime(v.connectedAt)
  const tokenExpiry = fmtTokenExpiry(v.tokenExpiry)

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Grid container spacing={2}>
        <Grid item xs={6} sm={4} md={3}>
          <Typography sx={statLabelSx}>Connected</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {yesNo(connected)}
          </Typography>
        </Grid>
        <Grid item xs={6} sm={4} md={3}>
          <Typography sx={statLabelSx}>Enabled</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {yesNo(enabled)}
          </Typography>
        </Grid>
        <Grid item xs={6} sm={4} md={3}>
          <Typography sx={statLabelSx}>Environment</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {env}
          </Typography>
        </Grid>
        <Grid item xs={6} sm={4} md={3}>
          <Typography sx={statLabelSx}>Sync status</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {syncStatus}
          </Typography>
        </Grid>
        <Grid item xs={6} sm={4} md={3}>
          <Typography sx={statLabelSx}>Last sync</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {fmtTime(v.lastSyncAt)}
          </Typography>
        </Grid>
        <Grid item xs={6} sm={4} md={3}>
          <Typography sx={statLabelSx}>Settings updated</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {fmtTime(v.updatedAt)}
          </Typography>
        </Grid>
        <Grid item xs={6} sm={4} md={3}>
          <Typography sx={statLabelSx}>Connected at</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {connectedAt}
          </Typography>
        </Grid>
        <Grid item xs={6} sm={4} md={3}>
          <Typography sx={statLabelSx}>Auto sync</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {v.autoSyncEnabled === true
              ? `On · ${Number(v.autoSyncInterval) || 60} min`
              : "Off"}
          </Typography>
        </Grid>
        <Grid item xs={6} sm={4} md={3}>
          <Typography sx={statLabelSx}>Mirrored products</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {snap?.productCount ?? 0}
          </Typography>
        </Grid>
        <Grid item xs={6} sm={4} md={3}>
          <Typography sx={statLabelSx}>Mirrored bills</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {snap?.billCount ?? 0}
          </Typography>
        </Grid>
        <Grid item xs={6} sm={4} md={3}>
          <Typography sx={statLabelSx}>Product links</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {snap?.linkCount ?? 0}
          </Typography>
        </Grid>
        <Grid item xs={6} sm={4} md={3}>
          <Typography sx={statLabelSx}>Token expires</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {tokenExpiry}
          </Typography>
        </Grid>
        <Grid item xs={12} sm={6}>
          <Typography sx={statLabelSx}>Location</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap title={location}>
            {location}
          </Typography>
        </Grid>
        <Grid item xs={12} sm={6}>
          <Typography sx={statLabelSx}>Merchant ID</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap title={merchant}>
            {merchant}
          </Typography>
        </Grid>
        <Grid item xs={12}>
          <Typography sx={statLabelSx}>OAuth scopes</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600, wordBreak: "break-word" }}>
            {scope}
          </Typography>
        </Grid>
      </Grid>

      <Box>
        <Typography sx={{ ...integrationFieldLabelSx, mb: 0.75 }}>Active sync flags</Typography>
        <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
          {syncFlags.length ? syncFlags.map((label) => <Chip key={label} size="small" label={label} />) : (
            <Typography variant="caption" color="text.secondary">
              None
            </Typography>
          )}
        </Stack>
      </Box>

      <Box>
        <Typography sx={{ ...integrationFieldLabelSx, mb: 0.75 }}>Overwrite on sync</Typography>
        <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
          {overwriteFlags.length ? (
            overwriteFlags.map((label) => <Chip key={label} size="small" label={label} variant="outlined" />)
          ) : (
            <Typography variant="caption" color="text.secondary">
              None
            </Typography>
          )}
        </Stack>
      </Box>

      {pushFlags.length ? (
        <Box>
          <Typography sx={{ ...integrationFieldLabelSx, mb: 0.75 }}>Push to Square (saved)</Typography>
          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
            {pushFlags.map((label) => (
              <Chip key={label} size="small" label={label} color="primary" variant="outlined" />
            ))}
          </Stack>
        </Box>
      ) : null}

      {syncError ? <Alert severity="warning">{syncError}</Alert> : null}
      {inBackoff ? (
        <Alert severity="info">
          Sync paused until {new Date(backoffUntil).toLocaleString()} (backoff after errors).
        </Alert>
      ) : null}

      <Box>
        {recentAudit.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            No integration events yet.
          </Typography>
        ) : (
          <Box sx={{ maxHeight: 220, overflow: "auto", border: 1, borderColor: "divider", borderRadius: 1, p: 1 }}>
            {recentAudit.map((row, i) => (
              <Box
                key={`${row.ts}-${i}`}
                sx={{ py: 0.5, borderBottom: i < recentAudit.length - 1 ? 1 : 0, borderColor: "divider" }}
              >
                <Typography variant="caption" color="text.secondary">
                  {fmtTime(row.ts)} · {String(row.action || "event")}
                </Typography>
              </Box>
            ))}
          </Box>
        )}
      </Box>
    </Box>
  )
}

export default SquareKIntegrationDataPanel
