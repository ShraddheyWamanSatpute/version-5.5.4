"use client"

import type React from "react"
import { lazy, Suspense, useEffect, useMemo, useState } from "react"
import { Alert, Box, Snackbar, Tab, Tabs } from "@mui/material"
import {
  Category as CategoryIcon,
  LocalShipping as SupplierIcon,
  LocationOn as LocationIcon,
  Restaurant as RestaurantIcon,
  Straighten as MeasureIcon,
  Inventory2 as ExpiryIcon,
  LocalOffer as LabelIcon,
} from "@mui/icons-material"
import type { TabPanelProps } from "../../../backend/context/StockContext"
import { useNavigate, useLocation } from "react-router-dom"
import CategoriesManagement from "./CategoriesManagement"
import SuppliersManagement from "./SuppliersManagement"
import LocationsManagement from "./LocationsManagement"
import MeasuresManagement from "./MeasuresManagement"
import CoursesManagement from "./CoursesManagement"
import BrandedAppLoader from "../global/BrandedAppLoader"
import { usePermission } from "../../hooks/usePermission"

const LazyExpirationTrackingManagement = lazy(() => import("./ExpirationTrackingManagement"))
const LazyLabelingManagement = lazy(() => import("./LabelingManagement"))

type ManagementTabKind = "categories" | "suppliers" | "locations" | "measures" | "courses" | "expiration" | "labeling"

