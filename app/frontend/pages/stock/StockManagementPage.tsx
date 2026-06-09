"use client"

import React from "react"
import ManagementGrid from "../../components/stock/ManagementGrid"
import StockSectionShell from "./StockSectionShell"

const StockManagementPage: React.FC = () => (
  <StockSectionShell section="management">
    <ManagementGrid />
  </StockSectionShell>
)

export default StockManagementPage
