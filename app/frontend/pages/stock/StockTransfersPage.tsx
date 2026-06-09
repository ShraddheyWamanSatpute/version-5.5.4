"use client"

import React from "react"
import StockTransfersTable from "../../components/stock/StockTransfersTable"
import StockSectionShell from "./StockSectionShell"

const StockTransfersPage: React.FC = () => (
  <StockSectionShell section="transfers">
    <StockTransfersTable />
  </StockSectionShell>
)

export default StockTransfersPage
