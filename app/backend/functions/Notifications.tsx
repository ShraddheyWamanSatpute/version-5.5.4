// Legacy module retained for compatibility.
// Notifications are now handled via the data layer (Supabase provider).
export * from "../data/Notifications"

import type { Notification } from "../interfaces/Notifications"
import type { PreferencesSettings } from "../interfaces/Settings"
import {
  isInAppNotificationEnabled,
  resolveNotificationPreferenceKey,
} from "../utils/notificationPreferences"
import {
  createNotificationInDb,
  fetchNotificationsFromDb,
  fetchFilteredNotificationsFromDb,
  markNotificationAsReadInDb,
  markAllNotificationsAsReadInDb,
  deleteNotificationFromDb,
  deleteAllNotificationsFromDb,
  fetchNotificationSettingsFromDb,
  saveNotificationSettingsToDb,
  getUnreadNotificationCountFromDb,
  getUnreadCountForUserFromDb,
  getUserNotificationHistoryFromDb,
  cleanupOldNotificationsFromDb,
} from "../data/Notifications"

/**
 * Back-compat helper used throughout contexts/components.
 * Writes into Supabase notifications via ops-router.
 */
export async function createNotification(
  companyId: string,
  userId: string,
  section: string,
  action: string,
  title: string,
  message: string,
  extra?: Record<string, any>,
): Promise<string> {
  const preferences = extra?.preferences as PreferencesSettings | undefined
  const preferenceKey =
    (extra?.preferenceKey as string | undefined) ||
    resolveNotificationPreferenceKey(section, action, extra?.entityHint as string | undefined)
  const skipPreferenceCheck = Boolean(extra?.skipPreferenceCheck)

  if (preferences && !skipPreferenceCheck) {
    if (
      !isInAppNotificationEnabled(preferences, section, preferenceKey, {
        requireLowStockEmailPref: action === "low_stock",
      })
    ) {
      return ""
    }
  }

  const {
    preferences: _preferences,
    preferenceKey: _preferenceKey,
    skipPreferenceCheck: _skip,
    entityHint: _entityHint,
    ...payloadExtra
  } = extra || {}

  const basePath = `companies/${companyId}`
  const now = Date.now()
  const payload: any = {
    type: String(section || "system"),
    action: String(action || ""),
    title: String(title || "").trim(),
    message: String(message || "").trim(),
    timestamp: typeof extra?.timestamp === "number" ? extra.timestamp : now,
    createdAt: now,
    updatedAt: now,
    read: Boolean(extra?.read),
    priority: String(extra?.priority || "medium"),
    category: String(extra?.category || "info"),
    userId: String(userId || "").trim(),
    companyId: String(companyId || extra?.companyId || "").trim(),
    ...(payloadExtra || {}),
  } satisfies Partial<Notification>
  return await createNotificationInDb(basePath, payload as any)
}

// Back-compat aliases expected by `NotificationsContext`
const notificationBasePath = (companyIdOrBasePath: string, siteId?: string, subsiteId?: string): string => {
  const raw = String(companyIdOrBasePath || "").trim()
  if (raw.startsWith("companies/")) return raw
  const parts = [`companies/${raw}`]
  if (siteId) parts.push(`sites/${siteId}`)
  if (subsiteId) parts.push(`subsites/${subsiteId}`)
  return parts.join("/")
}

export const getNotifications = (
  companyId: string,
  userId: string,
  siteId?: string,
  subsiteId?: string,
  limit?: number,
) => fetchNotificationsFromDb(notificationBasePath(companyId), userId, limit)

export const getFilteredNotifications = (
  companyId: string,
  userId: string,
  filter: any,
  siteId?: string,
  subsiteId?: string,
) => fetchFilteredNotificationsFromDb(notificationBasePath(companyId), { ...(filter || {}), userId, siteId, subsiteId })

export const markNotificationAsRead = (
  companyId: string,
  notificationId: string,
  userId?: string,
  siteId?: string,
  subsiteId?: string,
) => markNotificationAsReadInDb(notificationBasePath(companyId), notificationId, userId)

export const markAllNotificationsAsRead = (
  companyId: string,
  userId: string,
  siteId?: string,
  subsiteId?: string,
) => markAllNotificationsAsReadInDb(notificationBasePath(companyId), userId)

export const deleteNotification = (
  companyId: string,
  notificationId: string,
  userId?: string,
  siteId?: string,
  subsiteId?: string,
) => deleteNotificationFromDb(notificationBasePath(companyId), notificationId, userId)

export const deleteAllNotifications = (
  companyId: string,
  userId: string,
  siteId?: string,
  subsiteId?: string,
) => deleteAllNotificationsFromDb(notificationBasePath(companyId), userId)

export const getNotificationSettings = (
  companyId: string,
  userId: string,
  siteId?: string,
  subsiteId?: string,
) => fetchNotificationSettingsFromDb(notificationBasePath(companyId), userId)

export const saveNotificationSettings = (
  companyId: string,
  settings: any,
  siteId?: string,
  subsiteId?: string,
) => saveNotificationSettingsToDb(notificationBasePath(companyId), settings)

export const getUnreadNotificationCount = (
  companyId: string,
  userId: string,
  siteId?: string,
  subsiteId?: string,
) => getUnreadNotificationCountFromDb(notificationBasePath(companyId), userId)

export const getUnreadCountForUser = (
  companyId: string,
  userId: string,
  siteId?: string,
  subsiteId?: string,
) => getUnreadCountForUserFromDb(notificationBasePath(companyId), userId)

export const getUserNotificationHistory = (
  companyId: string,
  userId: string,
  filter?: any,
  siteId?: string,
  subsiteId?: string,
) => getUserNotificationHistoryFromDb(notificationBasePath(companyId), userId, filter)

export const cleanupOldNotifications = (
  companyId: string,
  daysOld?: number,
  siteId?: string,
  subsiteId?: string,
) => cleanupOldNotificationsFromDb(notificationBasePath(companyId), daysOld)

export const getNotificationStats = async () => ({})
export const createCompanyNotification = async () => ""
export const createSiteNotification = async (
  companyId: string,
  userId: string,
  action: string,
  title: string,
  message: string,
  extra?: Record<string, any>,
) => createNotification(companyId, userId, "site", action, title, message, extra)

export const createChecklistNotification = async (
  companyId: string,
  userId: string,
  action: string,
  title: string,
  message: string,
  extra?: Record<string, any>,
) => createNotification(companyId, userId, "checklist", action, title, message, extra)

export const createStockNotification = async (
  companyId: string,
  userId: string,
  action: string,
  title: string,
  message: string,
  extra?: Record<string, any>,
) => createNotification(companyId, userId, "stock", action, title, message, extra)
