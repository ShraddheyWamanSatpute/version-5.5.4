"use client"

import React, { useMemo } from "react"
import { Box } from "@mui/material"
import {
  Assessment as AssessmentIcon,
  BarChart as BarChartIcon,
  Category as CategoryIcon,
  Dashboard as DashboardIcon,
  Equalizer as EqualizerIcon,
  Inventory as InventoryIcon,
  Settings as SettingsIcon,
  ShoppingCart as ShoppingCartIcon,
  SwapHoriz as SwapHorizIcon,
} from "@mui/icons-material"
import { useNavigate } from "react-router-dom"
import { useCompany } from "../../../backend/context/CompanyContext"
import SectionTabNav from "../../components/reusable/SectionTabNav"
import usePersistentBoolean from "../../hooks/usePersistentBoolean"
import { sectionPageShellSx } from "../../constants/layoutChrome"

export type StockSection =
  | "dashboard"
  | "items"
  | "purchase-orders"
  | "stock-counts"
  | "transfers"
  | "par-levels"
  | "management"
  | "reports"
  | "order"
  | "settings"

const STOCK_SECTIONS: Array<{
  label: string
  slug: StockSection
  path: string
  icon: React.ReactElement
  page?: string
}> = [
  { label: "Dashboard", slug: "dashboard", path: "/Stock/Dashboard", icon: <DashboardIcon />, page: "dashboard" },
  { label: "Items", slug: "items", path: "/Stock/Items", icon: <InventoryIcon />, page: "items" },
  { label: "Purchases", slug: "purchase-orders", path: "/Stock/PurchaseOrders", icon: <ShoppingCartIcon />, page: "orders" },
  { label: "Stock Counts", slug: "stock-counts", path: "/Stock/StockCounts", icon: <AssessmentIcon />, page: "counts" },
  { label: "Transfers", slug: "transfers", path: "/Stock/Transfers", icon: <SwapHorizIcon />, page: "counts" },
  { label: "Par Levels", slug: "par-levels", path: "/Stock/ParLevels", icon: <EqualizerIcon />, page: "counts" },
  { label: "Management", slug: "management", path: "/Stock/Management", icon: <CategoryIcon /> },
  { label: "Reports", slug: "reports", path: "/Stock/Reports", icon: <BarChartIcon />, page: "reports" },
  { label: "Order", slug: "order", path: "/Stock/Order", icon: <ShoppingCartIcon />, page: "orders" },
  { label: "Settings", slug: "settings", path: "/Stock/Settings", icon: <SettingsIcon />, page: "dashboard" },
]

interface StockSectionShellProps {
  section: StockSection
  children: React.ReactNode
}

const StockSectionShell: React.FC<StockSectionShellProps> = ({ section, children }) => {
  const navigate = useNavigate()
  const { state: companyState, hasPermission } = useCompany()
  const [isTabsExpanded, setIsTabsExpanded] = usePersistentBoolean("app:ui:section-tabs-expanded", true)

  const permissionsLoaded = Boolean(companyState.permissions?.roles || companyState.permissions?.defaultPermissions)
  const visibleTabs = useMemo(
    () =>
      STOCK_SECTIONS.filter((tab) => {
        if (!permissionsLoaded) return true
        if (tab.slug === "management") {
          return hasPermission("stock", "categories", "view") || hasPermission("stock", "suppliers", "view")
        }
        return tab.page ? hasPermission("stock", tab.page, "view") : true
      }),
    [hasPermission, permissionsLoaded],
  )

  const activeTab = Math.max(
    0,
    visibleTabs.findIndex((tab) => tab.slug === section),
  )

  return (
    <Box
      sx={{
        ...sectionPageShellSx,
        mt: isTabsExpanded ? 0 : -2,
        transition: "margin 0.3s ease",
      }}
    >
      <SectionTabNav
        tabs={visibleTabs}
        activeTab={activeTab}
        onTabChange={(_event, newValue) => {
          const selected = visibleTabs[newValue]
          if (selected) navigate(selected.path)
        }}
        isExpanded={isTabsExpanded}
        onToggleExpanded={() => setIsTabsExpanded(!isTabsExpanded)}
      />

      <Box sx={{ flexGrow: 1, overflow: "auto", width: "100%" }}>
        <Box sx={{ width: "100%", minHeight: 0, pb: 0 }}>{children}</Box>
      </Box>
    </Box>
  )
}

export default StockSectionShell
