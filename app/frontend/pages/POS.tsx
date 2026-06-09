"use client"

import { Description as BillsIcon, Map as MapIcon } from "@mui/icons-material"
import React, { Suspense, useState, useEffect, useRef } from "react"
import {
  Box,
  Typography,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Tabs,
  Tab,
} from "@mui/material"
import {
  Dashboard as DashboardIcon,
  BarChart as BarChartIcon,
  PieChart as PieChartIcon,
  TableChart as TableChartIcon,
  Receipt as ReceiptIcon,
  Settings as SettingsIcon,
  PointOfSale as PointOfSaleIcon,
  Inventory as InventoryIcon,
  ConfirmationNumber as TicketIcon,
  LocalLaundryService as BagCheckIcon,
  Calculate as CalculatorIcon,
} from "@mui/icons-material"
import { useNavigate, useLocation } from "react-router-dom"
import { Rnd } from "react-rnd"
import { alpha, useTheme } from "@mui/material/styles"
import { debugLog, debugWarn } from "../../utils/debugLog"
import { format, subDays, startOfWeek, startOfMonth, startOfYear } from "date-fns"
import { hydrateWidgetCache } from "../utils/hydrateWidgetCache"
import { themeConfig } from "../../theme/AppTheme"
import { lazyWithPreload } from "../utils/lazyWithPreload"
import BrandedAppLoader from "../components/global/BrandedAppLoader"

import DynamicWidget from "../components/reusable/DynamicWidget"
import WidgetContextMenu from "../components/reusable/WidgetContextMenu"
import WidgetSettingsDialog from "../components/reusable/WidgetSettingsDialog"
import DashboardHeader from "../components/reusable/DashboardHeader"
import SectionTabNav from "../components/reusable/SectionTabNav"
import { useWidgetManager } from "../hooks/useWidgetManager"
import useResponsiveWidgetCanvas from "../hooks/useResponsiveWidgetCanvas"
import { WidgetType, DataType } from "../types/WidgetTypes"
import { useCompany } from "../../backend/context/CompanyContext"
import { usePOS } from "../../backend/context/POSContext"
import { useAnalytics } from "../../backend/context/AnalyticsContext"
import usePersistentBoolean from "../hooks/usePersistentBoolean"
import { sectionPageShellSx } from "../constants/layoutChrome"
import { coerceFrequency, getSmartFrequencyOptions } from "../utils/smartFrequency"
const OrdersTable = lazyWithPreload(() => import("../components/pos/OrdersTable"))
const BillsManagement = lazyWithPreload(() => import("./pos/BillsManagement"))
const TableLayoutDesigner = lazyWithPreload(() => import("../components/bookings/TableLayoutDesigner"))
const StockTable = lazyWithPreload(() => import("../components/stock/StockTable"))
const TillScreensTable = lazyWithPreload(() => import("../components/pos/TillScreensTable"))
const TicketManagement = lazyWithPreload(() => import("../components/pos/TicketManagement"))
const BagCheckManagement = lazyWithPreload(() => import("../components/pos/BagCheckManagement"))
const DeviceManagement = lazyWithPreload(() => import("./pos/DeviceManagement"))
const LocationManagement = lazyWithPreload(() => import("./pos/LocationManagement"))
const PaymentManagement = lazyWithPreload(() => import("./pos/PaymentManagement"))
const GroupManagement = lazyWithPreload(() => import("../components/pos/GroupManagement"))
const CategoriesManagement = lazyWithPreload(() => import("../components/stock/CategoriesManagement"))
const TableManagement = lazyWithPreload(() => import("../components/bookings/TableManagement"))
const CoursesManagement = lazyWithPreload(() => import("../components/stock/CoursesManagement"))
const TillUsage = lazyWithPreload(() => import("../components/pos/TillUsage"))
const CorrectionsManagement = lazyWithPreload(() => import("./pos/CorrectionsManagement"))
const DiscountsManagement = lazyWithPreload(() => import("./pos/DiscountsManagement"))
const PromotionsManagement = lazyWithPreload(() => import("./pos/PromotionsManagement"))
const ReportsPage = lazyWithPreload(() => import("../components/stock/reports/ReportsPage"))
const POSSettings = lazyWithPreload(() => import("../components/pos/POSSettings"))

const POSDateRangeFields = React.lazy(async () => {
  const [{ LocalizationProvider }, { AdapterDateFns }, { DatePicker }] = await Promise.all([
    import("@mui/x-date-pickers/LocalizationProvider"),
    import("@mui/x-date-pickers/AdapterDateFns"),
    import("@mui/x-date-pickers/DatePicker"),
  ])

  const Component = ({
    startDate,
    endDate,
    onStartDateChange,
    onEndDateChange,
  }: {
    startDate: Date
    endDate: Date
    onStartDateChange: (date: Date) => void
    onEndDateChange: (date: Date) => void
  }) => (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 2, mt: 2, minWidth: 300 }}>
        <DatePicker
          label="Start Date"
          value={startDate}
          onChange={(newValue) => {
            if (newValue) onStartDateChange(newValue)
          }}
          slotProps={{ textField: { fullWidth: true } }}
        />
        <DatePicker
          label="End Date"
          value={endDate}
          onChange={(newValue) => {
            if (newValue) onEndDateChange(newValue)
          }}
          slotProps={{ textField: { fullWidth: true } }}
        />
      </Box>
    </LocalizationProvider>
  )

  return { default: Component }
})

// Grid configuration
const GRID_CELL_SIZE = 20 // Size of each grid cell in pixels

// Available data types for POS dashboard - now includes Stock data
const getPOSDataTypes = (getAvailableDataTypes?: (section?: string) => Array<{ value: string; label: string; category: string }>) => {
  const basePosTypes =
    typeof getAvailableDataTypes === "function"
      ? getAvailableDataTypes("pos")
      : [
    // POS-specific data types
    { value: DataType.SALES, label: "Sales", category: "POS" },
    { value: DataType.POS_TRANSACTIONS, label: "Total Transactions", category: "POS" },
    { value: DataType.SALES_BY_DAY, label: "Daily Sales", category: "POS" },
    { value: DataType.SALES_BY_HOUR, label: "Hourly Sales", category: "POS" },
    { value: DataType.PAYMENT_METHOD_BREAKDOWN, label: "Payment Methods", category: "POS" },
    { value: DataType.CUSTOMER_ANALYTICS, label: "Customer Analytics", category: "POS" },
    { value: DataType.CATEGORIES, label: "Categories", category: "POS" },
    { value: DataType.PROFIT, label: "Profit", category: "POS" },
    { value: DataType.TOP_ITEMS, label: "Top Items", category: "POS" },
    { value: DataType.TOTAL_ITEMS, label: "Total Orders", category: "POS" },
    { value: DataType.PROFIT_MARGIN, label: "Profit Margin", category: "POS" },
    { value: DataType.INVENTORY_VALUE, label: "Revenue", category: "POS" },
      ]

  return basePosTypes.concat([
    // Stock data types (cross-module access)
    { value: DataType.STOCK_COUNT, label: "Stock Count", category: "Stock" },
    { value: DataType.STOCK_VALUE, label: "Stock Value", category: "Stock" },
    { value: DataType.LOW_STOCK_ITEMS, label: "Low Stock Items", category: "Stock" },
    { value: DataType.STOCK_BY_CATEGORY, label: "Stock by Category", category: "Stock" },
    { value: DataType.STOCK_BY_SUPPLIER, label: "Stock by Supplier", category: "Stock" },
    { value: DataType.TOP_SELLING_ITEMS, label: "Top Selling Items", category: "Stock" },
    { value: DataType.PURCHASE_HISTORY, label: "Purchase History", category: "Stock" },
    { value: DataType.STOCK_TRENDS, label: "Stock Trends", category: "Stock" },
  ])
}

const getPOSCardDataTypes = () => [
  { value: DataType.SALES, label: "Sales" },
  { value: DataType.PROFIT, label: "Profit" },
  { value: DataType.TOTAL_ITEMS, label: "Bills" },
  { value: DataType.POS_TRANSACTIONS, label: "Transactions" },
]

const POSInlineLoader = () => (
  <Box
    sx={{
      minHeight: "32vh",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      px: 3,
      py: 6,
    }}
  >
    <BrandedAppLoader variant="inline" />
  </Box>
)

type PreloadablePanelComponent = React.LazyExoticComponent<React.ComponentType<any>> & {
  preload?: () => Promise<unknown>
}

const renderDeferredPOSPanel = (Component: PreloadablePanelComponent) => (
  <Suspense fallback={<POSInlineLoader />}>
    <Component />
  </Suspense>
)

