"use client"

import React, { useMemo, useState } from "react"
import {
  Box,
  Button,
  Card,
  CardActionArea,
  Chip,
  IconButton,
  Tab,
  Tabs,
  Typography,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import {
  ArrowBack as ArrowBackIcon,
  Notifications as NotificationsIcon,
} from "@mui/icons-material"
import { useNavigate } from "react-router-dom"
import { themeConfig } from "../../../app/theme/AppTheme"
import { useNotifications } from "../../../app/backend/context/NotificationsContext"
import {
  getNotificationActionLabel,
  getNotificationRouteParts,
  inferNotificationTargetPath,
} from "../../../app/frontend/utils/notificationLabels"
import { resolveMobileNotificationTarget } from "../utils/mobileNotificationRoutes"
import { getESSDashboardPath } from "../utils/mobileRouteUtils"

const isAiInsight = (n: { action?: string; category?: string }) =>
  n?.action === "ai_insight" || n?.category === "insight"

const formatTime = (notification: { timestamp?: number; createdAt?: number }) => {
  const ts = Number(notification.timestamp || notification.createdAt || 0)
  if (!Number.isFinite(ts) || ts <= 0) return ""
  const d = new Date(ts)
  const now = new Date()
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  if (sameDay) {
    return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
  }
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" })
}

const MobileNotifications: React.FC = () => {
  const navigate = useNavigate()
  const [tab, setTab] = useState<"all" | "notifications" | "insights">("all")
  const {
    state,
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

  const filtered = useMemo(() => {
    const list = state.notifications || []
    if (tab === "insights") return list.filter(isAiInsight)
    if (tab === "notifications") return list.filter((n) => !isAiInsight(n))
    return list
  }, [state.notifications, tab])

  const openItem = (notification: { id: string; read?: boolean; metadata?: Record<string, unknown> }) => {
    if (canEdit) void markAsRead(notification.id)
    const raw =
      typeof notification.metadata?.path === "string"
        ? notification.metadata.path.trim()
        : inferNotificationTargetPath(notification as never)
    const target = resolveMobileNotificationTarget(raw)
    if (target) navigate(target)
  }

  if (!canView) {
    return (
      <Box sx={{ p: 3 }}>
        <Typography variant="body1" color="text.secondary" textAlign="center">
          You don&apos;t have permission to view notifications.
        </Typography>
      </Box>
    )
  }

  const navy = themeConfig.brandColors.navy
  const offWhite = themeConfig.brandColors.offWhite

  return (
    <Box
      sx={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        bgcolor: "background.default",
        overflow: "hidden",
      }}
    >
      <Box
        sx={{
          px: 0.5,
          py: 0.75,
          pt: `calc(8px + env(safe-area-inset-top, 0px))`,
          display: "flex",
          alignItems: "center",
          gap: 0.5,
          bgcolor: navy,
          color: offWhite,
          flexShrink: 0,
          minHeight: 52,
        }}
      >
        <IconButton size="small" onClick={() => navigate(getESSDashboardPath())} sx={{ color: offWhite }}>
          <ArrowBackIcon />
        </IconButton>
        <Typography variant="subtitle1" sx={{ flex: 1, fontWeight: 700 }}>
          Notifications
        </Typography>
        {canEdit && state.unreadCount > 0 && (
          <Typography
            variant="caption"
            onClick={() => void markAllAsRead()}
            sx={{ px: 1, py: 0.5, cursor: "pointer", fontWeight: 600 }}
          >
            Mark all read
          </Typography>
        )}
      </Box>

      <Tabs
        value={tab}
        onChange={(_, v) => setTab(v)}
        variant="fullWidth"
        sx={{
          flexShrink: 0,
          bgcolor: "background.paper",
          borderBottom: 1,
          borderColor: "divider",
          "& .Mui-selected": { color: navy, fontWeight: 700 },
        }}
      >
        <Tab label="All" value="all" sx={{ textTransform: "none", minHeight: 44 }} />
        <Tab label="Alerts" value="notifications" sx={{ textTransform: "none", minHeight: 44 }} />
        <Tab label="Insights" value="insights" sx={{ textTransform: "none", minHeight: 44 }} />
      </Tabs>

      <Box
        sx={{
          flex: 1,
          overflowY: "auto",
          WebkitOverflowScrolling: "touch",
          p: 1.5,
          pb: 2,
        }}
      >
        {filtered.length === 0 ? (
          <Box sx={{ py: 6, textAlign: "center" }}>
            <NotificationsIcon sx={{ fontSize: 48, color: alpha(navy, 0.25), mb: 1 }} />
            <Typography variant="body1" fontWeight={600}>
              All caught up
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              No notifications in this tab.
            </Typography>
          </Box>
        ) : (
          filtered.map((notification) => {
            const parts = getNotificationRouteParts(notification)
            const action = getNotificationActionLabel(notification)
            const preview = String(notification.message || notification.title || "").trim()
            const time = formatTime(notification)

            return (
              <Card
                key={notification.id}
                sx={{
                  mb: 1,
                  borderRadius: 2,
                  border: notification.read ? "1px solid" : `1px solid ${alpha(navy, 0.2)}`,
                  borderColor: notification.read ? "divider" : alpha(navy, 0.2),
                  bgcolor: notification.read ? "background.paper" : alpha(navy, 0.03),
                }}
              >
                <CardActionArea onClick={() => openItem(notification)} sx={{ p: 1.5 }}>
                  <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 0.35 }}>
                        <Typography variant="subtitle2" fontWeight={notification.read ? 600 : 800} noWrap>
                          {parts.section}
                        </Typography>
                        <Chip
                          label={action}
                          size="small"
                          sx={{
                            height: 20,
                            fontSize: "0.65rem",
                            bgcolor: alpha(navy, 0.08),
                            color: navy,
                          }}
                        />
                        {!notification.read && (
                          <Box
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: "50%",
                              bgcolor: navy,
                              ml: "auto",
                              flexShrink: 0,
                            }}
                          />
                        )}
                      </Box>
                      {preview && (
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          sx={{
                            fontSize: "0.85rem",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            display: "-webkit-box",
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: "vertical",
                          }}
                        >
                          {preview}
                        </Typography>
                      )}
                      {time && (
                        <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: "block" }}>
                          {time}
                        </Typography>
                      )}
                    </Box>
                  </Box>
                </CardActionArea>
              </Card>
            )
          })
        )}

      </Box>

      <Box
        sx={{
          flexShrink: 0,
          px: 2,
          py: 1.25,
          pb: `calc(10px + env(safe-area-inset-bottom, 0px))`,
          borderTop: 1,
          borderColor: "divider",
          bgcolor: "background.paper",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 1,
        }}
      >
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: 1,
            width: "100%",
            maxWidth: 360,
          }}
        >
          <Button
            variant="contained"
            disabled={!canEdit || state.unreadCount === 0}
            onClick={() => void markAllAsRead()}
            sx={{
              flex: "1 1 45%",
              minWidth: 140,
              textTransform: "none",
              fontWeight: 600,
              bgcolor: navy,
              color: offWhite,
              "&:hover": { bgcolor: themeConfig.colors.primary.light },
            }}
          >
            Mark all read
          </Button>
          <Button
            variant="outlined"
            color="error"
            disabled={!canDelete || filtered.length === 0}
            onClick={() => void deleteAllNotifications()}
            sx={{
              flex: "1 1 45%",
              minWidth: 140,
              textTransform: "none",
              fontWeight: 600,
            }}
          >
            Clear all
          </Button>
        </Box>
      </Box>
    </Box>
  )
}

export default MobileNotifications
