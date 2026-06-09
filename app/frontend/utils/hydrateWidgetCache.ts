import { format } from "date-fns"

export type WidgetAnalyticsCacheKind =
  | "finance-widgets"
  | "bookings-widgets"
  | "pos-widgets"
  | "hr-widgets"
  | "stock-widgets"
  | "company-widgets"

export function widgetDateRangeKey(startDate: Date, endDate: Date) {
  return {
    startDate: format(startDate, "yyyy-MM-dd"),
    endDate: format(endDate, "yyyy-MM-dd"),
  }
}

type GetCachedWidgetsFn = <T = unknown>(
  kind: WidgetAnalyticsCacheKind,
  dateRange?: { startDate: string; endDate: string },
) => T | null

/**
 * Synchronous read of the AnalyticsContext widget-result cache so dashboards
 * can paint KPI/chart data on the very first frame when revisiting a section.
 */
export function hydrateWidgetCache<T>(
  getCachedWidgets: GetCachedWidgetsFn | undefined | null,
  kind: WidgetAnalyticsCacheKind,
  startDate: Date,
  endDate: Date,
): T | null {
  if (!getCachedWidgets) return null
  return getCachedWidgets<T>(kind, widgetDateRangeKey(startDate, endDate))
}

export const MODULE_TO_WIDGET_CACHE_KIND: Record<
  "stock" | "hr" | "bookings" | "finance" | "pos" | "global",
  WidgetAnalyticsCacheKind
> = {
  stock: "stock-widgets",
  hr: "hr-widgets",
  bookings: "bookings-widgets",
  finance: "finance-widgets",
  pos: "pos-widgets",
  global: "company-widgets",
}
