"use client";

import React, { Suspense, lazy, useState, useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Box, useMediaQuery, useTheme } from "@mui/material";
import BrandedAppLoader from "../components/global/BrandedAppLoader";
import { useThemeContext } from "../styles/ThemeProvider";
import { useSettings } from "../../backend/context/SettingsContext";
import { useCompany } from "../../backend/context/CompanyContext";
import { isSettingsReady, isCompanyReady } from "../../backend/utils/ContextDependencies";
import { WorkspaceNavigationProvider } from "../context/WorkspaceNavigationContext";
import usePersistentBoolean from "../hooks/usePersistentBoolean";
import { startBackgroundRoutePreloading, startDemoRoutePreloading } from "../utils/preloadAppRoutes";
import { appBootMark } from "../../backend/utils/AppBootProfiler";
import { LazyProviders } from "../components/global/LazyProviders";
import AppBarChromeShell from "../components/global/AppBarChromeShell";
import { themeConfig } from "../../theme/AppTheme";
import {
  appContentTopGapSx,
  appShellSx,
  mainChromeRowSx,
  SIDEBAR_TRANSITION_MS,
  SIDEBAR_WIDTH,
} from "../constants/layoutChrome";

const Sidebar = lazy(() => import("../components/global/Sidebar"));
const MobileSidebar = lazy(() => import("../components/global/MobileSidebar"));
const GlobalAppBar = lazy(() => import("../components/global/GlobalAppBar"));
const WorkspaceSidebarPanel = lazy(() => import("../components/global/WorkspaceSidebarPanel"));
const AutoSelectSiteOnBoot = lazy(() => import("../components/global/AutoSelectSiteOnBoot"));

// First navigation in a session can legitimately need a moment for the chunk
// to fetch. Subsequent navigations should feel instant — the previous page
// content stays mounted while React resolves the new one, so we want a quiet
// fallback that doesn't flash a giant loader between clicks. We delay any
// visible fallback by 300ms so quick suspends (preloaded chunks resolving in
// a few frames) never show anything.
const RouteSuspenseFallback: React.FC = () => {
  const [showLoader, setShowLoader] = useState(false)
  useEffect(() => {
    const id = window.setTimeout(() => setShowLoader(true), 300)
    return () => window.clearTimeout(id)
  }, [])
  if (!showLoader) return null
  return <BrandedAppLoader variant="inline" />
}

const SidebarFallback = ({ width }: { width: number }) => (
  <Box
    sx={{
      width,
      flexShrink: 0,
      display: { xs: "none", md: "block" },
      // Match the navy brand color of the real sidebar so the chrome does not
      // flash from white to navy when the lazy chunk resolves.
      backgroundColor: themeConfig.brandColors.navy,
      transition: (theme) =>
        theme.transitions.create("width", {
          duration: SIDEBAR_TRANSITION_MS,
          easing: theme.transitions.easing.sharp,
        }),
    }}
  />
);

