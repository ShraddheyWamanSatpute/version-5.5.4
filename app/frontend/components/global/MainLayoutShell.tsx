"use client"

import React from "react"
import { Box, useTheme } from "@mui/material"
import Sidebar from "./Sidebar"
import MobileSidebar from "./MobileSidebar"
import GlobalAppBar from "./GlobalAppBar"
import WorkspaceSidebarPanel from "./WorkspaceSidebarPanel"
import { mainChromeRowSx } from "../../constants/layoutChrome"

export interface MainLayoutShellProps {
  isMobile: boolean
  isMessengerRoute: boolean
  sidebarOpen: boolean
  sidebarWidth: number
  toggleSidebar: () => void
  darkMode: boolean
  toggleDarkMode: () => void
  children: React.ReactNode
}

/**
 * Single module for primary navigation chrome so Sidebar + AppBar share one lazy()
 * boundary and appear together (avoids staggered chunk loads looking broken).
 */
const MainLayoutShell = ({
  isMobile,
  isMessengerRoute,
  sidebarOpen,
  sidebarWidth,
  toggleSidebar,
  darkMode,
  toggleDarkMode,
  children,
}: MainLayoutShellProps) => {
  const theme = useTheme()

  return (
    <Box
      sx={{
        display: "flex",
        flexDirection: "column",
        minHeight: "100vh",
        backgroundColor: theme.palette.background.default,
      }}
    >
      <GlobalAppBar
        darkMode={darkMode}
        toggleDarkMode={toggleDarkMode}
        sidebarOpen={sidebarOpen}
        toggleSidebar={toggleSidebar}
        isMobile={isMobile}
      />

      <Box sx={mainChromeRowSx}>
        {isMobile ? (
          <MobileSidebar open={sidebarOpen} toggleSidebar={toggleSidebar} />
        ) : (
          <Sidebar open={sidebarOpen} />
        )}
        {!isMobile && <WorkspaceSidebarPanel drawerWidth={sidebarWidth} />}
        <Box
          component="main"
          sx={{
            flexGrow: 1,
            minWidth: 0,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            backgroundColor: theme.palette.background.default,
            width: isMobile ? "100%" : `calc(100% - ${sidebarWidth}px)`,
          }}
        >
          <Box
            sx={{
              flex: 1,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              pt: 0,
              px: isMessengerRoute ? 0 : 3,
              pb: isMessengerRoute ? 0 : 3,
              overflow: "hidden",
            }}
          >
            {children}
          </Box>
        </Box>
      </Box>
    </Box>
  )
}

export default MainLayoutShell
