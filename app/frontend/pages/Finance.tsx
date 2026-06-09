"use client"

import React, { useState, useEffect, useMemo, useRef } from "react"
import {
  Box,
  Typography,
} from "@mui/material"
import {
  Dashboard as DashboardIcon,
  PointOfSale as SalesIcon,
  AccountBalance as BankingIcon,
  ShoppingCart as PurchasesIcon,
  Receipt as ExpensesIcon,
  Contacts as ContactsIcon,
  Calculate as AccountingIcon,
  BarChart as ReportsIcon,
  CurrencyExchange as CurrencyIcon,
  AccountBalanceWallet as BudgetingIcon,
  ShowChart as ForecastingIcon,
  Settings as SettingsIcon,
} from "@mui/icons-material"

import { useFinance } from "../../backend/context/FinanceContext"
import { useCompany } from "../../backend/context/CompanyContext"
import { useNavigate, useLocation } from "react-router-dom"
import usePersistentBoolean from "../hooks/usePersistentBoolean"
import { sectionPageShellSx } from "../constants/layoutChrome"
import BrandedAppLoader from "../components/global/BrandedAppLoader"
import SectionTabNav from "../components/reusable/SectionTabNav"

const Dashboard = React.lazy(() => import("./finance/Dashboard"))
const Sales = React.lazy(() => import("./finance/Sales"))
const Banking = React.lazy(() => import("./finance/Banking"))
const Purchases = React.lazy(() => import("./finance/Purchases"))
const Expenses = React.lazy(() => import("./finance/Expenses"))
const Contacts = React.lazy(() => import("./finance/Contacts"))
const Accounting = React.lazy(() => import("./finance/Accounting"))
const Reports = React.lazy(() => import("./finance/Reports"))
const Currency = React.lazy(() => import("./finance/Currency"))
const Budgeting = React.lazy(() => import("./finance/Budgeting"))
const Forecasting = React.lazy(() => import("./finance/Forecasting"))
const Settings = React.lazy(() => import("./finance/Settings"))

  const Finance = () => {
  // Use the Finance context to access finance data and actions
  // Note: Data loading is handled automatically by FinanceContext
  const { state: companyState, hasPermission } = useCompany()
  const navigate = useNavigate()
  const location = useLocation()

  const [activeTab, setActiveTab] = useState(0)
  const [isTabsExpanded, setIsTabsExpanded] = usePersistentBoolean("app:ui:section-tabs-expanded", true)
  const lastRouteSyncPathRef = useRef<string>("")
  const suppressRouteSyncOnceRef = useRef<string>("") // lowercase

  const slugToPascalPath = (slug: string) => {
    return slug.split("-").map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("")
  }

  // Note: Finance data initialization is handled by FinanceContext
  // No need to call refreshAll() here - it causes duplicate loading

  // Define main navigation categories with permission checks - memoize to prevent re-renders
  const mainCategories = useMemo(() => [
    {
      id: 0,
      label: "Dashboard",
      slug: "dashboard",
      icon: <DashboardIcon />,
      component: Dashboard,
      permission: hasPermission("finance", "dashboard", "view"),
    },
    {
      id: 1,
      label: "Sales",
      slug: "sales",
      icon: <SalesIcon />,
      component: Sales,
      permission: hasPermission("finance", "sales", "view"),
    },
    {
      id: 2,
      label: "Banking",
      slug: "banking",
      icon: <BankingIcon />,
      component: Banking,
      permission: hasPermission("finance", "banking", "view"),
    },
    {
      id: 3,
      label: "Purchases",
      slug: "purchases",
      icon: <PurchasesIcon />,
      component: Purchases,
      permission: hasPermission("finance", "purchases", "view"),
    },
    {
      id: 4,
      label: "Expenses",
      slug: "expenses",
      icon: <ExpensesIcon />,
      component: Expenses,
      permission: hasPermission("finance", "expenses", "view"),
    },
    {
      id: 5,
      label: "Contacts",
      slug: "contacts",
      icon: <ContactsIcon />,
      component: Contacts,
      permission: hasPermission("finance", "contacts", "view"),
    },
    {
      id: 6,
      label: "Accounting",
      slug: "accounting",
      icon: <AccountingIcon />,
      component: Accounting,
      permission: hasPermission("finance", "accounting", "view"),
    },
    {
      id: 7,
      label: "Currency",
      slug: "currency",
      icon: <CurrencyIcon />,
      component: Currency,
      permission: hasPermission("finance", "currency", "view"),
    },
    {
      id: 8,
      label: "Budgeting",
      slug: "budgeting",
      icon: <BudgetingIcon />,
      component: Budgeting,
      permission: hasPermission("finance", "budgeting", "view"),
    },
    {
      id: 9,
      label: "Forecasting",
      slug: "forecasting",
      icon: <ForecastingIcon />,
      component: Forecasting,
      permission: hasPermission("finance", "forecasting", "view"),
    },
    {
      id: 10,
      label: "Reports",
      slug: "reports",
      icon: <ReportsIcon />,
      component: Reports,
      permission: hasPermission("finance", "reports", "view"),
    },
    {
      id: 11,
      label: "Settings",
      slug: "settings",
      icon: <SettingsIcon />,
      component: Settings,
      // Visibility is controlled by view permission (edit/delete handled inside pages)
      permission: hasPermission("finance", "settings", "view"),
    },
  ], [hasPermission])

  const visibleCategories = useMemo(() => {
    return mainCategories.filter((category) => category.permission)
  }, [mainCategories])

  const activeCategory = visibleCategories[activeTab] || null
  const ActiveCategoryComponent = activeCategory?.component || null

  useEffect(() => {
    if (activeTab >= visibleCategories.length) {
      setActiveTab(0)
    }
  }, [visibleCategories.length, activeTab])

  useEffect(() => {
    if (!visibleCategories.length) {
      return
    }

    const pathWithoutTrailingSlash = location.pathname.replace(/\/+$/, "")
    const pathLower = pathWithoutTrailingSlash.toLowerCase()

    const isSuppressed = suppressRouteSyncOnceRef.current === pathLower
    if (isSuppressed) {
      suppressRouteSyncOnceRef.current = ""
    }

    if (lastRouteSyncPathRef.current === pathLower) {
      return
    }
    lastRouteSyncPathRef.current = pathLower
    
    const pathSegments = pathWithoutTrailingSlash.split("/").filter(Boolean)
    const financeIndex = pathSegments.findIndex((segment) => segment.toLowerCase() === "finance")
    const tabSegment = financeIndex !== -1 ? pathSegments[financeIndex + 1] : undefined

    const defaultSlug = visibleCategories[0]?.slug

    if (!tabSegment) {
      if (defaultSlug) {
        const defaultPath = `/Finance/${slugToPascalPath(defaultSlug)}`
        // Only navigate if we're not already on the correct path (and not in a user-initiated suppress window)
        if (!isSuppressed && pathLower !== defaultPath.toLowerCase() && !pathLower.startsWith(defaultPath.toLowerCase() + "/")) {
          navigate(defaultPath, { replace: true })
        }
      }
      if (activeTab !== 0) {
        setActiveTab(0)
      }
      return
    }

    // Match category by slug, handling both PascalCase paths and lowercase slugs
    const tabSegLower = tabSegment.toLowerCase()
    const matchedIndex = visibleCategories.findIndex((category) => {
      const pascalSlug = slugToPascalPath(category.slug)
      return category.slug.toLowerCase() === tabSegLower || pascalSlug.toLowerCase() === tabSegLower
    })
    if (matchedIndex === -1) {
      if (defaultSlug) {
        const defaultPath = `/Finance/${slugToPascalPath(defaultSlug)}`
        if (!isSuppressed && pathLower !== defaultPath.toLowerCase() && !pathLower.startsWith(defaultPath.toLowerCase() + "/")) {
          navigate(defaultPath, { replace: true })
        }
      }
      if (activeTab !== 0) {
        setActiveTab(0)
      }
      return
    }

    if (matchedIndex !== activeTab) {
      setActiveTab(matchedIndex)
    }
  }, [activeTab, location.pathname, navigate, visibleCategories])

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setActiveTab(newValue)

    const selectedCategory = visibleCategories[newValue]
    if (!selectedCategory?.slug) {
      return
    }

    const targetPath = `/Finance/${slugToPascalPath(selectedCategory.slug)}`
    const currentPath = location.pathname.replace(/\/+$/, "")
    if (currentPath.toLowerCase() !== targetPath.toLowerCase()) {
      suppressRouteSyncOnceRef.current = targetPath.toLowerCase()
      navigate(targetPath)
    }
  }

  const toggleTabsExpanded = () => {
    setIsTabsExpanded(!isTabsExpanded)
  }

  // Show message if no categories are visible due to permissions
  if (visibleCategories.length === 0) {
    return (
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          p: 3,
        }}
      >
        <Typography variant="h5" gutterBottom>
          Access Restricted
        </Typography>
        <Typography variant="body1" color="text.secondary" textAlign="center">
          You don't have permission to access any finance features. Please contact your administrator.
        </Typography>
      </Box>
    )
  }

  if (!companyState.companyID) {
    return (
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          height: "100vh",
          p: 3,
        }}
      >
        <Typography variant="h5" gutterBottom>
          Finance Management
        </Typography>
        <Typography variant="body1" color="text.secondary" textAlign="center">
          Please select a company to access financial data.
        </Typography>
      </Box>
    )
  }

  // Main layout (Top horizontal tabs like Bookings and HR)
  return (
    <Box
      sx={{
        ...sectionPageShellSx,
        mt: isTabsExpanded ? 0 : -2,
        transition: "margin 0.3s ease",
      }}
    >
      <SectionTabNav
        tabs={visibleCategories}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        isExpanded={isTabsExpanded}
        onToggleExpanded={toggleTabsExpanded}
      />

      <Box 
        sx={{ 
          flexGrow: 1, 
          overflow: "auto", 
          width: "100%",
        }}
      >
        {ActiveCategoryComponent ? (
          <React.Suspense fallback={<BrandedAppLoader variant="inline" />}>
            <ActiveCategoryComponent />
          </React.Suspense>
        ) : null}
      </Box>
    </Box>
  )
}

export default Finance
