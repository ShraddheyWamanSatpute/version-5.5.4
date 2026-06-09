"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { useLocation } from "react-router-dom"
import {
  AppBar,
  Toolbar,
  Typography,
  IconButton,
  MenuItem,
  Popover,
  ListItemButton,
  Badge,
  Box,
  Divider,
  Button,
  useTheme,
  FormControl,
  Select,
  Tabs,
  Tab,
  Snackbar,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
} from "@mui/material"
import { useNavigate } from "react-router-dom"
import {
  Dashboard,
  Inventory,
  Notifications,
  Settings,
  DarkMode,
  LightMode,
  Warning,
  ShoppingCart,
  People,
  EventNote,
  PointOfSale,
  Message,
  Login,
  AppRegistration,
  LockReset,
  AddCircle,
  ListAlt,
  TrendingUp,
  Receipt,
  RestaurantMenu,
  BarChart,
  AttachMoney,
  AccountBalance,
  Payment,
  MonetizationOn,
  Assessment,
  ArrowDropDown,
  Menu as MenuIcon,
  RestartAlt,
} from "@mui/icons-material"
import { useSettings } from "../../../backend/context/SettingsContext"
import { useCompany } from "../../../backend/context/CompanyContext"
import { useNotifications } from "../../../backend/context/NotificationsContext"
import { areDependenciesReady } from "../../../backend/utils/ContextDependencies"
import { Alert } from "@mui/material"
import LocationSelector from "./LocationSelector"
import { themeConfig } from "../../../theme/AppTheme"
import { alpha } from "@mui/material/styles"
import { pageShortcutCatalog } from "../../utils/workspaceShortcuts"
import { useWorkspaceNavigation } from "../../context/WorkspaceNavigationContext"
import { getCompanyLayout, type ModuleKey } from "../../layouts/companyLayout"
import { getNavigationPermissionTarget } from "../../utils/workspaceNavigationVisibility"
import {
  inferNotificationTargetPath,
  getNotificationRouteParts,
  getNotificationActionLabel,
} from "../../utils/notificationLabels"
import {
  appBarTopSx,
  plainChromeIconButtonSx,
  sidebarIconRailDimensions,
  sidebarNavIconSx,
} from "../../constants/layoutChrome"
import { AI_FEATURE_KEYS } from "../../../backend/constants/AIFeatures"
import { recordAIFeedback } from "../../../backend/utils/aiFeedback"
import { ADMIN_DEMO_COMPANY_ID, ADMIN_DEMO_OVERLAY_STORAGE_KEY } from "../../../backend/providers/supabase/adminDemoCompanyMeta"

// Add a keyframe animation for the logo
const logoAnimation = `
@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

@keyframes pulse {
  0% { transform: scale(1); }
  50% { transform: scale(1.1); }
  100% { transform: scale(1); }
}

@keyframes bounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-5px); }
}
`

const baseUrl = (import.meta.env.BASE_URL || "/").replace(/\/?$/, "/")
const logoSrc = `${baseUrl}logo.png`

/** Top bar shows section name only (no page picker or "Section - Page" title). */
const SECTION_ONLY_APP_BAR = new Set(["Dashboard", "Messenger"])

interface GlobalAppBarProps {
  darkMode: boolean
  toggleDarkMode: () => void
  sidebarOpen?: boolean
  toggleSidebar?: () => void
  isMobile?: boolean
}

