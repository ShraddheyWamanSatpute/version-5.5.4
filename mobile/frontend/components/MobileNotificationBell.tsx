"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import {
  Badge,
  Box,
  Button,
  Divider,
  IconButton,
  ListItemButton,
  Popover,
  Tab,
  Tabs,
  Typography,
} from "@mui/material"
import {
  Notifications as NotificationsIcon,
  Inventory,
  People,
  EventNote,
  PointOfSale,
  Message,
  Settings,
  Warning,
  ShoppingCart,
  ListAlt,
  AttachMoney,
} from "@mui/icons-material"
import { alpha, useTheme } from "@mui/material/styles"
import { themeConfig } from "../../../app/theme/AppTheme"
import { useNotifications } from "../../../app/backend/context/NotificationsContext"
import { useCompany } from "../../../app/backend/context/CompanyContext"
import {
  getNotificationActionLabel,
  getNotificationRouteParts,
  inferNotificationTargetPath,
} from "../../../app/frontend/utils/notificationLabels"
import { resolveMobileNotificationTarget } from "../utils/mobileNotificationRoutes"
import { getESSPath } from "../utils/mobileRouteUtils"

const formatNotificationTime = (notification: { timestamp?: number; createdAt?: number }): string => {
  const timestamp = Number(notification?.timestamp || notification?.createdAt || 0)
  if (!Number.isFinite(timestamp) || timestamp <= 0) return ""

  const diffMinutes = Math.floor((Date.now() - timestamp) / 60000)
  if (diffMinutes < 1) return "Just now"
  if (diffMinutes < 60) return `${diffMinutes}m ago`

  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours}h ago`

  return new Date(timestamp).toLocaleDateString(undefined, { day: "2-digit", month: "short" })
}

const isAiInsightNotification = (notification: { action?: string; category?: string }): boolean =>
  notification?.action === "ai_insight" || notification?.category === "insight"

const getNotificationSectionIcon = (notification: { metadata?: Record<string, unknown>; type?: string }) => {
  const metadata = notification?.metadata || {}
  const sectionRaw = typeof metadata.section === "string" ? metadata.section.trim() : ""
  const first = sectionRaw.split("/").filter(Boolean)[0] || ""
  const key = String(first || notification?.type || "").trim().toLowerCase()
  const iconSx = { fontSize: 16, color: themeConfig.brandColors.navy, opacity: 0.92 }
  const map: Record<string, React.ReactElement> = {
    stock: <Inventory sx={iconSx} />,
    hr: <People sx={iconSx} />,
    booking: <EventNote sx={iconSx} />,
    bookings: <EventNote sx={iconSx} />,
    pos: <PointOfSale sx={iconSx} />,
    finance: <AttachMoney sx={iconSx} />,
    company: <Settings sx={iconSx} />,
    messenger: <Message sx={iconSx} />,
    system: <Warning sx={iconSx} />,
    supply: <ShoppingCart sx={iconSx} />,
    checklist: <ListAlt sx={iconSx} />,
  }
  return map[key] || <NotificationsIcon sx={iconSx} />
}

const MobileNotificationBell: React.FC = () => {
  const theme = useTheme()
  const navigate = useNavigate()
  const { fetchUserProfile } = useCompany()
  const {
    state: notificationsState,
    markAsRead,
    markAllAsRead,
    deleteAllNotifications,
    canViewNotifications,
    canEditNotifications,
    canDeleteNotifications,
  } = useNotifications()

  const canView = canViewNotifications()
  const canEdit = canEditNotifications()
  const canDelete = canDeleteNotifications()

  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [tab, setTab] = useState<"all" | "notifications" | "insights">("all")
  const [userProfilesByUid, setUserProfilesByUid] = useState<Record<string, Record<string, unknown> | null>>({})
  const fetchedUidsRef = useRef<Set<string>>(new Set())

  const popupNotifications = useMemo(() => {
    const list = notificationsState.notifications || []
    if (tab === "insights") return list.filter(isAiInsightNotification)
    if (tab === "notifications") return list.filter((n) => !isAiInsightNotification(n))
    return list
  }, [notificationsState.notifications, tab])

  useEffect(() => {
    if (!canView || !anchor) return
    const visible = (notificationsState.notifications || []).slice(0, 8)
    const uids = new Set<string>()
    for (const notification of visible) {
      const metadata = (notification?.metadata || {}) as Record<string, unknown>
      const uid =
        (typeof metadata.actorUid === "string" ? metadata.actorUid.trim() : "") ||
        (typeof metadata.uid === "string" ? metadata.uid.trim() : "")
      if (uid) uids.add(uid)
    }
    void (async () => {
      for (const uid of uids) {
        if (fetchedUidsRef.current.has(uid)) continue
        fetchedUidsRef.current.add(uid)
        try {
          const profile = await fetchUserProfile(uid)
          setUserProfilesByUid((prev) => ({ ...prev, [uid]: profile || null }))
        } catch {
          setUserProfilesByUid((prev) => ({ ...prev, [uid]: null }))
        }
      }
    })()
  }, [anchor, canView, fetchUserProfile, notificationsState.notifications])

  const getUserLabel = (notification: { metadata?: Record<string, unknown>; action?: string; category?: string }) => {
    if (isAiInsightNotification(notification)) return "AI Insight"
    const metadata = notification?.metadata || {}
    const explicit =
      (typeof metadata.actorName === "string" ? metadata.actorName.trim() : "") ||
      (typeof metadata.userName === "string" ? metadata.userName.trim() : "")
    if (explicit) return explicit
    const uid =
      (typeof metadata.actorUid === "string" ? metadata.actorUid.trim() : "") ||
      (typeof metadata.uid === "string" ? metadata.uid.trim() : "")
    if (!uid) return "System"
    const profile = userProfilesByUid[uid]
    if (profile === undefined) return "…"
    if (!profile) return "System"
    const name =
      `${String(profile.firstName || "")} ${String(profile.lastName || "")}`.trim() ||
      String(profile.displayName || "").trim() ||
      String(profile.email || "").trim()
    return name || "System"
  }

  const openNotification = (notification: { id: string; read?: boolean; metadata?: Record<string, unknown> }) => {
    if (canEdit) void markAsRead(notification.id)
    const raw =
      typeof notification.metadata?.path === "string"
        ? notification.metadata.path.trim()
        : inferNotificationTargetPath(notification as never)
    const mobilePath = resolveMobileNotificationTarget(raw)
    setAnchor(null)
    if (mobilePath) navigate(mobilePath)
    else navigate(getESSPath("Notifications"))
  }

  return (
    <>
      <IconButton
        color="inherit"
        disabled={!canView}
        onClick={(e) => setAnchor(e.currentTarget)}
        aria-label="Notifications"
        sx={{
          p: 0.5,
          flexShrink: 0,
          "&:active": { transform: "scale(0.95)" },
        }}
      >
        <Badge
          badgeContent={notificationsState.unreadCount}
          color="error"
          sx={{
            "& .MuiBadge-badge": {
              fontSize: "0.65rem",
              minWidth: 16,
              height: 16,
            },
          }}
        >
          <NotificationsIcon sx={{ fontSize: { xs: 26, sm: 28 } }} />
        </Badge>
      </IconButton>

      <Popover
        anchorEl={anchor}
        open={Boolean(anchor)}
        onClose={() => setAnchor(null)}
        disableScrollLock
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        PaperProps={{
          sx: {
            width: "min(380px, calc(100vw - 24px))",
            maxHeight: "min(520px, calc(100vh - 120px))",
            borderRadius: 2,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            mt: 0.5,
          },
        }}
      >
        <Box sx={{ flexShrink: 0, borderBottom: 1, borderColor: "divider" }}>
          <Tabs
            value={tab}
            onChange={(_, value) => setTab(value)}
            variant="fullWidth"
            sx={{
              minHeight: 40,
              "& .MuiTab-root": {
                minHeight: 40,
                fontSize: "0.72rem",
                fontWeight: 700,
                textTransform: "none",
              },
              "& .Mui-selected": { color: themeConfig.brandColors.navy },
            }}
          >
            <Tab label="All" value="all" />
            <Tab label="Alerts" value="notifications" />
            <Tab label="Insights" value="insights" />
          </Tabs>
        </Box>

        <Box
          sx={{
            flex: 1,
            overflowY: "auto",
            overscrollBehavior: "contain",
            WebkitOverflowScrolling: "touch",
            minHeight: 120,
            maxHeight: "min(360px, calc(100vh - 220px))",
          }}
        >
          {popupNotifications.length === 0 ? (
            <Box sx={{ py: 3, px: 2, textAlign: "center" }}>
              <Typography variant="body2" fontWeight={600}>
                {tab === "insights" ? "No AI insights" : "No notifications"}
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: "block" }}>
                You&apos;re all caught up.
              </Typography>
            </Box>
          ) : (
            popupNotifications.slice(0, 40).map((notification) => {
              const routeParts = getNotificationRouteParts(notification)
              const action = getNotificationActionLabel(notification)
              const message = String(notification.message || notification.title || "").trim()
              const userLabel = getUserLabel(notification)
              const timeLabel = formatNotificationTime(notification)

              return (
                <ListItemButton
                  key={notification.id}
                  onClick={() => openNotification(notification)}
                  sx={{
                    alignItems: "flex-start",
                    py: 1.25,
                    px: 1.5,
                    bgcolor: notification.read ? "transparent" : alpha(themeConfig.brandColors.navy, 0.04),
                    borderBottom: 1,
                    borderColor: "divider",
                  }}
                >
                  <Box sx={{ width: "100%", minWidth: 0 }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
                      {getNotificationSectionIcon(notification)}
                      <Typography
                        variant="body2"
                        sx={{
                          fontWeight: notification.read ? 600 : 800,
                          color: themeConfig.brandColors.navy,
                          flex: 1,
                          minWidth: 0,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {routeParts.section} · {action}
                      </Typography>
                      {!notification.read && (
                        <Box
                          sx={{
                            width: 8,
                            height: 8,
                            borderRadius: "50%",
                            bgcolor: themeConfig.brandColors.navy,
                            flexShrink: 0,
                          }}
                        />
                      )}
                    </Box>
                    {message && (
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{
                          mt: 0.35,
                          fontSize: "0.8rem",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                        }}
                      >
                        {message}
                      </Typography>
                    )}
                    <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: "block" }}>
                      {userLabel}
                      {timeLabel ? ` · ${timeLabel}` : ""}
                    </Typography>
                  </Box>
                </ListItemButton>
              )
            })
          )}
        </Box>

        <Divider />
        <Box
          sx={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 1,
            px: 2,
            py: 1.25,
            pb: `calc(10px + env(safe-area-inset-bottom, 0px))`,
          }}
        >
          <Button
            fullWidth
            variant="contained"
            onClick={() => {
              setAnchor(null)
              navigate(getESSPath("Notifications"))
            }}
            sx={{
              maxWidth: 320,
              textTransform: "none",
              fontWeight: 600,
              bgcolor: themeConfig.brandColors.navy,
              color: themeConfig.brandColors.offWhite,
              "&:hover": { bgcolor: themeConfig.colors.primary.light },
            }}
          >
            View all notifications
          </Button>
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "center",
              gap: 1,
              width: "100%",
              maxWidth: 320,
            }}
          >
            <Button
              variant="outlined"
              disabled={!canEdit || notificationsState.unreadCount === 0}
              onClick={() => void markAllAsRead()}
              sx={{
                flex: "1 1 45%",
                minWidth: 120,
                textTransform: "none",
                fontWeight: 600,
                color: themeConfig.brandColors.navy,
                borderColor: alpha(themeConfig.brandColors.navy, 0.35),
              }}
            >
              Mark read
            </Button>
            <Button
              variant="outlined"
              color="error"
              disabled={!canDelete || notificationsState.notifications.length === 0}
              onClick={() => void deleteAllNotifications()}
              sx={{
                flex: "1 1 45%",
                minWidth: 120,
                textTransform: "none",
                fontWeight: 600,
              }}
            >
              Clear
            </Button>
          </Box>
        </Box>
      </Popover>
    </>
  )
}

export default MobileNotificationBell
