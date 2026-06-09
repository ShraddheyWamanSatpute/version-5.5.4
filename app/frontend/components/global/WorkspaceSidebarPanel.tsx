"use client"

import React from "react"
import { useNavigate } from "react-router-dom"
import {
  AccountBalance,
  Business,
  CalendarMonth,
  Category,
  ChevronLeft,
  Contacts,
  CurrencyExchange,
  Dashboard,
  Delete,
  History,
  Inventory,
  LocalShipping,
  Message,
  People,
  PointOfSale,
  ReceiptLong,
  Rule,
  Settings,
  ShoppingCart,
  Star,
  StarBorder,
  Tune,
} from "@mui/icons-material"
import {
  Box,
  Divider,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Tooltip,
  Typography,
  useTheme,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import { themeConfig } from "../../../backend/context/AppTheme"
import { useCompany } from "../../../backend/context/CompanyContext"
import { useSettings } from "../../../backend/context/SettingsContext"
import { useWorkspaceNavigation } from "../../context/WorkspaceNavigationContext"
import { getCompanyLayout, type ModuleKey } from "../../layouts/companyLayout"
import {
  buildShortcutHref,
  formatWorkspaceFavoriteLabel,
  formatWorkspaceRecentDisplay,
  type WorkspaceShortcut,
  type WorkspaceShortcutIcon,
} from "../../utils/workspaceShortcuts"
import { getNavigationPermissionTarget, normalizeSidebarSectionVisibility } from "../../utils/workspaceNavigationVisibility"
import {
  appBarTopSx,
  plainChromeIconButtonSx,
  SIDEBAR_NAV,
  SIDEBAR_TRANSITION_MS,
  SIDEBAR_WIDTH,
} from "../../constants/layoutChrome"

interface WorkspaceSidebarPanelProps {
  drawerWidth: number
}

function getShortcutIcon(icon?: WorkspaceShortcutIcon) {
  switch (icon) {
    case "dashboard":
      return <Dashboard />
    case "finance":
    case "account":
    case "bank":
    case "budget":
      return <AccountBalance fontSize="small" />
    case "contact":
      return <Contacts fontSize="small" />
    case "currency":
      return <CurrencyExchange fontSize="small" />
    case "stock":
    case "product":
    case "stockCount":
    case "parLevel":
      return <Inventory fontSize="small" />
    case "purchaseOrder":
      return <ShoppingCart fontSize="small" />
    case "bill":
    case "invoice":
    case "journal":
      return <ReceiptLong fontSize="small" />
    case "rule":
      return <Rule fontSize="small" />
    case "transfer":
      return <Tune fontSize="small" />
    case "company":
      return <Business fontSize="small" />
    case "settings":
      return <Settings fontSize="small" />
    case "bookings":
      return <CalendarMonth fontSize="small" />
    case "hr":
      return <People fontSize="small" />
    case "messenger":
      return <Message fontSize="small" />
    case "pos":
      return <PointOfSale fontSize="small" />
    case "supply":
      return <LocalShipping fontSize="small" />
    case "favorites":
      return <Star fontSize="small" />
    case "recents":
      return <History fontSize="small" />
    default:
      return <Category fontSize="small" />
  }
}

function formatRecentTimestamp(timestamp?: number) {
  if (!timestamp) return ""
  return new Date(timestamp).toLocaleString()
}

function WorkspaceShortcutRow({
  shortcut,
  favorite,
  onToggleFavorite,
  onRemoveRecent,
  onOpen,
  mode,
  isNarrow,
  iconRailWidth,
}: {
  shortcut: WorkspaceShortcut
  favorite: boolean
  onToggleFavorite: (shortcut: WorkspaceShortcut) => void
  onRemoveRecent?: (shortcut: WorkspaceShortcut) => void
  onOpen: (shortcut: WorkspaceShortcut) => void
  mode: "favorites" | "recents"
  isNarrow: boolean
  iconRailWidth: number
}) {
  const theme = useTheme()
  const label =
    mode === "recents" ? formatWorkspaceRecentDisplay(shortcut) : formatWorkspaceFavoriteLabel(shortcut)
  const navItemIconSx = {
    minWidth: iconRailWidth,
    width: iconRailWidth,
    maxWidth: iconRailWidth,
    mr: 0,
    p: 0,
    justifyContent: "center",
    alignItems: "center",
    flexShrink: 0,
    color: themeConfig.brandColors.offWhite,
    "& .MuiSvgIcon-root": {
      fontSize: theme.typography.pxToRem(SIDEBAR_NAV.iconFontSizePx),
    },
  }
  const navItemButtonSx = {
    minHeight: SIDEBAR_NAV.itemMinHeightPx,
    justifyContent: "flex-start",
    alignItems: "center",
    px: 0,
    overflow: "hidden",
    "&:hover": {
      backgroundColor: alpha(themeConfig.brandColors.offWhite, 0.1),
    },
  }
  const plainIconSx = {
    ...plainChromeIconButtonSx,
    color: alpha(themeConfig.brandColors.offWhite, 0.72),
    "& .MuiSvgIcon-root": {
      fontSize: theme.typography.pxToRem(SIDEBAR_NAV.iconFontSizePx),
    },
  }

  const row = (
    <ListItemButton onClick={() => onOpen(shortcut)} sx={navItemButtonSx}>
      <ListItemIcon sx={navItemIconSx}>{getShortcutIcon(shortcut.icon)}</ListItemIcon>
      {!isNarrow ? (
        <>
          <ListItemText
            primary={label}
            secondary={
              mode === "recents"
                ? shortcut.recentAt
                  ? formatRecentTimestamp(shortcut.recentAt)
                  : shortcut.description
                : undefined
            }
            primaryTypographyProps={{
              fontWeight: SIDEBAR_NAV.labelFontWeight,
              fontSize: theme.typography.pxToRem(SIDEBAR_NAV.labelFontSizePx),
              color: themeConfig.brandColors.offWhite,
            }}
            secondaryTypographyProps={{
              fontSize: theme.typography.pxToRem(12),
              sx: { color: alpha(themeConfig.brandColors.offWhite, 0.7), mt: 0.25 },
            }}
            sx={{
              my: 0,
              flex: "1 1 auto",
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
            }}
          />
          {mode === "recents" ? (
            <Tooltip title="Remove from recents">
              <IconButton
                edge="end"
                size="small"
                disableRipple
                onClick={(event) => {
                  event.stopPropagation()
                  onRemoveRecent?.(shortcut)
                }}
                sx={{
                  ...plainIconSx,
                  mr: 0.5,
                  color: alpha(themeConfig.brandColors.offWhite, 0.72),
                }}
              >
                <Delete />
              </IconButton>
            </Tooltip>
          ) : (
            <Tooltip title={favorite ? "Remove from favorites" : "Add to favorites"}>
              <IconButton
                edge="end"
                size="small"
                disableRipple
                onClick={(event) => {
                  event.stopPropagation()
                  onToggleFavorite(shortcut)
                }}
                sx={{
                  ...plainIconSx,
                  mr: 0.5,
                  color: favorite ? theme.palette.warning.light : alpha(themeConfig.brandColors.offWhite, 0.72),
                }}
              >
                {favorite ? <Star /> : <StarBorder />}
              </IconButton>
            </Tooltip>
          )}
        </>
      ) : null}
    </ListItemButton>
  )

  return (
    <ListItem disablePadding>
      {isNarrow ? (
        <Tooltip title={label} placement="right">
          {row}
        </Tooltip>
      ) : (
        row
      )}
    </ListItem>
  )
}

const WorkspaceSidebarPanel: React.FC<WorkspaceSidebarPanelProps> = ({ drawerWidth }) => {
  const theme = useTheme()
  const iconRailWidth = SIDEBAR_WIDTH.collapsed
  const isNarrow = drawerWidth <= iconRailWidth
  const plainIconSx = {
    ...plainChromeIconButtonSx,
    color: themeConfig.brandColors.offWhite,
    "& .MuiSvgIcon-root": {
      fontSize: theme.typography.pxToRem(SIDEBAR_NAV.iconFontSizePx),
    },
  }
  const navigate = useNavigate()
  const { state: settingsState } = useSettings()
  const { getUserPermissions, hasPermission, state: companyState } = useCompany()
  const { activePanel, closePanel, favorites, isFavorite, recents, toggleFavorite, clearRecents, removeRecent } = useWorkspaceNavigation()
  const panelRef = React.useRef<HTMLDivElement | null>(null)
  const [displayPanel, setDisplayPanel] = React.useState<typeof activePanel>(activePanel)
  const isOpen = Boolean(activePanel)
  const layout = React.useMemo(
    () => getCompanyLayout(companyState?.company?.companyType),
    [companyState?.company?.companyType],
  )
  const effectivePermissions = getUserPermissions?.()
  const sidebarVisibility = React.useMemo(
    () => normalizeSidebarSectionVisibility((settingsState.settings?.preferences as any)?.sidebarSections),
    [settingsState.settings?.preferences],
  )
  const isSuperAdmin = Boolean((settingsState.user as any)?.isAdmin)
  const isAdminStaff = Boolean((settingsState.user as any)?.adminStaff?.active)
  const supportViewMode = (() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem("supportViewMode") === "true"
    } catch {
      return false
    }
  })()

  React.useEffect(() => {
    if (!activePanel) return

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as HTMLElement | null
      if (!target) return

      if (panelRef.current?.contains(target)) {
        return
      }

      if (target.closest("[data-workspace-panel-trigger]")) {
        return
      }

      closePanel()
    }

    document.addEventListener("mousedown", handlePointerDown)
    document.addEventListener("touchstart", handlePointerDown)

    return () => {
      document.removeEventListener("mousedown", handlePointerDown)
      document.removeEventListener("touchstart", handlePointerDown)
    }
  }, [activePanel, closePanel])

  React.useEffect(() => {
    if (activePanel) {
      setDisplayPanel(activePanel)
    }
  }, [activePanel])

  const canAccessShortcut = React.useCallback(
    (shortcut: WorkspaceShortcut) => {
      const target = getNavigationPermissionTarget(shortcut.path)

      if (target.alwaysVisible) {
        return true
      }

      if (target.sectionKey && sidebarVisibility[target.sectionKey] === false) {
        return false
      }

      if (target.moduleKey && layout.disabledModules.has(target.moduleKey as ModuleKey)) {
        return false
      }

      if (target.sectionKey === "supply" && !layout.enabledFeatures.has("supply")) {
        return false
      }

      if (isSuperAdmin || (isAdminStaff && supportViewMode)) {
        return true
      }

      if (companyState?.loading) {
        return true
      }

      if (!target.moduleKey) {
        return true
      }

      if (!target.pageKey) {
        const modulePermissions = (effectivePermissions as any)?.modules?.[target.moduleKey]
        if (!modulePermissions) return false
        return Object.values(modulePermissions).some((page: any) => Boolean(page?.view))
      }

      return hasPermission(target.moduleKey, target.pageKey, "view")
    },
    [companyState?.loading, effectivePermissions, hasPermission, isAdminStaff, isSuperAdmin, layout, sidebarVisibility, supportViewMode],
  )

  const panel = activePanel ?? displayPanel
  const title = panel === "recents" ? "Recents" : "Favorites"
  const items = React.useMemo(
    () => (panel === "recents" ? recents : favorites).filter(canAccessShortcut),
    [canAccessShortcut, favorites, panel, recents],
  )
  const emptyMessage =
    panel === "recents"
      ? "Leave a supported form open and switch pages to keep it here."
      : "Star pages or forms from Settings or Recents to build your shortlist."

  return (
    <Box
      ref={panelRef}
      data-workspace-panel-root="true"
        sx={{
          position: "fixed",
          top: appBarTopSx,
          left: drawerWidth,
          bottom: 0,
          width: { xs: `calc(100vw - ${drawerWidth}px)`, sm: drawerWidth },
          maxWidth: { xs: "100vw", sm: drawerWidth },
          zIndex: 10990,
          display: "flex",
          flexDirection: "column",
          borderRight: `1px solid ${alpha(themeConfig.brandColors.offWhite, 0.1)}`,
        backgroundColor: themeConfig.brandColors.navy,
        color: themeConfig.brandColors.offWhite,
        overflow: "hidden",
        opacity: isOpen ? 1 : 0,
        pointerEvents: isOpen ? "auto" : "none",
        boxShadow: isOpen ? `10px 0 28px ${alpha(theme.palette.common.black, 0.18)}` : "none",
        transition: theme.transitions.create(["left", "width", "max-width", "opacity"], {
          easing: theme.transitions.easing.sharp,
          duration: SIDEBAR_TRANSITION_MS,
        }),
      }}
    >
      {panel ? (
        <>
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              flexDirection: isNarrow ? "column" : "row",
              gap: isNarrow ? 0.5 : 0,
              minHeight: SIDEBAR_NAV.itemMinHeightPx,
              px: 0,
              py: isNarrow ? 1 : 0,
              overflow: "hidden",
              opacity: isOpen ? 1 : 0,
              transform: isOpen ? "translateX(0)" : "translateX(-10px)",
              transition: theme.transitions.create(["opacity", "transform"], {
                easing: theme.transitions.easing.easeInOut,
                duration: theme.transitions.duration.standard,
              }),
            }}
          >
            <Box
              sx={{
                width: iconRailWidth,
                minWidth: iconRailWidth,
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                flexShrink: 0,
                color: themeConfig.brandColors.offWhite,
              }}
            >
              {panel === "recents" ? (
                <History sx={{ fontSize: theme.typography.pxToRem(SIDEBAR_NAV.iconFontSizePx) }} />
              ) : (
                <Star sx={{ fontSize: theme.typography.pxToRem(SIDEBAR_NAV.iconFontSizePx) }} />
              )}
            </Box>
            {!isNarrow ? (
              <Typography
                sx={{
                  fontWeight: SIDEBAR_NAV.labelFontWeight,
                  fontSize: theme.typography.pxToRem(SIDEBAR_NAV.labelFontSizePx),
                  lineHeight: 1.4,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  flex: "1 1 auto",
                  minWidth: 0,
                }}
              >
                {title}
              </Typography>
            ) : null}
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 0.25,
                flexShrink: 0,
                ml: isNarrow ? 0 : "auto",
                width: isNarrow ? iconRailWidth : "auto",
              }}
            >
              {panel === "recents" && !isNarrow ? (
                <Tooltip title="Clear recents">
                  <IconButton onClick={() => clearRecents()} size="small" disableRipple sx={plainIconSx}>
                    <Delete />
                  </IconButton>
                </Tooltip>
              ) : null}

              <Tooltip title="Close panel">
                <IconButton onClick={closePanel} size="small" disableRipple sx={plainIconSx} aria-label="Close panel">
                  <ChevronLeft />
                </IconButton>
              </Tooltip>
            </Box>
          </Box>

          <Divider sx={{ backgroundColor: alpha(themeConfig.brandColors.offWhite, 0.1) }} />

          {items.length === 0 ? (
            <Box
              sx={{
                px: isNarrow ? 1 : 2,
                py: 3,
                opacity: isOpen ? 1 : 0,
                transform: isOpen ? "translateX(0)" : "translateX(-10px)",
                transition: theme.transitions.create(["opacity", "transform"], {
                  easing: theme.transitions.easing.easeInOut,
                  duration: theme.transitions.duration.standard,
                }),
              }}
            >
              {!isNarrow ? (
                <Typography variant="body2" sx={{ color: alpha(themeConfig.brandColors.offWhite, 0.72), lineHeight: 1.6 }}>
                  {emptyMessage}
                </Typography>
              ) : null}
            </Box>
          ) : (
            <List
              sx={{
                flexGrow: 1,
                overflowY: "auto",
                py: 0.5,
                opacity: isOpen ? 1 : 0,
                transform: isOpen ? "translateX(0)" : "translateX(-10px)",
                transition: theme.transitions.create(["opacity", "transform"], {
                  easing: theme.transitions.easing.easeInOut,
                  duration: theme.transitions.duration.standard,
                }),
              }}
            >
              {items.map((shortcut) => (
                <WorkspaceShortcutRow
                  key={shortcut.key}
                  shortcut={shortcut}
                  favorite={isFavorite(shortcut)}
                  onToggleFavorite={toggleFavorite}
                  onRemoveRecent={removeRecent}
                  onOpen={(selectedShortcut) => {
                    navigate(buildShortcutHref(selectedShortcut))
                    closePanel()
                  }}
                  mode={panel === "recents" ? "recents" : "favorites"}
                  isNarrow={isNarrow}
                  iconRailWidth={iconRailWidth}
                />
              ))}
            </List>
          )}
        </>
      ) : null}
    </Box>
  )
}

export default WorkspaceSidebarPanel