const GlobalAppBar = ({ darkMode, toggleDarkMode, sidebarOpen, toggleSidebar, isMobile }: GlobalAppBarProps) => {
  const theme = useTheme()
  const location = useLocation()
  const navigate = useNavigate()
  const { state } = useSettings()
  const { state: companyState, getUserPermissions, hasPermission, fetchUserProfile } = useCompany()
  const { favorites, isFavorite } = useWorkspaceNavigation()
  // NotificationsProvider should always be available since it's rendered in LazyProviders
  // which wraps all routes that use MainLayout
  const {
    state: notificationsState,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    deleteAllNotifications,
    canViewNotifications,
    canEditNotifications,
    canDeleteNotifications,
  } = useNotifications()
  const canViewNotificationsPanel = canViewNotifications()
  const canEditNotificationsPanel = canEditNotifications()
  const canDeleteNotificationsPanel = canDeleteNotifications()
  
  // Check if core contexts (Settings and Company) are ready)
  // This ensures the top bar dropdowns load before other components access context data
  const coreContextsReady = areDependenciesReady(state, companyState)

  // Add style element for animations
  useEffect(() => {
    const style = document.createElement("style")
    style.innerHTML = logoAnimation
    document.head.appendChild(style)
    return () => {
      document.head.removeChild(style)
    }
  }, [])

  // Editable demo tenant: expose a manual "Reset demo data" control in the app bar.
  const isAdminDemo = companyState.companyID === ADMIN_DEMO_COMPANY_ID
  const [demoResetOpen, setDemoResetOpen] = useState(false)
  const [demoResetting, setDemoResetting] = useState(false)
  const handleDemoReset = () => {
    setDemoResetting(true)
    try {
      window.localStorage.removeItem(ADMIN_DEMO_OVERLAY_STORAGE_KEY)
    } catch {
      // ignore — nothing persisted to clear
    }
    window.location.reload()
  }

  const [notificationsAnchor, setNotificationsAnchor] = useState<null | HTMLElement>(null)
  const [notificationTab, setNotificationTab] = useState<"all" | "notifications" | "insights">("all")
  const [newNotificationToast, setNewNotificationToast] = useState<{
    open: boolean
    id: string
    title: string
    message: string
    path?: string | null
  }>({ open: false, id: "", title: "", message: "", path: null })
  const isAuthPage =
    location.pathname === "/Login" || location.pathname === "/Register" || location.pathname === "/ResetPassword"

  const [userProfilesByUid, setUserProfilesByUid] = useState<Record<string, any>>({})
  const lastToastNotificationIdRef = useRef<string>("")
  const hasHydratedNotificationsRef = useRef<boolean>(false)

  useEffect(() => {
    const list = notificationsState.notifications || []
    const top = list[0] as any
    const topId = String(top?.id || "")
    if (!topId) return

    // Avoid showing a toast on first hydration / initial fetch.
    if (!hasHydratedNotificationsRef.current) {
      hasHydratedNotificationsRef.current = true
      lastToastNotificationIdRef.current = topId
      return
    }

    if (topId === lastToastNotificationIdRef.current) return
    lastToastNotificationIdRef.current = topId

    // Only toast when it's actually new/unread-ish.
    const read = Boolean(top?.read)
    if (read) return

    const metadata = top?.metadata || {}
    const path = typeof metadata.path === "string" ? metadata.path.trim() : inferNotificationTargetPath(top)
    setNewNotificationToast({
      open: true,
      id: topId,
      title: String(top?.title || "New notification").trim() || "New notification",
      message: String(top?.message || "").trim(),
      path: path || null,
    })
  }, [notificationsState.notifications])

  useEffect(() => {
    if (!canViewNotificationsPanel) return
    if (typeof fetchUserProfile !== "function") return

    const visible = (notificationsState.notifications || []).slice(0, 8)
    const actorUids = Array.from(
      new Set(
        visible
          .map((n: any) => String(n?.metadata?.actorUid || n?.metadata?.uid || "").trim())
          .filter(Boolean),
      ),
    )

    const missing = actorUids.filter((uid) => !userProfilesByUid[uid])
    if (missing.length === 0) return

    let cancelled = false
    ;(async () => {
      for (const uid of missing) {
        try {
          const profile = await fetchUserProfile(uid)
          if (cancelled) return
          if (profile) {
            setUserProfilesByUid((prev) => ({ ...prev, [uid]: profile }))
          } else {
            setUserProfilesByUid((prev) => ({ ...prev, [uid]: null }))
          }
        } catch {
          if (cancelled) return
          setUserProfilesByUid((prev) => ({ ...prev, [uid]: null }))
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [canViewNotificationsPanel, fetchUserProfile, notificationsState.notifications, userProfilesByUid])

  const getNotificationSectionIcon = (notification: any): React.ReactElement => {
    const metadata = notification?.metadata || {}
    const sectionRaw = typeof metadata.section === "string" ? metadata.section.trim() : ""
    const first = sectionRaw.split("/").filter(Boolean)[0] || ""
    const key = String(first || notification?.type || "").trim().toLowerCase()

    const iconSx = { fontSize: 16, color: themeConfig.brandColors.navy, opacity: 0.92 }
    const map: Record<string, React.ReactElement> = {
      stock: <Inventory sx={iconSx} />,
      hr: <People sx={iconSx} />,
      booking: <EventNote sx={iconSx} />,
      bookings: <EventNote sx={iconSx} />,
      pos: <PointOfSale sx={iconSx} />,
      finance: <AttachMoney sx={iconSx} />,
      company: <Settings sx={iconSx} />,
      site: <Settings sx={iconSx} />,
      subsite: <Settings sx={iconSx} />,
      checklist: <ListAlt sx={iconSx} />,
      messenger: <Message sx={iconSx} />,
      user: <Settings sx={iconSx} />,
      system: <Warning sx={iconSx} />,
      supply: <ShoppingCart sx={iconSx} />,
      settings: <Settings sx={iconSx} />,
    }

    return map[key] || <Notifications sx={iconSx} />
  }

  const isAiInsightNotification = (notification: any): boolean => {
    return notification?.action === "ai_insight" || notification?.category === "insight"
  }

  const recordInsightFeedback = (notification: any, signal: "accepted" | "dismissed") => {
    const feedbackScope = [
      companyState.companyID || "unknown-company",
      companyState.selectedSiteID || "all-sites",
      companyState.selectedSubsiteID || "all-subsites",
    ].join(":")
    const insightKey = String(notification?.metadata?.insightKey || notification?.id || notification?.title || "ai-insight")
    const additionalInfo = notification?.details?.additionalInfo || {}
    const featureKey = String(additionalInfo?.aiFeatureKey || AI_FEATURE_KEYS.insightNotifications)
    recordAIFeedback(feedbackScope, AI_FEATURE_KEYS.insightNotifications, insightKey, signal, {
      priority: notification?.priority,
      type: notification?.type,
      path: notification?.metadata?.path,
    })
    if (featureKey !== AI_FEATURE_KEYS.insightNotifications) {
      recordAIFeedback(feedbackScope, featureKey, insightKey, signal, {
        priority: notification?.priority,
        type: notification?.type,
        path: notification?.metadata?.path,
      })
    }
  }

  const formatNotificationTime = (notification: any): string => {
    const timestamp = Number(notification?.timestamp || notification?.createdAt || 0)
    if (!Number.isFinite(timestamp) || timestamp <= 0) return ""

    const diffMinutes = Math.floor((Date.now() - timestamp) / 60000)
    if (diffMinutes < 1) return "Just now"
    if (diffMinutes < 60) return `${diffMinutes}m ago`

    const diffHours = Math.floor(diffMinutes / 60)
    if (diffHours < 24) return `${diffHours}h ago`

    return new Date(timestamp).toLocaleDateString(undefined, { day: "2-digit", month: "short" })
  }

  const getNotificationAccentColor = (notification: any): string => {
    switch (notification?.priority) {
      case "urgent": return theme.palette.error.main
      case "high": return theme.palette.warning.main
      case "low": return theme.palette.grey[500]
      default: return theme.palette.info.main
    }
  }

  const getNotificationUserLabel = (notification: any): string => {
    if (isAiInsightNotification(notification)) return "AI Insight"

    const metadata = notification?.metadata || {}
    const explicitName =
      (typeof metadata.actorName === "string" ? metadata.actorName.trim() : "") ||
      (typeof metadata.userName === "string" ? metadata.userName.trim() : "") ||
      (typeof metadata.userLabel === "string" ? metadata.userLabel.trim() : "")
    if (explicitName) return explicitName

    const actorUid = typeof metadata.actorUid === "string" ? metadata.actorUid.trim() : ""
    const rawUid = actorUid || (typeof metadata.uid === "string" ? metadata.uid.trim() : "")
    if (!rawUid) return "System"

    const profile = userProfilesByUid[rawUid]
    if (profile === undefined) return "Loadingâ€¦"
    if (!profile) return "System"

    const name =
      String(`${profile.firstName || ""} ${profile.lastName || ""}`.trim()) ||
      String(profile.displayName || "").trim() ||
      String(profile.email || "").trim()

    if (!name) return "System"
    return name
  }

  // Helper function to convert PascalCase or camelCase to readable title
  function formatRouteTitle(segment: string): string {
    // Handle special cases first
    const specialCases: Record<string, string> = {
      "POS": "Point of Sale",
      "HR": "Human Resources",
      "ESS": "Employee Self Service",
      "OAuth": "OAuth",
      "HMRC": "HMRC",
      "AddItem": "Add New Item",
      "EditItem": "Edit Item",
      "AddPurchase": "Add Purchase Order",
      "EditPurchase": "Edit Purchase Order",
      "AddStockCount": "Add Stock Count",
      "EditStockCount": "Edit Stock Count",
      "AddParLevel": "Add Par Level",
      "ItemSales": "Item Sales",
      "TillScreen": "Till Screen",
      "TillUsage": "Till Usage",
      "TillManagement": "Till Management",
      "MenuManagement": "Menu Management",
      "MenuAdd": "Add Menu Item",
      "MenuEdit": "Edit Menu Item",
      "OrdersEdit": "Edit Order",
      "SiteManagement": "Site Management",
      "Users": "Users",
      "UserAllocation": "Users",
      "ChecklistHistory": "Checklist History",
      "ChecklistTypes": "Checklist Types",
      "Checklist-History": "Checklist History",
      "Checklist-Types": "Checklist Types",
      "MyChecklist": "My Checklists",
      "My-Checklist": "My Checklists",
      "User-Allocation": "Users",
      "ScheduleManager": "Schedule Manager",
      "AICalendar": "AI Calendar",
      "ChartOfAccounts": "Chart of Accounts",
      "ResetPassword": "Reset Password",
      "JoinCompany": "Join Company",
      "AcceptSiteInvite": "Accept Site Invite",
      "FloorFriend": "Floor Friend",
      "PdfToExcel": "PDF to Excel",
      "ExcelToPdf": "Excel to PDF",
      "ExcelReformat": "Excel Reformat",
      "PurchaseOrders": "Purchases",
      "StockCounts": "Stock Counts",
      "ParLevels": "Par Levels",
    }

    if (specialCases[segment]) {
      return specialCases[segment]
    }

    // Convert PascalCase to Title Case
    // Split on capital letters and join with spaces
    const words = segment.replace(/([A-Z])/g, " $1").trim().split(" ")
    return words.map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(" ")
  }

  // Get page title and icon based on current route
  const getPageInfo = () => {
    const path = location.pathname
    const pathSegments = location.pathname.split("/").filter(Boolean)
    
    // Handle root and dashboard
    if (path === "/" || path === "/Dashboard" || pathSegments.length === 0) {
      return { title: "Dashboard", icon: <Dashboard /> }
    }

    // Get main section (first segment)
    const mainSection = pathSegments[0]

    // Define section icons
    const sectionIcons: Record<string, React.ReactElement> = {
      Stock: <Inventory />,
      HR: <People />,
      Bookings: <EventNote />,
      POS: <PointOfSale />,
      Finance: <AttachMoney />,
      Company: <Settings />,
      Settings: <Settings />,
      Messenger: <Message />,
      Analytics: <BarChart />,
      Tools: <Settings />,
      Notifications: <Notifications />,
      YourStop: <RestaurantMenu />,
      Login: <Login />,
      Register: <AppRegistration />,
      ResetPassword: <LockReset />,
      JoinCompany: <AppRegistration />,
      AcceptSiteInvite: <AppRegistration />,
      Mobile: <Settings />,
      ESS: <Settings />,
    }

    // Handle auth pages
    if (mainSection === "Login") return { title: "Login", icon: <Login /> }
    if (mainSection === "Register") return { title: "Register", icon: <AppRegistration /> }
    if (mainSection === "ResetPassword") {
      return { title: "Reset Password", icon: <LockReset /> }
    }
    if (mainSection === "JoinCompany") return { title: "Join Company", icon: <AppRegistration /> }
    if (mainSection === "AcceptSiteInvite") return { title: "Accept Site Invite", icon: <AppRegistration /> }

    if (SECTION_ONLY_APP_BAR.has(mainSection)) {
      const icon = sectionIcons[mainSection] || <Dashboard />
      return { title: formatRouteTitle(mainSection), icon }
    }

    // Handle main sections with no sub-routes
    if (pathSegments.length === 1) {
      const title = formatRouteTitle(mainSection)
      const icon = sectionIcons[mainSection] || <Dashboard />
      return { title, icon }
    }

    // Handle sub-routes
    const subRoute = pathSegments[1]
    const subRouteFormatted = formatRouteTitle(subRoute)

    // Special handling for specific routes
    if (mainSection === "Stock") {
      if (subRoute === "AddItem") return { title: "Stock - Add New Item", icon: <AddCircle /> }
      if (subRoute === "EditItem") return { title: "Stock - Edit Item", icon: <AddCircle /> }
      if (subRoute === "AddPurchase") return { title: "Stock - Add Purchase Order", icon: <ShoppingCart /> }
      if (subRoute === "EditPurchase") return { title: "Stock - Edit Purchase Order", icon: <ShoppingCart /> }
      if (subRoute === "AddStockCount") return { title: "Stock - Add Stock Count", icon: <ListAlt /> }
      if (subRoute === "EditStockCount") return { title: "Stock - Edit Stock Count", icon: <ListAlt /> }
      if (subRoute === "AddParLevel") return { title: "Stock - Add Par Level", icon: <TrendingUp /> }
      if (subRoute === "PurchaseOrders") return { title: "Stock - Purchases", icon: <ShoppingCart /> }
      if (subRoute === "StockCounts") return { title: "Stock - Stock Counts", icon: <ListAlt /> }
      if (subRoute === "ParLevels") return { title: "Stock - Par Levels", icon: <TrendingUp /> }
      if (subRoute === "Items") return { title: "Stock - Stock Items", icon: <Inventory /> }
      if (subRoute === "Management") {
        const managementSub = pathSegments[2]
        if (managementSub) {
          return { title: `Stock - ${formatRouteTitle(managementSub)}`, icon: <Inventory /> }
        }
        return { title: "Stock - Management", icon: <Inventory /> }
      }
      return { title: `Stock - ${subRouteFormatted}`, icon: <Inventory /> }
    }

    if (mainSection === "POS") {
      if (subRoute === "ItemSales") return { title: "POS - Item Sales", icon: <PointOfSale /> }
      if (subRoute === "TillScreen") {
        const action = pathSegments[2]
        if (action === "Add") return { title: "POS - Add Till Screen", icon: <AddCircle /> }
        if (action === "Edit") return { title: "POS - Edit Till Screen", icon: <AddCircle /> }
        return { title: "POS - Till Screen", icon: <Settings /> }
      }
      if (subRoute === "TillUsage") return { title: "POS - Till Usage", icon: <BarChart /> }
      if (subRoute === "TillManagement") return { title: "POS - Till Management", icon: <Settings /> }
      if (subRoute === "MenuManagement") return { title: "POS - Menu Management", icon: <RestaurantMenu /> }
      if (subRoute === "MenuAdd") return { title: "POS - Add Menu Item", icon: <AddCircle /> }
      if (subRoute === "MenuEdit") return { title: "POS - Edit Menu Item", icon: <AddCircle /> }
      if (subRoute === "Orders" || subRoute === "OrdersEdit") return { title: "POS - Orders", icon: <Receipt /> }
      if (subRoute === "Management") {
        const managementSub = pathSegments[2]
        if (managementSub) {
          return { title: `POS - ${formatRouteTitle(managementSub)}`, icon: <PointOfSale /> }
        }
        return { title: "POS - Management", icon: <PointOfSale /> }
      }
      return { title: `POS - ${subRouteFormatted}`, icon: <PointOfSale /> }
    }

    if (mainSection === "Finance") {
      if (subRoute === "ChartOfAccounts") return { title: "Finance - Chart of Accounts", icon: <AccountBalance /> }
      if (subRoute === "Transactions") return { title: "Finance - Transactions", icon: <Payment /> }
      if (subRoute === "Invoices") return { title: "Finance - Invoices", icon: <Receipt /> }
      if (subRoute === "Bills") return { title: "Finance - Bills", icon: <MonetizationOn /> }
      if (subRoute === "Reports") return { title: "Finance - Financial Reports", icon: <Assessment /> }
      return { title: `Finance - ${subRouteFormatted}`, icon: <AttachMoney /> }
    }

    if (mainSection === "Company") {
      if (subRoute === "SiteManagement") return { title: "Company - Site Management", icon: <Settings /> }
      if (subRoute === "Users" || subRoute === "UserAllocation" || subRoute === "User-Allocation") {
        return { title: "Company - Users", icon: <People /> }
      }
      if (subRoute === "ChecklistHistory" || subRoute === "Checklist-History") return { title: "Company - Checklist History", icon: <ListAlt /> }
      if (subRoute === "ChecklistTypes" || subRoute === "Checklist-Types") return { title: "Company - Checklist Types", icon: <ListAlt /> }
      if (subRoute === "MyChecklist" || subRoute === "My-Checklist") return { title: "Company - My Checklists", icon: <ListAlt /> }
      return { title: `Company - ${subRouteFormatted}`, icon: <Settings /> }
    }

    if (mainSection === "HR") {
      if (pathSegments.length > 2) {
        const subSubRoute = pathSegments[2]
        if (subRoute === "Management") {
          if (subSubRoute === "ScheduleManager") {
            return { title: "HR - Scheduling", icon: <EventNote /> }
          }
          return { title: `HR - ${formatRouteTitle(subSubRoute)}`, icon: <People /> }
        }
        if (subRoute === "Scheduling" && subSubRoute === "ScheduleManager") {
          return { title: "HR - Scheduling", icon: <EventNote /> }
        }
        return { title: `HR - ${formatRouteTitle(subSubRoute)}`, icon: <People /> }
      }
      return { title: `HR - ${subRouteFormatted}`, icon: <People /> }
    }

    if (mainSection === "Bookings") {
      return { title: `Bookings - ${subRouteFormatted}`, icon: <EventNote /> }
    }

    if (mainSection === "Settings") {
      if (subRoute === "Personal") return { title: "Settings - Personal Info", icon: <Settings /> }
      if (subRoute === "Account") return { title: "Settings - Account & Security", icon: <Settings /> }
      if (subRoute === "Preferences") return { title: "Settings - Preferences", icon: <Settings /> }
      if (subRoute === "Navigation") return { title: "Settings - Navigation", icon: <Settings /> }
      if (subRoute === "Companies") return { title: "Settings - Companies", icon: <Settings /> }
      return { title: `Settings - ${subRouteFormatted}`, icon: <Settings /> }
    }

    // Default: format the last segment as title
    const lastSegment = pathSegments[pathSegments.length - 1]
    const title = formatRouteTitle(lastSegment)
    const icon = sectionIcons[mainSection] || <Dashboard />

    return { title: `${formatRouteTitle(mainSection)} - ${title}`, icon }
  }

  const pageInfo = getPageInfo()
  const popupNotifications = useMemo(() => {
    const notifications = notificationsState.notifications || []
    if (notificationTab === "insights") return notifications.filter(isAiInsightNotification)
    if (notificationTab === "notifications") return notifications.filter((notification) => !isAiInsightNotification(notification))
    return notifications
  }, [notificationTab, notificationsState.notifications])
  const layout = useMemo(() => getCompanyLayout(companyState?.company?.companyType), [companyState?.company?.companyType])
  const sidebarVisibility = useMemo(
    () => (state.settings?.preferences as any)?.sidebarSections || {},
    [state.settings?.preferences],
  )
  const sectionPages = useMemo(() => {
    const pathSegments = location.pathname.split("/").filter(Boolean)
    const section = pathSegments[0]
    if (!section) return []
    if (SECTION_ONLY_APP_BAR.has(section)) return []

    const sectionPrefix = `/${section}`
    const entries = pageShortcutCatalog.filter((shortcut) => {
      return shortcut.path === sectionPrefix || shortcut.path.startsWith(`${sectionPrefix}/`)
    })

    const effectivePermissions = getUserPermissions?.()
    const canAccessPath = (path: string) => {
      const target = getNavigationPermissionTarget(path)
      if (target.alwaysVisible) return true
      if (target.sectionKey && sidebarVisibility[target.sectionKey] === false) return false
      if (target.moduleKey && layout.disabledModules.has(target.moduleKey as ModuleKey)) return false
      if (target.sectionKey === "supply" && !layout.enabledFeatures.has("supply")) return false
      if (companyState?.loading) return true
      if (!target.moduleKey) return true
      if (!target.pageKey) {
        const modulePermissions = (effectivePermissions as any)?.modules?.[target.moduleKey]
        if (!modulePermissions) return false
        return Object.values(modulePermissions).some((page: any) => Boolean(page?.view))
      }
      return hasPermission(target.moduleKey, target.pageKey, "view")
    }

    const byPath = new Map<string, any>()
    entries
      .filter((e) => canAccessPath(e.path))
      .forEach((entry) => {
        if (!byPath.has(entry.path)) byPath.set(entry.path, entry)
      })

    // Ensure current route is always selectable, even if missing from catalog.
    if (!byPath.has(location.pathname)) {
      byPath.set(location.pathname, { key: `page:current:${location.pathname}`, label: pageInfo.title, path: location.pathname })
    }

    const list = Array.from(byPath.values())
    list.sort((a: any, b: any) => {
      const fa = isFavorite?.(a) ? 1 : favorites.some((f) => f.path === a.path) ? 1 : 0
      const fb = isFavorite?.(b) ? 1 : favorites.some((f) => f.path === b.path) ? 1 : 0
      if (fa !== fb) return fb - fa
      return String(a.label || "").localeCompare(String(b.label || ""), "en", { sensitivity: "base" })
    })
    return list
  }, [location.pathname, pageInfo.title, favorites, getUserPermissions, hasPermission, isFavorite, layout, companyState?.loading, sidebarVisibility])


  // Don't show the full app bar on auth pages
  if (isAuthPage) {
    return (
      <AppBar
        position="fixed"
        sx={{
          zIndex: theme.zIndex.appBar,
          boxShadow: 1,
          backgroundColor: themeConfig.brandColors.navy,
          color: themeConfig.brandColors.offWhite,
          borderRadius: 0,
          transition: theme.transitions.create(["margin", "width"], {
            easing: theme.transitions.easing.sharp,
            duration: theme.transitions.duration.leavingScreen,
          }),
          // Auth pages use full width
          width: '100%',
          marginLeft: 0,
        }}
      >
        <Toolbar>
          <Box sx={{ display: "flex", alignItems: "center" }}>
            <Inventory
              sx={{
                mr: 1,
                animation: "spin 2s infinite ease-in-out",
              }}
            />
            <Typography variant="h6" component="h1" sx={{ fontWeight: "bold" }}>
              1 Stop
            </Typography>
          </Box>
          <Box sx={{ flexGrow: 1 }} />
          <IconButton color="inherit" onClick={toggleDarkMode}>
            {darkMode ? <LightMode /> : <DarkMode />}
          </IconButton>
        </Toolbar>
      </AppBar>
    )
  }

  return (
    <>
      <Snackbar
        open={newNotificationToast.open}
        autoHideDuration={3500}
        onClose={() => setNewNotificationToast((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        sx={{
          mt: { xs: 7, sm: 8 },
          "& .MuiPaper-root": { borderRadius: 2 },
        }}
        message={
          <Box sx={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 800, lineHeight: 1.2 }}>
              {newNotificationToast.title}
            </Typography>
            {newNotificationToast.message ? (
              <Typography
                variant="caption"
                sx={{ opacity: 0.9, lineHeight: 1.2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
              >
                {newNotificationToast.message}
              </Typography>
            ) : null}
          </Box>
        }
        onClick={() => {
          if (newNotificationToast.id && canEditNotificationsPanel) markAsRead(newNotificationToast.id)
          if (newNotificationToast.path) navigate(newNotificationToast.path)
          setNewNotificationToast((prev) => ({ ...prev, open: false }))
        }}
      />

      <AppBar
        position="fixed"
        sx={{
          zIndex: (t) => t.zIndex.drawer + 1,
          boxShadow: "none",
          backgroundColor: themeConfig.brandColors.navy,
          color: themeConfig.brandColors.offWhite,
          borderRadius: 0,
          width: "100%",
          left: 0,
          right: 0,
          marginLeft: 0,
        }}
      >
        {toggleSidebar ? (
          <Box
            component="button"
            type="button"
            aria-label={
              isMobile ? "Open navigation menu" : sidebarOpen ? "Collapse sidebar" : "Expand sidebar"
            }
            onClick={toggleSidebar}
            sx={{
              ...plainChromeIconButtonSx,
              ...sidebarNavIconSx(theme),
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              height: "100%",
              color: "inherit",
              cursor: "pointer",
              zIndex: 1,
              "&:focus-visible": {
                outline: `2px solid ${themeConfig.brandColors.offWhite}`,
                outlineOffset: -2,
              },
            }}
          >
            <MenuIcon />
          </Box>
        ) : null}

        <Toolbar
          disableGutters={Boolean(toggleSidebar)}
          sx={{
            gap: 1.25,
            minHeight: appBarTopSx,
            pl: toggleSidebar ? `${sidebarIconRailDimensions.width}px` : { xs: 1.5, sm: 2 },
            pr: { xs: 1.5, sm: 2 },
          }}
        >
        <Box
          component="img"
          src={logoSrc}
          alt="1 Stop"
          sx={{
            width: 36,
            height: 36,
            objectFit: "contain",
            flexShrink: 0,
            display: "block",
            ml: 0,
            mr: 1.5,
          }}
          onError={(e) => {
            const img = e.currentTarget as HTMLImageElement
            img.src = logoSrc
          }}
        />

        <Box sx={{ display: "flex", alignItems: "center", minWidth: 0, flex: 1 }}>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              minWidth: 0,
              "& > svg": {
                animation:
                  location.pathname === "/"
                    ? "bounce 2s infinite ease-in-out"
                    : location.pathname.includes("/Stock")
                      ? "pulse 2s infinite ease-in-out"
                      : location.pathname.includes("/POS")
                        ? "spin 3s infinite linear"
                        : location.pathname.includes("/HR")
                          ? "pulse 2s infinite ease-in-out"
                          : location.pathname.includes("/Bookings")
                            ? "bounce 2s infinite ease-in-out"
                            : location.pathname.includes("/Finance")
                              ? "pulse 1.5s infinite ease-in-out"
                              : "none",
              },
            }}
          >
            {pageInfo.icon}
          </Box>
          {sectionPages.length > 0 ? (
            (() => {
              const pathSegments = location.pathname.split("/").filter(Boolean)
              const section = pathSegments[0] || ""
              const sectionLabel = formatRouteTitle(section)
              const selectedPath = sectionPages.some((p: any) => p.path === location.pathname)
                ? location.pathname
                : sectionPages[0]?.path
              const selectedLabel = sectionPages.find((p: any) => p.path === selectedPath)?.label || pageInfo.title

              return (
                <Box sx={{ display: "flex", alignItems: "center", ml: 1, minWidth: 0 }}>
                  <Typography
                    variant="subtitle1"
                    component="div"
                    sx={{ fontWeight: 500, whiteSpace: "nowrap", lineHeight: 1.2, mr: 0.5 }}
                  >
                    {sectionLabel} -
                  </Typography>
                  <FormControl
                    variant="standard"
                    sx={{
                      minWidth: 0,
                      width: "fit-content",
                      maxWidth: 360,
                      flex: "0 1 auto",
                    }}
                  >
                    <Select
                      value={selectedPath}
                      onChange={(e) => {
                        const next = String(e.target.value)
                        if (next && next !== location.pathname) navigate(next)
                      }}
                      IconComponent={ArrowDropDown as any}
                      disableUnderline
                      renderValue={() => (
                        <Box sx={{ display: "flex", alignItems: "center", minWidth: 0 }}>
                          <Typography
                            variant="subtitle1"
                            component="span"
                            sx={{
                              fontWeight: 500,
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              maxWidth: 320,
                              lineHeight: 1.2,
                            }}
                          >
                            {selectedLabel}
                          </Typography>
                        </Box>
                      )}
                      sx={{
                        color: "inherit",
                        width: "fit-content",
                        maxWidth: "100%",
                        "& .MuiSelect-select": {
                          display: "inline-flex",
                          alignItems: "center",
                          width: "auto !important",
                          maxWidth: "100%",
                          minWidth: 0,
                          pr: "22px !important",
                          py: 0,
                          minHeight: "unset",
                        },
                        "& .MuiSelect-icon": {
                          color: "inherit",
                          right: 0,
                        },
                      }}
                      MenuProps={{ PaperProps: { sx: { minWidth: 280, maxHeight: 420 } } }}
                    >
                      {sectionPages.map((option: any) => (
                        <MenuItem key={option.path} value={option.path}>
                          {option.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Box>
              )
            })()
          ) : (
            <Typography
              variant="subtitle1"
              component="h1"
              sx={{
                ml: 1,
                lineHeight: 1.2,
              }}
            >
              {pageInfo.title}
            </Typography>
          )}
        </Box>

        <Box sx={{ flexGrow: 1 }} />

        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
          {state && coreContextsReady && (
            <Box sx={{ display: { xs: "none", md: "flex" }, gap: 1 }}>
              <LocationSelector />
            </Box>
          )}

          {isAdminDemo && (
            <Tooltip title="Reset demo data to default">
              <IconButton color="inherit" onClick={() => setDemoResetOpen(true)}>
                <RestartAlt />
              </IconButton>
            </Tooltip>
          )}

          <IconButton color="inherit" onClick={toggleDarkMode}>
            {darkMode ? <LightMode /> : <DarkMode />}
          </IconButton>

          <IconButton
            color="inherit"
            disabled={!canViewNotificationsPanel}
            onClick={(e) => setNotificationsAnchor(e.currentTarget)}
          >
            <Badge badgeContent={notificationsState.unreadCount} color="error">
              <Notifications />
            </Badge>
          </IconButton>
          <Popover
            anchorEl={notificationsAnchor}
            open={Boolean(notificationsAnchor)}
            onClose={() => setNotificationsAnchor(null)}
            disableScrollLock
            anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            transformOrigin={{ vertical: "top", horizontal: "right" }}
            PaperProps={{
              sx: {
                width: { xs: "calc(100vw - 16px)", sm: "auto" },
                minWidth: { xs: "calc(100vw - 16px)", sm: 320 },
                maxWidth: { xs: "calc(100vw - 16px)", sm: "min(100%, calc(100vw - 24px))", md: 380 },
                maxHeight: "min(520px, calc(100vh - 96px))",
                borderRadius: 2,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
              },
            }}
          >
            <Box
              sx={{
                display: "flex",
                flexDirection: "column",
                width: "100%",
                overflow: "hidden",
              }}
            >
            <Box
              onClick={(e) => e.stopPropagation()}
              sx={{
                flexShrink: 0,
                borderBottom: `1px solid ${theme.palette.divider}`,
                py: 0.25,
              }}
            >
              <Tabs
                value={notificationTab}
                onChange={(_, value) => setNotificationTab(value)}
                variant="fullWidth"
                sx={{
                  minHeight: 38,
                  "& .MuiTab-root": {
                    minHeight: 38,
                    px: 1,
                    fontSize: "0.72rem",
                    fontWeight: 800,
                    color: "text.secondary",
                    textTransform: "none",
                  },
                  "& .Mui-selected": {
                    color: themeConfig.brandColors.navy,
                  },
                }}
              >
                <Tab label="All" value="all" />
                <Tab label="Notifications" value="notifications" />
                <Tab label="AI Insights" value="insights" />
              </Tabs>
            </Box>
            <Box
              component="div"
              role="list"
              aria-label="Notifications"
              sx={{
                // Fixed viewport height so overflow-y always applies (flex + maxHeight alone is
                // unreliable inside an absolutely positioned Popover paper).
                height: "min(340px, max(160px, calc(100vh - 240px)))",
                flexShrink: 0,
                overflowY: "auto",
                overflowX: "hidden",
                overscrollBehavior: "contain",
                WebkitOverflowScrolling: "touch",
                touchAction: "pan-y",
                py: 0.25,
              }}
            >
              {popupNotifications.length === 0 ? (
              <Box sx={{ py: 2, px: 1.5 }}>
                <Typography variant="body2" fontWeight={600}>
                  {notificationTab === "insights" ? "No AI insights" : "No notifications"}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.5 }}>
                  {"You're all caught up."}
                </Typography>
              </Box>
            ) : (
              popupNotifications.slice(0, 40).map((notification) => {
                const routeParts = getNotificationRouteParts(notification)
                const section = routeParts.section
                const action = getNotificationActionLabel(notification)
                const message = String(notification.message || notification.title || "").trim()
                const userLabel = getNotificationUserLabel(notification)
                const timeLabel = formatNotificationTime(notification)
                return (
                  <ListItemButton
                    key={notification.id}
                    role="listitem"
                    sx={{
                      alignItems: "center",
                      bgcolor: notification.read ? "transparent" : "action.hover",
                      cursor: "pointer",
                      px: { xs: 1, sm: 1.25 },
                      py: { xs: 0.65, sm: 0.75 },
                      whiteSpace: "normal",
                      borderBottom: `1px solid ${theme.palette.divider}`,
                      borderRadius: 0,
                    }}
                    onClick={() => {
                      const target = inferNotificationTargetPath(notification)
                      if (canEditNotificationsPanel) markAsRead(notification.id)
                      if (target) {
                        setNotificationsAnchor(null)
                        navigate(target)
                      }
                    }}
                  >
                    <Box sx={{ width: "100%", minWidth: 0 }}>
                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns: {
                            xs: "minmax(0, 1fr) auto 12px",
                            md: "minmax(0, 1fr) auto auto 12px",
                          },
                          alignItems: "center",
                          columnGap: { xs: 0.6, sm: 0.7 },
                          rowGap: { xs: 0.35, sm: 0 },
                          minWidth: 0,
                          width: "100%",
                        }}
                      >
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.7, minWidth: 0 }}>
                        <Box sx={{ display: "flex", alignItems: "center", flex: "0 0 auto" }}>
                          {getNotificationSectionIcon(notification)}
                        </Box>
                        <Typography
                          variant="body2"
                          sx={{
                            color: themeConfig.brandColors.navy,
                            fontWeight: notification.read ? 600 : 800,
                            fontSize: "0.82rem",
                            minWidth: 0,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            lineHeight: 1.25,
                            maxWidth: 110,
                          }}
                        >
                          {section}
                        </Typography>
                        <Typography
                          variant="body2"
                          sx={{
                            color: themeConfig.brandColors.navy,
                            fontWeight: notification.read ? 600 : 800,
                            fontSize: "0.82rem",
                            minWidth: 0,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            lineHeight: 1.25,
                          }}
                        >
                          {action}
                        </Typography>
                      </Box>
                      <Typography
                        variant="body2"
                        sx={{
                          color: "text.secondary",
                          fontSize: "0.8rem",
                          minWidth: 0,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                          lineHeight: 1.25,
                          display: { xs: "none", md: "block" },
                          justifySelf: "end",
                          maxWidth: 140,
                        }}
                      >
                        {userLabel}
                      </Typography>
                      <Typography
                        variant="body2"
                        sx={{
                          color: "text.secondary",
                          fontSize: "0.8rem",
                          justifySelf: "end",
                          whiteSpace: "nowrap",
                          minWidth: 70,
                          lineHeight: 1.25,
                        }}
                      >
                        {timeLabel}
                      </Typography>
                      <Box
                        component="span"
                        aria-hidden={notification.read ? true : undefined}
                        aria-label={notification.read ? undefined : "Unread"}
                        title={notification.read ? undefined : "Unread"}
                        sx={{
                          justifySelf: "center",
                          alignSelf: "center",
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          flexShrink: 0,
                          bgcolor: notification.read ? "transparent" : themeConfig.brandColors.navy,
                          boxShadow: notification.read ? "none" : "0 0 0 1px rgba(255,255,255,0.35) inset",
                        }}
                      />
                      </Box>
                      {message && (
                        <Typography
                          variant="caption"
                          sx={{
                            display: "block",
                            mt: 0.35,
                            pl: 1.75,
                            color: "text.secondary",
                            lineHeight: 1.25,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {message}
                        </Typography>
                      )}
                      {isAiInsightNotification(notification) && (
                        <Box sx={{ display: "flex", gap: 1, mt: 0.75, pl: 1.75 }} onClick={(event) => event.stopPropagation()}>
                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() => {
                              recordInsightFeedback(notification, "accepted")
                              if (canEditNotificationsPanel) markAsRead(notification.id)
                            }}
                          >
                            Accept
                          </Button>
                          <Button
                            size="small"
                            color="inherit"
                            onClick={() => {
                              recordInsightFeedback(notification, "dismissed")
                              if (canDeleteNotificationsPanel) {
                                deleteNotification(notification.id)
                              } else if (canEditNotificationsPanel) {
                                markAsRead(notification.id)
                              }
                            }}
                          >
                            Dismiss
                          </Button>
                        </Box>
                      )}
                    </Box>
                  </ListItemButton>
                )
              })
            )}
            </Box>
            <Divider sx={{ flexShrink: 0 }} />
            <Box
              sx={{
                flexShrink: 0,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 1,
                px: 1.5,
                py: 1,
                bgcolor: "background.paper",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <Button
                size="small"
                variant="contained"
                fullWidth
                onClick={(e) => {
                  e.stopPropagation()
                  setNotificationsAnchor(null)
                  navigate("/Notifications")
                }}
                sx={{
                  maxWidth: 320,
                  minHeight: 36,
                  textTransform: "none",
                  fontWeight: 600,
                  fontSize: "0.8rem",
                  bgcolor: themeConfig.brandColors.navy,
                  color: themeConfig.brandColors.offWhite,
                  "&:hover": { bgcolor: themeConfig.colors.primary.light },
                }}
              >
                View all notifications
              </Button>
              <Box
                sx={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  alignItems: "center",
                  gap: 1,
                  width: "100%",
                  maxWidth: 320,
                }}
              >
                <Button
                  size="small"
                  variant="outlined"
                  disabled={!canEditNotificationsPanel || notificationsState.unreadCount === 0}
                  onClick={async (e) => {
                    e.stopPropagation()
                    await markAllAsRead()
                  }}
                  sx={{
                    flex: "1 1 45%",
                    minWidth: 120,
                    minHeight: 34,
                    textTransform: "none",
                    fontWeight: 600,
                    fontSize: "0.8rem",
                    color: themeConfig.brandColors.navy,
                    borderColor: alpha(themeConfig.brandColors.navy, 0.35),
                  }}
                >
                  Mark read
                </Button>
                <Button
                  size="small"
                  variant="outlined"
                  color="error"
                  disabled={!canDeleteNotificationsPanel || notificationsState.notifications.length === 0}
                  onClick={async (e) => {
                    e.stopPropagation()
                    await deleteAllNotifications()
                  }}
                  sx={{
                    flex: "1 1 45%",
                    minWidth: 120,
                    minHeight: 34,
                    textTransform: "none",
                    fontWeight: 600,
                    fontSize: "0.8rem",
                  }}
                >
                  Clear
                </Button>
              </Box>
            </Box>
            </Box>
          </Popover>
        </Box>
        </Toolbar>
        {!companyState.companyID && (
          <Box sx={{ px: 2, pb: 1 }}>
            <Alert severity="info">Select a company to get started.</Alert>
          </Box>
        )}
      </AppBar>

      <Dialog open={demoResetOpen} onClose={() => (demoResetting ? null : setDemoResetOpen(false))}>
        <DialogTitle>Reset demo data?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            This discards every change made to the demo workspace today across all sites and restores
            the default demo setup. This cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDemoResetOpen(false)} disabled={demoResetting}>
            Cancel
          </Button>
          <Button onClick={handleDemoReset} color="warning" variant="contained" disabled={demoResetting}>
            {demoResetting ? "Resetting…" : "Reset"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}

export default GlobalAppBar
