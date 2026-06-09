"use client"

import React, { useMemo, useState } from "react"
import {
  Box,
  Typography,
  Paper,
  Grid,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  TextField,
} from "@mui/material"
import { useStockReportContext } from "../../../../backend/context/AnalyticsContext"

const toDateOnly = (value: unknown): string => {
  const raw = String(value || "").trim()
  if (!raw) return ""
  return raw.slice(0, 10)
}

const addDays = (dateText: string, days: number): string => {
  const d = toDateOnly(dateText)
  if (!d) return ""
  const dt = new Date(`${d}T00:00:00`)
  if (!Number.isFinite(dt.getTime())) return ""
  dt.setDate(dt.getDate() + (Number(days) || 0))
  return dt.toISOString().slice(0, 10)
}

const daysUntil = (dateText: string): number | null => {
  const d = toDateOnly(dateText)
  if (!d) return null
  const date = new Date(`${d}T00:00:00`)
  if (!Number.isFinite(date.getTime())) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const diffMs = date.getTime() - today.getTime()
  return Math.floor(diffMs / (1000 * 60 * 60 * 24))
}

const normalizeBarcode = (value: unknown) => String(value || "").trim()

const ExpiryBarcodeHealthReport: React.FC = () => {
  const { stockState } = useStockReportContext()
  const products = (stockState?.products || []) as any[]
  const purchases = ((stockState as any)?.purchaseHistory || (stockState as any)?.purchases || []) as any[]

  const [search, setSearch] = useState("")

  const { expiringSoon, expired, missingBarcode, duplicateBarcodes } = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = q
      ? products.filter((p) => {
          const name = String(p?.name || "").toLowerCase()
          const sku = String(p?.sku || "").toLowerCase()
          const barcode = String(p?.barcode || "").toLowerCase()
          return name.includes(q) || sku.includes(q) || barcode.includes(q)
        })
      : products

    const expSoon: any[] = []
    const expd: any[] = []
    const missing: any[] = []

    // Build barcode -> product names mapping (primary + aliases)
    const codeMap = new Map<string, string[]>()
    for (const p of filtered) {
      const primary = normalizeBarcode(p?.barcode)
      const aliases = Array.isArray(p?.barcodeAliases) ? p.barcodeAliases.map(normalizeBarcode) : []
      for (const code of [primary, ...aliases].filter(Boolean)) {
        const list = codeMap.get(code) || []
        list.push(String(p?.name || p?.id || "Item"))
        codeMap.set(code, list)
      }
    }

    // Expiry is tracked from purchase date + product shelf-life, with optional per-purchase override.
    const productById = new Map(filtered.map((p) => [String(p?.id || ""), p]))
    for (const purchase of purchases) {
      const purchaseDate = toDateOnly(purchase?.dateUK || purchase?.deliveryDate || purchase?.orderDate || purchase?.date || purchase?.createdAt)
      const items = Array.isArray(purchase?.items) ? purchase.items : []
      for (const item of items) {
        const productId = String(item?.productId || item?.itemID || "")
        const product = productById.get(productId)
        if (!product) continue
        const enabled = Boolean(product?.expiration?.enabled)
        if (!enabled) continue
        const shelfLifeDays = Number(product?.expiration?.shelfLifeDays || 0) || 0
        const warnDays = Number(product?.expiration?.warnDays || 0) || 0
        const overrideExpiry = toDateOnly(item?.expiryDate)
        const computed = shelfLifeDays > 0 ? addDays(purchaseDate, shelfLifeDays) : ""
        const expiryDate = overrideExpiry || computed
        const days = expiryDate ? daysUntil(expiryDate) : null
        if (!expiryDate || days === null) continue
        const name = String(product?.name || item?.name || item?.productName || "")
        if (days < 0) expd.push({ name, sku: product?.sku || "", barcode: product?.barcode || "", expiryDate, days })
        else if (warnDays > 0 && days <= warnDays) expSoon.push({ name, sku: product?.sku || "", barcode: product?.barcode || "", expiryDate, days, warnDays })
      }
    }

    for (const p of filtered) {
      const name = String(p?.name || "")
      const primaryBarcode = normalizeBarcode(p?.barcode)
      if (!primaryBarcode) missing.push({ name, sku: p?.sku || "" })
    }

    const duplicates = Array.from(codeMap.entries())
      .filter(([, names]) => (names || []).length > 1)
      .map(([code, names]) => ({ code, count: names.length, names }))
      .sort((a, b) => b.count - a.count)

    expSoon.sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999))
    expd.sort((a, b) => (a.days ?? 0) - (b.days ?? 0))
    missing.sort((a, b) => String(a.name).localeCompare(String(b.name), "en", { sensitivity: "base" }))

    return {
      expiringSoon: expSoon,
      expired: expd,
      missingBarcode: missing,
      duplicateBarcodes: duplicates,
    }
  }, [products, search])

  return (
    <Box sx={{ p: 2 }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 2, mb: 2 }}>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>
            Expiry & Barcode Health
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Expiry reporting uses each item’s Expiration → “Expiry date”. Barcode checks use primary + aliases.
          </Typography>
        </Box>
        <TextField
          label="Search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          size="small"
        />
      </Box>

      <Grid container spacing={2}>
        <Grid item xs={12} md={6}>
          <Paper sx={{ p: 2 }}>
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
              <Typography variant="h6">Expired</Typography>
              <Chip label={String(expired.length)} color={expired.length ? "error" : "default"} size="small" />
            </Box>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Item</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Expiry</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Days</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {expired.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={3}>No expired items found.</TableCell>
                    </TableRow>
                  ) : (
                    expired.slice(0, 200).map((row, idx) => (
                      <TableRow key={`${row.name}-${idx}`} hover>
                        <TableCell>{row.name}</TableCell>
                        <TableCell>{row.expiryDate}</TableCell>
                        <TableCell>{row.days}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Grid>

        <Grid item xs={12} md={6}>
          <Paper sx={{ p: 2 }}>
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
              <Typography variant="h6">Expiring soon</Typography>
              <Chip label={String(expiringSoon.length)} color={expiringSoon.length ? "warning" : "default"} size="small" />
            </Box>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Item</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Expiry</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Days</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {expiringSoon.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={3}>No expiring-soon items found (check warn days + expiry date).</TableCell>
                    </TableRow>
                  ) : (
                    expiringSoon.slice(0, 200).map((row, idx) => (
                      <TableRow key={`${row.name}-${idx}`} hover>
                        <TableCell>{row.name}</TableCell>
                        <TableCell>{row.expiryDate}</TableCell>
                        <TableCell>{row.days}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Grid>

        <Grid item xs={12} md={6}>
          <Paper sx={{ p: 2 }}>
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
              <Typography variant="h6">Missing primary barcode</Typography>
              <Chip label={String(missingBarcode.length)} color={missingBarcode.length ? "info" : "default"} size="small" />
            </Box>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Item</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>SKU</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {missingBarcode.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={2}>All items have a primary barcode.</TableCell>
                    </TableRow>
                  ) : (
                    missingBarcode.slice(0, 200).map((row, idx) => (
                      <TableRow key={`${row.name}-${idx}`} hover>
                        <TableCell>{row.name}</TableCell>
                        <TableCell>{row.sku}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Grid>

        <Grid item xs={12} md={6}>
          <Paper sx={{ p: 2 }}>
            <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
              <Typography variant="h6">Duplicate barcodes</Typography>
              <Chip label={String(duplicateBarcodes.length)} color={duplicateBarcodes.length ? "warning" : "default"} size="small" />
            </Box>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Barcode</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Count</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Items</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {duplicateBarcodes.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={3}>No duplicates found.</TableCell>
                    </TableRow>
                  ) : (
                    duplicateBarcodes.slice(0, 200).map((row, idx) => (
                      <TableRow key={`${row.code}-${idx}`} hover>
                        <TableCell>{row.code}</TableCell>
                        <TableCell>{row.count}</TableCell>
                        <TableCell>{(row.names || []).slice(0, 4).join(", ")}{row.names.length > 4 ? "…" : ""}</TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </Grid>
      </Grid>
    </Box>
  )
}

export default ExpiryBarcodeHealthReport

