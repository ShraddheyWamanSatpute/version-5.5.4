"use client"

import React from "react"
import ReportsGrid from "../../components/stock/ReportsGrid"
import StockSectionShell from "./StockSectionShell"

const StockReportsPage: React.FC = () => (
  <StockSectionShell section="reports">
    <ReportsGrid />
  </StockSectionShell>
)

export default StockReportsPage
