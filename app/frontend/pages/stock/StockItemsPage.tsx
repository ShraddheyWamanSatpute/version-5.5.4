"use client"

import React from "react"
import StockTable from "../../components/stock/StockTable"
import StockSectionShell from "./StockSectionShell"

const StockItemsPage: React.FC = () => (
  <StockSectionShell section="items">
    <StockTable />
  </StockSectionShell>
)

export default StockItemsPage
