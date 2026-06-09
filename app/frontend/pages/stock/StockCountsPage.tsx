"use client"

import React from "react"
import StockCountTable from "../../components/stock/StockCountTable"
import StockSectionShell from "./StockSectionShell"

const StockCountsPage: React.FC = () => (
  <StockSectionShell section="stock-counts">
    <StockCountTable />
  </StockSectionShell>
)

export default StockCountsPage
