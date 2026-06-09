import React from "react";
import { BrowserRouter, useLocation } from "react-router-dom";
import "./frontend/styles/global.css";
import { CompanyProvider } from "./backend/context/CompanyContext";
import { SettingsProvider } from "./backend/context/SettingsContext";
import { AdminProvider } from "../admin/backend/context/AdminContext";
import { LazyContextProvider } from "./frontend/components/global/LazyContextProvider";
import AppErrorBoundary from "./frontend/components/global/AppErrorBoundary";
import AppThemeProvider from "./theme/AppTheme";
import { appBootMark, appBootResources, appBootSummary } from "./backend/utils/AppBootProfiler";

const App = React.lazy(() => import("./App"));

appBootMark("bundle:evaluated", {
  pathname: typeof window !== "undefined" ? window.location.pathname : "",
  preBundleMs: typeof performance !== "undefined" ? Number(performance.now().toFixed(1)) : 0,
});

// Unregister any stale service workers from previous builds that cause
// "Failed to fetch" errors when they intercept requests to routes that
// no longer exist (e.g. undeployed Cloud Functions).
if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .getRegistrations()
    .then((regs) => {
      regs.forEach((reg) => {
        const scriptUrl = String(reg.active?.scriptURL || reg.installing?.scriptURL || reg.waiting?.scriptURL || "");
        // Keep the current app service worker (used for PWA installability) but remove older/stale ones.
        if (scriptUrl.endsWith("/sw.js")) return;
        reg.unregister().catch(() => {});
      });
    })
    .catch(() => {});
}

function RootProviders({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const path = location.pathname || "";
  const lastLoggedPathRef = React.useRef<string | null>(null);

  // Admin routes should NOT mount main app Company/Lazy providers.
  const isAdminShell =
    path.startsWith("/Admin") ||
    path.startsWith("/AdminLogin") ||
    path.startsWith("/AdminRegister") ||
    path.startsWith("/AdminInvite") ||
    path.startsWith("/Staff") ||
    path.startsWith("/OAuth") ||
    path.startsWith("/HMRC");

  const isYourStopShell = path.startsWith("/yourstop") || path.startsWith("/YourStop");
  const isSettingsOnlyPublicRoute =
    path === "/Login" ||
    path === "/Register" ||
    path === "/ResetPassword" ||
    path === "/AccountTerminated";

  React.useEffect(() => {
    if (lastLoggedPathRef.current === path) return;
    lastLoggedPathRef.current = path;
    appBootMark("root-providers:route", {
      path,
      shell: isYourStopShell
        ? "yourstop"
        : isSettingsOnlyPublicRoute
          ? "settings-public"
          : isAdminShell
            ? "admin"
            : "app",
    });
  }, [isAdminShell, isSettingsOnlyPublicRoute, isYourStopShell, path]);

  // YourStop should be fully isolated from main app providers/layout.
  if (isYourStopShell) return <>{children}</>;

  // These routes only need SettingsProvider. Skipping CompanyProvider avoids
  // company/site boot work on cold auth loads.
  if (isSettingsOnlyPublicRoute) return <>{children}</>;

  // Admin routes need AdminProvider but not CompanyProvider
  if (isAdminShell) {
    return <AdminProvider>{children}</AdminProvider>;
  }

  return (
    <CompanyProvider>
      <LazyContextProvider>{children}</LazyContextProvider>
    </CompanyProvider>
  );
}

export default function AppEntry() {
  React.useEffect(() => {
    appBootMark("react:app-entry-mounted");

    const frame = window.requestAnimationFrame(() => {
      appBootMark("react:first-animation-frame");
    });

    const loadSummary = () => {
      window.setTimeout(() => {
        appBootMark("browser:load-event");
        appBootSummary();
        appBootResources();
      }, 0);
    };

    if (document.readyState === "complete") {
      loadSummary();
    } else {
      window.addEventListener("load", loadSummary, { once: true });
    }

    const summaryTimeout = window.setTimeout(() => {
      appBootMark("boot:summary-timeout-8s");
      appBootSummary();
      appBootResources();
    }, 8000);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("load", loadSummary);
      window.clearTimeout(summaryTimeout);
    };
  }, []);

  return (
    <AppThemeProvider>
      <AppErrorBoundary>
        <BrowserRouter
          basename="/App"
          future={{
            v7_startTransition: true,
            v7_relativeSplatPath: true,
          }}
        >
          <SettingsProvider>
            <RootProviders>
              <React.Suspense fallback={null}>
                <App />
              </React.Suspense>
            </RootProviders>
          </SettingsProvider>
        </BrowserRouter>
      </AppErrorBoundary>
    </AppThemeProvider>
  );
}
