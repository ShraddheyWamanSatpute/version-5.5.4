import type {
  NotificationAction,
  NotificationCategory,
  NotificationPriority,
  NotificationType,
} from "../interfaces/Notifications"
import { AI_FEATURE_KEYS } from "../constants/AIFeatures"

export type AIInsightNotification = {
  insightKey: string
  type: NotificationType
  action: NotificationAction
  title: string
  message: string
  priority: NotificationPriority
  category: NotificationCategory
  path: string
  details?: Record<string, any>
}

type ScoredInsight = AIInsightNotification & {
  score?: number
}

const safeArray = <T = any>(value: unknown): T[] => (Array.isArray(value) ? value as T[] : [])
const num = (value: unknown, fallback = 0) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

const getProductName = (product: any) =>
  String(product?.name || product?.itemName || product?.productName || product?.title || "Stock item")

const getCurrentStock = (product: any) =>
  num(product?.currentStock ?? product?.stock ?? product?.quantity ?? product?.qty ?? product?.purchase?.quantity)

const getParLevel = (product: any) =>
  num(product?.parLevel ?? product?.reorderLevel ?? product?.minimumStock ?? product?.minStock ?? product?.purchase?.parLevel)

const isActiveEmployee = (employee: any) => {
  const status = String(employee?.status || "").toLowerCase()
  return status !== "inactive" && status !== "terminated" && status !== "suspended" && employee?.doNotIncludeOnRota !== true
}

const todayKey = () => new Date().toISOString().slice(0, 10)

function toDateKey(value: any): string {
  if (value === undefined || value === null || value === "") return ""
  if (typeof value === "number") {
    const date = new Date(value < 10000000000 ? value * 1000 : value)
    return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : ""
  }
  return String(value).slice(0, 10)
}

function getBookingDate(booking: any): string {
  return toDateKey(booking?.date || booking?.bookingDate || booking?.startDate || booking?.createdAt)
}

function isWithinNextDays(dateText: string, days: number): boolean {
  if (!dateText) return false
  const date = new Date(`${dateText}T00:00:00`)
  if (!Number.isFinite(date.getTime())) return false
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + days)
  return date >= start && date <= end
}

const toDateOnly = (value: unknown): string => {
  const raw = String(value || "").trim()
  if (!raw) return ""
  return raw.slice(0, 10)
}

const daysUntil = (dateText: string): number | null => {
  const d = toDateOnly(dateText)
  if (!d) return null
  const date = new Date(`${d}T00:00:00`)
  if (!Number.isFinite(date.getTime())) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const diffMs = date.getTime() - today.getTime()
  return Math.floor(diffMs / (1000 * 60 * 60 * 24))
}

const normalizeBarcode = (value: unknown) => String(value || "").trim()
const isActiveFlag = (value: any) => value?.active !== false && value?.isActive !== false && value?.enabled !== false

function dateInNextDays(value: unknown, days: number): boolean {
  const dateText = toDateOnly(value)
  if (!dateText) return false
  return isWithinNextDays(dateText, days)
}

function dateInPast(value: unknown): boolean {
  const dateText = toDateOnly(value)
  if (!dateText) return false
  const date = new Date(`${dateText}T00:00:00`)
  if (!Number.isFinite(date.getTime())) return false
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return date < today
}

