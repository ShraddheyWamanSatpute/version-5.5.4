/** True when the user is on the top-level Mobile or ESS shell (not /App/Mobile). */
export function isMobileShellRoute(pathname?: string): boolean {
  const p = (pathname ?? (typeof window !== "undefined" ? window.location.pathname : "")).toLowerCase()
  return p.startsWith("/mobile") || p.startsWith("/ess")
}
