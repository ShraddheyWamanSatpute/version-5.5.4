"use client"

import React from "react"
import StockSettings from "../../components/stock/StockSettings"
import StockSectionShell from "./StockSectionShell"

const StockSettingsPage: React.FC = () => (
  <StockSectionShell section="settings">
    <StockSettings />
  </StockSectionShell>
)

export default StockSettingsPage
