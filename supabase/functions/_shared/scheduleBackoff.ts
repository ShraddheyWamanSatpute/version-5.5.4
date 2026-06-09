/** Skip scheduled sync when integration is in error backoff window. */

export function shouldSkipScheduleDueToBackoff(settings: Record<string, unknown>): boolean {
  const until = Number(settings.syncBackoffUntil || 0)
  if (Number.isFinite(until) && until > Date.now()) return true
  return false
}

export function computeSyncBackoffMs(errorCount: number): number {
  const n = Math.max(1, Math.min(6, errorCount))
  return Math.min(6 * 60 * 60 * 1000, 5 * 60 * 1000 * Math.pow(2, n - 1))
}

export function nextBackoffPatch(settings: Record<string, unknown>): Record<string, unknown> {
  const prev = Number(settings.syncErrorCount || 0)
  const count = prev + 1
  const ms = computeSyncBackoffMs(count)
  return {
    syncErrorCount: count,
    syncBackoffUntil: Date.now() + ms,
  }
}

export function clearBackoffPatch(): Record<string, unknown> {
  return { syncErrorCount: 0, syncBackoffUntil: null }
}
