import React, { ReactNode, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useLazyLoad } from './LazyContextProvider';
import { useSettings } from '../../../backend/context/SettingsContext';
import { useCompany } from '../../../backend/context/CompanyContext';
import { appBootMark } from '../../../backend/utils/AppBootProfiler';

type ProviderModuleKey =
  | "hr"
  | "bookings"
  | "stock"
  | "messenger"
  | "finance"
  | "analytics"
  | "dashboard"
  | "pos"
  | "supply"

type ProviderComponent = React.ComponentType<{ children: ReactNode }>

interface ProgressiveProviderProps {
  children: ReactNode
  active: boolean
  component: React.LazyExoticComponent<ProviderComponent>
  scopeKey: string
  providerKey: ProviderModuleKey
}

const ProgressiveProvider: React.FC<ProgressiveProviderProps> = ({
  children,
  active,
  component: Provider,
  scopeKey,
  providerKey,
}) => {
  if (!active) return <>{children}</>

  return (
    <React.Suspense fallback={<>{children}</>}>
      <Provider key={`${providerKey}:${scopeKey}`}>{children}</Provider>
    </React.Suspense>
  )
}

const providerLoaders = {
  hr: () => import('../../../backend/context/HRContext').then((m) => ({ default: m.HRProvider as ProviderComponent })),
  bookings: () => import('../../../backend/context/BookingsContext').then((m) => ({ default: m.BookingsProvider as ProviderComponent })),
  stock: () => import('../../../backend/context/StockContext').then((m) => ({ default: m.StockProvider as ProviderComponent })),
  messenger: () => import('../../../backend/context/MessengerContext').then((m) => ({ default: m.MessengerProvider as ProviderComponent })),
  finance: () => import('../../../backend/context/FinanceContext').then((m) => ({ default: m.FinanceProvider as ProviderComponent })),
  analytics: () => import('../../../backend/context/AnalyticsContext').then((m) => ({ default: m.AnalyticsProvider as ProviderComponent })),
  dashboard: () => import('../../../backend/context/DashboardContext').then((m) => ({ default: m.DashboardProvider as ProviderComponent })),
  pos: () => import('../../../backend/context/POSContext').then((m) => ({ default: m.POSProvider as ProviderComponent })),
  supply: () => import('../../../backend/context/SupplyContext').then((m) => ({ default: m.SupplyProvider as ProviderComponent })),
} satisfies Record<ProviderModuleKey, () => Promise<{ default: ProviderComponent }>>

const preloadProvider = (key: ProviderModuleKey) => {
  void providerLoaders[key]().catch(() => {})
}

const HRProvider = React.lazy(providerLoaders.hr)
const BookingsProvider = React.lazy(providerLoaders.bookings)
const StockProvider = React.lazy(providerLoaders.stock)
const MessengerProvider = React.lazy(providerLoaders.messenger)
const FinanceProvider = React.lazy(providerLoaders.finance)
const AnalyticsProvider = React.lazy(providerLoaders.analytics)
const DashboardProvider = React.lazy(providerLoaders.dashboard)
const POSProvider = React.lazy(providerLoaders.pos)
const SupplyProvider = React.lazy(providerLoaders.supply)

interface LazyProvidersProps {
  children: ReactNode;
}

