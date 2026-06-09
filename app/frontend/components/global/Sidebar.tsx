"use client"

import { useLocation, Link as RouterLink, useNavigate } from "react-router-dom"
import {
  Box,
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Divider,
  IconButton,
  Tooltip,
  Avatar,
  Typography,
  useTheme,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import {
  Dashboard as DashboardIcon,
  Inventory as InventoryIcon,
  People as PeopleIcon,
  CalendarMonth as CalendarIcon,
  ShoppingCart as ShoppingCartIcon,
  LocalShipping as LocalShippingIcon,
  Message as MessageIcon,
  Settings as SettingsIcon,
  Logout as LogoutIcon,
  AttachMoney as AttachMoneyIcon,
  Business as BusinessIcon,
  Calculate as CalculatorIcon,
  SmartToy as AssistantIcon,
  Star as StarIcon,
  History as HistoryIcon,
  BugReport as BugReportIcon,
} from "@mui/icons-material"
import { useSettings } from "../../../backend/context/SettingsContext"
import { useCompany } from "../../../backend/context/CompanyContext"
import { Suspense, lazy, useMemo, useState, useEffect, useRef } from "react"
import { useCalculator } from "../../../backend/context/CalculatorContext"
import { useAssistant } from "../../../backend/context/AssistantContext"
import { logout } from "../../../backend/functions/Settings"
import { getCompanyLayout, type ModuleKey } from "../../layouts/companyLayout"
import { themeConfig } from "../../../theme/AppTheme"
import { useWorkspaceNavigation } from "../../context/WorkspaceNavigationContext"
import { preloadForPathname } from "../../utils/preloadAppRoutes"
import {
  APP_BAR_HEIGHT,
  appBarTopSx,
  SIDEBAR_LABEL_FADE_MS,
  SIDEBAR_NAV,
  SIDEBAR_TRANSITION_MS,
  SIDEBAR_WIDTH,
  sidebarNavIconSx,
} from "../../constants/layoutChrome"

const BugReportWidget = lazy(() => import("./BugReportWidget"))

const navigationItems: Array<{
  name: string
  icon: any
  path: string
  moduleKey?: string
  always?: boolean
}> = [
  { name: "Dashboard", icon: DashboardIcon, path: "/Dashboard", moduleKey: "dashboard" },
  { name: "Stock", icon: InventoryIcon, path: "/Stock", moduleKey: "stock" },
  { name: "HR", icon: PeopleIcon, path: "/HR", moduleKey: "hr" },
  { name: "Bookings", icon: CalendarIcon, path: "/Bookings", moduleKey: "bookings" },
  { name: "POS", icon: ShoppingCartIcon, path: "/POS", moduleKey: "pos" },
  { name: "Finance", icon: AttachMoneyIcon, path: "/Finance", moduleKey: "finance" },
  // Supplier-only section (driven by layout feature flags)
  { name: "Supply", icon: LocalShippingIcon, path: "/Supply", always: true },
  { name: "Messenger", icon: MessageIcon, path: "/Messenger", moduleKey: "messenger" },
  { name: "Company", icon: BusinessIcon, path: "/Company", moduleKey: "company" },
  { name: "Settings", icon: SettingsIcon, path: "/Settings", always: true },
]

const bottomNavigationItems = [
  { name: "Calculator", icon: CalculatorIcon, path: "#", action: "openCalculator" },
  { name: "Assistant", icon: AssistantIcon, path: "#", action: "openAssistant" },
]

const workspacePanelItems = [
  { name: "Favorites", icon: StarIcon, panel: "favorites" as const },
  { name: "Recents", icon: HistoryIcon, panel: "recents" as const },
]

const navigationSectionByPath: Record<
  string,
  "dashboard" | "stock" | "hr" | "bookings" | "pos" | "finance" | "supply" | "messenger" | "company" | "settings"
> = {
  "/Dashboard": "dashboard",
  "/Stock": "stock",
  "/HR": "hr",
  "/Bookings": "bookings",
  "/POS": "pos",
  "/Finance": "finance",
  "/Supply": "supply",
  "/Messenger": "messenger",
  "/Company": "company",
  "/Settings": "settings",
}


interface SidebarProps {
  open: boolean
}

const Sidebar = ({ open }: SidebarProps) => {
  const theme = useTheme()
  const location = useLocation()
  const navigate = useNavigate()
  const { state } = useSettings()
  const { getUserPermissions, state: companyState } = useCompany()
  const { openAssistant } = useAssistant()
  const { activePanel, togglePanel } = useWorkspaceNavigation()
  const layout = useMemo(() => getCompanyLayout(companyState?.company?.companyType), [companyState?.company?.companyType])
  const isSuperAdmin = Boolean((state.user as any)?.isAdmin)
  const isAdminStaff = Boolean((state.user as any)?.adminStaff?.active)
  const supportViewMode = (() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem("supportViewMode") === "true"
    } catch {
      return false
    }
  })()

  const drawerWidth = open ? SIDEBAR_WIDTH.expanded : SIDEBAR_WIDTH.collapsed
  const iconRailWidth = SIDEBAR_WIDTH.collapsed
  const { openCalculator } = useCalculator()
  const sidebarEase = theme.transitions.easing.sharp
  const sidebarTransition = theme.transitions.create("width", {
    duration: SIDEBAR_TRANSITION_MS,
    easing: sidebarEase,
  })
  const labelTransition = theme.transitions.create("opacity", {
    duration: SIDEBAR_LABEL_FADE_MS,
    easing: sidebarEase,
  })

  const navItemTextSx = {
    flex: open ? "1 1 auto" : "0 0 0px",
    minWidth: 0,
    maxWidth: open ? drawerWidth - iconRailWidth : 0,
    m: 0,
    pl: 0,
    opacity: open ? 1 : 0,
    overflow: "hidden",
    transition: labelTransition,
    "& .MuiListItemText-primary": {
      fontSize: theme.typography.pxToRem(SIDEBAR_NAV.labelFontSizePx),
      fontWeight: SIDEBAR_NAV.labelFontWeight,
      fontFamily: theme.typography.fontFamily,
      lineHeight: 1.4,
      whiteSpace: "nowrap",
      overflow: "hidden",
      textOverflow: "ellipsis",
    },
  }

  const navItemIconSx = {
    ...sidebarNavIconSx(theme),
    color: themeConfig.brandColors.offWhite,
  }

  const navItemButtonSx = {
    minHeight: SIDEBAR_NAV.itemMinHeightPx,
    justifyContent: "flex-start",
    alignItems: "center",
    px: 0,
    overflow: "hidden",
    "&.Mui-selected": {
      backgroundColor: alpha(themeConfig.brandColors.offWhite, 0.15),
      "&:hover": {
        backgroundColor: alpha(themeConfig.brandColors.offWhite, 0.25),
      },
    },
    "&:hover": {
      backgroundColor: alpha(themeConfig.brandColors.offWhite, 0.1),
    },
  }

  const [userProfile, setUserProfile] = useState<{
    firstName: string
    lastName: string
    email?: string
  } | undefined>(undefined)

  const [loadingProfile, setLoadingProfile] = useState(true)
  const [bugReportOpen, setBugReportOpen] = useState(false)
  const preloadTimersRef = useRef<Record<string, number>>({})


  // Set user profile synchronously (no loading delays)
  useEffect(() => {
    if (!state.auth.uid) {
      setUserProfile(undefined)
      setLoadingProfile(false)
      return
    }

    // Don't update profile during loading to prevent flashing
    if (state.loading) {
      return
    }

    let firstName = "User"
    let lastName = ""
    let email = state.auth.email || ""

    // Priority 1: Personal settings (most reliable)
    if (state.settings?.personal?.firstName && state.settings?.personal?.lastName) {
      firstName = state.settings.personal.firstName
      lastName = state.settings.personal.lastName
      email = state.user?.email || state.auth.email || ""
    }
    // Priority 2: User object properties
    else if (state.user) {
      const userWithNames = state.user as any
      if (userWithNames.firstName && userWithNames.lastName) {
        firstName = userWithNames.firstName
        lastName = userWithNames.lastName
        email = state.user.email || state.auth.email || ""
      }
      // Priority 3: Display name parsing
      else if (state.user.displayName) {
        const nameParts = state.user.displayName.split(' ')
        firstName = nameParts[0] || "User"
        lastName = nameParts.slice(1).join(' ') || ""
        email = state.user.email || state.auth.email || ""
      }
      // Priority 4: Auth display name
      else if (state.auth.displayName) {
        const nameParts = state.auth.displayName.split(' ')
        firstName = nameParts[0] || "User"
        lastName = nameParts.slice(1).join(' ') || ""
      }
      // Priority 5: Email username
      else if (state.user.email) {
        firstName = state.user.email.split('@')[0] || "User"
        email = state.user.email
      }
    }
    // Priority 6: Auth display name fallback
    else if (state.auth.displayName) {
      const nameParts = state.auth.displayName.split(' ')
      firstName = nameParts[0] || "User"
      lastName = nameParts.slice(1).join(' ') || ""
    }

    // Set profile immediately (no async delays)
    setUserProfile({
      firstName,
      lastName,
      email
    })
    setLoadingProfile(false)
  }, [state.auth.uid, state.settings?.personal?.firstName, state.settings?.personal?.lastName, state.user?.displayName, state.auth.displayName, state.user?.email, state.auth.email, state.loading])

  // Don't show sidebar on auth pages
  if (
    location.pathname === "/Login" ||
    location.pathname === "/Register" ||
    location.pathname === "/ResetPassword"
  ) {
    return null
  }

  const handleSignOut = async () => {
    try {
      // Fix nullable type issues by providing empty string fallbacks
      await logout()
      navigate("/Login")
    } catch (error) {
      console.error("Error logging out", error)
    }
  }

  const visibleNavigationItems = useMemo(() => {
    const baseItems = navigationItems.filter((item) => {
      // Hide Supply if the feature isn't enabled for this layout (keeps hospitality unchanged).
      if (item.path === "/Supply") return layout.enabledFeatures.has("supply")
      return true
    })

    // Apply company layout restrictions first (independent of permissions/support view).
    const layoutFiltered = baseItems.filter((item) => {
      if (!item.moduleKey) return true
      return !layout.disabledModules.has(item.moduleKey as ModuleKey)
    })

    // Super-admins see everything always.
    if (isSuperAdmin) return layoutFiltered

    // Admin staff see everything only in support view mode.
    if (isAdminStaff && supportViewMode) return layoutFiltered

    const effective = getUserPermissions?.()
    const modules = (effective as any)?.modules || {}

    const canSeeModule = (moduleKey?: string) => {
      if (!moduleKey) return true
      // While company is still loading permissions, avoid hiding menu to prevent UI "popping".
      if (companyState?.loading) return true
      const mod = modules?.[moduleKey]
      if (!mod) return false
      return Object.values(mod).some((page: any) => Boolean(page?.view))
    }

    const permissionFiltered = layoutFiltered.filter((item) => item.always || canSeeModule(item.moduleKey))
    const sidebarSections = (state.settings?.preferences as any)?.sidebarSections || {}

    // User-configured sidebar visibility from Settings > Navigation.
    return permissionFiltered.filter((item) => {
      const sectionKey = navigationSectionByPath[item.path]
      if (!sectionKey) return true
      const enabled = sidebarSections[sectionKey]
      return enabled !== false
    })
  }, [getUserPermissions, companyState?.loading, isSuperAdmin, isAdminStaff, supportViewMode, layout, state.settings?.preferences])

  const preloadNavTarget = (path: string) => {
    if (typeof window === "undefined") return
    if (preloadTimersRef.current[path]) return

    preloadTimersRef.current[path] = window.setTimeout(() => {
      delete preloadTimersRef.current[path]
      const w = window as any
      if (typeof w.requestIdleCallback === "function") {
        w.requestIdleCallback(() => preloadForPathname(path), { timeout: 900 })
        return
      }
      preloadForPathname(path)
    }, 90)
  }

  useEffect(() => {
    return () => {
      Object.values(preloadTimersRef.current).forEach((timerId) => window.clearTimeout(timerId))
      preloadTimersRef.current = {}
    }
  }, [])

  const handleOpenProfile = () => {
    navigate("/Settings/Personal")
  }

  const userInitials =
    loadingProfile || !userProfile
      ? "U"
      : `${userProfile.firstName.charAt(0)}${userProfile.lastName ? userProfile.lastName.charAt(0) : ""}`

  const userDisplayName = loadingProfile
    ? "Loading..."
    : userProfile
      ? `${userProfile.firstName}${userProfile.lastName ? ` ${userProfile.lastName}` : ""}`
      : "Profile"

  return (
    <Drawer
      variant="permanent"
      sx={{
        width: drawerWidth,
        flexShrink: 0,
        zIndex: theme.zIndex.drawer,
        transition: sidebarTransition,
        "& .MuiDrawer-paper": {
          width: drawerWidth,
          boxSizing: "border-box",
          borderRadius: 0,
          borderRight: "none",
          borderTop: "none",
          zIndex: theme.zIndex.drawer,
          top: appBarTopSx,
          height: { xs: `calc(100% - ${APP_BAR_HEIGHT.xs}px)`, sm: `calc(100% - ${APP_BAR_HEIGHT.sm}px)` },
          position: "fixed",
          transition: sidebarTransition,
          backgroundColor: themeConfig.brandColors.navy,
          color: themeConfig.brandColors.offWhite,
          overflowX: "hidden",
          display: "flex",
          flexDirection: "column",
        },
      }}
    >
      <List sx={{ flexGrow: 1, pt: 1 }}>
        {visibleNavigationItems.map((item) => {
          const isActive =
            location.pathname === item.path ||
            (item.path !== "/" && location.pathname.startsWith(`${item.path}/`))

          return (
            <ListItem disablePadding key={item.name}>
              <Tooltip title={open ? "" : item.name} placement="right">
                <ListItemButton
                  component={RouterLink}
                  to={item.path}
                  onMouseEnter={() => preloadNavTarget(item.path)}
                  onFocus={() => preloadNavTarget(item.path)}
                  // pointerdown fires before click, so the chunk + provider
                  // request races the React route transition instead of
                  // running after it. Critical for touch/keyboard users who
                  // never trigger the hover-based preload above.
                  onPointerDown={() => preloadForPathname(item.path)}
                  selected={isActive}
                  sx={navItemButtonSx}
                >
                  <ListItemIcon sx={navItemIconSx}>
                    <item.icon />
                  </ListItemIcon>
                  <ListItemText primary={item.name} sx={navItemTextSx} />
                </ListItemButton>
              </Tooltip>
            </ListItem>
          )
        })}

      </List>

      <Divider sx={{ backgroundColor: alpha(themeConfig.brandColors.offWhite, 0.1) }} />
      <List>
        {workspacePanelItems.map((item) => {
          const selected = activePanel === item.panel
          return (
            <ListItem key={item.name} disablePadding>
              <Tooltip title={open ? "" : item.name} placement="right">
                <ListItemButton
                  data-workspace-panel-trigger="true"
                  onClick={() => togglePanel(item.panel)}
                  selected={selected}
                  sx={navItemButtonSx}
                >
                  <ListItemIcon sx={navItemIconSx}>
                    <item.icon />
                  </ListItemIcon>
                  <ListItemText primary={item.name} sx={navItemTextSx} />
                </ListItemButton>
              </Tooltip>
            </ListItem>
          )
        })}
      </List>
      
      {/* Bottom Navigation Items */}
      <List>
        {bottomNavigationItems.map((item) => {
          return (
            <ListItem key={item.name} disablePadding>
              <Tooltip title={open ? "" : item.name} placement="right">
                <ListItemButton
                  component={item.action ? 'button' : RouterLink}
                  to={item.action ? undefined : item.path}
                  onClick={item.action === 'openCalculator' ? openCalculator : item.action === 'openAssistant' ? openAssistant : undefined}
                  sx={navItemButtonSx}
                >
                  <ListItemIcon sx={navItemIconSx}>
                    <item.icon />
                  </ListItemIcon>
                  <ListItemText primary={item.name} sx={navItemTextSx} />
                </ListItemButton>
              </Tooltip>
            </ListItem>
          )
        })}
      </List>
      
      <Divider sx={{ backgroundColor: alpha(themeConfig.brandColors.offWhite, 0.1) }} />
      <List sx={{ mt: "auto", pb: 0.5 }}>
        <ListItem disablePadding>
          <Tooltip title={open ? "" : "Report Bug"} placement="right">
            <ListItemButton onClick={() => setBugReportOpen(true)} sx={navItemButtonSx}>
              <ListItemIcon sx={navItemIconSx}>
                <BugReportIcon />
              </ListItemIcon>
              <ListItemText primary="Report Bug" sx={navItemTextSx} />
            </ListItemButton>
          </Tooltip>
        </ListItem>

        <ListItem disablePadding>
          <Tooltip title={open ? "" : userDisplayName} placement="right">
            <ListItemButton onClick={handleOpenProfile} sx={navItemButtonSx}>
              <ListItemIcon sx={navItemIconSx}>
                <Avatar
                  sx={{
                    width: SIDEBAR_NAV.avatarSizePx,
                    height: SIDEBAR_NAV.avatarSizePx,
                    fontSize: SIDEBAR_NAV.avatarFontSizeRem,
                    bgcolor: alpha(themeConfig.brandColors.offWhite, 0.2),
                    color: themeConfig.brandColors.offWhite,
                  }}
                >
                  {userInitials}
                </Avatar>
              </ListItemIcon>
              <ListItemText primary={userDisplayName} sx={navItemTextSx} />
            </ListItemButton>
          </Tooltip>
        </ListItem>

        <ListItem disablePadding>
          <Tooltip title={open ? "" : "Logout"} placement="right">
            <ListItemButton onClick={handleSignOut} sx={navItemButtonSx}>
              <ListItemIcon sx={navItemIconSx}>
                <LogoutIcon />
              </ListItemIcon>
              <ListItemText primary="Logout" sx={navItemTextSx} />
            </ListItemButton>
          </Tooltip>
        </ListItem>
      </List>
      {bugReportOpen ? (
        <Suspense fallback={null}>
          <BugReportWidget open={bugReportOpen} onClose={() => setBugReportOpen(false)} />
        </Suspense>
      ) : null}
    </Drawer>
  )
}

export default Sidebar
