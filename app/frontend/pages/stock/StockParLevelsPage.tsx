"use client"

import React from "react"
import ParLevelsManagement from "../../components/stock/ParLevelsManagement"
import StockSectionShell from "./StockSectionShell"

const StockParLevelsPage: React.FC = () => (
  <StockSectionShell section="par-levels">
    <ParLevelsManagement />
  </StockSectionShell>
)

export default StockParLevelsPage
