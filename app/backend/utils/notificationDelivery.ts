import type { NotificationAction } from "../interfaces/Notifications"
import type { PreferencesSettings } from "../interfaces/Settings"
import { createNotification } from "../functions/Notifications"
import {
  isInAppNotificationEnabled,
  resolveNotificationPreferenceKey,
} from "./notificationPreferences"

export type { NotificationSectionKey } from "./notificationPreferences"
export {
  attachNotificationPreferences,
  isInAppNotificationEnabled,
  resolveNotificationPreferenceKey,
} from "./notificationPreferences"

export interface DeliverNotificationOptions {
  companyId: string
  userIds: string | string[]
  section: string
  action: NotificationAction | string
  title: string
  message: string
  preferenceKey?: string
  entityHint?: string
  preferences?: PreferencesSettings | null
  skipPreferenceCheck?: boolean
  extra?: Record<string, unknown>
}

/** Create the same in-app notification for one or more users (respecting preferences). */
export async function deliverNotification(options: DeliverNotificationOptions): Promise<string[]> {
  const {
    companyId,
    userIds,
    section,
    action,
    title,
    message,
    preferenceKey,
    entityHint,
    preferences,
    skipPreferenceCheck,
    extra,
  } = options

  const recipients = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).map((id) => String(id || "").trim()).filter(Boolean))]
  if (!companyId || recipients.length === 0) return []

  const prefKey = preferenceKey || resolveNotificationPreferenceKey(section, String(action), entityHint)
  const requireLowStockEmailPref = String(action) === "low_stock"

  const createdIds: string[] = []
  for (const userId of recipients) {
    if (
      !skipPreferenceCheck &&
      !isInAppNotificationEnabled(preferences, section, prefKey, { requireLowStockEmailPref })
    ) {
      continue
    }

    const { preferences: _p, preferenceKey: _k, ...payloadExtra } = (extra || {}) as Record<string, unknown>

    try {
      const id = await createNotification(companyId, userId, section, String(action), title, message, {
        ...payloadExtra,
        preferenceKey: prefKey,
      })
      if (id) createdIds.push(id)
    } catch {
      // Best-effort per recipient
    }
  }

  return createdIds
}

export interface ParLevelLike {
  productId?: string
  parLevel?: number
}

/** True when on-hand quantity is at or below configured low / par thresholds. */
export function isLowStockState(
  product: { currentStock?: number; predictedStock?: number; lowStock?: number; lowStockLevel?: number; parLevel?: number } | null | undefined,
  parLevels: ParLevelLike[] | undefined,
  productId: string,
): boolean {
  if (!product) return false
  const current = Number(product.currentStock ?? product.predictedStock ?? 0)
  if (current <= 0) return true

  const lowThreshold = Number(product.lowStock ?? product.lowStockLevel ?? 0)
  if (lowThreshold > 0 && current <= lowThreshold) return true

  const row = parLevels?.find((p) => String(p.productId || "") === productId)
  const par = Number(row?.parLevel ?? product.parLevel ?? 0)
  if (par > 0 && current < par) return true

  return false
}

export function crossedIntoLowStock(
  before: Parameters<typeof isLowStockState>[0],
  after: Parameters<typeof isLowStockState>[0],
  parLevels: ParLevelLike[] | undefined,
  productId: string,
): boolean {
  return !isLowStockState(before, parLevels, productId) && isLowStockState(after, parLevels, productId)
}
