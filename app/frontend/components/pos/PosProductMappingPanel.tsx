"use client"

import React, { useCallback, useEffect, useState } from "react"
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material"
import { Delete as DeleteIcon, Add as AddIcon } from "@mui/icons-material"
import { APP_KEYS } from "../../../backend/config/keys"
import { auth } from "../../../backend/services/Firebase"

type LinkRow = {
  external_id: string
  local_product_id: string
  external_sku?: string
  external_name?: string
}

const PosProductMappingPanel: React.FC<{
  provider: "lightspeed" | "square"
  edgeBase: string
  companyId?: string
  siteId?: string
  subsiteId?: string
}> = ({ provider, edgeBase, companyId, siteId, subsiteId }) => {
  const [links, setLinks] = useState<LinkRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [externalId, setExternalId] = useState("")
  const [localId, setLocalId] = useState("")
  const [externalName, setExternalName] = useState("")

  const secureRequest = useCallback(
    async (op: string, init?: RequestInit) => {
      const user = auth.currentUser
      if (!user) throw new Error("Sign in required")
      const token = await user.getIdToken()
      const anon = String(APP_KEYS.supabase?.anonKey || "").trim()
      const url = `${edgeBase}?op=${encodeURIComponent(op)}`
      const headers: Record<string, string> = {
        apikey: anon,
        Authorization: `Bearer ${anon}`,
        "X-Firebase-Authorization": `Bearer ${token}`,
      }
      if (init?.body) headers["Content-Type"] = "application/json"
      const resp = await fetch(url, { ...init, headers: { ...headers, ...(init?.headers as Record<string, string>) } })
      const data = await resp.json().catch(() => ({}))
      if (!resp.ok || data?.ok === false) throw new Error(data?.error || `Request failed (${resp.status})`)
      return data
    },
    [edgeBase],
  )

  const load = useCallback(async () => {
    if (!companyId || !edgeBase) return
    try {
      setLoading(true)
      setError(null)
      const params = new URLSearchParams({ op: "list-product-links", companyId })
      if (siteId) params.set("siteId", siteId)
      if (subsiteId) params.set("subsiteId", subsiteId)
      const user = auth.currentUser
      if (!user) throw new Error("Sign in required")
      const token = await user.getIdToken()
      const anon = String(APP_KEYS.supabase?.anonKey || "").trim()
      const resp = await fetch(`${edgeBase}?${params.toString()}`, {
        method: "GET",
        headers: {
          apikey: anon,
          Authorization: `Bearer ${anon}`,
          "X-Firebase-Authorization": `Bearer ${token}`,
        },
      })
      const data = await resp.json().catch(() => ({}))
      if (!resp.ok || data?.ok === false) throw new Error(data?.error || `Request failed (${resp.status})`)
      const list = Array.isArray(data?.links) ? data.links : []
      setLinks(
        list.map((r: Record<string, unknown>) => ({
          external_id: String(r.external_id || ""),
          local_product_id: String(r.local_product_id || ""),
          external_sku: r.external_sku ? String(r.external_sku) : undefined,
          external_name: r.external_name ? String(r.external_name) : undefined,
        })),
      )
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load mappings")
    } finally {
      setLoading(false)
    }
  }, [companyId, siteId, subsiteId, edgeBase, secureRequest])

  useEffect(() => {
    void load()
  }, [load])

  const addLink = async () => {
    if (!externalId.trim() || !localId.trim()) return
    try {
      await secureRequest("upsert-product-link", {
        method: "POST",
        body: JSON.stringify({
          companyId,
          siteId,
          subsiteId,
          externalId: externalId.trim(),
          localProductId: localId.trim(),
          externalName: externalName.trim() || undefined,
        }),
      })
      setExternalId("")
      setLocalId("")
      setExternalName("")
      await load()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to save mapping")
    }
  }

  const removeLink = async (ext: string) => {
    try {
      await secureRequest("delete-product-link", {
        method: "POST",
        body: JSON.stringify({ companyId, siteId, subsiteId, externalId: ext }),
      })
      await load()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to delete mapping")
    }
  }

  if (!companyId) return null

  return (
    <Box sx={{ mt: 2 }}>
      <Typography variant="subtitle2" gutterBottom>
        Product mapping
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Link external {provider === "square" ? "variation" : "item"} IDs to 1Stop product IDs. Overrides automatic
        SKU/name matching during merge.
      </Typography>
      {error ? (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      ) : null}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 2 }}>
        <TextField size="small" label="External ID" value={externalId} onChange={(e) => setExternalId(e.target.value)} />
        <TextField size="small" label="1Stop product ID" value={localId} onChange={(e) => setLocalId(e.target.value)} />
        <TextField
          size="small"
          label="Label (optional)"
          value={externalName}
          onChange={(e) => setExternalName(e.target.value)}
        />
        <Button size="small" variant="contained" startIcon={<AddIcon />} onClick={() => void addLink()}>
          Add
        </Button>
      </Box>
      {loading ? (
        <CircularProgress size={24} />
      ) : (
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>External ID</TableCell>
              <TableCell>1Stop product</TableCell>
              <TableCell>Label</TableCell>
              <TableCell width={48} />
            </TableRow>
          </TableHead>
          <TableBody>
            {links.map((row) => (
              <TableRow key={row.external_id}>
                <TableCell>{row.external_id}</TableCell>
                <TableCell>{row.local_product_id}</TableCell>
                <TableCell>{row.external_name || row.external_sku || "—"}</TableCell>
                <TableCell>
                  <IconButton size="small" onClick={() => void removeLink(row.external_id)}>
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </TableCell>
              </TableRow>
            ))}
            {!links.length ? (
              <TableRow>
                <TableCell colSpan={4}>
                  <Typography variant="body2" color="text.secondary">
                    No mappings yet.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      )}
    </Box>
  )
}

export default PosProductMappingPanel