type ManagementTabDef = {
  label: string
  slug: string
  icon: React.ReactNode
  kind: ManagementTabKind
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`management-tabpanel-${index}`}
      aria-labelledby={`management-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ pt: 3, width: "100%" }}>{children}</Box>}
    </div>
  )
}

function ManagementTabContent({ kind }: { kind: ManagementTabKind }) {
  switch (kind) {
    case "categories":
      return <CategoriesManagement />
    case "suppliers":
      return <SuppliersManagement />
    case "locations":
      return <LocationsManagement />
    case "measures":
      return <MeasuresManagement />
    case "courses":
      return <CoursesManagement />
    case "expiration":
      return (
        <Suspense fallback={<BrandedAppLoader variant="inline" />}>
          <LazyExpirationTrackingManagement />
        </Suspense>
      )
    case "labeling":
      return (
        <Suspense fallback={<BrandedAppLoader variant="inline" />}>
          <LazyLabelingManagement />
        </Suspense>
      )
    default:
      return null
  }
}

const ManagementGrid: React.FC = () => {
  const [tabValue, setTabValue] = useState(0)
  const navigate = useNavigate()
  const location = useLocation()
  const { canView, canEdit, canDelete } = usePermission()

  const canAccessCategories = canView("stock", "categories") || canEdit("stock", "categories") || canDelete("stock", "categories")
  const canAccessSuppliers = canView("stock", "suppliers") || canEdit("stock", "suppliers") || canDelete("stock", "suppliers")

  const managementTabs = useMemo(() => {
    const tabs: ManagementTabDef[] = []
    if (canAccessCategories) {
      tabs.push({ label: "Categories", slug: "categories", icon: <CategoryIcon />, kind: "categories" })
    }
    if (canAccessSuppliers) {
      tabs.push({ label: "Suppliers", slug: "suppliers", icon: <SupplierIcon />, kind: "suppliers" })
    }
    if (canAccessCategories) {
      tabs.push({ label: "Locations", slug: "locations", icon: <LocationIcon />, kind: "locations" })
      tabs.push({ label: "Measures", slug: "measures", icon: <MeasureIcon />, kind: "measures" })
      tabs.push({ label: "Courses", slug: "courses", icon: <RestaurantIcon />, kind: "courses" })
      tabs.push({ label: "Expiration Tracking", slug: "expiration-tracking", icon: <ExpiryIcon />, kind: "expiration" })
      tabs.push({ label: "Labeling", slug: "labeling", icon: <LabelIcon />, kind: "labeling" })
    }
    return tabs
  }, [canAccessCategories, canAccessSuppliers])

  const [notification, setNotification] = useState<{
    open: boolean
    message: string
    severity: "success" | "error" | "info" | "warning"
  }>({
    open: false,
    message: "",
    severity: "success",
  })

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setTabValue(newValue)

    const selectedTab = managementTabs[newValue]
    if (!selectedTab) {
      return
    }

    const slugToPascalPath = (slug: string) => {
      return slug
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join("")
    }
    const targetPath = `/Stock/Management/${slugToPascalPath(selectedTab.slug)}`
    if (location.pathname !== targetPath) {
      navigate(targetPath)
    }
  }

  const handleCloseNotification = () => {
    setNotification({
      ...notification,
      open: false,
    })
  }

  useEffect(() => {
    const pathWithoutTrailingSlash = location.pathname.replace(/\/+$/, "")
    const pathSegments = pathWithoutTrailingSlash.split("/").filter(Boolean)
    const stockIndex = pathSegments.findIndex((segment) => segment === "Stock")
    const managementIndex = stockIndex !== -1 ? pathSegments.findIndex((segment, idx) => idx > stockIndex && segment === "Management") : -1
    const subTabSegment = managementIndex !== -1 ? pathSegments[managementIndex + 1] : undefined

    const defaultSlug = managementTabs[0]?.slug
    const slugToPascalPath = (slug: string) => {
      return slug
        .split("-")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join("")
    }

    if (!managementTabs.length) {
      return
    }

    if (!subTabSegment) {
      if (defaultSlug) {
        const defaultPath = `/Stock/Management/${slugToPascalPath(defaultSlug)}`
        if (pathWithoutTrailingSlash !== defaultPath) {
          navigate(defaultPath, { replace: true })
        }
      }
      setTabValue(0)
      return
    }

    const matchedIndex = managementTabs.findIndex((tab) => {
      const pascalSlug = slugToPascalPath(tab.slug)
      return tab.slug === subTabSegment || pascalSlug === subTabSegment
    })
    if (matchedIndex === -1) {
      if (defaultSlug) {
        const defaultPath = `/Stock/Management/${slugToPascalPath(defaultSlug)}`
        if (pathWithoutTrailingSlash !== defaultPath) {
          navigate(defaultPath, { replace: true })
        }
      }
      setTabValue(0)
      return
    }

    setTabValue(matchedIndex)
  }, [location.pathname, navigate, managementTabs])

  return (
    <Box>
      <Snackbar
        open={notification.open}
        autoHideDuration={6000}
        onClose={handleCloseNotification}
        anchorOrigin={{ vertical: "top", horizontal: "center" }}
      >
        <Alert onClose={handleCloseNotification} severity={notification.severity} sx={{ width: "100%" }}>
          {notification.message}
        </Alert>
      </Snackbar>

      {!managementTabs.length ? (
        <Alert severity="info" sx={{ mt: 2 }}>
          You do not currently have permission to access any stock management sections.
        </Alert>
      ) : null}

      {managementTabs.length > 0 ? (
        <>
          <Tabs
            value={tabValue}
            onChange={handleTabChange}
            aria-label="management tabs"
            sx={{
              pt: 1,
              "& .MuiTabs-indicator": { height: 3 },
            }}
          >
            {managementTabs.map((tab) => (
              <Tab
                key={tab.slug}
                icon={tab.icon}
                label={tab.label}
                iconPosition="start"
                sx={{
                  textTransform: "none",
                  minHeight: 48,
                  opacity: 1,
                  color: "rgba(0,0,0,0.68)",
                  "& .MuiTab-iconWrapper": { color: "inherit", opacity: 1 },
                  "&.Mui-selected": { color: "primary.main", fontWeight: 800 },
                }}
              />
            ))}
          </Tabs>

          {managementTabs.map((tab, index) => (
            <TabPanel key={tab.slug} value={tabValue} index={index}>
              <ManagementTabContent kind={tab.kind} />
            </TabPanel>
          ))}
        </>
      ) : null}
    </Box>
  )
}

export default ManagementGrid
