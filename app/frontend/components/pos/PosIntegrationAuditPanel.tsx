"use client"

import React, { useEffect, useState } from "react"
import { Alert, Box, CircularProgress, Typography } from "@mui/material"
import { supabase } from "../../../backend/services/Supabase"

type AuditRow = { ts?: number; action?: string; actorUid?: string; [key: string]: unknown }

const PosIntegrationAuditPanel: React.FC<{
  settingsRowId: string | null
  maxRows?: number
}> = ({ settingsRowId, maxRows = 50 }) => {
  const [rows, setRows] = useState<AuditRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!settingsRowId) return
    let cancelled = false
    ;(async () => {
      try {
        setLoading(true)
        setError(null)
        const { data, error: err } = await supabase
          .from("pos_integration_settings")
          .select("value")
          .eq("id", settingsRowId)
          .maybeSingle()
        if (err) throw err
        const audit = Array.isArray((data?.value as any)?.integrationAudit)
          ? ((data?.value as any).integrationAudit as AuditRow[])
          : []
        const sorted = [...audit].sort((a, b) => Number(b.ts || 0) - Number(a.ts || 0))
        if (!cancelled) setRows(sorted.slice(0, maxRows))
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load audit log")
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [settingsRowId, maxRows])

  if (!settingsRowId) return null
  if (loading) {
    return (
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, py: 2 }}>
        <CircularProgress size={18} />
        <Typography variant="body2">Loading audit log…</Typography>
      </Box>
    )
  }
  if (error) return <Alert severity="error">{error}</Alert>
  if (!rows.length) {
    return (
      <Typography variant="body2" color="text.secondary">
        No integration events logged yet.
      </Typography>
    )
  }
  return (
    <Box sx={{ maxHeight: 280, overflow: "auto", border: 1, borderColor: "divider", borderRadius: 1, p: 1 }}>
      {rows.map((row, i) => (
        <Box key={`${row.ts}-${i}`} sx={{ py: 0.75, borderBottom: i < rows.length - 1 ? 1 : 0, borderColor: "divider" }}>
          <Typography variant="caption" color="text.secondary">
            {row.ts ? new Date(Number(row.ts)).toLocaleString() : "—"} · {String(row.action || "event")}
          </Typography>
          {row.actorUid ? (
            <Typography variant="caption" display="block" color="text.secondary">
              {String(row.actorUid)}
            </Typography>
          ) : null}
        </Box>
      ))}
    </Box>
  )
}

export default PosIntegrationAuditPanel