const POSDashboard = () => {
  const navigate = useNavigate()
  const location = useLocation()
  const { state: companyState, hasPermission } = useCompany()
  const pos = usePOS()
  const { state: posState } = pos
  const theme = useTheme()
  const lastRouteSyncPathRef = useRef<string>("")
  const suppressRouteSyncOnceRef = useRef<string>("") // lowercase
  const preloadTimersRef = useRef<Record<string, number>>({})

  const schedulePreload = React.useCallback((key: string, preload?: () => Promise<unknown>) => {
    if (!preload || typeof window === "undefined") return
    if (preloadTimersRef.current[key]) return

    preloadTimersRef.current[key] = window.setTimeout(() => {
      delete preloadTimersRef.current[key]
      const w = window as any
      if (typeof w.requestIdleCallback === "function") {
        w.requestIdleCallback(() => {
          void preload()
        }, { timeout: 900 })
        return
      }
      void preload()
    }, 120)
  }, [])

  useEffect(() => {
    return () => {
      Object.values(preloadTimersRef.current).forEach((timerId) => window.clearTimeout(timerId))
      preloadTimersRef.current = {}
    }
  }, [])
  
  // POS Context for fallback data (available via context)
  // const posState = usePOS() // Available but not directly used
  
  // Analytics Context for enhanced data (POS + Stock) - optional
  let analytics: any = null
  try {
    analytics = useAnalytics()
  } catch (error) {
    // Analytics Context not available - use fallback mode
  }
  
  const getPOSWidgets = analytics?.getPOSWidgets
  const getStockWidgets = analytics?.getStockWidgets
  const getAvailableDataTypes = analytics?.getAvailableDataTypes
  const getCachedWidgets = analytics?.getCachedWidgets

  // ========= Stable (seeded) RNG =========
  // This prevents dashboard data from "changing" on tab navigation (re-renders).
  const hashSeed = (input: string) => {
    let h = 2166136261
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
    return h >>> 0
  }

  const mulberry32 = (seed: number) => {
    return () => {
      let t = (seed += 0x6D2B79F5)
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  const rngFor = (seedKey: string) => mulberry32(hashSeed(seedKey))

  const seedPrefix = `${companyState.companyID || "no-company"}|${companyState.selectedSiteID || "no-site"}|${companyState.selectedSubsiteID || "no-subsite"}`

  // State variables
  const [isEditing, setIsEditing] = useState(false)
  const [showGrid, setShowGrid] = useState(false)
  const [isTabsExpanded, setIsTabsExpanded] = usePersistentBoolean("app:ui:section-tabs-expanded", true)

  // Menu and dialog states
  const [selectedDateRange, setSelectedDateRange] = useState<string>("last7days")
  const [customDateDialogOpen, setCustomDateDialogOpen] = useState(false)
  const [clearWidgetsDialogOpen, setClearWidgetsDialogOpen] = useState(false)
  const [activeTab, setActiveTab] = useState(0)
  const [managementTab, setManagementTab] = useState(0)

  const managementSections = React.useMemo(() => [
    {
      label: "Devices",
      slug: "devices",
      component: () => renderDeferredPOSPanel(DeviceManagement),
      preload: DeviceManagement.preload,
      permission: hasPermission("pos", "devices", "view"),
    },
    {
      label: "Locations",
      slug: "locations",
      component: () => renderDeferredPOSPanel(LocationManagement),
      preload: LocationManagement.preload,
      permission: hasPermission("pos", "locations", "view"),
    },
    {
      label: "Payments",
      slug: "payments",
      component: () => renderDeferredPOSPanel(PaymentManagement),
      preload: PaymentManagement.preload,
      permission: hasPermission("pos", "payments", "view"),
    },
    {
      label: "Groups",
      slug: "groups",
      component: () => renderDeferredPOSPanel(GroupManagement),
      preload: GroupManagement.preload,
      permission: hasPermission("pos", "groups", "view"),
    },
    {
      label: "Categories",
      slug: "categories",
      component: () => renderDeferredPOSPanel(CategoriesManagement),
      preload: CategoriesManagement.preload,
      permission: hasPermission("pos", "categories", "view"),
    },
    {
      label: "Tables",
      slug: "tables",
      component: () => renderDeferredPOSPanel(TableManagement),
      preload: TableManagement.preload,
      permission: hasPermission("pos", "tables", "view"),
    },
    {
      label: "Courses",
      slug: "courses",
      component: () => renderDeferredPOSPanel(CoursesManagement),
      preload: CoursesManagement.preload,
      permission: hasPermission("pos", "courses", "view"),
    },
    {
      label: "Till Usage",
      slug: "till-usage",
      component: () => renderDeferredPOSPanel(TillUsage),
      preload: TillUsage.preload,
      permission: hasPermission("pos", "usage", "view"),
    },
    {
      label: "Corrections",
      slug: "corrections",
      component: () => renderDeferredPOSPanel(CorrectionsManagement),
      preload: CorrectionsManagement.preload,
      permission: hasPermission("pos", "corrections", "view"),
    },
    {
      label: "Discounts",
      slug: "discounts",
      component: () => renderDeferredPOSPanel(DiscountsManagement),
      preload: DiscountsManagement.preload,
      permission: hasPermission("pos", "discounts", "view"),
    },
    {
      label: "Promotions",
      slug: "promotions",
      component: () => renderDeferredPOSPanel(PromotionsManagement),
      preload: PromotionsManagement.preload,
      permission: hasPermission("pos", "promotions", "view"),
    },
  ], [hasPermission])

  const visibleManagementSections = React.useMemo(
    () => managementSections.filter((section) => section.permission),
    [managementSections],
  )

  useEffect(() => {
    if (managementTab >= visibleManagementSections.length) {
      setManagementTab(0)
    }
  }, [managementTab, visibleManagementSections.length])

  const handleManagementTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setManagementTab(newValue)

    const selectedSection = visibleManagementSections[newValue]
    if (!selectedSection) {
      return
    }

    const targetPath = `/POS/Management/${slugToPascalPath(selectedSection.slug)}`
    const currentPath = location.pathname.replace(/\/+$/, "")
    if (currentPath.toLowerCase() !== targetPath.toLowerCase()) {
      suppressRouteSyncOnceRef.current = targetPath.toLowerCase()
      navigate(targetPath)
    }
  }

  const renderManagementContent = () => {
    if (!visibleManagementSections.length) {
      return (
        <Box sx={{ width: "100%", mt: 2 }}>
          <Typography variant="body1" color="text.secondary">
            No management sections available.
          </Typography>
        </Box>
      )
    }

    return (
      <Box sx={{ width: "100%" }}>
        <Tabs
          value={managementTab}
          onChange={handleManagementTabChange}
          variant="scrollable"
          scrollButtons="auto"
          aria-label="pos management section tabs"
          sx={{
            pt: 1,
            "& .MuiTabs-indicator": { height: 3 },
            "& .MuiTab-root": {
              textTransform: "none",
              minHeight: 48,
            },
          }}
        >
          {visibleManagementSections.map((section) => (
            <Tab
              key={section.slug}
              label={section.label}
              onMouseEnter={() => schedulePreload(`pos-management:${section.slug}`, section.preload)}
              onFocus={() => schedulePreload(`pos-management:${section.slug}`, section.preload)}
            />
          ))}
        </Tabs>
        <Box sx={{ pt: 3, minHeight: "60vh", display: "flex", flexDirection: "column" }}>
            {typeof visibleManagementSections[managementTab]?.component === "function"
              ? visibleManagementSections[managementTab]?.component()
              : visibleManagementSections[managementTab]?.component}
          </Box>
        </Box>
      )
  }

  // Define available tabs with permission checks
  const availableTabs = React.useMemo(() => [
      {
        label: "Item Sales",
        slug: "item-sales",
        icon: <ReceiptIcon />,
        component: () => renderDeferredPOSPanel(OrdersTable),
        preload: OrdersTable.preload,
        permission: hasPermission("pos", "sales", "view"),
      },
      {
        label: "Bills",
        slug: "bills",
        icon: <BillsIcon />,
        component: () => renderDeferredPOSPanel(BillsManagement),
        preload: BillsManagement.preload,
        permission: hasPermission("pos", "bills", "view"),
      },
      {
        label: "Floor Plan",
        slug: "floor-plan",
        icon: <MapIcon />,
        component: () => renderDeferredPOSPanel(TableLayoutDesigner),
        preload: TableLayoutDesigner.preload,
        permission: hasPermission("pos", "floorplan", "view"),
      },
      {
        label: "Items",
        slug: "items",
        icon: <InventoryIcon />,
        component: () => renderDeferredPOSPanel(StockTable),
        preload: StockTable.preload,
        permission: hasPermission("pos", "items", "view"),
      },
      {
        label: "Till Screens",
        slug: "till-screens",
        icon: <PointOfSaleIcon />,
        component: () => renderDeferredPOSPanel(TillScreensTable),
        preload: TillScreensTable.preload,
        permission: hasPermission("pos", "tillscreens", "view"),
      },
      {
        label: "Tickets",
        slug: "tickets",
        icon: <TicketIcon />,
        component: () => renderDeferredPOSPanel(TicketManagement),
        preload: TicketManagement.preload,
        permission: hasPermission("pos", "tickets", "view"),
      },
      {
        label: "Bag Check",
        slug: "bag-check",
        icon: <BagCheckIcon />,
        component: () => renderDeferredPOSPanel(BagCheckManagement),
        preload: BagCheckManagement.preload,
        permission: hasPermission("pos", "bagcheck", "view"),
      },
    {
      label: "Management",
      slug: "management",
      icon: <DashboardIcon />,
      permission: hasPermission("pos", "management", "view") && visibleManagementSections.length > 0,
    },
      {
        label: "Reports",
        slug: "reports",
        icon: <BarChartIcon />,
        component: () => renderDeferredPOSPanel(ReportsPage),
        preload: ReportsPage.preload,
        permission: hasPermission("pos", "reports", "view"),
      },
      {
        label: "Settings",
        slug: "settings",
        icon: <SettingsIcon />,
        component: () => renderDeferredPOSPanel(POSSettings),
        preload: POSSettings.preload,
        permission: hasPermission("pos", "settings", "view"),
      },
  ], [hasPermission, visibleManagementSections.length])

  // Filter tabs based on permissions; dashboard first (HR/Stock-style section nav)
  const navigationTabs = React.useMemo(() => {
    const dashboardTab = {
      label: "Dashboard",
      slug: "dashboard",
      icon: <BarChartIcon />,
      permission: hasPermission("pos", "dashboard", "view"),
    }
    return [dashboardTab, ...availableTabs].filter((tab) => tab.permission)
  }, [availableTabs, hasPermission])

  // Helper function to convert slug to PascalCase path (no hyphens)
  const slugToPascalPath = (slug: string) => {
    return slug.split("-").map(word => word.charAt(0).toUpperCase() + word.slice(1)).join("")
  }

  useEffect(() => {
    if (activeTab >= navigationTabs.length) {
      setActiveTab(0)
    }
  }, [navigationTabs.length, activeTab])

  useEffect(() => {
    if (!navigationTabs.length) {
      return
    }

    const pathWithoutTrailingSlash = location.pathname.replace(/\/+$/, "")
    const pathLower = pathWithoutTrailingSlash.toLowerCase()

    // Only sync POS internal tab state while we're actually on a POS route.
    // This prevents the page from fighting app-level navigation when leaving POS.
    if (!pathLower.startsWith("/pos")) {
      return
    }

    const isSuppressed = suppressRouteSyncOnceRef.current === pathLower
    if (isSuppressed) {
      suppressRouteSyncOnceRef.current = ""
    }

    if (lastRouteSyncPathRef.current === pathLower) {
      return
    }
    lastRouteSyncPathRef.current = pathLower

    const pathSegments = pathWithoutTrailingSlash.split("/").filter(Boolean)
    const posIndex = pathSegments.findIndex((segment) => segment.toLowerCase() === "pos")
    const tabSegment = posIndex !== -1 ? pathSegments[posIndex + 1] : undefined
    const subTabSegment = posIndex !== -1 ? pathSegments[posIndex + 2] : undefined

    const defaultTab = navigationTabs[0]
    const getManagementPath = (sectionSlug?: string | null) => {
      const slug = sectionSlug ?? visibleManagementSections[0]?.slug
      return slug ? `/POS/Management/${slugToPascalPath(slug)}` : `/POS/Management`
    }
    const posPathForSlug = (slug: string) => {
      if (slug === "dashboard") return "/POS/Dashboard"
      if (slug === "management") return getManagementPath(null)
      return `/POS/${slugToPascalPath(slug)}`
    }

    if (!tabSegment) {
      if (!defaultTab) {
        return
      }

      const defaultPath = posPathForSlug(defaultTab.slug)

      if (!isSuppressed && pathLower !== defaultPath.toLowerCase()) {
        navigate(defaultPath, { replace: true })
      }

      if (activeTab !== 0) {
        setActiveTab(0)
      }

      if (defaultTab.slug === "management" && visibleManagementSections.length && managementTab !== 0) {
        setManagementTab(0)
      }
      return
    }

    const tabSegLower = (tabSegment || "").toLowerCase()
    if (tabSegLower === "dashboard") {
      const dashboardIndex = navigationTabs.findIndex((tab) => tab.slug === "dashboard")
      const nextIndex = dashboardIndex >= 0 ? dashboardIndex : 0
      if (activeTab !== nextIndex) {
        setActiveTab(nextIndex)
      }
      return
    }

    const matchedIndex = navigationTabs.findIndex((tab) => {
      const pascalSlug = slugToPascalPath(tab.slug)
      return tab.slug.toLowerCase() === tabSegLower || pascalSlug.toLowerCase() === tabSegLower
    })
    if (matchedIndex === -1) {
      if (!defaultTab) {
        return
      }

      const defaultPath = posPathForSlug(defaultTab.slug)

      if (!isSuppressed && pathLower !== defaultPath.toLowerCase()) {
        navigate(defaultPath, { replace: true })
      }

      if (activeTab !== 0) {
        setActiveTab(0)
      }

      if (defaultTab.slug === "management" && visibleManagementSections.length && managementTab !== 0) {
        setManagementTab(0)
      }
      return
    }

    if (matchedIndex !== activeTab) {
      setActiveTab(matchedIndex)
    }

    const matchedTab = navigationTabs[matchedIndex]

    if (matchedTab.slug === "management") {
      if (!visibleManagementSections.length) {
        return
      }

      if (!subTabSegment) {
        const currentSection = visibleManagementSections[managementTab] ?? visibleManagementSections[0]
        const targetPath = getManagementPath(currentSection?.slug ?? null)
        if (!isSuppressed && pathLower !== targetPath.toLowerCase()) {
          navigate(targetPath, { replace: true })
        }
        return
      }

      // Match management section by slug, handling both PascalCase paths and lowercase slugs
      const subSegLower = subTabSegment.toLowerCase()
      const matchedManagementIndex = visibleManagementSections.findIndex((section) => {
        const pascalSlug = slugToPascalPath(section.slug)
        return section.slug.toLowerCase() === subSegLower || pascalSlug.toLowerCase() === subSegLower
      })

      if (matchedManagementIndex === -1) {
        const targetPath = getManagementPath(null)
        if (!isSuppressed && pathLower !== targetPath.toLowerCase()) {
          navigate(targetPath, { replace: true })
        }
        if (managementTab !== 0) {
          setManagementTab(0)
        }
        return
      }

      if (matchedManagementIndex !== managementTab) {
        setManagementTab(matchedManagementIndex)
      }
    } else if (subTabSegment) {
      const targetPath = `/POS/${slugToPascalPath(matchedTab.slug)}`
      if (!isSuppressed && pathLower !== targetPath.toLowerCase()) {
        navigate(targetPath, { replace: true })
      }
    }
  }, [activeTab, location.pathname, managementTab, navigate, visibleManagementSections, navigationTabs])

  useEffect(() => {
    const nextTab = navigationTabs[activeTab + 1]
    if (!nextTab || nextTab.slug === "dashboard") {
      return
    }
    const sourceTab = availableTabs.find((tab) => tab.slug === nextTab.slug)
    if (!sourceTab?.preload) {
      return
    }

    schedulePreload(`pos-tab:${nextTab.slug}`, sourceTab.preload)
  }, [activeTab, availableTabs, navigationTabs, schedulePreload])

  useEffect(() => {
    const nextSection = visibleManagementSections[managementTab + 1]
    if (!nextSection?.preload) {
      return
    }

    schedulePreload(`pos-management:${nextSection.slug}`, nextSection.preload)
  }, [managementTab, schedulePreload, visibleManagementSections])

  // Update the handleTabChange function to prevent scrolling
  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    const selectedTab = navigationTabs[newValue]
    if (!selectedTab) {
      return
    }

    setActiveTab(newValue)

    if (selectedTab.slug === "dashboard") {
      const targetPath = "/POS/Dashboard"
      const currentPath = location.pathname.replace(/\/+$/, "")
      if (currentPath.toLowerCase() !== targetPath.toLowerCase()) {
        suppressRouteSyncOnceRef.current = targetPath.toLowerCase()
        navigate(targetPath)
      }
    } else if (selectedTab.slug === "management") {
      const currentSection = visibleManagementSections[managementTab] ?? visibleManagementSections[0]
      if (currentSection) {
        const targetPath = `/POS/Management/${slugToPascalPath(currentSection.slug)}`
        const currentPath = location.pathname.replace(/\/+$/, "")
        if (currentPath.toLowerCase() !== targetPath.toLowerCase()) {
          suppressRouteSyncOnceRef.current = targetPath.toLowerCase()
          navigate(targetPath)
        }
      } else {
        const targetPath = `/POS/Management`
        const currentPath = location.pathname.replace(/\/+$/, "")
        if (currentPath.toLowerCase() !== targetPath.toLowerCase()) {
          suppressRouteSyncOnceRef.current = targetPath.toLowerCase()
          navigate(targetPath)
        }
      }
    } else {
      const targetPath = `/POS/${slugToPascalPath(selectedTab.slug)}`
      const currentPath = location.pathname.replace(/\/+$/, "")
      if (currentPath.toLowerCase() !== targetPath.toLowerCase()) {
        suppressRouteSyncOnceRef.current = targetPath.toLowerCase()
        navigate(targetPath)
      }
    }
  }

  const toggleTabsExpanded = () => {
    setIsTabsExpanded(!isTabsExpanded)
  }

  

  // Date range state
  const initialPosDateRange = React.useMemo(
    () => ({
      startDate: subDays(new Date(), 6),
      endDate: new Date(),
    }),
    [],
  )
  const [dateRange, setDateRange] = useState<{ startDate: Date; endDate: Date }>(initialPosDateRange)
  const [frequency, setFrequency] = useState<string>("daily")

  const smartFrequencyKeys = React.useMemo(
    () => getSmartFrequencyOptions(dateRange.startDate, dateRange.endDate),
    [dateRange.endDate, dateRange.startDate],
  )
  const smartFrequencySignature = smartFrequencyKeys.join("|")

  React.useEffect(() => {
    setFrequency((prev) => {
      const next = coerceFrequency(prev, smartFrequencyKeys)
      return next === prev ? prev : next
    })
  }, [smartFrequencySignature])

  // Widget management
  const {
    dashboardState,
    selectedWidgetId,
    setSelectedWidgetId,
    updateWidgetPosition,
    updateWidgetSize,
    updateWidgetSettings,
    removeWidget,
    addWidget,
    getWidgetSettings,
    calculateContainerHeight,
    clearAllWidgets,
    revertDashboard,
    resetDashboard,
    setUndoEnabled,
    clearUndoHistory,
    undo,
    canUndo,
  } = useWidgetManager('pos')

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{
    mouseX: number
    mouseY: number
    widgetId: string
  } | null>(null)

  // Settings dialog state
  const [settingsDialogOpen, setSettingsDialogOpen] = useState<boolean>(false)
  const [currentWidgetSettings, setCurrentWidgetSettings] = useState<any>(null)
  const [widgetDialogMode, setWidgetDialogMode] = useState<"create" | "edit">("edit")
  const [pendingCreatedWidgetId, setPendingCreatedWidgetId] = useState<string | null>(null)

  // Analytics data state (POS + Stock) — hydrate from session cache on first paint.
  const [analyticsData, setAnalyticsData] = useState<any>(() =>
    hydrateWidgetCache(getCachedWidgets, "pos-widgets", initialPosDateRange.startDate, initialPosDateRange.endDate),
  )
  const [stockAnalyticsData, setStockAnalyticsData] = useState<any>(() =>
    hydrateWidgetCache(getCachedWidgets, "stock-widgets", initialPosDateRange.startDate, initialPosDateRange.endDate),
  )
  const analyticsRequestKeyRef = useRef<string>("")
  const stockAnalyticsRequestKeyRef = useRef<string>("")

  // Calculate container height based on widget positions
  const containerHeight = calculateContainerHeight()
  const editingBottomBufferPx = isEditing ? GRID_CELL_SIZE * 60 : 0
  const effectiveContainerHeight = containerHeight + editingBottomBufferPx
  const { canvasViewportRef, canvasWidth, canvasScale, scaledHeight } = useResponsiveWidgetCanvas({
    widgets: dashboardState.widgets,
    containerHeight: effectiveContainerHeight,
    isEditing,
  })

  // Dev helper: dump current dashboard layout for defaults.
  const dumpWidgetsRef = React.useRef<any[]>([])
  const dumpReadyOnceRef = React.useRef(false)
  dumpWidgetsRef.current = dashboardState.widgets || []
  React.useEffect(() => {
    if (dumpReadyOnceRef.current) return
    dumpReadyOnceRef.current = true
    try {
      const w = window as any
      w.__dumpPosLayout = () => {
        const layout = (dumpWidgetsRef.current || []).map((widget: any) => ({
          id: widget.id,
          type: widget.type,
          title: widget.title,
          dataType: widget.dataType,
          displayMode: widget.displayMode,
          dataConfigMode: widget.dataConfigMode,
          breakdownBy: widget.breakdownBy,
          barOrientation: widget.barOrientation,
          series: widget.series,
          colors: widget.colors,
          icon: widget.icon,
          gridX: widget.gridX,
          gridY: widget.gridY,
          gridWidth: widget.gridWidth,
          gridHeight: widget.gridHeight,
          minW: widget.minW,
          minH: widget.minH,
        }))
        // eslint-disable-next-line no-console
        console.log("POS_DASHBOARD_LAYOUT =", layout)
        return layout
      }
      // eslint-disable-next-line no-console
      console.log("POS dashboard dump ready. Run window.__dumpPosLayout()")
    } catch {
      // ignore
    }
  }, [])

  // Throttle drag updates to animation frames so the canvas can grow while dragging.
  const getBillTimestamp = React.useCallback((bill: any): number => {
    const t =
      bill?.paidAt ??
      bill?.closedAt ??
      bill?.openedAt ??
      bill?.createdAt ??
      bill?.updatedAt
    const n = typeof t === "number" ? t : Number(t)
    if (Number.isFinite(n)) return n
    const ms = new Date(String(t || "")).getTime()
    return Number.isFinite(ms) ? ms : Date.now()
  }, [])

  const allBills = React.useMemo(
    () => (Array.isArray((posState as any)?.bills) ? (((posState as any).bills as any[]) || []) : []),
    [(posState as any)?.bills],
  )

  const filteredBillsInRange = React.useMemo(() => {
    return allBills.filter((bill: any) => {
      const ts = getBillTimestamp(bill)
      const d = new Date(ts)
      return d >= dateRange.startDate && d <= dateRange.endDate && String(bill?.status || "").toLowerCase() !== "cancelled"
    })
  }, [allBills, dateRange.endDate, dateRange.startDate, getBillTimestamp])

  const groupSalesDataByFrequency = React.useCallback((data: any[], currentFrequency: string) => {
    if (currentFrequency === "daily" || data.length === 0) return data

    const grouped: Record<string, any> = {}

    data.forEach((item) => {
      let key = item.date

      if (currentFrequency === "weekly") {
        const date = new Date(item.date)
        const weekStart = format(startOfWeek(date), "yyyy-MM-dd")
        key = `Week of ${weekStart}`
      } else if (currentFrequency === "monthly") {
        key = item.date.substring(0, 7)
      } else if (currentFrequency === "yearly") {
        key = item.date.substring(0, 4)
      }

      if (!grouped[key]) {
        grouped[key] = {
          date: key,
          sales: { quantity: 0, price: 0 },
        }
      }

      grouped[key].sales.quantity += item.sales?.quantity || 0
      grouped[key].sales.price += item.sales?.price || 0
    })

    return Object.values(grouped)
  }, [])

  const posData = React.useMemo<{
    totalOrders: number
    totalItemsSold?: number
    profitMargin: number
    revenue: number
    paymentMethodBreakdown: Record<string, number>
    salesData: Array<{
      date: string
      sales?: { quantity: number; price: number }
    }>
    categoryData: Array<{
      date: string
      categories?: { name: string; quantity: number; price: number }
    }>
  }>(() => {
    const salesByDayMap = new Map<string, { quantity: number; price: number }>()
    for (const bill of filteredBillsInRange) {
      const ts = getBillTimestamp(bill)
      const day = format(new Date(ts), "yyyy-MM-dd")
      const items = Array.isArray(bill?.items) ? bill.items : []
      const qty = items.reduce((sum: number, it: any) => sum + (Number(it?.quantity) || 0), 0) || items.length || 1
      const total = Number(bill?.total ?? bill?.totalAmount ?? bill?.amount ?? 0) || 0
      const prev = salesByDayMap.get(day) || { quantity: 0, price: 0 }
      salesByDayMap.set(day, { quantity: prev.quantity + qty, price: prev.price + total })
    }

    const rawSalesData = Array.from(salesByDayMap.entries())
      .map(([date, sales]) => ({ date, sales }))
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))

    const paymentMethodBreakdown = filteredBillsInRange.reduce((acc: Record<string, number>, bill: any) => {
      const method = String(bill?.paymentMethod || bill?.paymentType || "Unknown")
      const amt = Number(bill?.total ?? bill?.totalAmount ?? 0) || 0
      acc[method] = (acc[method] || 0) + amt
      return acc
    }, {})

    const categoryTotals = new Map<string, { quantity: number; price: number }>()
    for (const bill of filteredBillsInRange) {
      const items = Array.isArray(bill?.items) ? bill.items : []
      for (const it of items) {
        const cat = String(it?.categoryName || it?.category || "Uncategorized")
        const qty = Number(it?.quantity) || 0
        const total = Number(it?.totalPrice ?? it?.total ?? 0) || 0
        const prev = categoryTotals.get(cat) || { quantity: 0, price: 0 }
        categoryTotals.set(cat, { quantity: prev.quantity + qty, price: prev.price + total })
      }
    }

    const categoryData = Array.from(categoryTotals.entries())
      .map(([name, agg]) => ({
        date: name,
        categories: { name, quantity: agg.quantity, price: agg.price },
      }))
      .sort((a, b) => (b.categories?.price || 0) - (a.categories?.price || 0))

    const totalItemsSold = filteredBillsInRange.reduce((sum: number, bill: any) => {
      const items = Array.isArray(bill?.items) ? bill.items : []
      const qty = items.reduce((s: number, it: any) => s + (Number(it?.quantity) || 0), 0)
      return sum + (qty || items.length || 0)
    }, 0)

    const revenue = filteredBillsInRange.reduce(
      (sum: number, bill: any) => sum + (Number(bill?.total ?? bill?.totalAmount ?? 0) || 0),
      0,
    )

    return {
      totalOrders: filteredBillsInRange.length,
      totalItemsSold,
      profitMargin: 30,
      revenue,
      paymentMethodBreakdown,
      salesData: groupSalesDataByFrequency(rawSalesData, frequency),
      categoryData,
    }
  }, [filteredBillsInRange, frequency, getBillTimestamp, groupSalesDataByFrequency])

  // Load analytics data when component mounts or date range changes
  useEffect(() => {
    if (!companyState.companyID || !companyState.selectedSiteID || !getPOSWidgets || !getStockWidgets) {
      return
    }

    const dateRangeFormatted = {
      startDate: format(dateRange.startDate, 'yyyy-MM-dd'),
      endDate: format(dateRange.endDate, 'yyyy-MM-dd')
    }
    const requestKey = `${dateRangeFormatted.startDate}|${dateRangeFormatted.endDate}`
    if (analyticsRequestKeyRef.current === requestKey && stockAnalyticsRequestKeyRef.current === requestKey) {
      return
    }

    let cancelled = false

    const loadAnalyticsData = async () => {
      // Fire POS + Stock analytics in parallel and let each one resolve
      // independently. They share no data; running them serially doubled the
      // perceived "loading" time of the POS dashboard for no benefit.
      const posPromise = getPOSWidgets(dateRangeFormatted)
        .then((posAnalyticsData) => {
          if (cancelled) return
          analyticsRequestKeyRef.current = requestKey
          setAnalyticsData(posAnalyticsData)
        })
        .catch((error) => {
          debugWarn('Error loading POS analytics data, will use POS Context fallback:', error)
        })

      const stockPromise = getStockWidgets(dateRangeFormatted)
        .then((stockData) => {
          if (cancelled) return
          stockAnalyticsRequestKeyRef.current = requestKey
          setStockAnalyticsData(stockData)
        })
        .catch((error) => {
          debugWarn('Error loading Stock analytics data for POS dashboard:', error)
        })

      await Promise.all([posPromise, stockPromise])
    }

    if (analyticsRequestKeyRef.current !== requestKey || stockAnalyticsRequestKeyRef.current !== requestKey) {
      loadAnalyticsData()
    }

    return () => {
      cancelled = true
    }
  }, [dateRange.startDate, dateRange.endDate, getPOSWidgets, getStockWidgets, companyState.companyID, companyState.selectedSiteID])

  // Ensure bills are refreshed when entering POS.
  useEffect(() => {
    if (!companyState.companyID || !companyState.selectedSiteID) return
    if (allBills.length > 0) return
    pos.refreshBills?.().catch(() => {})
  }, [allBills.length, companyState.companyID, companyState.selectedSiteID, pos.refreshBills])

  // Helper functions for data processing

  // Toggle edit mode
  const toggleEditMode = () => {
    const next = !isEditing
    setIsEditing(next)
    setUndoEnabled(next)
    clearUndoHistory()
  }

  // Handle revert (now behaves like multi-step undo)
  const handleRevert = () => {
    undo()
  }

  const handleCancel = async () => {
    await revertDashboard()
    setIsEditing(false)
    setUndoEnabled(false)
    clearUndoHistory()
  }

  const handleRestoreDefaults = () => {
    resetDashboard()
  }

  // Date range handling
  const getDateRangeLabel = () => {
    switch (selectedDateRange) {
      case "today":
        return "Daily"
      case "yesterday":
        return "Daily"
      case "last7days":
        return "Weekly"
      case "last30days":
        return "Monthly"
      case "thisMonth":
        return "Monthly"
      case "lastMonth":
        return "Monthly"
      case "thisYear":
        return "Yearly"
      case "lastYear":
        return "Yearly"
      case "custom":
        return `${format(dateRange.startDate, "MMM d, yyyy")} - ${format(dateRange.endDate, "MMM d, yyyy")}`
      default:
        return "Weekly"
    }
  }

  const handleDateRangeChange = (range: string) => {
    setSelectedDateRange(range)
    // Close date range menu if it was open

    if (range === "custom") {
      // Custom range is handled inline by the shared header date selector.
      return
    }

    const today = new Date()
    let start = new Date()
    let end = new Date()

    switch (range) {
      case "today":
        start = new Date(today)
        end = new Date(today)
        break
      case "yesterday":
        start = subDays(today, 1)
        end = subDays(today, 1)
        break
      case "last7days":
        start = subDays(today, 6)
        end = today
        break
      case "last30days":
        start = subDays(today, 29)
        end = today
        break
      case "thisMonth":
        start = startOfMonth(today)
        end = today
        break
      case "lastMonth":
        const lastMonthEnd = subDays(startOfMonth(today), 1)
        start = startOfMonth(lastMonthEnd)
        end = lastMonthEnd
        break
      case "thisYear":
        start = startOfYear(today)
        end = today
        break
      case "lastYear":
        const lastYearEnd = subDays(startOfYear(today), 1)
        start = startOfYear(lastYearEnd)
        end = lastYearEnd
        break
      default:
        break
    }

    setDateRange({ startDate: start, endDate: end })
  }

  const handleFrequencyChange = (newFrequency: string) => {
    const next = String(newFrequency || "").toLowerCase()
    setFrequency(next)
  }

  const handleCustomDateApply = () => {
    setCustomDateDialogOpen(false)
  }

  // Widget handling
  const handleWidgetContextMenu = (event: React.MouseEvent, widgetId: string) => {
    if (!isEditing) return

    event.preventDefault()
    setContextMenu({
      mouseX: event.clientX,
      mouseY: event.clientY,
      widgetId,
    })
  }

  const handleOpenWidgetSettings = (widgetId: string) => {
    const settings = getWidgetSettings(widgetId)
    if (settings) {
      setWidgetDialogMode("edit")
      setPendingCreatedWidgetId(null)
      setCurrentWidgetSettings(settings)
      setSettingsDialogOpen(true)
    }
  }

  const handleSaveWidgetSettings = (settings: any) => {
    updateWidgetSettings(settings)
    setWidgetDialogMode("edit")
    setPendingCreatedWidgetId(null)
    setCurrentWidgetSettings(null)
    setSettingsDialogOpen(false)
  }

  const handleCloseWidgetDialog = () => {
    setSettingsDialogOpen(false)
    if (widgetDialogMode === "create" && pendingCreatedWidgetId) {
      removeWidget(pendingCreatedWidgetId)
    }
    setWidgetDialogMode("edit")
    setPendingCreatedWidgetId(null)
    setCurrentWidgetSettings(null)
  }

  const handleCreateWidget = () => {
    const newWidget = addWidget("stat", DataType.SALES)
    setSelectedWidgetId(newWidget.id)
    setCurrentWidgetSettings(newWidget)
    setWidgetDialogMode("create")
    setPendingCreatedWidgetId(newWidget.id)
    setSettingsDialogOpen(true)
  }

  const handleClearWidgets = () => {
    setClearWidgetsDialogOpen(true)
  }

  const confirmClearWidgets = () => {
    clearAllWidgets()
    setClearWidgetsDialogOpen(false)
  }


  // Fallback function to get data directly from POS Context (original approach)
  const getPOSContextData = React.useCallback((widget: any, dataType: DataType) => {
    const safePosRevenue = Number(posData.revenue || 0) || 0
    const safePosProfitMargin = Number(posData.profitMargin || 0) || 0
    const safePosProfit = safePosRevenue * (safePosProfitMargin / 100)
    const vatSplit = (grossAmount: number) => {
      const gross = Number(grossAmount) || 0
      if (!(gross > 0)) return null
      const vatRate = 0.2
      const net = gross / (1 + vatRate)
      const tax = Math.max(0, gross - net)
      return { net, tax }
    }
    const buildTypedMetric = (
      metricType: DataType,
      metricValue: number,
      displayMode: "price" | "quantity" | "percentage" | "score" = "quantity",
      extra: Record<string, any> = {},
    ) => ({
      [metricType]: {
        price: displayMode === "price" ? metricValue : 0,
        quantity: displayMode === "quantity" ? metricValue : 0,
        percentage: displayMode === "percentage" ? metricValue : 0,
        score: displayMode === "score" ? metricValue : 0,
        value: metricValue,
        options: {},
      },
      ...extra,
    })

    const normalizeCategoricalRows = (input: any, keyName: string) => {
      if (Array.isArray(input)) {
        return input.map((row: any, index: number) => ({
          [keyName]:
            row?.[keyName] ??
            row?.name ??
            row?.label ??
            row?.category ??
            row?.supplier ??
            row?.method ??
            row?.segment ??
            `Item ${index + 1}`,
          value: Number(row?.value ?? row?.amount ?? row?.sales ?? row?.total ?? row?.averageSpend ?? row?.count ?? 0) || 0,
          count: Number(row?.count ?? row?.quantity ?? row?.transactions ?? row?.value ?? 0) || 0,
        }))
      }

      if (input && typeof input === "object") {
        return Object.entries(input).map(([label, rawValue]) => ({
          [keyName]: label,
          value: Number(rawValue) || 0,
          count: Number(rawValue) || 0,
        }))
      }

      return []
    }
    
    // IMPORTANT: avoid Math.random() here.
    // getWidgetData() is called on every render; using randomness causes values to change when switching tabs.
    const historyFromSales = (
      seriesType: DataType,
      options?: { quantityScale?: number; priceScale?: number; constantQuantity?: number; constantPrice?: number }
    ) => {
      const quantityScale = options?.quantityScale ?? 1
      const priceScale = options?.priceScale ?? 1
      const constantQuantity = options?.constantQuantity
      const constantPrice = options?.constantPrice

      // Prefer stable POS history if available; otherwise return empty.
      const base = Array.isArray(posData.salesData) ? posData.salesData : []
      return base.map((point: any) => ({
        date: point.date,
        [seriesType]: {
          quantity:
            constantQuantity !== undefined
              ? constantQuantity
              : Math.round((point.sales?.quantity || 0) * quantityScale),
          price:
            constantPrice !== undefined ? constantPrice : Math.round((point.sales?.price || 0) * priceScale),
        },
      }))
    }

    // For dashboard cards and stats, provide the specific value
    if (widget.type === WidgetType.CARD || widget.type === WidgetType.DASHBOARD_CARD || widget.type === WidgetType.STAT) {
      switch (dataType) {
        case DataType.TOTAL_ITEMS:
          {
            const totalItemsSold = Number(posData.totalItemsSold ?? 0) || 0
            const totalStockItems =
              Number(stockAnalyticsData?.kpis?.totalItems ?? stockAnalyticsData?.kpis?.totalItemCount ?? stockAnalyticsData?.kpis?.totalProducts ?? 0) || 0
            const low = Number(stockAnalyticsData?.kpis?.lowStockCount ?? 0) || 0
            const no = Number(stockAnalyticsData?.kpis?.outOfStockCount ?? stockAnalyticsData?.kpis?.noStockCount ?? 0) || Math.round(low * 0.5)
            const inStock = Math.max(0, totalStockItems - low - no)
            const labels = ["No Stock", "Low Stock", "In Stock"]
            const palette = [themeConfig.colors.error.main, themeConfig.colors.warning.main, themeConfig.colors.success.main]
            const colors = labels.map((_l, i) => widget?.colors?.series?.[i] || palette[i % palette.length])
            return buildTypedMetric(DataType.TOTAL_ITEMS, totalItemsSold, "quantity", {
              totalItems: totalItemsSold,
              history: historyFromSales(dataType, { quantityScale: 1, priceScale: 1 }),
              breakdownChartData: {
                labels,
                datasets: [{ label: "Stock Levels", data: [no, low, inStock], backgroundColor: colors }],
              },
              breakdownMeta: { displayMode: "quantity" as const },
            })
          }
        case DataType.POS_TRANSACTIONS:
          {
            const totalTransactions = Number(posData.totalOrders || 0) || 0

            // The "Bills" card and the "Transactions" card both ride on
            // DataType.POS_TRANSACTIONS, so without a distinction their
            // breakdown bars rendered identical Net/Tax segments in the same
            // green/orange palette. Give the Bills card its own Paid/Open
            // status split with a separate palette so the two cards are
            // visually distinct on the dashboard.
            //
            // NOTE: We use explicit non-theme hex colors here on purpose.
            // `resolveCardAccentColor` (DynamicWidget) treats any color that
            // matches the LEGACY_AUTO_SERIES_PALETTE entries (navy /
            // success.main / warning.main / error.main) as "auto" and
            // overwrites it with a sequential CARD_DATA_BLUE_PALETTE blue —
            // which is what made both Net/Tax segments render in nearly
            // identical light blues, and made Bills Paid/Open render as
            // double navy (because `info.main === brandColors.navy` in this
            // theme). The hex codes below sit outside that palette so they
            // survive the resolver unchanged.
            if (String(widget.id || "") === "pos-bills") {
              const isOpen = (bill: any) => {
                const status = String(bill?.status || "").trim().toLowerCase()
                return status === "open" || status === "unpaid" || status === "pending"
              }
              const openCount = filteredBillsInRange.filter(isOpen).length
              const paidCount = Math.max(0, filteredBillsInRange.length - openCount)
              const labels = ["Paid", "Open"]
              const palette = ["#1E88E5", "#F59E0B"] // sky blue / amber
              const colors = labels.map((_l, i) => widget?.colors?.series?.[i] || palette[i % palette.length])
              return buildTypedMetric(DataType.POS_TRANSACTIONS, totalTransactions, "quantity", {
                totalTransactions,
                history: historyFromSales(dataType, { quantityScale: 1, priceScale: 1 }),
                breakdownChartData: {
                  labels,
                  datasets: [{ label: "Bill status", data: [paidCount, openCount], backgroundColor: colors }],
                },
                breakdownMeta: { displayMode: "quantity" as const },
              })
            }

            const split = vatSplit(safePosRevenue)
            const labels = ["Net", "Tax"]
            const palette = ["#10B981", "#F97316"] // emerald / orange
            const colors = labels.map((_l, i) => widget?.colors?.series?.[i] || palette[i % palette.length])
            return buildTypedMetric(DataType.POS_TRANSACTIONS, totalTransactions, "quantity", {
              totalTransactions,
              history: historyFromSales(dataType, { quantityScale: 1, priceScale: 1 }),
              ...(split
                ? {
                    breakdownChartData: {
                      labels,
                      datasets: [{ label: "Net/Tax", data: [split.net, split.tax], backgroundColor: colors }],
                    },
                    breakdownMeta: { displayMode: "price" as const },
                  }
                : {}),
            })
          }
        case DataType.PROFIT_MARGIN:
          return buildTypedMetric(DataType.PROFIT_MARGIN, Number(posData.profitMargin || 0), "percentage", {
            profitMargin: posData.profitMargin,
            history: historyFromSales(dataType, {
              constantQuantity: posData.profitMargin,
              constantPrice: posData.profitMargin,
            }),
          })
        case DataType.REVENUE:
        case DataType.INVENTORY_VALUE: // legacy: used for Revenue
          {
            const split = vatSplit(safePosRevenue)
            const labels = ["Net", "Tax"]
            // Explicit hex outside LEGACY_AUTO_SERIES_PALETTE — see the
            // POS_TRANSACTIONS card branch above for the full reasoning.
            const palette = ["#10B981", "#F97316"] // emerald / orange
            const colors = labels.map((_l, i) => widget?.colors?.series?.[i] || palette[i % palette.length])
            return buildTypedMetric(DataType.INVENTORY_VALUE, safePosRevenue, "price", {
              inventoryValue: safePosRevenue,
              totalValue: safePosRevenue,
              history: historyFromSales(dataType, { quantityScale: 0.01, priceScale: 1 }),
              ...(split
                ? {
                    breakdownChartData: {
                      labels,
                      datasets: [{ label: "Net/Tax", data: [split.net, split.tax], backgroundColor: colors }],
                    },
                    breakdownMeta: { displayMode: "price" as const },
                  }
                : {}),
            })
          }
        case DataType.STOCK_VALUE:
          return buildTypedMetric(DataType.STOCK_VALUE, Number(stockAnalyticsData?.kpis?.totalStockValue || 0), "price", {
            totalValue: stockAnalyticsData?.kpis?.totalStockValue || 0,
            inventoryValue: stockAnalyticsData?.kpis?.totalStockValue || 0,
            history: historyFromSales(dataType, { constantPrice: Number(stockAnalyticsData?.kpis?.totalStockValue || 0) }),
          })
        case DataType.LOW_STOCK_ITEMS:
          return buildTypedMetric(DataType.LOW_STOCK_ITEMS, Number(stockAnalyticsData?.kpis?.lowStockCount || 0), "quantity", {
            lowStockItems: stockAnalyticsData?.kpis?.lowStockCount || 0,
            history: historyFromSales(dataType, { constantQuantity: Number(stockAnalyticsData?.kpis?.lowStockCount || 0) }),
          })
        case DataType.SALES:
          return {
            totalValue: posData.revenue,
            sales: {
              price: posData.revenue,
              quantity: posData.revenue,
              options: {
                gross: { price: posData.revenue, quantity: posData.revenue },
                net: { price: posData.revenue, quantity: posData.revenue },
              },
            },
            history: historyFromSales(dataType, { quantityScale: 1, priceScale: 1 }).map((p: any) => ({
              ...p,
              sales: {
                ...(p?.sales || {}),
                options: {
                  gross: { price: p?.sales?.price ?? 0, quantity: p?.sales?.quantity ?? 0 },
                  net: { price: p?.sales?.price ?? 0, quantity: p?.sales?.quantity ?? 0 },
                },
              },
            })),
          }
        case DataType.PROFIT:
          {
            const split = vatSplit(safePosProfit)
            const labels = ["Net", "Tax"]
            // Explicit hex outside LEGACY_AUTO_SERIES_PALETTE — see the
            // POS_TRANSACTIONS card branch above for the full reasoning.
            const palette = ["#10B981", "#F97316"] // emerald / orange
            const colors = labels.map((_l, i) => widget?.colors?.series?.[i] || palette[i % palette.length])
            return buildTypedMetric(DataType.PROFIT, safePosProfit, "price", {
              totalProfit: safePosProfit,
              history: historyFromSales(dataType, { quantityScale: 1, priceScale: safePosProfitMargin / 100 }),
              ...(split
                ? {
                    breakdownChartData: {
                      labels,
                      datasets: [{ label: "Net/Tax", data: [split.net, split.tax], backgroundColor: colors }],
                    },
                    breakdownMeta: { displayMode: "price" as const },
                  }
                : {}),
            })
          }
        default:
          return {
            value: 0,
            history: historyFromSales(dataType),
          }
      }
    }

    // For charts, provide the appropriate historical data
    switch (dataType) {
      case DataType.SALES:
      case DataType.SALES_BY_DAY:
      case DataType.SALES_BY_HOUR:
      case DataType.POS_TRANSACTIONS:
      case DataType.TOTAL_ITEMS:
        return { history: historyFromSales(dataType) }
      case DataType.CATEGORIES:
        // Stable fallback category breakdown
        return { data: normalizeCategoricalRows(posData.categoryData, "category") }
      case DataType.PAYMENT_METHOD_BREAKDOWN:
        return { data: normalizeCategoricalRows(posData.paymentMethodBreakdown, "name") }
      default:
        return { history: historyFromSales(dataType) }
    }
  }, [posData, stockAnalyticsData])

  // Get data for widget based on its type using analytics context or fallback to POS context
  const getWidgetData = React.useCallback((widget: any) => {
    if (!widget || !widget.dataType) {
      return { history: [] }
    }

    const dataType = widget.dataType

    const vatSplit = (grossAmount: number) => {
      const gross = Number(grossAmount) || 0
      if (!(gross > 0)) return null
      const vatRate = 0.2
      const net = gross / (1 + vatRate)
      const tax = Math.max(0, gross - net)
      return { net, tax }
    }

    // Special tables for the POS default dashboard.
    if (widget.type === WidgetType.TABLE) {
      if (String(widget.id || "") === "pos-bills-table" || dataType === DataType.POS_TRANSACTIONS) {
        const rows = filteredBillsInRange
          .slice()
          .sort((a: any, b: any) => getBillTimestamp(b) - getBillTimestamp(a))
          .slice(0, 60)
          .map((bill: any, idx: number) => {
            const ts = getBillTimestamp(bill)
            const d = new Date(ts)
            const items = Array.isArray(bill?.items) ? bill.items : []
            const qty = items.reduce((s: number, it: any) => s + (Number(it?.quantity) || 0), 0) || items.length || 0
            const total = Number(bill?.total ?? bill?.totalAmount ?? bill?.amount ?? 0) || 0
            const method = String(bill?.paymentMethod || bill?.paymentType || "Unknown")
            const status = String(bill?.status || "paid")
            return {
              Bill: String(bill?.id || bill?.billId || idx + 1),
              Table: String(bill?.tableName || bill?.table_name || bill?.tableId || bill?.table_id || "Walk-in"),
              Date: format(d, "yyyy-MM-dd"),
              Time: format(d, "HH:mm"),
              Items: qty,
              Total: total,
              Method: method,
              Status: status,
            }
          })
        return { data: rows }
      }

      if (String(widget.id || "") === "pos-reviews" || dataType === DataType.CUSTOMER_ANALYTICS) {
        const explicitRows = filteredBillsInRange
          .slice()
          .sort((a: any, b: any) => getBillTimestamp(b) - getBillTimestamp(a))
          .map((bill: any) => {
            const ts = getBillTimestamp(bill)
            const d = new Date(ts)
            const name = String(bill?.customerName || bill?.customer?.name || bill?.name || "Guest")
            const ratingRaw = bill?.reviewRating ?? bill?.rating ?? bill?.customerRating ?? bill?.feedback?.rating ?? bill?.review?.rating
            const commentRaw = bill?.reviewComment ?? bill?.comment ?? bill?.customerComment ?? bill?.feedback?.comment ?? bill?.review?.comment
            const rating = Number(ratingRaw)
            const comment = String(commentRaw || "").trim()
            if (!Number.isFinite(rating) && !comment) return null
            return {
              Date: format(d, "yyyy-MM-dd"),
              Customer: name,
              Rating: Number.isFinite(rating) ? Math.max(1, Math.min(5, rating)) : "",
              Comment: comment,
            }
          })
          .filter(Boolean)
          .slice(0, 40)

        const rows = explicitRows.length
          ? explicitRows
          : filteredBillsInRange
              .slice()
              .sort((a: any, b: any) => getBillTimestamp(b) - getBillTimestamp(a))
              .slice(0, 40)
              .map((bill: any) => {
                const ts = getBillTimestamp(bill)
                const d = new Date(ts)
                const name = String(bill?.customerName || bill?.customer?.name || bill?.name || "Guest")
                return {
                  Date: format(d, "yyyy-MM-dd"),
                  Customer: name,
                  Bill: String(bill?.id || bill?.billId || ""),
                  Total: Number(bill?.total ?? bill?.totalAmount ?? bill?.amount ?? 0) || 0,
                }
              })
        return { data: rows }
      }
    }

    const safeAnalyticsSales = Number(analyticsData?.kpis?.totalSales || 0) || 0
    const safeAnalyticsProfit = Number.isFinite(safeAnalyticsSales * 0.3) ? safeAnalyticsSales * 0.3 : 0
    const buildTypedMetric = (
      metricType: DataType,
      metricValue: number,
      displayMode: "price" | "quantity" | "percentage" | "score" = "quantity",
      extra: Record<string, any> = {},
    ) => {
      const safeMetricValue = Number.isFinite(metricValue) ? metricValue : 0
      return {
      [metricType]: {
        price: displayMode === "price" ? safeMetricValue : 0,
        quantity: displayMode === "quantity" ? safeMetricValue : 0,
        percentage: displayMode === "percentage" ? safeMetricValue : 0,
        score: displayMode === "score" ? safeMetricValue : 0,
        value: safeMetricValue,
        options: {},
      },
      ...extra,
    }}
    const normalizeCategoricalRows = (input: any, keyName: string) => {
      if (Array.isArray(input)) {
        return input.map((row: any, index: number) => ({
          [keyName]:
            row?.[keyName] ??
            row?.name ??
            row?.label ??
            row?.category ??
            row?.supplier ??
            row?.method ??
            row?.segment ??
            `Item ${index + 1}`,
          value: Number(row?.value ?? row?.amount ?? row?.sales ?? row?.total ?? row?.averageSpend ?? row?.count ?? 0) || 0,
          count: Number(row?.count ?? row?.quantity ?? row?.transactions ?? row?.value ?? 0) || 0,
        }))
      }

      if (input && typeof input === "object") {
        return Object.entries(input).map(([label, rawValue]) => ({
          [keyName]: label,
          value: Number(rawValue) || 0,
          count: Number(rawValue) || 0,
        }))
      }

      return []
    }

    const billsInRange = filteredBillsInRange

    const itemSalesRows = (() => {
      const totalsByItem = new Map<string, { sales: number; quantity: number }>()
      for (const bill of billsInRange) {
        const items = Array.isArray(bill?.items) ? bill.items : []
        for (const it of items) {
          const name = String(it?.name || it?.itemName || it?.productName || it?.title || "Unknown Item").trim() || "Unknown Item"
          const quantity = Number(it?.quantity ?? it?.qty ?? 1) || 1
          const sales =
            Number(it?.total ?? it?.totalPrice ?? it?.amount ?? 0) ||
            (Number(it?.unitPrice ?? it?.price ?? 0) || 0) * quantity
          const prev = totalsByItem.get(name) || { sales: 0, quantity: 0 }
          totalsByItem.set(name, {
            sales: prev.sales + sales,
            quantity: prev.quantity + quantity,
          })
        }
      }
      return Array.from(totalsByItem.entries())
        .map(([name, agg]) => ({ name, sales: agg.sales, count: agg.quantity, value: agg.sales }))
        .filter((row) => row.sales > 0 || row.count > 0)
        .sort((a, b) => b.sales - a.sales)
    })()

    const buildPosSalesByCategoryData = () => {
      const totalsByCategory = new Map<string, number>()
      for (const bill of billsInRange) {
        const items = Array.isArray(bill?.items) ? bill.items : []
        if (items.length === 0) {
          const cat = String(bill?.categoryName || bill?.category || bill?.courseName || bill?.groupName || "Uncategorised").trim() || "Uncategorised"
          const amt = Number(bill?.total ?? bill?.totalAmount ?? bill?.amount ?? 0) || 0
          totalsByCategory.set(cat, (totalsByCategory.get(cat) || 0) + amt)
        } else {
          for (const it of items) {
            const cat = String(it?.categoryName || it?.category || it?.categoryId || it?.courseName || it?.groupName || "Uncategorised").trim() || "Uncategorised"
            const amt =
              Number(it?.total ?? it?.totalPrice ?? it?.amount ?? 0) ||
              (Number(it?.unitPrice ?? it?.price ?? 0) || 0) * (Number(it?.quantity ?? it?.qty ?? 1) || 1) ||
              (Number(bill?.total ?? bill?.totalAmount ?? bill?.amount ?? 0) || 0) / Math.max(1, items.length)
            totalsByCategory.set(cat, (totalsByCategory.get(cat) || 0) + amt)
          }
        }
      }
      if (totalsByCategory.size === 0) {
        for (const row of normalizeCategoricalRows((analyticsData as any)?.categoryBreakdown || posData.categoryData || [], "category")) {
          const key = String((row as any)?.category || "Uncategorised").trim() || "Uncategorised"
          const amount = Number((row as any)?.value ?? (row as any)?.sales ?? 0) || 0
          if (amount > 0) totalsByCategory.set(key, (totalsByCategory.get(key) || 0) + amount)
        }
      }
      const ranked = Array.from(totalsByCategory.entries())
        .map(([category, value]) => ({ category, value }))
        .filter((r) => r.value > 0)
        .sort((a, b) => b.value - a.value)
      const top = ranked.slice(0, 6)
      const other = ranked.slice(6).reduce((s, r) => s + r.value, 0)
      const labels = [...top.map((r) => r.category), ...(other > 0 ? ["Other"] : [])]
      const dataVals = [...top.map((r) => r.value), ...(other > 0 ? [other] : [])]
      const palette = [
        themeConfig.brandColors.navy,
        themeConfig.colors.success.main,
        themeConfig.colors.warning.main,
        themeConfig.colors.error.main,
        theme.palette.info.main,
        theme.palette.secondary.main,
        alpha(themeConfig.brandColors.navy, 0.55),
      ]
      const colors = labels.map((_l, i) => widget?.colors?.series?.[i] || palette[i % palette.length])
      const total = dataVals.reduce((s, v) => s + (Number(v) || 0), 0)
      return {
        [DataType.CATEGORIES]: { price: total, quantity: total, percentage: 0, score: 0, value: total, options: {} },
        breakdownChartData: {
          labels,
          datasets: [
            {
              label: "Sales by Category",
              data: dataVals,
              backgroundColor: colors,
            },
          ],
        },
        breakdownMeta: { displayMode: "price" as const },
      }
    }

    // POS Sales by Category donut: use real bill item categories in-range.
    if (String(widget.id || "") === "pos-sales-by-category" || (widget.type === WidgetType.DONUT_CHART && dataType === DataType.CATEGORIES)) {
      return buildPosSalesByCategoryData()
    }

    if (String(widget?.id || "") === "pos-top-items" || dataType === DataType.TOP_SELLING_ITEMS || dataType === DataType.TOP_ITEMS) {
      const topItems = itemSalesRows.slice(0, 8)
      const topItem = topItems[0]
      const labels = topItems.map((row) => row.name)
      const salesValues = topItems.map((row) => Number(row.sales) || 0)
      const colors = labels.map((_, i) => widget?.colors?.series?.[i] || themeConfig.brandColors.navy)
      const totalSales = topItem ? Number(topItem.sales) || 0 : 0

      if (widget.type === WidgetType.CARD || widget.type === WidgetType.DASHBOARD_CARD || widget.type === WidgetType.STAT) {
        return {
          topItems: totalSales,
          comparison: topItem
            ? {
                target: "top-item",
                label: topItem.name,
                displayText: topItem.name,
                variance: 0,
                percentage: null,
                displayMode: "quantity" as const,
                dataType: DataType.TOP_SELLING_ITEMS,
              }
            : undefined,
          [DataType.TOP_SELLING_ITEMS]: buildMetricBucket(totalSales, "price", {
            comparison: topItem
              ? {
                  target: "top-item",
                  label: topItem.name,
                  displayText: topItem.name,
                  baseline: totalSales,
                  variance: 0,
                  percentage: null,
                  displayMode: "price",
                  dataType: DataType.TOP_SELLING_ITEMS,
                }
              : undefined,
          }),
          history: (analyticsData.salesByDay || analyticsData.salesByHour || []).slice(0, 24),
        }
      }

      return {
        data: topItems.map((row) => ({
          name: row.name,
          sales: row.sales,
          count: row.count,
          value: row.sales,
        })),
        breakdownChartData: {
          labels,
          datasets: [
            {
              label: "Sales",
              data: salesValues,
              backgroundColor: colors,
            },
          ],
        },
        breakdownMeta: { displayMode: "price" as const },
      }
    }

    const isChartOrTable =
      widget.type === WidgetType.BAR_CHART ||
      widget.type === WidgetType.LINE_CHART ||
      widget.type === WidgetType.PIE_CHART ||
      widget.type === WidgetType.DONUT_CHART ||
      widget.type === WidgetType.TABLE ||
      widget.type === WidgetType.MULTIPLE_SERIES_LINE_CHART

    if (isChartOrTable) {
      const hashSeed = (input: string) => {
        let h = 2166136261
        for (let i = 0; i < input.length; i++) {
          h ^= input.charCodeAt(i)
          h = Math.imul(h, 16777619)
        }
        return h >>> 0
      }
      const mulberry32 = (a: number) => () => {
        let t = (a += 0x6d2b79f5)
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
      const rngFor = (key: string) =>
        mulberry32(
          hashSeed(
            `pos-widget|${widget.id}|${key}|${format(dateRange.startDate, "yyyy-MM-dd")}|${format(dateRange.endDate, "yyyy-MM-dd")}|${frequency}`,
          ),
        )

      const kpis = analyticsData?.kpis
      const baseFor = (dt: DataType) => {
        switch (dt) {
          case DataType.SALES:
          case DataType.REVENUE:
            return Number(kpis?.totalSales ?? (posData as any)?.kpis?.totalSales ?? 0) || 0
          case DataType.POS_TRANSACTIONS:
            return Number(kpis?.totalTransactions ?? (posData as any)?.kpis?.totalTransactions ?? 0) || 0
          case DataType.TOTAL_ITEMS:
            return Number(kpis?.totalTransactions ?? posData?.totalOrders ?? 0) || 0
          case DataType.PROFIT:
            return (Number(kpis?.totalSales ?? 0) || 0) * 0.3
          case DataType.PROFIT_MARGIN:
            return 30
          case DataType.STOCK_VALUE:
            return Number(stockAnalyticsData?.kpis?.totalStockValue ?? 0) || 0
          case DataType.LOW_STOCK_ITEMS:
            return Number(stockAnalyticsData?.kpis?.lowStockCount ?? 0) || 0
          default:
            return Number(kpis?.totalSales ?? 0) || 0
        }
      }

      const seriesList = Array.isArray(widget.dataSeries) ? widget.dataSeries.filter((s: any) => s?.visible !== false) : []
      const effectiveSeries =
        seriesList.length > 0
          ? seriesList
          : widget.dataType
            ? [{ dataType: widget.dataType, displayMode: widget.displayMode || "quantity", label: "Series 1", color: themeConfig.brandColors.navy, visible: true }]
            : []

      const startDate = dateRange.startDate
      const endDate = dateRange.endDate
      const daysDiff = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24))
      let dataPoints = Math.min(daysDiff, 30)
      let dateIncrement = 1
      switch (frequency) {
        case "hourly":
          dataPoints = Math.min(daysDiff * 24, 168)
          dateIncrement = 1 / 24
          break
        case "daily":
          dataPoints = Math.min(daysDiff, 90)
          dateIncrement = 1
          break
        case "weekly":
          dataPoints = Math.min(Math.ceil(daysDiff / 7), 52)
          dateIncrement = 7
          break
        case "monthly":
          dataPoints = Math.min(Math.ceil(daysDiff / 30), 24)
          dateIncrement = 30
          break
        case "yearly":
          dataPoints = Math.min(Math.ceil(daysDiff / 365), 5)
          dateIncrement = 365
          break
      }
      const dates = Array.from({ length: Math.max(1, dataPoints) }).map((_, i) => {
        const currentDate = new Date(startDate.getTime() + i * dateIncrement * 24 * 60 * 60 * 1000)
        return format(currentDate, "yyyy-MM-dd")
      })

      // POS Sales by Category donut: use real bill item categories in-range (not synthetic buckets).
      if (String(widget?.id || "") === "pos-sales-by-category" || (widget.type === WidgetType.DONUT_CHART && dataType === DataType.CATEGORIES)) {
        return buildPosSalesByCategoryData()
      }

      if ((widget as any)?.dataConfigMode === "breakdown" && (widget as any)?.breakdownBy) {
        const dt0 = (effectiveSeries[0]?.dataType || widget.dataType || DataType.SALES) as DataType
        const mode0 = (effectiveSeries[0]?.displayMode || widget.displayMode || "quantity") as any
        const buckets = ["A", "B", "C", "D"].map((k) => ({ key: k, label: k }))
        const labels = widget.type === WidgetType.PIE_CHART ? buckets.map((b) => b.label) : dates
        const datasets =
          widget.type === WidgetType.PIE_CHART
            ? [
                {
                  label: String(dt0),
                  data: buckets.map((b, idx) => {
                    const r = rngFor(`breakdown-pie|${String((widget as any).breakdownBy)}|${b.key}|${String(dt0)}`)
                    return Math.max(0, baseFor(dt0) * (0.6 + r() * 0.8) * (0.4 + (idx + 1) / (buckets.length + 2)))
                  }),
                  backgroundColor: buckets.map((_b, i) => widget.colors?.series?.[i] || themeConfig.brandColors.navy),
                },
              ]
            : buckets.map((b, idx) => {
                const r = rngFor(`breakdown|${String((widget as any).breakdownBy)}|${b.key}|${String(dt0)}`)
                const base = baseFor(dt0)
                return {
                  label: b.label,
                  data: dates.map((_d, i) => {
                    const wave = 0.92 + 0.16 * Math.sin((i / Math.max(1, dates.length - 1)) * Math.PI * 2)
                    const jitter = 0.88 + r() * 0.24
                    return Math.max(0, base * wave * jitter * (0.4 + (idx + 1) / (buckets.length + 2)))
                  }),
                  borderColor: widget.colors?.series?.[idx] || themeConfig.brandColors.navy,
                  backgroundColor: widget.colors?.series?.[idx] || themeConfig.brandColors.navy,
                }
              })

        const baseValue = baseFor(dt0)
        return {
          [dt0]: { price: baseValue, quantity: baseValue, percentage: baseValue, score: baseValue, value: baseValue, options: {} },
          breakdownChartData: { labels, datasets },
          breakdownMeta: { displayMode: mode0 },
        }
      }

      const history = dates.map((date, i) => {
        const row: any = { date }
        for (const s of effectiveSeries) {
          const dt = s.dataType as DataType
          const optKey = typeof s.dataOption === "string" ? s.dataOption : undefined
          const r = rngFor(`series|${String(dt)}|${String(optKey || "base")}`)
          const base = baseFor(dt)
          const wave = 0.92 + 0.16 * Math.sin((i / Math.max(1, dates.length - 1)) * Math.PI * 2)
          const jitter = 0.88 + r() * 0.24
          const v = base * wave * jitter
          row[dt] = row[dt] || { price: 0, quantity: 0, percentage: 0, score: 0, options: {} }
          const bucket = { price: v, quantity: v, percentage: v, score: v }
          if (optKey) {
            row[dt].options[optKey] = bucket
            if (!row[dt].price && !row[dt].quantity && !row[dt].percentage && !row[dt].score) Object.assign(row[dt], bucket)
          } else {
            Object.assign(row[dt], bucket)
          }
        }
        return row
      })

      return { history }
    }

    // Fallback to POS Context data if Analytics Context is not available or empty
    if (!analyticsData || Object.keys(analyticsData).length === 0 || !analyticsData.kpis) {
      return getPOSContextData(widget, dataType)
    }

    // For dashboard cards and stats, provide the specific value from analytics
    if (widget.type === WidgetType.CARD || widget.type === WidgetType.DASHBOARD_CARD || widget.type === WidgetType.STAT) {
      switch (dataType) {
        case DataType.TOTAL_ITEMS:
          {
            const totalItemsSold = Number(analyticsData.kpis?.totalItemsSold ?? analyticsData.kpis?.totalItems ?? analyticsData.kpis?.totalTransactions ?? 0) || 0
            const totalStockItems =
              Number(stockAnalyticsData?.kpis?.totalItems ?? stockAnalyticsData?.kpis?.totalItemCount ?? stockAnalyticsData?.kpis?.totalProducts ?? 0) || 0
            const low = Number(stockAnalyticsData?.kpis?.lowStockCount ?? 0) || 0
            const no = Number(stockAnalyticsData?.kpis?.outOfStockCount ?? stockAnalyticsData?.kpis?.noStockCount ?? 0) || Math.round(low * 0.5)
            const inStock = Math.max(0, totalStockItems - low - no)
            const labels = ["No Stock", "Low Stock", "In Stock"]
            const palette = [themeConfig.colors.error.main, themeConfig.colors.warning.main, themeConfig.colors.success.main]
            const colors = labels.map((_l, i) => widget?.colors?.series?.[i] || palette[i % palette.length])
            return buildTypedMetric(DataType.TOTAL_ITEMS, totalItemsSold, "quantity", {
              totalItems: totalItemsSold,
              history: analyticsData.salesByDay || [],
              breakdownChartData: {
                labels,
                datasets: [{ label: "Stock Levels", data: [no, low, inStock], backgroundColor: colors }],
              },
              breakdownMeta: { displayMode: "quantity" as const },
            })
          }
        case DataType.POS_TRANSACTIONS:
          {
            // The dedicated "Bills" card renders total BILL count (all opens
            // + closes in range) with an Open/Closed split below — so the
            // title and the breakdown are about the same thing. Other
            // transactions cards keep the existing totalTransactions count
            // with a Net/Tax £ split.
            const isBillsCard = String(widget?.id || "") === "pos-bills"
            if (isBillsCard) {
              const billsInRange = filteredBillsInRange
              const isClosed = (bill: any) => {
                const s = String(bill?.status || "").toLowerCase()
                return Boolean(bill?.paidAt || bill?.closedAt) || ["paid", "closed", "completed"].includes(s)
              }
              const closedCount = billsInRange.filter(isClosed).length
              const openCount = Math.max(0, billsInRange.length - closedCount)
              const totalBillCount = billsInRange.length
              const billLabels = ["Open", "Closed"]
              // Explicit non-legacy hex codes so the segments survive
              // `resolveCardAccentColor` unchanged. Using `themeConfig.colors.warning.main`
              // / `success.main` here previously caused both segments to render as
              // near-identical blues because both colors live in
              // LEGACY_AUTO_SERIES_PALETTE and get rewritten to sequential
              // CARD_DATA_BLUE_PALETTE entries. Amber + emerald keeps the
              // Open=warning / Closed=success semantic without that override.
              const billPalette = ["#F59E0B", "#10B981"] // amber (Open) / emerald (Closed)
              const billColors = billLabels.map((_l, i) => widget?.colors?.series?.[i] || billPalette[i % billPalette.length])

              const billsByDay = new Map<string, number>()
              for (const bill of billsInRange) {
                const ts = getBillTimestamp(bill)
                const day = format(new Date(ts), "yyyy-MM-dd")
                billsByDay.set(day, (billsByDay.get(day) || 0) + 1)
              }
              const billsHistory = Array.from(billsByDay.entries())
                .map(([date, count]) => ({ date, value: count, quantity: count }))
                .sort((a, b) => String(a.date).localeCompare(String(b.date)))

              return buildTypedMetric(DataType.POS_TRANSACTIONS, totalBillCount, "quantity", {
                totalTransactions: totalBillCount,
                history: billsHistory,
                breakdownChartData: {
                  labels: billLabels,
                  datasets: [{ label: "Bills", data: [openCount, closedCount], backgroundColor: billColors }],
                },
                breakdownMeta: { displayMode: "quantity" as const },
              })
            }

            const totalTransactions = Number(analyticsData.kpis?.totalTransactions || 0) || 0
            const salesGross = Number(analyticsData.kpis?.totalSales ?? analyticsData.kpis?.grossTakings ?? 0) || 0
            const split = vatSplit(salesGross)
            const labels = ["Net", "Tax"]
            const palette = ["#10B981", "#F97316"] // emerald / orange — non-legacy so they survive resolveCardAccentColor
            const colors = labels.map((_l, i) => widget?.colors?.series?.[i] || palette[i % palette.length])
            return buildTypedMetric(DataType.POS_TRANSACTIONS, totalTransactions, "quantity", {
              totalTransactions,
              history: analyticsData.salesByDay || [],
              ...(split
                ? {
                    breakdownChartData: {
                      labels,
                      datasets: [{ label: "Net/Tax", data: [split.net, split.tax], backgroundColor: colors }],
                    },
                    breakdownMeta: { displayMode: "price" as const },
                  }
                : {}),
            })
          }
        case DataType.PROFIT_MARGIN:
          return buildTypedMetric(DataType.PROFIT_MARGIN, 30, "percentage", {
            profitMargin: 30, // Default margin
            history: analyticsData.salesByDay || [],
          })
        case DataType.REVENUE:
        case DataType.INVENTORY_VALUE: // legacy: used for Revenue / Bills
          {
            const revenue = Number(analyticsData.kpis?.totalSales || 0) || 0
            const split = vatSplit(revenue)
            const labels = ["Net", "Tax"]
            const palette = ["#10B981", "#F97316"] // emerald / orange — non-legacy so they survive resolveCardAccentColor
            const colors = labels.map((_l, i) => widget?.colors?.series?.[i] || palette[i % palette.length])

            return {
              ...buildTypedMetric(DataType.INVENTORY_VALUE, revenue, "price", {
                inventoryValue: revenue,
                totalValue: revenue,
                history: analyticsData.salesByDay || [],
              }),
              ...(split
                ? {
                    breakdownChartData: {
                      labels,
                      datasets: [{ label: "Net/Tax", data: [split.net, split.tax], backgroundColor: colors }],
                    },
                    breakdownMeta: { displayMode: "price" as const },
                  }
                : {}),
            }
          }
        case DataType.STOCK_VALUE:
          return buildTypedMetric(DataType.STOCK_VALUE, Number(stockAnalyticsData?.kpis?.totalStockValue || 0), "price", {
            totalValue: stockAnalyticsData?.kpis?.totalStockValue || 0,
            inventoryValue: stockAnalyticsData?.kpis?.totalStockValue || 0,
            history: stockAnalyticsData?.stockTrends || [],
          })
        case DataType.PROFIT:
          {
            const profit = Number(analyticsData.kpis?.totalProfit ?? safeAnalyticsProfit ?? 0) || 0
            const split = vatSplit(profit)
            const labels = ["Net", "Tax"]
            const palette = ["#10B981", "#F97316"] // emerald / orange — non-legacy so they survive resolveCardAccentColor
            const colors = labels.map((_l, i) => widget?.colors?.series?.[i] || palette[i % palette.length])
            return buildTypedMetric(DataType.PROFIT, profit, "price", {
              totalProfit: profit,
              history: analyticsData.salesByDay || [],
              ...(split
                ? {
                    breakdownChartData: {
                      labels,
                      datasets: [{ label: "Net/Tax", data: [split.net, split.tax], backgroundColor: colors }],
                    },
                    breakdownMeta: { displayMode: "price" as const },
                  }
                : {}),
            })
          }
        case DataType.LOW_STOCK_ITEMS:
          return buildTypedMetric(DataType.LOW_STOCK_ITEMS, Number(stockAnalyticsData?.kpis?.lowStockCount || 0), "quantity", {
            lowStockItems: stockAnalyticsData?.kpis?.lowStockCount || 0,
            data: stockAnalyticsData?.lowStockItems || [],
          })
        case DataType.SALES:
          return (() => {
            const kpis = analyticsData.kpis || {}
            const gross = Number(kpis.grossTakings ?? kpis.totalSales ?? 0) || 0
            const net = Number(kpis.netTakings ?? gross) || 0
            const historyBase = Array.isArray(analyticsData.salesByDay) ? analyticsData.salesByDay : []
            const ratio = gross > 0 ? net / gross : 1
            const history = historyBase.map((p: any) => {
              const gp = Number(p?.sales?.price ?? p?.total ?? p?.amount ?? 0) || 0
              const np = gp * ratio
              return {
                ...p,
                sales: {
                  ...(p?.sales || {}),
                  options: {
                    gross: { price: gp, quantity: p?.sales?.quantity ?? 0 },
                    net: { price: np, quantity: p?.sales?.quantity ?? 0 },
                  },
                },
              }
            })
            return {
              totalValue: gross, // legacy consumers
              sales: {
                price: gross,
                quantity: gross,
                options: {
                  gross: { price: gross, quantity: gross },
                  net: { price: net, quantity: net },
                },
              },
              history,
            }
          })()
      }
    }

    // For charts, provide the appropriate analytics data (POS + Stock)
    switch (dataType) {
      case DataType.SALES:
      case DataType.SALES_BY_DAY:
      case DataType.SALES_BY_HOUR:
        return { history: analyticsData.salesByDay || analyticsData.salesByHour || [] }
      case DataType.CATEGORIES:
        return String(widget?.id || "") === "pos-sales-by-category"
          ? buildPosSalesByCategoryData()
          : { data: normalizeCategoricalRows((analyticsData as any).categoryBreakdown || posData.categoryData || [], "category") }
      case DataType.PAYMENT_METHOD_BREAKDOWN:
        return { data: normalizeCategoricalRows(analyticsData.paymentMethodBreakdown || {}, "name") }
      case DataType.CUSTOMER_ANALYTICS:
        return { data: normalizeCategoricalRows(analyticsData.customerAnalytics || [], "name") }
      
      // Stock data types (cross-module access)
      case DataType.STOCK_COUNT:
        return { history: stockAnalyticsData?.stockTrends || [] }
      case DataType.STOCK_VALUE:
        return { 
          totalValue: stockAnalyticsData?.kpis?.totalStockValue || 0,
          history: stockAnalyticsData?.stockTrends || [] 
        }
      case DataType.LOW_STOCK_ITEMS:
        return { 
          lowStockItems: stockAnalyticsData?.kpis?.lowStockCount || 0,
          data: stockAnalyticsData?.lowStockItems || [] 
        }
      case DataType.STOCK_BY_CATEGORY:
        return { data: normalizeCategoricalRows(stockAnalyticsData?.stockByCategory || [], "category") }
      case DataType.STOCK_BY_SUPPLIER:
        return { data: normalizeCategoricalRows(stockAnalyticsData?.stockBySupplier || [], "supplier") }
      case DataType.TOP_SELLING_ITEMS:
        return { data: normalizeCategoricalRows(stockAnalyticsData?.topSellingItems || [], "name") }
      case DataType.PURCHASE_HISTORY:
        return { history: stockAnalyticsData?.purchaseHistory || [] }
      case DataType.STOCK_TRENDS:
        return { history: stockAnalyticsData?.stockTrends || [] }
      
      default:
        return { history: analyticsData.salesByDay || [] }
    }
  }, [
    allBills,
    analyticsData,
    dateRange.endDate,
    dateRange.startDate,
    filteredBillsInRange,
    frequency,
    getBillTimestamp,
    getPOSContextData,
    posData.categoryData,
    posData.paymentMethodBreakdown,
    seedPrefix,
    stockAnalyticsData,
  ])

  const widgetDataById = React.useMemo(() => {
    const next = new Map<string, any>()
    for (const widget of dashboardState.widgets) {
      next.set(String(widget.id), getWidgetData(widget))
    }
    return next
  }, [dashboardState.widgets, getWidgetData])

  // Show message if no company selected
  if (!companyState.companyID) {
    return (
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          bgcolor: "background.default",
          p: 3,
        }}
      >
        <Typography variant="h5" gutterBottom>
          POS Dashboard
        </Typography>
        <Typography variant="body1" color="text.secondary" textAlign="center">
          Please select a company to view POS data.
        </Typography>
      </Box>
    )
  }

  // Show message if no tabs are visible due to permissions
  if (navigationTabs.length === 0) {
    return (
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          bgcolor: "background.default",
          p: 3,
        }}
      >
        <Typography variant="h5" gutterBottom>
          Access Restricted
        </Typography>
        <Typography variant="body1" color="text.secondary" textAlign="center">
          You don't have permission to access any POS features. Please contact your administrator.
        </Typography>
      </Box>
    )
  }

  // Dashboard content to be collapsed with tabs
  const dashboardContent = (
    <Box sx={{ width: "100%" }}>
      <DashboardHeader
        title="Sales Dashboard"
        subtitle="Sales Dashboard"
        canEdit={hasPermission("pos", "dashboard", "edit")}
        isEditing={isEditing}
        onToggleEdit={toggleEditMode}
        onClearWidgets={handleClearWidgets}
        onRevert={handleRevert}
        canUndo={canUndo}
        onCancel={handleCancel}
        onRestoreDefaults={handleRestoreDefaults}
        showGrid={showGrid}
        onToggleGrid={setShowGrid}
        menuItems={[
          {
            label: "Widget",
            onClick: handleCreateWidget,
            permission: hasPermission("pos", "dashboard", "edit"),
          },
          {
            label: "Menu Item",
            onClick: () => navigate("/POS/Items"),
            permission: hasPermission("pos", "items", "edit"),
          },
          {
            label: "Order",
            onClick: () => navigate("/POS/ItemSales"),
            permission: hasPermission("pos", "orders", "edit"),
          },
          {
            label: "Till Screen",
            onClick: () => navigate("/POS/TillScreens"),
            permission: hasPermission("pos", "tillscreens", "edit"),
          },
          {
            label: "Payment Type",
            onClick: () => navigate("/POS/Management/Payments"),
            permission: hasPermission("pos", "payments", "edit"),
          },
        ]}
        dateRange={{
          value: selectedDateRange,
          label: getDateRangeLabel(),
          onChange: handleDateRangeChange,
        }}
        dateWindow={{
          startDate: dateRange.startDate,
          endDate: dateRange.endDate,
          onNavigateRangeChange: (startDate, endDate) => {
            setDateRange({ startDate, endDate })
          },
          onCustomRangeChange: (startDate, endDate) => {
            setSelectedDateRange("custom")
            setDateRange({ startDate, endDate })
          },
        }}
        frequency={{
          value: frequency,
          options: smartFrequencyKeys,
          onChange: handleFrequencyChange,
        }}
      />

      {/* Widgets Container */}
      <Box
        ref={canvasViewportRef}
        sx={{
          width: "100%",
          mb: 1.5,
          overflowX: "hidden",
          overflowY: "hidden",
        }}
      >
        <Box
          sx={{
            position: "relative",
            height: `${scaledHeight}px`,
            overflow: isEditing ? "visible" : "hidden",
          }}
        >
          <Box
            sx={{
              position: "relative",
              width: `${canvasWidth}px`,
              minHeight: `${effectiveContainerHeight}px`,
              pt: 1,
              px: 2,
              pb: 0,
              backgroundColor: "background.default",
              backgroundImage: showGrid
                ? `linear-gradient(${alpha(themeConfig.brandColors.navy, 0.05)} 1px, transparent 1px), 
                 linear-gradient(90deg, ${alpha(themeConfig.brandColors.navy, 0.05)} 1px, transparent 1px)`
                : "none",
              backgroundSize: `${GRID_CELL_SIZE}px ${GRID_CELL_SIZE}px`,
              backgroundPosition: "0 0",
              transform: canvasScale === 1 ? "none" : `scale(${canvasScale})`,
              transformOrigin: "top left",
            }}
          >
        {dashboardState.widgets.map((widget) => (
          <Rnd
            key={widget.id}
            default={{
              x: widget.x,
              y: widget.y,
              width: widget.width,
              height: widget.height,
            }}
            size={{ width: widget.width, height: widget.height }}
            position={{ x: widget.x, y: widget.y }}
            minWidth={widget.minW * GRID_CELL_SIZE}
            minHeight={widget.minH * GRID_CELL_SIZE}
            disableDragging={!isEditing}
            enableResizing={isEditing}
            bounds={isEditing ? undefined : "parent"}
            onDragStop={(_e, d) => {
              updateWidgetPosition(widget.id, { x: d.x, y: d.y })
            }}
            onResizeStop={(_e, _direction, ref, _delta, position) => {
              updateWidgetSize(widget.id, {
                width: ref.offsetWidth,
                height: ref.offsetHeight,
              })
              updateWidgetPosition(widget.id, {
                x: position.x,
                y: position.y,
              })
            }}
            style={{
              border: selectedWidgetId === widget.id ? `2px solid ${themeConfig.brandColors.navy}` : "none",
              borderRadius: "8px",
              overflow: isEditing ? "visible" : "hidden",
              zIndex: isEditing && selectedWidgetId === widget.id ? 1000 : 1,
            }}
            onDragStart={() => isEditing && setSelectedWidgetId(widget.id)}
            onMouseDown={() => isEditing && setSelectedWidgetId(widget.id)}
            onContextMenu={(e: React.MouseEvent<Element, MouseEvent>) => handleWidgetContextMenu(e, widget.id)}
            dragGrid={[GRID_CELL_SIZE, GRID_CELL_SIZE]}
            resizeGrid={[GRID_CELL_SIZE, GRID_CELL_SIZE]}
            scale={canvasScale}
          >
            <Box sx={{ height: "100%", width: "100%", overflow: isEditing ? "visible" : "hidden" }}>
              <DynamicWidget
                widget={widget}
                data={widgetDataById.get(String(widget.id))}
                onSettingsOpen={handleOpenWidgetSettings}
                onRemove={removeWidget}
                isEditing={isEditing}
              />
            </Box>
          </Rnd>
        ))}
          </Box>
        </Box>
      </Box>
    </Box>
  )

  const activeNavigationTab = navigationTabs[activeTab]
  const isDashboardTab = activeNavigationTab?.slug === "dashboard"

  return (
    <>
      <Box
        sx={{
          ...sectionPageShellSx,
          mt: isTabsExpanded ? 0 : -2,
          transition: "margin 0.3s ease",
        }}
      >
        <SectionTabNav
          tabs={navigationTabs}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          onTabIntent={(index) => {
            const tab = navigationTabs[index]
            if (!tab || tab.slug === "dashboard") return
            const sourceTab = availableTabs.find((item) => item.slug === tab.slug)
            schedulePreload(`pos-tab:${tab.slug || index}`, sourceTab?.preload)
          }}
          isExpanded={isTabsExpanded}
          onToggleExpanded={toggleTabsExpanded}
        />

        <Box sx={{ flexGrow: 1, overflow: "auto", width: "100%" }}>
          {isDashboardTab ? (
            dashboardContent
          ) : activeNavigationTab?.slug === "management" ? (
            renderManagementContent()
          ) : activeNavigationTab && "component" in activeNavigationTab && activeNavigationTab.component ? (
            typeof activeNavigationTab.component === "function"
              ? activeNavigationTab.component()
              : activeNavigationTab.component
          ) : null}
        </Box>
      </Box>

      {/* Widget Context Menu */}
      <WidgetContextMenu
        open={contextMenu !== null}
        position={contextMenu ? { x: contextMenu.mouseX, y: contextMenu.mouseY } : { x: 0, y: 0 }}
        onClose={() => setContextMenu(null)}
        widgetId={contextMenu?.widgetId || ""}
        onSettingsOpen={handleOpenWidgetSettings}
        onRemove={() => {
          if (contextMenu) {
            removeWidget(contextMenu.widgetId)
            setContextMenu(null)
          }
        }}
      />

      {/* Widget Settings Dialog */}
      <WidgetSettingsDialog
        open={settingsDialogOpen}
        onClose={handleCloseWidgetDialog}
        widget={currentWidgetSettings}
        onSave={handleSaveWidgetSettings}
        availableDataTypes={getPOSDataTypes(getAvailableDataTypes)}
        cardDataTypes={getPOSCardDataTypes() as any}
        seriesDataTypes={getPOSDataTypes(getAvailableDataTypes)}
        mode={widgetDialogMode}
      />

      {/* Custom Date Range Dialog */}
      <Dialog open={customDateDialogOpen} onClose={() => setCustomDateDialogOpen(false)}>
        <DialogTitle>Select Custom Date Range</DialogTitle>
        <DialogContent>
          {customDateDialogOpen ? (
            <Suspense fallback={<Box sx={{ minWidth: 300, py: 4 }} />}>
              <POSDateRangeFields
                startDate={dateRange.startDate}
                endDate={dateRange.endDate}
                onStartDateChange={(startDate) => setDateRange((prev) => ({ ...prev, startDate }))}
                onEndDateChange={(endDate) => setDateRange((prev) => ({ ...prev, endDate }))}
              />
            </Suspense>
          ) : null}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCustomDateDialogOpen(false)}>Cancel</Button>
          <Button onClick={handleCustomDateApply} variant="contained" color="primary">
            Apply
          </Button>
        </DialogActions>
      </Dialog>

      {/* Clear Widgets Confirmation Dialog */}
      <Dialog open={clearWidgetsDialogOpen} onClose={() => setClearWidgetsDialogOpen(false)}>
        <DialogTitle>Clear All Widgets</DialogTitle>
        <DialogContent>
          <Typography>
            Are you sure you want to remove all widgets from the dashboard? This action cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setClearWidgetsDialogOpen(false)}>Cancel</Button>
          <Button onClick={confirmClearWidgets} variant="contained" color="error">
            Clear All Widgets
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}

const POS = () => {
  return <POSDashboard />
}

export default POS
