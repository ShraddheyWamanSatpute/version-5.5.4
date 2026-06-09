/**
 * Full-page reload targets for each top-level shell (matches main.tsx routing).
 */
export function getShellReloadPath(pathname?: string): string {
  const p = (pathname ?? (typeof window !== "undefined" ? window.location.pathname : "")).toLowerCase()
  if (p.startsWith("/admin")) return "/Admin"
  if (p.startsWith("/ess")) return "/ESS"
  if (p.startsWith("/mobile")) return "/Mobile"
  if (p.startsWith("/app") || p.startsWith("/tools")) return "/App"
  return "/"
}

/** Hard-navigate to the current shell's root so the React tree remounts cleanly. */
export function reloadShell(pathname?: string): void {
  if (typeof window === "undefined") return
  window.location.assign(getShellReloadPath(pathname))
}
