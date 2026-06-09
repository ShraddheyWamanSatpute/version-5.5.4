import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import { GlobalLoader } from "./app/backend/shared/GlobalLoader";

const container = document.getElementById("root");

// Store root instance to prevent duplicate creation during HMR
let root: ReturnType<typeof ReactDOM.createRoot> | null = null;

// IMPORTANT:
// Lazy-load shell entry points so their global CSS does not load unless needed.
// (e.g. `main-site/main` imports `main-site/index.css`, which can bleed into /App if imported eagerly.)
const MainSiteEntry = lazy(() => import("./main-site/main"));
const AppEntry = lazy(() => import("./app/main"));
const AdminEntry = lazy(() => import("./admin/main"));
const MobileEntry = lazy(() => import("./mobile/main"));

type ShellId = "main" | "app" | "admin" | "mobile";

/**
 * Normalize shell prefix casing (and a few structural aliases) while keeping the rest of the path.
 * Returns null when pathname is already canonical.
 */
function canonicalizeShellPath(pathname: string): string | null {
  const raw = pathname || "/";
  if (raw === "/") return null;

  const segments = raw.split("/").filter(Boolean);
  if (segments.length === 0) return null;

  const [first, ...rest] = segments;
  const firstLower = first.toLowerCase();
  const restPath = rest.length ? `/${rest.join("/")}` : "";

  // /app/mobile/* and /app/ess/* → top-level /Mobile/* or /ESS/*
  if (firstLower === "app" && rest.length > 0) {
    const secondLower = rest[0].toLowerCase();
    if (secondLower === "mobile" || secondLower === "ess") {
      const shell = secondLower === "ess" ? "ESS" : "Mobile";
      const tail = rest.slice(1);
      const next = `/${shell}${tail.length ? `/${tail.join("/")}` : ""}`;
      return next === raw ? null : next;
    }
  }

  if (firstLower === "admin") {
    const next = `/Admin${restPath}`;
    return next === raw ? null : next;
  }

  if (firstLower === "mobile") {
    const next = `/Mobile${restPath}`;
    return next === raw ? null : next;
  }

  if (firstLower === "ess") {
    const next = `/ESS${restPath}`;
    return next === raw ? null : next;
  }

  if (firstLower === "app") {
    const next = `/App${restPath}`;
    return next === raw ? null : next;
  }

  // /Tools/* is an App route; mount under /App so BrowserRouter basename="/App" works.
  if (firstLower === "tools") {
    const next = `/App/${segments.join("/")}`;
    return next === raw ? null : next;
  }

  return null;
}

function getShellFromPathname(pathname: string): ShellId {
  const p = (pathname || "").toLowerCase();
  if (p.startsWith("/admin")) return "admin";
  if (p.startsWith("/mobile") || p.startsWith("/ess")) return "mobile";
  if (p.startsWith("/app") || p.startsWith("/tools")) return "app";
  return "main";
}

function applyPwaShellMeta(shell: ShellId, pathname: string) {
  if (typeof document === "undefined") return;

  const cfg =
    shell === "admin"
      ? { name: "1Stop Admin", manifest: "/manifest-admin.webmanifest", title: "1Stop Admin" }
      : shell === "mobile"
        ? {
            name: "1Stop Mobile",
            manifest: (pathname || "").toLowerCase().startsWith("/ess")
              ? "/manifest-ess.webmanifest"
              : "/manifest-mobile.webmanifest",
            title: "1Stop Mobile",
          }
        : shell === "app"
          ? { name: "1Stop", manifest: "/manifest-app.webmanifest", title: "1Stop" }
          : { name: "1Stop", manifest: "/manifest-app.webmanifest", title: "1Stop" };

  const manifestLink = document.querySelector<HTMLLinkElement>('link[rel="manifest"]#onestop-manifest');
  if (manifestLink && manifestLink.getAttribute("href") !== cfg.manifest) {
    manifestLink.setAttribute("href", cfg.manifest);
  }

  const appNameMeta = document.querySelector<HTMLMetaElement>('meta[name="application-name"]');
  if (appNameMeta && appNameMeta.getAttribute("content") !== cfg.name) {
    appNameMeta.setAttribute("content", cfg.name);
  }

  const appleTitleMeta = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
  if (appleTitleMeta && appleTitleMeta.getAttribute("content") !== cfg.name) {
    appleTitleMeta.setAttribute("content", cfg.name);
  }

  // Keep the title aligned so the browser/tab shows the right product.
  if (document.title !== cfg.title) document.title = cfg.title;
}

