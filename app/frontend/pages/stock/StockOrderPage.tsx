"use client"

import React from "react"
import StockOrder from "./StockOrder"
import StockSectionShell from "./StockSectionShell"

const StockOrderPage: React.FC = () => (
  <StockSectionShell section="order">
    <StockOrder />
  </StockSectionShell>
)

export default StockOrderPage
