import type { PreferencesSettings } from "../interfaces/Settings"

export type NotificationSectionKey =
  | "hr"
  | "stock"
  | "finance"
  | "booking"
  | "system"
  | "marketing"
  | "messenger"

type PreferenceChannel = "push" | "email" | "sms"

type SectionPreferences = Record<string, Partial<Record<PreferenceChannel, boolean>>>

const DEFAULT_IN_APP_ENABLED = true

/** Maps notification section + action (+ optional hint) to Settings preference category key. */
export function resolveNotificationPreferenceKey(
  section: string,
  action: string,
  entityHint?: string,
): string {
  const hint = String(entityHint || "").toLowerCase()
  const normalizedSection = String(section || "").toLowerCase()

  if (normalizedSection === "hr") {
    if (action === "approved" || action === "rejected") return "leaveRequest"
    if (hint.includes("time off") || hint.includes("leave")) return "leaveRequest"
    if (action === "created") return "newEmployee"
    return "employeeUpdate"
  }

  if (normalizedSection === "stock") {
    if (action === "low_stock") return "lowStock"
    if (action === "created") return "orderReceived"
    return "stockUpdate"
  }

  if (normalizedSection === "finance") {
    if (action === "created") return "invoiceCreated"
    return "paymentReceived"
  }

  if (normalizedSection === "booking" || normalizedSection === "bookings") {
    if (action === "deleted") return "bookingCancelled"
    if (action === "created") return "newBooking"
    return "bookingUpdate"
  }

  if (normalizedSection === "messenger") {
    return "newMessage"
  }

  if (normalizedSection === "system" || normalizedSection === "user") {
    if (action === "low_stock") return "lowStock"
    return "systemNotifications"
  }

  return "systemNotifications"
}

function normalizeSectionKey(section: string): NotificationSectionKey {
  const s = String(section || "").toLowerCase()
  if (s === "bookings") return "booking"
  if (s === "pos") return "system"
  if (s === "company" || s === "site" || s === "subsite" || s === "checklist") return "system"
  if (s === "messenger") return "messenger"
  if (s === "hr" || s === "stock" || s === "finance" || s === "booking" || s === "marketing") {
    return s as NotificationSectionKey
  }
  return "system"
}

export function isInAppNotificationEnabled(
  preferences: PreferencesSettings | null | undefined,
  section: string,
  preferenceKey: string,
  options?: {
    /** Stock low-stock also respects legacy emailPreferences.lowStock when false. */
    requireLowStockEmailPref?: boolean
  },
): boolean {
  if (!preferences) return DEFAULT_IN_APP_ENABLED

  if (preferences.notifications?.push === false) return false

  if (options?.requireLowStockEmailPref && preferences.emailPreferences?.lowStock === false) {
    return false
  }

  const sectionKey = normalizeSectionKey(section)
  const sectionPrefs = (preferences.notificationPreferences || {}) as Record<string, SectionPreferences>
  const category = sectionPrefs[sectionKey]?.[preferenceKey]
  if (!category) return DEFAULT_IN_APP_ENABLED

  // In-app bell uses the "push" toggle in Settings (email/sms are future channels).
  if (category.push === false) return false
  return true
}

/** Attach user notification preferences for createNotification preference gating. */
export function attachNotificationPreferences(
  preferences: PreferencesSettings | null | undefined,
  extra?: Record<string, unknown>,
  entityHint?: string,
): Record<string, unknown> {
  return {
    ...(extra || {}),
    preferences,
    ...(entityHint ? { entityHint } : {}),
  }
}
