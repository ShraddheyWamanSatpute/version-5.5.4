import { useEffect, useRef, useState } from "react"
import { reloadShell } from "../../utils/shellReload"

export const DEFAULT_LOAD_RECOVERY_MS = 25_000
export const DEFAULT_AUTO_RELOAD_DELAY_MS = 2_000

/**
 * After a long fullscreen load, show recovery UI then reload the current shell root.
 */
export function useShellLoadingRecovery(
  enabled: boolean,
  recoveryTimeoutMs = DEFAULT_LOAD_RECOVERY_MS,
  autoReloadDelayMs = DEFAULT_AUTO_RELOAD_DELAY_MS,
) {
  const [showRecovery, setShowRecovery] = useState(false)
  const reloadedRef = useRef(false)

  useEffect(() => {
    if (!enabled) return
    const timeout = window.setTimeout(() => setShowRecovery(true), recoveryTimeoutMs)
    return () => window.clearTimeout(timeout)
  }, [enabled, recoveryTimeoutMs])

  useEffect(() => {
    if (!showRecovery || reloadedRef.current) return
    const timeout = window.setTimeout(() => {
      reloadedRef.current = true
      reloadShell()
    }, autoReloadDelayMs)
    return () => window.clearTimeout(timeout)
  }, [showRecovery, autoReloadDelayMs])

  return { showRecovery }
}