export const LazyProviders: React.FC<LazyProvidersProps> = ({ children }) => {
  const location = useLocation();
  const { isLoaded, loadSection } = useLazyLoad();

  // Settings and Company are mounted outside this provider and expose empty/default state immediately.
  // Route providers should hydrate after the UI has painted instead of blocking the whole shell.
  const settings = useSettings();
  const company = useCompany();

  const getSectionsForPath = React.useCallback((pathname: string): {
    primary: ProviderModuleKey[]
    sidecar: ProviderModuleKey[]
  } => {
    const path = String(pathname || "")

    if (path.startsWith("/Dashboard")) {
      return {
        primary: ["analytics"],
        sidecar: ["hr", "stock", "pos", "bookings", "messenger", "finance"],
      }
    }
    if (path.startsWith("/HR")) return { primary: ["hr"], sidecar: ["bookings", "analytics"] }
    // Bookings includes a Locations tab that reads POS locations via usePOS(),
    // so the POS provider must be available in the Bookings section too.
    if (path.startsWith("/Bookings")) return { primary: ["bookings"], sidecar: ["analytics", "pos"] }
    if (path.startsWith("/Stock")) return { primary: ["stock"], sidecar: ["analytics"] }
    if (path.startsWith("/POS")) return { primary: ["pos"], sidecar: ["analytics"] }
    if (path.startsWith("/Finance")) return { primary: ["finance"], sidecar: [] }
    if (path.startsWith("/Messenger")) return { primary: ["messenger"], sidecar: [] }
    if (path.startsWith("/Analytics")) return { primary: ["analytics"], sidecar: [] }
    if (path.startsWith("/Supply")) return { primary: ["supply"], sidecar: [] }

    // Company → Permissions / Checklists read HR employees, roles, and departments via useHR().
    if (path.startsWith("/Company")) {
      const needsHrPrimary =
        path.startsWith("/Company/Permissions") ||
        path.startsWith("/Company/Checklists") ||
        path.startsWith("/Company/ChecklistHistory") ||
        path.startsWith("/Company/ChecklistTypes") ||
        path.startsWith("/Company/MyChecklist")
      return {
        primary: needsHrPrimary ? ["hr"] : [],
        sidecar: needsHrPrimary ? [] : ["hr"],
      }
    }

    return { primary: [], sidecar: [] }
  }, [])

  const scheduleAfterPaint = React.useCallback((cb: () => void, delayMs = 0) => {
    if (typeof window === "undefined") return () => {}

    let timeoutId: number | null = null
    let frameId: number | null = window.requestAnimationFrame(() => {
      frameId = null
      timeoutId = window.setTimeout(cb, delayMs)
    })

    return () => {
      if (frameId !== null) window.cancelAnimationFrame(frameId)
      if (timeoutId !== null) window.clearTimeout(timeoutId)
    }
  }, [])

  const scheduleIdle = React.useCallback((cb: () => void, timeoutMs = 1600) => {
    if (typeof window === "undefined") return () => {}
    const w = window as any
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(cb, { timeout: timeoutMs })
      return () => w.cancelIdleCallback?.(id)
    }
    const id = window.setTimeout(cb, Math.min(timeoutMs, 600))
    return () => window.clearTimeout(id)
  }, [])

  // Determine which sections are needed based on current route.
  // Route-specific providers start after paint; related providers load later on idle.
  useEffect(() => {
    // Check if we're on ESS/Mobile routes - these only need HR
    const isESSRoute = location.pathname.startsWith('/ESS/') || location.pathname.startsWith('/Mobile/')
    
    if (isESSRoute) {
      // ESS routes only need HR - don't load other contexts
      return scheduleAfterPaint(() => {
        appBootMark("route-providers:activate", { path: location.pathname, primary: ["hr"], sidecar: [] })
        preloadProvider('hr')
        loadSection('hr')
      })
    }

    const canSeeHR = (() => {
      try {
        if (Boolean((settings.state.user as any)?.isAdmin)) return true
        const effective = company.getUserPermissions?.()
        const mod = (effective as any)?.modules?.hr
        if (!mod) return false
        return Object.values(mod).some((p: any) => Boolean((p as any)?.view))
      } catch {
        return false
      }
    })()

    const canLoadSection = (section: ProviderModuleKey) => {
      if (section === "hr" && !canSeeHR) return false
      return true
    }

    const sections = getSectionsForPath(location.pathname)
    const primary = sections.primary.filter(canLoadSection)
    const sidecar = sections.sidecar.filter(canLoadSection)

    const cancelPrimary = scheduleAfterPaint(() => {
      appBootMark("route-providers:activate", {
        path: location.pathname,
        primary,
        sidecar,
      })
      primary.forEach((section) => {
        preloadProvider(section)
        loadSection(section, true)
      })
    })

    const cancelSidecar = scheduleIdle(() => {
      if (sidecar.length > 0) {
        appBootMark("route-providers:idle-sidecar", {
          path: location.pathname,
          sidecar,
        })
      }
      sidecar.forEach((section) => {
        preloadProvider(section)
        loadSection(section)
      })
    })

    return () => {
      cancelPrimary()
      cancelSidecar()
    }
  }, [
    location.pathname,
    loadSection,
    settings.state.user,
    company.getUserPermissions,
    getSectionsForPath,
    scheduleAfterPaint,
    scheduleIdle,
  ]);

  // Demo mode: warm every provider CHUNK in the background so the next sidebar
  // click pays no network round-trip, but do NOT eagerly mount every provider.
  // Mounting all nine contexts at once means every state change in any of them
  // re-renders the whole shell tree, which makes the app feel laggy as the
  // user navigates. Providers still mount lazily per-route via the effect
  // above; this just preloads the JS so the lazy() resolution is synchronous.
  useEffect(() => {
    if (company.state.companyID !== "admin-demo-company") return
    const sections: ProviderModuleKey[] = [
      "dashboard",
      "analytics",
      "hr",
      "bookings",
      "stock",
      "pos",
      "finance",
      "messenger",
      "supply",
    ]
    const cancel = scheduleIdle(() => {
      sections.forEach((section) => preloadProvider(section))
    }, 1200)
    return cancel
  }, [company.state.companyID, scheduleIdle])

  // Conditional provider rendering based on what's loaded
  let wrappedChildren = children;
  const providerScopeKey = [
    company.state.companyID || "no-company",
    company.state.selectedSiteID || "no-site",
    company.state.selectedSubsiteID || "no-subsite",
  ].join("|")
  
  // ========= IMPORTANT PROVIDER ORDER =========
  // We build `wrappedChildren` by wrapping outward; the LAST wrapper becomes the OUTERMOST provider.
  // AnalyticsProvider uses other module contexts (Finance/HR/Stock/POS/Bookings/Messenger), so it MUST be
  // nested INSIDE those module providers (i.e. module providers should wrap it).
  //
  // DashboardProvider depends on AnalyticsProvider, so DashboardProvider must be nested INSIDE AnalyticsProvider.

  // DashboardProvider must be a CHILD of AnalyticsProvider
  wrappedChildren = (
    <ProgressiveProvider active={isLoaded('analytics')} component={DashboardProvider} providerKey="dashboard" scopeKey={providerScopeKey}>
      {wrappedChildren}
    </ProgressiveProvider>
  );
  wrappedChildren = (
    <ProgressiveProvider active={isLoaded('analytics')} component={AnalyticsProvider} providerKey="analytics" scopeKey={providerScopeKey}>
      {wrappedChildren}
    </ProgressiveProvider>
  );

  // Module providers must be OUTSIDE AnalyticsProvider
  wrappedChildren = (
    <ProgressiveProvider active={isLoaded('pos')} component={POSProvider} providerKey="pos" scopeKey={providerScopeKey}>
      {wrappedChildren}
    </ProgressiveProvider>
  );

  wrappedChildren = (
    <ProgressiveProvider active={isLoaded('hr')} component={HRProvider} providerKey="hr" scopeKey={providerScopeKey}>
      {wrappedChildren}
    </ProgressiveProvider>
  );

  wrappedChildren = (
    <ProgressiveProvider active={isLoaded('bookings')} component={BookingsProvider} providerKey="bookings" scopeKey={providerScopeKey}>
      {wrappedChildren}
    </ProgressiveProvider>
  );

  wrappedChildren = (
    <ProgressiveProvider active={isLoaded('stock')} component={StockProvider} providerKey="stock" scopeKey={providerScopeKey}>
      {wrappedChildren}
    </ProgressiveProvider>
  );

  wrappedChildren = (
    <ProgressiveProvider active={isLoaded('messenger')} component={MessengerProvider} providerKey="messenger" scopeKey={providerScopeKey}>
      {wrappedChildren}
    </ProgressiveProvider>
  );

  wrappedChildren = (
    <ProgressiveProvider active={isLoaded('finance')} component={FinanceProvider} providerKey="finance" scopeKey={providerScopeKey}>
      {wrappedChildren}
    </ProgressiveProvider>
  );

  wrappedChildren = (
    <ProgressiveProvider active={isLoaded('supply')} component={SupplyProvider} providerKey="supply" scopeKey={providerScopeKey}>
      {wrappedChildren}
    </ProgressiveProvider>
  );

  return <>{wrappedChildren}</>;
};