function registerServiceWorkerOnce() {
  const w = window as any;
  if (w.__onestop_sw_registered) return;
  w.__onestop_sw_registered = true;

  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  // In Vite dev, a service worker can cache-bust/hijack module requests and HMR,
  // leading to websocket failures and mismatched React runtimes.
  if (import.meta.env.DEV) {
    navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister())).catch(() => {});
    return;
  }
  const isSecure = window.location.protocol === "https:" || window.location.hostname === "localhost";
  if (!isSecure) return;

  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

function installLocationChangeEventsOnce() {
  const w = window as any;
  if (w.__onestop_location_events_installed) return;
  w.__onestop_location_events_installed = true;

  const notify = () => window.dispatchEvent(new Event("locationchange"));

  window.addEventListener("popstate", notify);

  const { pushState, replaceState } = window.history;
  window.history.pushState = function (...args) {
    const ret = pushState.apply(this, args as any);
    notify();
    return ret;
  };
  window.history.replaceState = function (...args) {
    const ret = replaceState.apply(this, args as any);
    notify();
    return ret;
  };
}

function usePathname() {
  const [pathname, setPathname] = React.useState(() => window.location.pathname);

  React.useEffect(() => {
    installLocationChangeEventsOnce();
    const handler = () => setPathname(window.location.pathname);
    window.addEventListener("locationchange", handler);
    return () => window.removeEventListener("locationchange", handler);
  }, []);

  return pathname;
}

function RootApp() {
  const pathname = usePathname();
  const canonicalPath = React.useMemo(() => canonicalizeShellPath(pathname), [pathname]);
  const pathLower = pathname.toLowerCase();
  // App shell routes:
  // - /App/* is the canonical basename
  // - /Tools/* is treated as an App route to avoid accidentally mounting main-site
  //   (Smoke tests + internal tools live in the App, not the marketing site)
  const isAppPath =
    pathLower.startsWith("/app") || pathLower.startsWith("/tools");
  const isAdminPath = pathLower.startsWith("/admin");
  const isMobilePath =
    pathLower.startsWith("/mobile") || pathLower.startsWith("/ess");

  React.useEffect(() => {
    if (!canonicalPath) return;
    const { search, hash } = window.location;
    window.history.replaceState({}, "", `${canonicalPath}${search}${hash}`);
    window.dispatchEvent(new Event("locationchange"));
  }, [canonicalPath]);

  React.useEffect(() => {
    registerServiceWorkerOnce();
  }, []);

  React.useEffect(() => {
    applyPwaShellMeta(getShellFromPathname(pathname), pathname);
  }, [pathname]);

  if (canonicalPath) {
    return <GlobalLoader />;
  }

  if (isAdminPath) {
    return <AdminEntry />;
  }
  
  if (isMobilePath) {
    return <MobileEntry />;
  }
  
  if (isAppPath) {
    return <AppEntry />;
  }
  
  return <MainSiteEntry />;
}

if (container) {
  // Reuse existing root if it exists (for HMR support)
  if (!root) {
    root = ReactDOM.createRoot(container);
  }
  
  // Wrap in Suspense to show loading screen during initial load and lazy loading
  root.render(
    <React.StrictMode>
      <Suspense fallback={<GlobalLoader />}>
        <RootApp />
      </Suspense>
    </React.StrictMode>
  );
} else {
  console.error("Root container not found");
}