const MainLayout = () => {
  const theme = useTheme();
  const location = useLocation();
  const isMobile = useMediaQuery(theme.breakpoints.down("md"), { noSsr: true });
  const [sidebarExpandedPref, setSidebarExpandedPref] = usePersistentBoolean("app:ui:sidebar-expanded", true);
  const [sidebarOpen, setSidebarOpen] = useState(() => !isMobile && sidebarExpandedPref);
  const { darkMode, toggleDarkMode } = useThemeContext();

  const { state: settingsState } = useSettings();
  const { state: companyState } = useCompany();

  useEffect(() => {
    appBootMark("main-layout:mounted", { path: location.pathname })
  }, [])
  
  // Track if core contexts are ready using state (same approach as LazyProviders)
  // This ensures we wait for contexts to be fully initialized, not just checked during render
  const [coreContextsReady, setCoreContextsReady] = useState(false);
  
  // Check if Settings and Company are ready (using useEffect to avoid race conditions)
  useEffect(() => {
    const settingsReady = isSettingsReady(settingsState);
    const companyReady = isCompanyReady(companyState, settingsState);
    const ready = settingsReady && companyReady;
    
    if (ready && !coreContextsReady) {
      setCoreContextsReady(true);
      appBootMark("main-layout:core-contexts-ready", {
        path: location.pathname,
        hasCompanyID: Boolean(companyState.companyID),
        hasSiteID: Boolean(companyState.selectedSiteID),
      })
    }
  }, [settingsState, companyState, coreContextsReady]);

  useEffect(() => {
    if (!coreContextsReady) return
    return startBackgroundRoutePreloading(location.pathname)
  }, [coreContextsReady, location.pathname])

  useEffect(() => {
    // Demo mode preloads every route chunk + the demo dataset once, the first
    // time we detect we're in demo mode. We intentionally do NOT gate on
    // `coreContextsReady` (downloading JS chunks does not need the
    // settings/company contexts) and we intentionally do NOT re-run on every
    // path change (the preloader is idempotent, but re-creating the idle
    // callback on every sidebar click adds work for no benefit).
    if (companyState.companyID !== "admin-demo-company") return
    return startDemoRoutePreloading(location.pathname)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyState.companyID])

  // Calculate sidebar width for animations
  const sidebarWidth = sidebarOpen ? SIDEBAR_WIDTH.expanded : SIDEBAR_WIDTH.collapsed;

  const toggleSidebar = () => {
    if (isMobile) {
      setSidebarOpen(!sidebarOpen);
      return;
    }

    const next = !sidebarOpen;
    setSidebarOpen(next);
    setSidebarExpandedPref(next);
  };

  // Check if we're on an auth page
  const isAuthPage =
    location.pathname === "/Login" ||
    location.pathname === "/Register" ||
    location.pathname === "/ResetPassword";

  // Full-bleed routes should not get the default content padding.
  // Messenger is a "full canvas" experience that needs to occupy the whole page area
  // below the top bar and beside the sidebar.
  const isMessengerRoute = location.pathname.startsWith("/Messenger");

  // Close sidebar by default on mobile
  useEffect(() => {
    if (isMobile) {
      setSidebarOpen(false);
      return;
    }

    setSidebarOpen(sidebarExpandedPref);
  }, [isMobile, sidebarExpandedPref]);

  if (isAuthPage) {
    return (
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          overflow: "auto",
        }}
      >
        <Suspense
          fallback={
            <AppBarChromeShell
              sidebarOpen={sidebarOpen}
              toggleSidebar={toggleSidebar}
              isMobile={isMobile}
            />
          }
        >
          <GlobalAppBar
            darkMode={darkMode}
            toggleDarkMode={toggleDarkMode}
            sidebarOpen={sidebarOpen}
            toggleSidebar={toggleSidebar}
            isMobile={isMobile}
          />
        </Suspense>
        <Box
          component="main"
          sx={{
            flexGrow: 1,
            overflow: "auto",
          }}
        >
          <Outlet />
        </Box>
      </Box>
    );
  }

  return (
    <WorkspaceNavigationProvider>
    <Box
      sx={{
        ...appShellSx,
        backgroundColor: theme.palette.background.default,
      }}
    >
      <Suspense
        fallback={
          <AppBarChromeShell
            sidebarOpen={sidebarOpen}
            toggleSidebar={toggleSidebar}
            isMobile={isMobile}
          />
        }
      >
        <GlobalAppBar
          darkMode={darkMode}
          toggleDarkMode={toggleDarkMode}
          sidebarOpen={sidebarOpen}
          toggleSidebar={toggleSidebar}
          isMobile={isMobile}
        />
      </Suspense>

      <Box sx={mainChromeRowSx}>
        <Suspense fallback={!isMobile ? <SidebarFallback width={sidebarWidth} /> : null}>
          {isMobile ? (
            <MobileSidebar open={sidebarOpen} toggleSidebar={toggleSidebar} />
          ) : (
            <Sidebar open={sidebarOpen} />
          )}
        </Suspense>
        {!isMobile ? (
          <Suspense fallback={null}>
            <WorkspaceSidebarPanel drawerWidth={sidebarWidth} />
          </Suspense>
        ) : null}
        <Box
          component="main"
          sx={{
            flexGrow: 1,
            minWidth: 0,
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            overflow: isMessengerRoute ? "hidden" : "hidden",
            backgroundColor: theme.palette.background.default,
          }}
        >
          <Suspense fallback={null}>
            <AutoSelectSiteOnBoot />
          </Suspense>
          <Box
            sx={{
              flex: 1,
              minHeight: 0,
              display: "flex",
              flexDirection: "column",
              px: isMessengerRoute ? 0 : 3,
              pb: isMessengerRoute ? 0 : 3,
              pt: isMessengerRoute ? 0 : appContentTopGapSx,
              overflow: isMessengerRoute ? "hidden" : "hidden",
            }}
          >
          {/* Route-level lazy() suspends here so shell stays interactive while a page chunk loads.
              Fallback is intentionally minimal: in demo mode every page chunk is preloaded so the
              Suspense barely flips; on cold loads the BrandedAppLoader briefly shows. We don't use
              a loader fallback on warm navigation because it flashes the screen white between
              sidebar clicks and makes the UI feel laggy. */}
          <LazyProviders>
            <Suspense fallback={<RouteSuspenseFallback />}>
              <Outlet />
            </Suspense>
          </LazyProviders>
          </Box>
        </Box>
      </Box>
    </Box>
    </WorkspaceNavigationProvider>
  );
};

export default MainLayout;
