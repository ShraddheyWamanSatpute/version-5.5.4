"use client"

import React, { useCallback, useEffect, useState } from "react"
import { Button } from "@mui/material"
import GetAppIcon from "@mui/icons-material/GetApp"
import {
  isAndroidUserAgent,
  isIOSFamily,
  isStandalonePWADisplay,
} from "../../../app/utils/deviceDetection"
import { themeConfig } from "../../../app/backend/context/AppTheme"
import { ensureDeviceNotifications, syncPushSubscriptionContext } from "../../../app/utils/webPush"
import { useAdminOptional } from "../../backend/context/AdminContext"

const SESSION_DISMISS_KEY = "1stop_admin_install_prompt_dismissed"
const SESSION_PUSH_ASK_KEY = "1stop_admin_push_auto_asked"

type BeforeInstallPromptEventLike = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: string }>
}

const AdminInstallPrompt: React.FC = () => {
  const admin = useAdminOptional()
  const state = admin?.state ?? ({ user: null } as any)
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_DISMISS_KEY) === "1"
    } catch {
      return false
    }
  })
  const [deferred, setDeferred] = useState<BeforeInstallPromptEventLike | null>(null)

  const standalone = typeof window !== "undefined" && isStandalonePWADisplay()
  const shouldListen = typeof window !== "undefined" && !dismissed && !standalone

  useEffect(() => {
    if (!shouldListen) return
    const onBip = (e: Event) => {
      e.preventDefault()
      setDeferred(e as BeforeInstallPromptEventLike)
    }
    window.addEventListener("beforeinstallprompt", onBip)
    return () => window.removeEventListener("beforeinstallprompt", onBip)
  }, [shouldListen])

  useEffect(() => {
    const context = {
      shell: "admin" as const,
      userId: state.user?.uid,
      companyId: state.user?.currentCompanyID,
    }

    void syncPushSubscriptionContext(context)

    if (!state.user?.uid) return
    if (typeof window === "undefined" || !("Notification" in window)) return
    if (Notification.permission !== "default") return

    try {
      if (sessionStorage.getItem(SESSION_PUSH_ASK_KEY) === "1") return
      sessionStorage.setItem(SESSION_PUSH_ASK_KEY, "1")
    } catch {
      // ignore
    }

    const ask = window.setTimeout(() => {
      void ensureDeviceNotifications(context)
    }, 1200)

    return () => window.clearTimeout(ask)
  }, [state.user?.currentCompanyID, state.user?.uid])

  const dismiss = useCallback(() => {
    try {
      sessionStorage.setItem(SESSION_DISMISS_KEY, "1")
    } catch {
      // ignore
    }
    setDismissed(true)
  }, [])

  const install = useCallback(async () => {
    if (!deferred?.prompt) {
      dismiss()
      return
    }
    try {
      await deferred.prompt()
      await deferred.userChoice
    } catch {
      // ignore
    }
    setDeferred(null)
  }, [deferred, dismiss])

  const showPrompt =
    typeof window !== "undefined" &&
    !dismissed &&
    !standalone &&
    Boolean(admin) &&
    (isIOSFamily() || isAndroidUserAgent() || Boolean(deferred))

  if (!showPrompt) return null

  return (
    <Button
      variant="contained"
      startIcon={<GetAppIcon />}
      onClick={install}
      sx={{
        position: "fixed",
        left: "50%",
        bottom: "calc(16px + env(safe-area-inset-bottom, 0px))",
        transform: "translateX(-50%)",
        zIndex: (theme) => theme.zIndex.snackbar + 1,
        borderRadius: 999,
        px: 2.5,
        py: 1.1,
        bgcolor: themeConfig.brandColors.navy,
        boxShadow: "0 14px 32px rgba(12, 24, 48, 0.24)",
        fontWeight: 800,
        textTransform: "none",
        whiteSpace: "nowrap",
        "&:hover": {
          bgcolor: themeConfig.brandColors.navy,
        },
      }}
    >
      Install 1Stop
    </Button>
  )
}

export default AdminInstallPrompt
