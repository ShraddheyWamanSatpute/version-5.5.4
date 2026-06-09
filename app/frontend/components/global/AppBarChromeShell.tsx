"use client"

import React from "react"
import { Box, Toolbar, Typography } from "@mui/material"
import MenuIcon from "@mui/icons-material/Menu"
import { useLocation } from "react-router-dom"
import { themeConfig } from "../../../theme/AppTheme"
import {
  appBarTopSx,
  plainChromeIconButtonSx,
  sidebarIconRailDimensions,
  sidebarNavIconSx,
} from "../../constants/layoutChrome"

const baseUrl = (import.meta.env.BASE_URL || "/").replace(/\/?$/, "/")
const logoSrc = `${baseUrl}logo.png`

interface AppBarChromeShellProps {
  sidebarOpen?: boolean
  toggleSidebar?: () => void
  isMobile?: boolean
}

/**
 * Synchronous chrome for the global app bar. Mirrors the final visual (navy
 * background, sidebar toggle, logo, page title) so the user sees the bar at the
 * exact same moment the sidebar shell appears. The heavy interactive controls
 * (notifications, theme toggle, location selector, profile, etc.) come in
 * later once the lazy `GlobalAppBar` chunk resolves.
 *
 * Keep this file dependency-light — pulling in big modules here re-creates the
 * problem we're trying to solve.
 */
const formatRouteSegment = (segment: string): string => {
  if (!segment) return ""
  // Special cases that are not pure PascalCase.
  const special: Record<string, string> = {
    POS: "Point of Sale",
    HR: "Human Resources",
    ESS: "Employee Self Service",
    OAuth: "OAuth",
    HMRC: "HMRC",
  }
  if (special[segment]) return special[segment]
  if (segment === "/") return "Dashboard"
  // Insert spaces before capitals, then title-case each word.
  return segment
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/-+/g, " ")
    .replace(/_+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .map((word, _idx, arr) => {
      // Re-uppercase known acronyms after lowercasing.
      const upper = word.toUpperCase()
      if (["POS", "HR", "ESS", "AI", "HMRC", "OAUTH", "PDF", "CRM"].includes(upper)) {
        return upper === "OAUTH" ? "OAuth" : upper
      }
      return word
    })
    .join(" ")
}

const titleForPath = (pathname: string): string => {
  const segments = String(pathname || "").split("/").filter(Boolean)
  if (segments.length === 0) return "Dashboard"
  const section = formatRouteSegment(segments[0])
  if (segments.length === 1) return section
  const sub = formatRouteSegment(segments[1])
  if (!sub || sub === section) return section
  return `${section} - ${sub}`
}

const AppBarChromeShell = ({ sidebarOpen, toggleSidebar, isMobile }: AppBarChromeShellProps) => {
  const location = useLocation()
  const title = titleForPath(location.pathname)

  return (
    <Box
      component="header"
      sx={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        height: appBarTopSx,
        zIndex: (theme) => theme.zIndex.drawer + 1,
        backgroundColor: themeConfig.brandColors.navy,
        color: themeConfig.brandColors.offWhite,
        display: "flex",
        alignItems: "stretch",
        boxShadow: "none",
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
          sx={(theme) => ({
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
          })}
        >
          <MenuIcon />
        </Box>
      ) : null}

      <Toolbar
        disableGutters={Boolean(toggleSidebar)}
        sx={{
          gap: 1.25,
          minHeight: appBarTopSx,
          width: "100%",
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
            mr: 1.5,
          }}
        />

        <Typography
          variant="subtitle1"
          component="h1"
          sx={{
            lineHeight: 1.2,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            minWidth: 0,
          }}
        >
          {title}
        </Typography>

        {/* Reserved space for the right-side controls so the final bar does not jump
            horizontally when the heavy GlobalAppBar chunk resolves. */}
        <Box sx={{ flexGrow: 1 }} />
      </Toolbar>
    </Box>
  )
}

export default AppBarChromeShell