export function buildAIInsightNotifications(input: {
  stockState?: any
  hrState?: any
  bookingsState?: any
  posState?: any
  financeState?: any
  feedbackAdjustments?: Record<string, number>
  suppressedInsightKeys?: string[]
}): AIInsightNotification[] {
  const insights: ScoredInsight[] = []
  const suppressedInsightKeys = new Set(input.suppressedInsightKeys || [])
  const products = safeArray<any>(input.stockState?.products)
  const purchases = safeArray<any>(input.stockState?.purchaseHistory || input.stockState?.purchases)
  const lowStock = products
    .map((product) => ({
      product,
      name: getProductName(product),
      current: getCurrentStock(product),
      par: getParLevel(product),
    }))
    .filter((item) => item.par > 0 && item.current <= item.par)
    .sort((a, b) => (a.current / Math.max(a.par, 1)) - (b.current / Math.max(b.par, 1)))

  if (lowStock.length > 0) {
    const top = lowStock.slice(0, 3)
    insights.push({
      insightKey: `stock-order:${todayKey()}:${top.map((item) => item.name).join("|")}`,
      type: "stock",
      action: "ai_insight",
      title: "AI insight: add stock to order",
      message: `${lowStock.length} item${lowStock.length === 1 ? "" : "s"} are at or below par. Add ${top.map((item) => item.name).join(", ")} to the next order.`,
      priority: lowStock.length >= 5 ? "high" : "medium",
      category: "insight",
      path: "/Stock/PurchaseOrders",
      details: {
        aiFeatureKey: AI_FEATURE_KEYS.stockUsageSuggestions,
        score: lowStock.length >= 5 ? 80 : 55,
        lowStockCount: lowStock.length,
        items: top.map(({ name, current, par }) => ({ name, current, par })),
      },
      score: lowStock.length >= 5 ? 80 : 55,
    })
  }

  const bookings = safeArray<any>(input.bookingsState?.bookings || input.bookingsState?.state?.bookings)
  const upcomingBookings = bookings.filter((booking) => isWithinNextDays(getBookingDate(booking), 7))
  const covers = upcomingBookings.reduce((sum, booking) => sum + num(booking?.guests ?? booking?.covers ?? booking?.partySize, 2), 0)
  const employees = safeArray<any>(input.hrState?.employees)
  const activeEmployees = employees.filter(isActiveEmployee)
  const schedules = safeArray<any>(input.hrState?.schedules)
  const upcomingSchedules = schedules.filter((schedule) => isWithinNextDays(String(schedule?.date || "").slice(0, 10), 7))

  const bookingPressure = activeEmployees.length > 0 ? covers / activeEmployees.length : covers
  const scheduleCoverage = upcomingSchedules.length > 0 ? upcomingSchedules.length / 7 : 0
  if (upcomingBookings.length >= 8 && (bookingPressure >= 10 || scheduleCoverage < Math.max(2, activeEmployees.length * 0.35))) {
    insights.push({
      insightKey: `hr-staffing:${todayKey()}:${upcomingBookings.length}:${covers}:${upcomingSchedules.length}`,
      type: "hr",
      action: "ai_insight",
      title: "AI insight: schedule more staff",
      message: `${upcomingBookings.length} upcoming booking${upcomingBookings.length === 1 ? "" : "s"} (${covers} covers) may need more rota cover. Review the next 7 days before service peaks.`,
      priority: covers >= 120 ? "high" : "medium",
      category: "insight",
      path: "/HR/Scheduling/ScheduleManager",
      details: {
        score: covers >= 120 ? 88 : 68,
        upcomingBookings: upcomingBookings.length,
        covers,
        upcomingSchedules: upcomingSchedules.length,
        activeEmployees: activeEmployees.length,
      },
      score: covers >= 120 ? 88 : 68,
    })
  }

  const timeOffs = safeArray<any>(input.hrState?.timeOffs)
  const approvedUpcomingTimeOffs = timeOffs.filter((timeOff) => {
    const status = String(timeOff?.status || "").toLowerCase()
    const start = toDateKey(timeOff?.startDate || timeOff?.from)
    return status === "approved" && isWithinNextDays(start, 14)
  })
  if (approvedUpcomingTimeOffs.length >= 2 && upcomingBookings.length >= 5) {
    insights.push({
      insightKey: `hr-timeoff-cover:${todayKey()}:${approvedUpcomingTimeOffs.length}:${upcomingBookings.length}`,
      type: "hr",
      action: "ai_insight",
      title: "AI insight: cover time off",
      message: `${approvedUpcomingTimeOffs.length} approved time-off request${approvedUpcomingTimeOffs.length === 1 ? "" : "s"} overlap with upcoming demand. Check rota gaps before approving more leave.`,
      priority: "medium",
      category: "insight",
      path: "/HR/Management/TimeOff",
      details: {
        score: approvedUpcomingTimeOffs.length >= 4 ? 76 : 62,
        approvedUpcomingTimeOffs: approvedUpcomingTimeOffs.length,
        upcomingBookings: upcomingBookings.length,
      },
      score: approvedUpcomingTimeOffs.length >= 4 ? 76 : 62,
    })
  }

  const sales = safeArray<any>(input.posState?.sales)
  const topSoldNames = new Map<string, number>()
  sales.slice(-250).forEach((sale) => {
    const items = safeArray<any>(sale?.items || sale?.lineItems)
    items.forEach((item) => {
      const name = String(item?.name || item?.itemName || item?.productName || "").trim()
      if (!name) return
      topSoldNames.set(name, (topSoldNames.get(name) || 0) + num(item?.quantity ?? item?.qty, 1))
    })
  })
  const topSoldLowStock = lowStock.filter((item) => (topSoldNames.get(item.name) || 0) > 0).slice(0, 3)
  if (topSoldLowStock.length > 0) {
    insights.push({
      insightKey: `pos-stock-demand:${todayKey()}:${topSoldLowStock.map((item) => item.name).join("|")}`,
      type: "pos",
      action: "ai_insight",
      title: "AI insight: sales are draining stock",
      message: `${topSoldLowStock.map((item) => item.name).join(", ")} are selling and low on stock. Increase the next order or adjust par levels.`,
      priority: "high",
      category: "insight",
      path: "/Stock/Management/ParLevels",
      details: {
        aiFeatureKey: AI_FEATURE_KEYS.stockUsageSuggestions,
        score: 92,
        items: topSoldLowStock.map(({ name, current, par }) => ({ name, current, par, sold: topSoldNames.get(name) || 0 })),
      },
      score: 92,
    })
  }

  const fastMovingParCandidates = lowStock
    .map((item) => ({
      ...item,
      sold: topSoldNames.get(item.name) || 0,
      suggestedPar: Math.max(item.par + 1, Math.ceil((topSoldNames.get(item.name) || 0) * 1.25)),
    }))
    .filter((item) => item.sold >= Math.max(3, item.par))
    .slice(0, 5)
  if (fastMovingParCandidates.length > 0) {
    const top = fastMovingParCandidates.slice(0, 3)
    insights.push({
      insightKey: `stock-usage-par-up:${todayKey()}:${top.map((item) => item.name).join("|")}`,
      type: "stock",
      action: "ai_insight",
      title: "AI insight: increase par levels for fast sellers",
      message: `${top.map((item) => item.name).join(", ")} are selling faster than their par levels. Raise par before the next busy period.`,
      priority: "high",
      category: "insight",
      path: "/Stock/Management/ParLevels",
      details: {
        aiFeatureKey: AI_FEATURE_KEYS.stockUsageSuggestions,
        score: 88,
        items: top.map(({ name, current, par, sold, suggestedPar }) => ({ name, current, par, sold, suggestedPar })),
      },
      score: 88,
    })
  }

  const slowMovingOverstock = products
    .map((product) => {
      const name = getProductName(product)
      const current = getCurrentStock(product)
      const par = getParLevel(product)
      return { name, current, par, sold: topSoldNames.get(name) || 0 }
    })
    .filter((item) => item.par > 0 && item.current >= item.par * 2 && item.sold === 0)
    .sort((a, b) => (b.current / Math.max(b.par, 1)) - (a.current / Math.max(a.par, 1)))
    .slice(0, 5)
  if (slowMovingOverstock.length > 0) {
    const top = slowMovingOverstock.slice(0, 3)
    insights.push({
      insightKey: `stock-usage-overstock:${todayKey()}:${top.map((item) => item.name).join("|")}`,
      type: "stock",
      action: "ai_insight",
      title: "AI insight: review slow-moving overstock",
      message: `${top.map((item) => item.name).join(", ")} are above par with no recent sales. Consider reducing par, pausing orders, or promoting usage.`,
      priority: slowMovingOverstock.length >= 4 ? "medium" : "low",
      category: "insight",
      path: "/Stock/Management/ParLevels",
      details: {
        aiFeatureKey: AI_FEATURE_KEYS.stockUsageSuggestions,
        score: slowMovingOverstock.length >= 4 ? 62 : 42,
        items: top,
      },
      score: slowMovingOverstock.length >= 4 ? 62 : 42,
    })
  }

  const bills = safeArray<any>(input.posState?.bills)
  const recentBills = bills.slice(-250)
  const grossTakings = recentBills.reduce((sum, bill) => sum + num(bill?.total ?? bill?.amount ?? bill?.grandTotal), 0)
  const discounts = recentBills.reduce((sum, bill) => sum + num(bill?.discount ?? bill?.discountAmount ?? bill?.discountTotal), 0)
  const refunds = safeArray<any>(input.posState?.refunds || input.posState?.corrections)
  const discountRate = grossTakings > 0 ? (discounts / grossTakings) * 100 : 0
  if (grossTakings > 0 && discountRate >= 8) {
    insights.push({
      insightKey: `pos-discount-leakage:${todayKey()}:${Math.round(discountRate)}`,
      type: "pos",
      action: "ai_insight",
      title: "AI insight: discount leakage is high",
      message: `Discounts are about ${Math.round(discountRate)}% of recent takings. Review discount reasons, manager approvals, and promo setup.`,
      priority: discountRate >= 15 ? "high" : "medium",
      category: "warning",
      path: "/POS/Corrections",
      details: {
        aiFeatureKey: AI_FEATURE_KEYS.posPromotionAnalysis,
        score: discountRate >= 15 ? 86 : 66,
        grossTakings,
        discounts,
        discountRate,
        refundCount: refunds.length,
      },
      score: discountRate >= 15 ? 86 : 66,
    })
  }

  const promotions = safeArray<any>(input.posState?.promotions)
  const discountsConfigured = safeArray<any>(input.posState?.discounts)
  const activePromotions = promotions.filter(isActiveFlag)
  const endingPromotions = activePromotions
    .filter((promo) => dateInNextDays(promo?.validTo || promo?.endDate || promo?.endsAt || promo?.expiryDate, 7))
    .slice(0, 5)
  if (endingPromotions.length > 0) {
    const top = endingPromotions.slice(0, 3)
    insights.push({
      insightKey: `pos-promo-ending:${todayKey()}:${top.map((promo) => promo?.id || promo?.name || promo?.code).join("|")}`,
      type: "pos",
      action: "ai_insight",
      title: "AI insight: promotions ending soon",
      message: `${endingPromotions.length} promotion${endingPromotions.length === 1 ? "" : "s"} end in the next 7 days. Check usage and decide whether to extend, replace, or close them.`,
      priority: "medium",
      category: "insight",
      path: "/POS/Management/Promotions",
      details: {
        aiFeatureKey: AI_FEATURE_KEYS.posPromotionAnalysis,
        score: 58,
        promotions: top.map((promo) => ({
          name: promo?.name || promo?.code || "Promotion",
          validTo: promo?.validTo || promo?.endDate || promo?.endsAt || promo?.expiryDate,
          usageCount: promo?.usageCount,
          usageLimit: promo?.usageLimit,
        })),
      },
      score: 58,
    })
  }

  const expiredActivePromotions = activePromotions
    .filter((promo) => dateInPast(promo?.validTo || promo?.endDate || promo?.endsAt || promo?.expiryDate))
    .slice(0, 5)
  if (expiredActivePromotions.length > 0) {
    const top = expiredActivePromotions.slice(0, 3)
    insights.push({
      insightKey: `pos-promo-expired-active:${todayKey()}:${top.map((promo) => promo?.id || promo?.name || promo?.code).join("|")}`,
      type: "pos",
      action: "ai_insight",
      title: "AI insight: expired promotions are still active",
      message: `${expiredActivePromotions.length} active promotion${expiredActivePromotions.length === 1 ? "" : "s"} appear to be past their end date. Deactivate or update them before the next service.`,
      priority: "high",
      category: "warning",
      path: "/POS/Management/Promotions",
      details: {
        aiFeatureKey: AI_FEATURE_KEYS.posPromotionAnalysis,
        score: 90,
        promotions: top.map((promo) => ({
          name: promo?.name || promo?.code || "Promotion",
          validTo: promo?.validTo || promo?.endDate || promo?.endsAt || promo?.expiryDate,
        })),
      },
      score: 90,
    })
  }

  const nearLimitDiscounts = [...activePromotions, ...discountsConfigured.filter(isActiveFlag)]
    .map((item) => ({
      name: item?.name || item?.code || "Promotion/discount",
      usageCount: num(item?.usageCount, 0),
      usageLimit: num(item?.usageLimit, 0),
    }))
    .filter((item) => item.usageLimit > 0 && item.usageCount / item.usageLimit >= 0.85)
    .slice(0, 5)
  if (nearLimitDiscounts.length > 0) {
    const top = nearLimitDiscounts.slice(0, 3)
    insights.push({
      insightKey: `pos-promo-usage-limit:${todayKey()}:${top.map((item) => item.name).join("|")}`,
      type: "pos",
      action: "ai_insight",
      title: "AI insight: promotion usage limits are nearly reached",
      message: `${top.map((item) => item.name).join(", ")} are close to usage limits. Decide whether to extend limits or prepare a replacement offer.`,
      priority: "medium",
      category: "insight",
      path: "/POS/Management/Promotions",
      details: {
        aiFeatureKey: AI_FEATURE_KEYS.posPromotionAnalysis,
        score: 64,
        items: top,
      },
      score: 64,
    })
  }

  const pendingTimeOffs = timeOffs.filter((timeOff) => String(timeOff?.status || "").toLowerCase() === "pending")
  if (pendingTimeOffs.length > 0 && upcomingBookings.length >= 8 && covers >= 60) {
    insights.push({
      insightKey: `hr-pending-leave-demand:${todayKey()}:${pendingTimeOffs.length}:${covers}`,
      type: "hr",
      action: "ai_insight",
      title: "AI insight: hold leave approvals until rota is checked",
      message: `${pendingTimeOffs.length} pending leave request${pendingTimeOffs.length === 1 ? "" : "s"} sit near ${covers} upcoming covers. Check rota coverage before approval.`,
      priority: covers >= 120 ? "high" : "medium",
      category: "warning",
      path: "/HR/Management/TimeOff",
      details: {
        score: covers >= 120 ? 84 : 64,
        pendingTimeOffs: pendingTimeOffs.length,
        upcomingBookings: upcomingBookings.length,
        covers,
        upcomingSchedules: upcomingSchedules.length,
      },
      score: covers >= 120 ? 84 : 64,
    })
  }

  const financeState = input.financeState || {}
  const expenses = safeArray<any>(financeState.expenses || financeState.bills)
  const recentExpenses = expenses.slice(-100)
  const expenseTotal = recentExpenses.reduce((sum, expense) => sum + num(expense?.amount ?? expense?.total ?? expense?.value), 0)
  if (grossTakings > 0 && expenseTotal > 0) {
    const expenseRatio = (expenseTotal / grossTakings) * 100
    if (expenseRatio >= 75) {
      insights.push({
        insightKey: `finance-expense-pressure:${todayKey()}:${Math.round(expenseRatio)}`,
        type: "finance",
        action: "ai_insight",
        title: "AI insight: expense pressure is high",
        message: `Recent expenses are about ${Math.round(expenseRatio)}% of POS takings. Review supplier costs, labour spend, and discretionary purchases.`,
        priority: expenseRatio >= 95 ? "high" : "medium",
        category: "warning",
        path: "/Finance/Expenses",
        details: {
          score: expenseRatio >= 95 ? 90 : 70,
          expenseTotal,
          grossTakings,
          expenseRatio,
        },
        score: expenseRatio >= 95 ? 90 : 70,
      })
    }
  }

  // ======================
  // Stock expiry insights
  // ======================
  // Expiry is tracked from purchase date + product shelf-life, with optional per-purchase override.
  const productById = new Map(products.map((p) => [String(p?.id || ""), p]))
  const expiryRows: Array<{ name: string; expiryDate: string; warnDays: number; days: number }> = []
  for (const purchase of purchases) {
    const purchaseDate = toDateOnly(purchase?.dateUK || purchase?.deliveryDate || purchase?.orderDate || purchase?.date || purchase?.createdAt)
    const items = safeArray<any>(purchase?.items)
    for (const item of items) {
      const productId = String(item?.productId || item?.itemID || "")
      const product = productById.get(productId)
      if (!product) continue
      const enabled = Boolean(product?.expiration?.enabled)
      if (!enabled) continue
      const shelfLifeDays = num(product?.expiration?.shelfLifeDays, 0)
      const warnDays = num(product?.expiration?.warnDays, 0)
      const overrideExpiry = toDateOnly(item?.expiryDate)
      const computed = shelfLifeDays > 0 ? (() => {
        if (!purchaseDate) return ""
        const dt = new Date(`${purchaseDate}T00:00:00`)
        if (!Number.isFinite(dt.getTime())) return ""
        dt.setDate(dt.getDate() + shelfLifeDays)
        return dt.toISOString().slice(0, 10)
      })() : ""
      const expiryDate = overrideExpiry || computed
      const days = expiryDate ? daysUntil(expiryDate) : null
      if (!expiryDate || days === null) continue
      const name = getProductName(product)
      expiryRows.push({ name, expiryDate, warnDays, days })
    }
  }

  const expired = expiryRows.filter((row) => row.days < 0).sort((a, b) => a.days - b.days)
  const expiringSoon = expiryRows
    .filter((row) => row.days >= 0 && row.warnDays > 0 && row.days <= row.warnDays)
    .sort((a, b) => a.days - b.days)

  if (expired.length > 0) {
    const top = expired.slice(0, 3)
    insights.push({
      insightKey: `stock-expired:${todayKey()}:${top.map((i) => i.name).join("|")}`,
      type: "stock",
      action: "ai_insight",
      title: "AI insight: expired stock items",
      message: `${expired.length} item${expired.length === 1 ? "" : "s"} are expired. Review ${top.map((i) => i.name).join(", ")}.`,
      priority: "high",
      category: "alert",
      path: "/Stock/Reports",
      details: {
        aiFeatureKey: AI_FEATURE_KEYS.stockExpiration,
        score: 96,
        reportId: "expiry-barcode-health",
        expiredCount: expired.length,
        items: top.map((i) => ({ name: i.name, expiryDate: i.expiryDate, days: i.days })),
      },
      score: 96,
    })
  }

  if (expiringSoon.length > 0) {
    const top = expiringSoon.slice(0, 3)
    insights.push({
      insightKey: `stock-expiring-soon:${todayKey()}:${top.map((i) => i.name).join("|")}`,
      type: "stock",
      action: "ai_insight",
      title: "AI insight: stock expiring soon",
      message: `${expiringSoon.length} item${expiringSoon.length === 1 ? "" : "s"} are expiring soon. Next up: ${top.map((i) => i.name).join(", ")}.`,
      priority: expiringSoon.length >= 8 ? "high" : "medium",
      category: "warning",
      path: "/Stock/Reports",
      details: {
        aiFeatureKey: AI_FEATURE_KEYS.stockExpiration,
        score: expiringSoon.length >= 8 ? 82 : 58,
        reportId: "expiry-barcode-health",
        expiringSoonCount: expiringSoon.length,
        items: top.map((i) => ({ name: i.name, expiryDate: i.expiryDate, days: i.days, warnDays: i.warnDays })),
      },
      score: expiringSoon.length >= 8 ? 82 : 58,
    })
  }

  // ======================
  // Barcode hygiene insights
  // ======================
  const missingPrimaryBarcode = products
    .map((product) => ({ product, name: getProductName(product), barcode: normalizeBarcode(product?.barcode), sku: String(product?.sku || "").trim() }))
    .filter((row) => !row.barcode)

  if (missingPrimaryBarcode.length > 0) {
    const top = missingPrimaryBarcode.slice(0, 3)
    insights.push({
      insightKey: `stock-missing-barcode:${todayKey()}:${top.map((i) => i.name).join("|")}`,
      type: "stock",
      action: "ai_insight",
      title: "AI insight: add missing barcodes",
      message: `${missingPrimaryBarcode.length} item${missingPrimaryBarcode.length === 1 ? "" : "s"} have no primary barcode. Add barcodes for ${top.map((i) => i.name).join(", ")}.`,
      priority: missingPrimaryBarcode.length >= 15 ? "medium" : "low",
      category: "info",
      path: "/Stock/Reports",
      details: {
        score: missingPrimaryBarcode.length >= 15 ? 48 : 25,
        reportId: "expiry-barcode-health",
        missingPrimaryBarcodeCount: missingPrimaryBarcode.length,
        items: top.map((i) => ({ name: i.name, sku: i.sku })),
      },
      score: missingPrimaryBarcode.length >= 15 ? 48 : 25,
    })
  }

  const barcodeMap = new Map<string, string[]>()
  for (const product of products) {
    const name = getProductName(product)
    const primary = normalizeBarcode(product?.barcode)
    const aliases = Array.isArray(product?.barcodeAliases) ? product.barcodeAliases.map(normalizeBarcode) : []
    for (const code of [primary, ...aliases].filter(Boolean)) {
      const list = barcodeMap.get(code) || []
      list.push(name)
      barcodeMap.set(code, list)
    }
  }
  const dupes = Array.from(barcodeMap.entries()).filter(([, names]) => (names || []).length > 1)
  if (dupes.length > 0) {
    const top = dupes
      .sort((a, b) => (b[1]?.length || 0) - (a[1]?.length || 0))
      .slice(0, 3)
      .map(([code, names]) => ({ code, count: names.length, names: names.slice(0, 4) }))

    insights.push({
      insightKey: `stock-duplicate-barcodes:${todayKey()}:${top.map((i) => i.code).join("|")}`,
      type: "stock",
      action: "ai_insight",
      title: "AI insight: duplicate barcodes detected",
      message: `${dupes.length} barcode${dupes.length === 1 ? "" : "s"} are shared by multiple items. Fix duplicates like ${top.map((i) => i.code).join(", ")}.`,
      priority: dupes.length >= 5 ? "medium" : "low",
      category: "warning",
      path: "/Stock/Reports",
      details: {
        score: dupes.length >= 5 ? 56 : 32,
        reportId: "expiry-barcode-health",
        duplicateBarcodeCount: dupes.length,
        examples: top,
      },
      score: dupes.length >= 5 ? 56 : 32,
    })
  }

  const priorityScore: Record<NotificationPriority, number> = {
    urgent: 100,
    high: 75,
    medium: 45,
    low: 15,
  }

  return insights
    .filter((insight) => !suppressedInsightKeys.has(insight.insightKey))
    .map((insight) => ({
      ...insight,
      score: (insight.score || priorityScore[insight.priority] || 0) + (input.feedbackAdjustments?.[insight.insightKey] || 0),
      details: {
        ...(insight.details || {}),
        feedbackAdjustment: input.feedbackAdjustments?.[insight.insightKey] || 0,
      },
    }))
    .sort((a, b) => (b.score || priorityScore[b.priority] || 0) - (a.score || priorityScore[a.priority] || 0))
    .slice(0, 8)
    .map(({ score, ...insight }) => insight)
}
