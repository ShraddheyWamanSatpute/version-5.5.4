"use client"

import React from "react"
import PurchaseOrdersTable from "../../components/stock/PurchaseOrdersTable"
import StockSectionShell from "./StockSectionShell"

const StockPurchaseOrdersPage: React.FC = () => (
  <StockSectionShell section="purchase-orders">
    <PurchaseOrdersTable />
  </StockSectionShell>
)

export default StockPurchaseOrdersPage
