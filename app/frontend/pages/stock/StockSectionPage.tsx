"use client"

import React, { Suspense, useMemo } from "react"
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
import BrandedAppLoader from "../../components/global/BrandedAppLoader"
import { sectionPageShellSx } from "../../constants/layoutChrome"
import SectionTabNav from "../../components/reusable/SectionTabNav"
import usePersistentBoolean from "../../hooks/usePersistentBoolean"

type StockSection =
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

interface StockSectionPageProps {
  section: StockSection
}

type LazyModule<T extends React.ComponentType<any>> = { default: T }
type PreloadableLazyComponent<T extends React.ComponentType<any>> = React.LazyExoticComponent<T> & {
  preload: () => Promise<LazyModule<T>>
}

const preloadableLazy = <T extends React.ComponentType<any>>(
  loader: () => Promise<LazyModule<T>>,
): PreloadableLazyComponent<T> => {
  let promise: Promise<LazyModule<T>> | null = null
  const load = () => {
    if (!promise) promise = loader()
    return promise
  }
  const Component = React.lazy(load) as PreloadableLazyComponent<T>
  Component.preload = load
  return Component
}

const StockTable = preloadableLazy(() => import("../../components/stock/StockTable"))
const PurchaseOrdersTable = preloadableLazy(() => import("../../components/stock/PurchaseOrdersTable"))
const StockCountTable = preloadableLazy(() => import("../../components/stock/StockCountTable"))
const StockTransfersTable = preloadableLazy(() => import("../../components/stock/StockTransfersTable"))
const ParLevelsManagement = preloadableLazy(() => import("../../components/stock/ParLevelsManagement"))
const ManagementGrid = preloadableLazy(() => import("../../components/stock/ManagementGrid"))
const ReportsGrid = preloadableLazy(() => import("../../components/stock/ReportsGrid"))
const StockOrder = preloadableLazy(() => import("./StockOrder"))
const StockSettings = preloadableLazy(() => import("../../components/stock/StockSettings"))

const STOCK_SECTIONS: Array<{
  label: string
  slug: StockSection
  path: string
  icon: React.ReactElement
  page?: string
  component?: React.ReactElement
}> = [
  { label: "Dashboard", slug: "dashboard", path: "/Stock/Dashboard", icon: <DashboardIcon />, page: "dashboard" },
  { label: "Items", slug: "items", path: "/Stock/Items", icon: <InventoryIcon />, page: "items", component: <StockTable /> },
  {
    label: "Purchases",
    slug: "purchase-orders",
    path: "/Stock/PurchaseOrders",
    icon: <ShoppingCartIcon />,
    page: "orders",
    component: <PurchaseOrdersTable />,
  },
  {
    label: "Stock Counts",
    slug: "stock-counts",
    path: "/Stock/StockCounts",
    icon: <AssessmentIcon />,
    page: "counts",
    component: <StockCountTable />,
  },
  {
    label: "Transfers",
    slug: "transfers",
    path: "/Stock/Transfers",
    icon: <SwapHorizIcon />,
    page: "counts",
    component: <StockTransfersTable />,
  },
  {
    label: "Par Levels",
    slug: "par-levels",
    path: "/Stock/ParLevels",
    icon: <EqualizerIcon />,
    page: "counts",
    component: <ParLevelsManagement />,
  },
  {
    label: "Management",
    slug: "management",
    path: "/Stock/Management",
    icon: <CategoryIcon />,
    component: <ManagementGrid />,
  },
  { label: "Reports", slug: "reports", path: "/Stock/Reports", icon: <BarChartIcon />, page: "reports", component: <ReportsGrid /> },
  { label: "Order", slug: "order", path: "/Stock/Order", icon: <ShoppingCartIcon />, page: "orders", component: <StockOrder /> },
  { label: "Settings", slug: "settings", path: "/Stock/Settings", icon: <SettingsIcon />, page: "dashboard", component: <StockSettings /> },
]

const STOCK_SECTION_PRELOADERS: Partial<Record<StockSection, () => Promise<unknown>>> = {
  items: () => StockTable.preload(),
  "purchase-orders": () => PurchaseOrdersTable.preload(),
  "stock-counts": () => StockCountTable.preload(),
  transfers: () => StockTransfersTable.preload(),
  "par-levels": () => ParLevelsManagement.preload(),
  management: () => ManagementGrid.preload(),
  reports: () => ReportsGrid.preload(),
  order: () => StockOrder.preload(),
  settings: () => StockSettings.preload(),
}

export function preloadStockSection(section: StockSection): Promise<unknown> | undefined {
  return STOCK_SECTION_PRELOADERS[section]?.()
}

export function preloadStockSectionForPath(pathname: string): Promise<unknown> | undefined {
  const normalized = String(pathname || "").replace(/^\/App/i, "").toLowerCase()
  if (normalized === "/stock/items") return preloadStockSection("items")
  if (normalized === "/stock/purchaseorders") return preloadStockSection("purchase-orders")
  if (normalized === "/stock/stockcounts") return preloadStockSection("stock-counts")
  if (normalized === "/stock/transfers") return preloadStockSection("transfers")
  if (normalized === "/stock/parlevels") return preloadStockSection("par-levels")
  if (normalized === "/stock/management") return preloadStockSection("management")
  if (normalized === "/stock/reports") return preloadStockSection("reports")
  if (normalized === "/stock/order") return preloadStockSection("order")
  if (normalized === "/stock/settings") return preloadStockSection("settings")
  return undefined
}

const StockSectionPage: React.FC<StockSectionPageProps> = ({ section }) => {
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
  const activeSection = visibleTabs[activeTab]

  return (
    <Suspense fallback={<BrandedAppLoader variant="inline" />}>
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
          {activeSection?.component ?? <BrandedAppLoader variant="inline" />}
        </Box>
      </Box>
    </Suspense>
  )
}

export default StockSectionPage
