import React, { Suspense } from "react"
import BrandedAppLoader from "../components/global/BrandedAppLoader"
import { appBootStart } from "../../backend/utils/AppBootProfiler"

const StockDashboardFull = React.lazy(() => {
  const end = appBootStart("lazy:StockDashboardFull")
  return import("./StockDashboardFull").then((module) => {
    end()
    return module
  })
})

const StockDashboardShell = () => <BrandedAppLoader variant="inline" />

export default function StockDashboard() {
  return (
    <Suspense fallback={<StockDashboardShell />}>
      <StockDashboardFull />
    </Suspense>
  )
}
