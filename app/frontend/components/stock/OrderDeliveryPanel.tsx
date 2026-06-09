"use client"

import { Box, Tab, Tabs, Typography } from "@mui/material"
import { useState } from "react"
import StockEmailOrderPanel from "./StockEmailOrderPanel"

export type OrderDeliveryPanelProps = {
  purchaseIds: string[]
  embedded?: boolean
  onBack?: () => void
  onDone?: () => void
}

export default function OrderDeliveryPanel({ purchaseIds }: OrderDeliveryPanelProps) {
  const [tab, setTab] = useState<"email" | "direct">("email")

  return (
    <Box>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab value="email" label="Email order" />
        <Tab value="direct" label="Direct order" disabled />
      </Tabs>

      {tab === "direct" ? (
        <Box sx={{ py: 2 }}>
          <Typography variant="body2" color="text.secondary">
            Direct ordering (API / portal) is not available yet.
          </Typography>
        </Box>
      ) : (
        <StockEmailOrderPanel purchaseIds={purchaseIds} />
      )}
    </Box>
  )
}
