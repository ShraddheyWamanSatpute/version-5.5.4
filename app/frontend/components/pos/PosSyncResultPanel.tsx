"use client"

import React from "react"
import { Alert, Box, Typography } from "@mui/material"

export type PosSyncResult = Record<string, unknown> | null

function countBlock(block: unknown): string {
  if (!block || typeof block !== "object") return ""
  const b = block as Record<string, number>
  const parts: string[] = []
  if (b.created != null) parts.push(`${b.created} created`)
  if (b.updated != null) parts.push(`${b.updated} updated`)
  if (b.skipped != null) parts.push(`${b.skipped} skipped`)
  if (b.errors != null && b.errors > 0) parts.push(`${b.errors} errors`)
  if (b.linked != null) parts.push(`${b.linked} payments linked`)
  return parts.join(", ")
}

const PosSyncResultPanel: React.FC<{ result: PosSyncResult; title?: string }> = ({ result, title }) => {
  if (!result) return null
  const products = countBlock(result.products)
  const inventory = countBlock(result.inventory)
  const sales = countBlock(result.sales)
  const payments = countBlock(result.payments)
  const ok = result.ok !== false
  return (
    <Alert severity={ok ? "success" : "warning"} sx={{ mt: 2 }}>
      {title ? (
        <Typography variant="subtitle2" fontWeight={700} gutterBottom>
          {title}
        </Typography>
      ) : null}
      <Box component="ul" sx={{ m: 0, pl: 2 }}>
        {products ? <li>Products: {products}</li> : null}
        {inventory ? <li>Inventory: {inventory}</li> : null}
        {sales ? <li>Sales / orders: {sales}</li> : null}
        {payments ? <li>Payments: {payments}</li> : null}
        {!products && !inventory && !sales && !payments ? (
          <li>Sync finished (see server response for details).</li>
        ) : null}
      </Box>
    </Alert>
  )
}

export default PosSyncResultPanel
