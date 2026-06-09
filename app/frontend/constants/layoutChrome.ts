/** Shared chrome dimensions for app bar + sidebar layout. */
export const APP_BAR_HEIGHT = { xs: 56, sm: 64 } as const

export const SIDEBAR_WIDTH = {
  collapsed: 64,
  expanded: 240,
} as const

/** Shared duration for sidebar width chrome (keep snappy; avoid stacking slow fades). */
export const SIDEBAR_TRANSITION_MS = 200

export const SIDEBAR_LABEL_FADE_MS = 120

/** Icon-only chrome control (no pill background or border). */
export const plainChromeIconButtonSx = {
  p: 0,
  minWidth: 0,
  border: "none",
  borderRadius: 0,
  backgroundColor: "transparent",
  boxShadow: "none",
  outline: "none",
  "&:hover": {
    backgroundColor: "transparent",
  },
} as const

/** Nav rail typography + icon sizing (matches collapsed sidebar). */
export const SIDEBAR_NAV = {
  iconFontSizePx: 26,
  itemMinHeightPx: 48,
  labelFontSizePx: 14,
  labelFontWeight: 500,
  avatarSizePx: 28,
  avatarFontSizeRem: "0.75rem",
} as const

/** 64px icon column shared by sidebar nav + app-bar collapse control. */
export const sidebarIconRailDimensions = {
  width: SIDEBAR_WIDTH.collapsed,
  minWidth: SIDEBAR_WIDTH.collapsed,
  maxWidth: SIDEBAR_WIDTH.collapsed,
} as const

type ThemeLike = { typography: { pxToRem: (px: number) => string } }

/** Centered nav icon inside the rail (use on ListItemIcon or app-bar toggle). */
export const sidebarNavIconSx = (theme: ThemeLike) => ({
  ...sidebarIconRailDimensions,
  mr: 0,
  p: 0,
  display: "flex",
  justifyContent: "center",
  alignItems: "center",
  flexShrink: 0,
  "& .MuiSvgIcon-root": {
    fontSize: theme.typography.pxToRem(SIDEBAR_NAV.iconFontSizePx),
  },
})

/**
 * Responsive top/height offsets for MUI `sx`.
 * Bare numbers in `sx` are theme.spacing() multipliers — use px strings for layout chrome.
 */
export const appBarTopSx = {
  xs: `${APP_BAR_HEIGHT.xs}px`,
  sm: `${APP_BAR_HEIGHT.sm}px`,
} as const

/** MUI temporary/permanent Drawer paper — sits below the fixed GlobalAppBar. */
export const drawerBelowAppBarPaperSx = {
  top: appBarTopSx,
  height: {
    xs: `calc(100% - ${APP_BAR_HEIGHT.xs}px)`,
    sm: `calc(100% - ${APP_BAR_HEIGHT.sm}px)`,
  },
} as const

/** Breathing room between the app bar and page content (main column only). */
export const appContentTopGapSx = "8px" as const

/** Outermost app shell below the fixed GlobalAppBar. Apply once in MainLayout only. */
export const appShellSx = {
  display: "flex",
  flexDirection: "column",
  minHeight: "100vh",
  boxSizing: "border-box",
  pt: appBarTopSx,
} as const

/** Row below the fixed app bar (sidebar + main). Apply once in MainLayout only. */
export const mainChromeRowSx = {
  display: "flex",
  flex: 1,
  minHeight: 0,
  width: "100%",
  overflow: "hidden",
} as const

/** Fill the main content column (use on section shells inside MainLayout outlet). */
export const sectionPageShellSx = {
  flex: 1,
  minHeight: 0,
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
  m: 0,
  p: 0,
  width: "100%",
} as const
