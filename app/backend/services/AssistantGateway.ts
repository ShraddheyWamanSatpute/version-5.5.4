import {
  tryResolveMetricQuery,
  type MetricEntry,
} from "../../frontend/components/assistant/assistantAnalytics";
import {
  analyzeFromAssistantSnapshot,
  type AssistantInsightContext,
} from "./CustomAIService";

type AssistantResponseMode = "metric" | "comparison" | "summary" | "action";

type AssistantMetric = MetricEntry & {
  formattedValue?: unknown;
};

type AssistantSnapshot = {
  dateRange?: { label?: string };
  requestedModules?: string[];
  loadedModules?: string[];
  focusedData?: Record<string, unknown>;
  availableDataTypes?: Record<string, unknown>;
  bookings?: ({ kpis?: Record<string, unknown> } & Record<string, unknown>) | null;
  pos?: ({ kpis?: Record<string, unknown> } & Record<string, unknown>) | null;
  finance?: ({ kpis?: Record<string, unknown> } & Record<string, unknown>) | null;
  hr?: ({ kpis?: Record<string, unknown> } & Record<string, unknown>) | null;
  stock?: ({ kpis?: Record<string, unknown> } & Record<string, unknown>) | null;
  company?: ({ kpis?: Record<string, unknown> } & Record<string, unknown>) | null;
};

type AssistantGatewayPayload = {
  userMessage: string;
  basePath?: string;
  snapshot: AssistantSnapshot;
  derived: Record<string, unknown>;
  metricDictionary: AssistantMetric[];
  chatHistory: Array<{ role: "user" | "assistant"; content: string }>;
  learnedPreferences: Array<{ timestamp?: string; text: string }>;
  dateRangeLabel?: string;
};

export function inferAssistantResponseMode(message: string): AssistantResponseMode {
  const q = message.toLowerCase();
  if (/\b(compare|comparison|vs|versus|difference|better|worse)\b/.test(q))
    return "comparison";
  if (/\b(what should|what do you recommend|recommend|suggest|next step|action|plan)\b/.test(q))
    return "action";
  if (/\b(kpi|metric|how many|what is|whats|total|rate|sales|revenue|profit|bookings|occup)\b/.test(q))
    return "metric";
  return "summary";
}

export function cleanAssistantResponse(content: string): string {
  return content
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/^\s+|\s+$/g, "");
}

function formatCurrency(value: unknown): string {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return "GBP 0";
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: 0,
  }).format(num);
}

function formatMetricValue(metric: AssistantMetric): string {
  const value = metric.formattedValue ?? metric.value;
  if (value === null || value === undefined) return "not available";
  if (typeof value !== "number") return String(value);
  if (metric.unit === "currency") return formatCurrency(value);
  const rounded = Math.round(value * 100) / 100;
  return `${rounded}${metric.unit === "%" ? "%" : ""}`;
}

function metricByKey(metrics: AssistantMetric[], key: string) {
  return metrics.find((metric) => metric.key.toLowerCase() === key.toLowerCase());
}

function numericMetric(metrics: AssistantMetric[], key: string): number {
  const value = metricByKey(metrics, key)?.value;
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function describeFocusedValue(key: string, value: unknown): string {
  if (Array.isArray(value)) {
    if (!value.length) return `${key}: no rows found`;
    const sample = value.slice(0, 3).map((row) => {
      if (!row || typeof row !== "object") return String(row);
      return Object.entries(row as Record<string, unknown>)
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .slice(0, 4)
        .map(([k, v]) => `${k} ${String(v)}`)
        .join(", ");
    });
    return `${key}: ${value.length} rows. Top sample: ${sample.join(" | ")}`;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).slice(0, 8);
    return `${key}: ${entries.map(([k, v]) => `${k} ${String(v)}`).join(", ")}`;
  }
  return `${key}: ${String(value)}`;
}

function buildActionRecommendations(
  payload: AssistantGatewayPayload,
  metrics: AssistantMetric[],
): string[] {
  const snapshot = payload.snapshot || {};
  const recommendations: string[] = [];
  const lowStock = numericMetric(metrics, "stock.kpis.lowStockCount");
  const reorder = numericMetric(metrics, "stock.kpis.reorderRequired");
  const occupancy = numericMetric(metrics, "bookings.kpis.occupancyRate");
  const noShowRate = numericMetric(metrics, "derived.noShowRate");
  const profitMargin = numericMetric(metrics, "derived.profitMargin");
  const overtime = numericMetric(metrics, "hr.kpis.overtimeHours");
  const pendingTimeOff = numericMetric(metrics, "hr.kpis.pendingTimeOff");
  const salesPerCover = numericMetric(metrics, "derived.salesPerCover");
  const topSellerData = snapshot.focusedData?.["pos.topSellingItems"];

  if (lowStock > 0 || reorder > 0)
    recommendations.push(
      `Stock: ${Math.max(lowStock, reorder)} item(s) need reorder attention. Check top sellers before raising par levels.`,
    );
  if (Array.isArray(topSellerData) && topSellerData.length > 0)
    recommendations.push(
      "POS: use the top-selling items list to prioritise purchasing and prep for the next service.",
    );
  if (occupancy >= 80)
    recommendations.push(
      `Bookings: occupancy is ${Math.round(occupancy)}%, so rota cover and table turn times should be reviewed before peak periods.`,
    );
  if (noShowRate >= 5)
    recommendations.push(
      `Bookings: no-show rate is ${Math.round(noShowRate * 10) / 10}%; consider deposit/reminder rules for higher-risk slots.`,
    );
  if (profitMargin > 0 && profitMargin < 12)
    recommendations.push(
      `Finance: profit margin is ${Math.round(profitMargin * 10) / 10}%, so focus on labour cost, wastage, and discount leakage.`,
    );
  if (overtime > 0)
    recommendations.push(
      `HR: ${Math.round(overtime)} overtime hour(s) are recorded; compare rota demand against contracted-hour capacity.`,
    );
  if (pendingTimeOff > 0)
    recommendations.push(
      `HR: ${Math.round(pendingTimeOff)} pending time-off request(s) should be checked against bookings demand before approval.`,
    );
  if (salesPerCover > 0)
    recommendations.push(
      `Revenue: sales per cover is ${formatCurrency(salesPerCover)}; use this to judge whether covers growth is translating into spend.`,
    );

  if (!recommendations.length)
    recommendations.push(
      "No urgent rule-based actions were detected from the loaded metrics. Ask for a specific area like stock, rota, bookings, POS, or finance for a tighter answer.",
    );
  return recommendations;
}

function valueFromRow(row: unknown): number {
  if (!row || typeof row !== "object") return 0;
  const record = row as Record<string, unknown>;
  const value =
    record.value ??
    record.sales ??
    record.revenue ??
    record.bookings ??
    record.amount ??
    record.count ??
    record.profit ??
    record.expenses;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function labelFromRow(row: unknown): string {
  if (!row || typeof row !== "object") return "";
  const record = row as Record<string, unknown>;
  return String(
    record.label ??
      record.date ??
      record.hour ??
      record.month ??
      record.category ??
      record.source ??
      record.item ??
      "",
  );
}

function summariseSeries(name: string, rows: unknown): string | null {
  if (!Array.isArray(rows) || rows.length < 2) return null;
  const points = rows
    .map((row) => ({ label: labelFromRow(row), value: valueFromRow(row) }))
    .filter((row) => Number.isFinite(row.value));
  if (points.length < 2) return null;
  const first = points[0].value;
  const last = points[points.length - 1].value;
  const change = first !== 0 ? ((last - first) / Math.abs(first)) * 100 : last > 0 ? 100 : 0;
  const peak = points.reduce((best, row) => (row.value > best.value ? row : best), points[0]);
  const trough = points.reduce((best, row) => (row.value < best.value ? row : best), points[0]);
  const direction = change > 8 ? "up" : change < -8 ? "down" : "broadly flat";
  return `${name}: ${direction} ${Math.round(change * 10) / 10}% from first to last point; peak ${peak.label || "n/a"} (${peak.value}), low ${trough.label || "n/a"} (${trough.value}).`;
}

function buildTrendLines(snapshot: AssistantSnapshot): string[] {
  return [
    summariseSeries("POS sales by day", snapshot.pos?.salesByDay),
    summariseSeries("POS sales by hour", snapshot.pos?.salesByHour),
    summariseSeries("Bookings by day", snapshot.bookings?.bookingsByDay),
    summariseSeries("Bookings by hour", snapshot.bookings?.bookingsByHour),
    summariseSeries("Finance profit/loss", snapshot.finance?.profitLossTrends),
    summariseSeries("Finance expenses by category", snapshot.finance?.expensesByCategory),
  ].filter((line): line is string => Boolean(line));
}

function localAssistantReply(
  payload: AssistantGatewayPayload,
  responseMode: AssistantResponseMode,
): string {
  const snapshot = payload.snapshot || {};
  const derived = payload.derived || {};
  const metrics = Array.isArray(payload.metricDictionary)
    ? payload.metricDictionary
    : [];
  const usableMetrics = metrics.filter(
    (metric) => metric.value !== null && metric.value !== undefined,
  );
  const dateRange =
    payload.dateRangeLabel || snapshot?.dateRange?.label || "selected period";

  const metricLines = usableMetrics
    .slice(0, responseMode === "metric" ? 8 : 10)
    .map((metric) => `${metric.label || metric.key}: ${formatMetricValue(metric)}`);

  const derivedLines = Object.entries(derived)
    .slice(0, 6)
    .map(([key, value]) => `${key.replace(/_/g, " ")}: ${String(value)}`);

  const focusedLines = Object.entries(snapshot.focusedData || {})
    .slice(0, 4)
    .map(([key, value]) => describeFocusedValue(key, value));
  const trendLines = buildTrendLines(snapshot).slice(0, 4);

  if (responseMode === "action") {
    return [
      `Action view for ${dateRange}.`,
      ...buildActionRecommendations(payload, usableMetrics).map((line) => `- ${line}`),
      focusedLines.length ? "Focused data considered:" : "",
      ...focusedLines.map((line) => `- ${line}`),
      trendLines.length ? "Trend/anomaly checks:" : "",
      ...trendLines.map((line) => `- ${line}`),
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (responseMode === "comparison") {
    return [
      `Comparison view for ${dateRange}.`,
      ...usableMetrics
        .slice(0, 8)
        .map((metric) => `- ${metric.key}: ${formatMetricValue(metric)}`),
      derivedLines.length ? "Calculated context:" : "",
      ...derivedLines.map((line) => `- ${line}`),
      trendLines.length ? "Trend/anomaly checks:" : "",
      ...trendLines.map((line) => `- ${line}`),
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (metricLines.length || focusedLines.length || derivedLines.length) {
    return [
      `Analytics answer for ${dateRange}.`,
      snapshot.loadedModules?.length
        ? `Loaded sections: ${snapshot.loadedModules.join(", ")}.`
        : "",
      ...metricLines.map((line) => `- ${line}`),
      focusedLines.length ? "Focused data considered:" : "",
      ...focusedLines.map((line) => `- ${line}`),
      trendLines.length ? "Trend/anomaly checks:" : "",
      ...trendLines.map((line) => `- ${line}`),
      derivedLines.length ? "Calculated context:" : "",
      ...derivedLines.map((line) => `- ${line}`),
    ]
      .filter(Boolean)
      .join("\n");
  }

  const loaded = (snapshot.loadedModules || []) as string[];
  return [
    `I'm not seeing any analytics values for ${dateRange} on this page.`,
    loaded.length
      ? `Modules attempted: ${loaded.join(", ")}.`
      : `No analytics modules were loaded for this scope.`,
    `Try /data to see exactly what the assistant has, or pick a specific area (sales, bookings, stock, staff, finance).`,
  ].join(" ");
}

function toInsightContext(payload: AssistantGatewayPayload): AssistantInsightContext {
  const snapshot = payload.snapshot || {};
  return {
    snapshot,
    derived: payload.derived || {},
    metricDictionary: payload.metricDictionary || [],
    focusedData: snapshot.focusedData,
    dateRangeLabel: payload.dateRangeLabel || snapshot.dateRange?.label,
  };
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function pickFirstNumeric(
  source: Record<string, unknown> | undefined | null,
  ...keys: string[]
): number {
  if (!source) return 0;
  for (const key of keys) {
    const v = source[key];
    if (v !== null && v !== undefined && v !== "") {
      const n = Number(v);
      if (Number.isFinite(n) && n !== 0) return n;
    }
  }
  // Fall back to first defined value even if zero
  for (const key of keys) {
    const v = source[key];
    if (v !== null && v !== undefined && v !== "") {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  }
  return 0;
}

function joinList(items: string[], maxItems = 3): string {
  const trimmed = items.filter(Boolean).slice(0, maxItems);
  if (!trimmed.length) return "";
  if (trimmed.length === 1) return trimmed[0];
  if (trimmed.length === 2) return `${trimmed[0]} and ${trimmed[1]}`;
  return `${trimmed.slice(0, -1).join(", ")}, and ${trimmed[trimmed.length - 1]}`;
}

type Intent =
  | "sales"
  | "bookings"
  | "stock"
  | "lowStock"
  | "topSellers"
  | "staff"
  | "finance"
  | "overview"
  | "unknown";

function detectIntent(message: string): Intent {
  const q = message.toLowerCase();
  if (/\b(low stock|reorder|out of stock|need to order|short on)\b/.test(q)) return "lowStock";
  if (/\b(top sell|best sell|most popular|popular item|top item|bestseller)\b/.test(q)) return "topSellers";
  if (/\b(sales|takings|revenue|turnover|pos|sold|earned|made|takings?|gross|net)\b/.test(q)) return "sales";
  if (/\b(booking|reservation|cover|table|guest|party|occup|no.?show|walk.?in|waitlist)\b/.test(q)) return "bookings";
  if (/\b(stock|inventory|product|item|supplier|order|par level|waste|expir)\b/.test(q)) return "stock";
  if (/\b(staff|employee|rota|schedule|shift|attendance|payroll|overtime|holiday|time off|leave)\b/.test(q)) return "staff";
  if (/\b(finance|profit|margin|expense|cash flow|cashflow|cash|spend|spending|budget|bill|invoice|payable|receivable)\b/.test(q)) return "finance";
  if (/\b(overview|summary|brief|recap|status|how are we|how is (the )?(cafe|business|site|venue|company)|how are things|how('?s| is) it going)\b/.test(q)) return "overview";
  return "unknown";
}

function composeNaturalAnswer(
  intent: Intent,
  snapshot: AssistantSnapshot,
  derived: Record<string, unknown>,
  dateRange: string,
): string | null {
  const bookingsKpis = (snapshot.bookings?.kpis || {}) as Record<string, unknown>;
  const posKpis = (snapshot.pos?.kpis || {}) as Record<string, unknown>;
  const financeKpis = (snapshot.finance?.kpis || {}) as Record<string, unknown>;
  const hrKpis = (snapshot.hr?.kpis || {}) as Record<string, unknown>;
  const stockKpis = (snapshot.stock?.kpis || {}) as Record<string, unknown>;
  const companyKpis = (snapshot.company?.kpis || {}) as Record<string, unknown>;

  const sales = pickFirstNumeric(posKpis, "totalSales", "revenue", "dailySales", "monthlySales");
  const txns = pickFirstNumeric(posKpis, "totalTransactions", "transactions");
  const avgTicket = pickFirstNumeric(posKpis, "averageTransactionValue", "averageBasket");
  const topSellingItems = (snapshot.pos as any)?.topSellingItems as Array<{ name?: string; item?: string; quantity?: number; revenue?: number }> | undefined;

  const totalBookings = pickFirstNumeric(bookingsKpis, "totalBookings", "bookings");
  const confirmed = pickFirstNumeric(bookingsKpis, "confirmedBookings");
  const cancelled = pickFirstNumeric(bookingsKpis, "cancelledBookings");
  const noShows = pickFirstNumeric(bookingsKpis, "noShowBookings");
  const occupancy = pickFirstNumeric(bookingsKpis, "occupancyRate", "averageOccupancy");
  const avgParty = pickFirstNumeric(bookingsKpis, "averagePartySize");
  const bookingRevenue = pickFirstNumeric(bookingsKpis, "totalRevenue", "revenue");

  const employees = pickFirstNumeric(hrKpis, "activeEmployees", "totalEmployees");
  const pendingTimeOff = pickFirstNumeric(hrKpis, "pendingTimeOff");
  const overtime = pickFirstNumeric(hrKpis, "overtimeHours");

  const lowStockCount = pickFirstNumeric(stockKpis, "lowStockCount", "reorderRequired");
  const lowStockItems = (snapshot.focusedData?.["stock.lowStockItems"] as Array<{ name?: string; item?: string }> | undefined) || [];

  const revenue = pickFirstNumeric(financeKpis, "revenue", "totalRevenue", "monthlyRevenue", "yearlyRevenue");
  const expenses = pickFirstNumeric(financeKpis, "expenses", "totalExpenses", "monthlyExpenses");
  const profit = pickFirstNumeric(financeKpis, "profit", "netProfit");
  const margin = pickFirstNumeric(financeKpis, "profitMargin");

  const sites = pickFirstNumeric(companyKpis, "totalSites");
  const totalEmployeesCompany = pickFirstNumeric(companyKpis, "totalEmployees");

  const derivedSalesPerCover = num((derived || {}).salesPerCover);

  const fmtMoney = (v: number) => formatCurrency(v);
  const pct = (v: number) => `${Math.round(v * 10) / 10}%`;

  switch (intent) {
    case "sales": {
      if (!sales && !txns) return null;
      const parts: string[] = [];
      parts.push(
        `POS sales for ${dateRange} came to ${fmtMoney(sales)}${txns ? ` across ${Math.round(txns)} transaction${txns === 1 ? "" : "s"}` : ""}${avgTicket ? `, averaging ${fmtMoney(avgTicket)} per ticket` : ""}.`,
      );
      if (Array.isArray(topSellingItems) && topSellingItems.length) {
        const top = topSellingItems
          .slice(0, 3)
          .map((item) => `${item.name || item.item || "item"}${item.quantity ? ` (${item.quantity})` : ""}`)
          .filter(Boolean);
        if (top.length) parts.push(`Top sellers: ${joinList(top)}.`);
      }
      if (totalBookings > 0) {
        parts.push(`On the bookings side, you took ${Math.round(totalBookings)} reservation${totalBookings === 1 ? "" : "s"}${occupancy ? ` at ${pct(occupancy)} occupancy` : ""}.`);
      }
      return parts.join(" ");
    }
    case "bookings": {
      if (!totalBookings && !occupancy) return null;
      const parts: string[] = [];
      parts.push(
        `You had ${Math.round(totalBookings)} booking${totalBookings === 1 ? "" : "s"} for ${dateRange}${occupancy ? ` at ${pct(occupancy)} occupancy` : ""}${avgParty ? `, average party size ${Math.round(avgParty * 10) / 10}` : ""}.`,
      );
      const detail: string[] = [];
      if (confirmed) detail.push(`${Math.round(confirmed)} confirmed`);
      if (cancelled) detail.push(`${Math.round(cancelled)} cancelled`);
      if (noShows) detail.push(`${Math.round(noShows)} no-show${noShows === 1 ? "" : "s"}`);
      if (detail.length) parts.push(`Breakdown: ${detail.join(", ")}.`);
      if (bookingRevenue) parts.push(`Booking revenue: ${fmtMoney(bookingRevenue)}.`);
      if (occupancy >= 80) parts.push("Occupancy is high — worth double-checking rota cover for peak service.");
      return parts.join(" ");
    }
    case "lowStock": {
      if (!lowStockCount && !lowStockItems.length) {
        return `Nothing flagged as low stock for ${dateRange}. Stock looks healthy across the venue.`;
      }
      const names = lowStockItems
        .slice(0, 5)
        .map((item) => item.name || item.item)
        .filter(Boolean) as string[];
      const list = names.length ? ` — including ${joinList(names, 5)}` : "";
      return `${Math.round(lowStockCount || lowStockItems.length)} item${lowStockCount === 1 ? "" : "s"} are running low${list}. I'd add them to the next supplier order, prioritising fast sellers.`;
    }
    case "topSellers": {
      if (!Array.isArray(topSellingItems) || !topSellingItems.length) return null;
      const lines = topSellingItems
        .slice(0, 5)
        .map((item, index) => `${index + 1}. ${item.name || item.item || "Item"}${item.quantity ? ` — ${item.quantity} sold` : ""}${item.revenue ? ` (${fmtMoney(num(item.revenue))})` : ""}`);
      return [`Top sellers for ${dateRange}:`, ...lines].join("\n");
    }
    case "stock": {
      if (!lowStockCount && !stockKpis) return null;
      const parts: string[] = [];
      if (lowStockCount) {
        parts.push(`${Math.round(lowStockCount)} item${lowStockCount === 1 ? "" : "s"} are flagged as low stock.`);
      } else {
        parts.push("Stock levels look comfortable right now.");
      }
      const totalProducts = pickFirstNumeric(stockKpis, "totalProducts");
      if (totalProducts) parts.push(`You're tracking ${Math.round(totalProducts)} product${totalProducts === 1 ? "" : "s"} in total.`);
      return parts.join(" ");
    }
    case "staff": {
      if (!employees) return null;
      const parts: string[] = [];
      parts.push(`You have ${Math.round(employees)} active staff member${employees === 1 ? "" : "s"} on the books.`);
      if (pendingTimeOff) parts.push(`${Math.round(pendingTimeOff)} time-off request${pendingTimeOff === 1 ? "" : "s"} pending — check against demand before approving.`);
      if (overtime) parts.push(`${Math.round(overtime)} hour${overtime === 1 ? "" : "s"} of overtime recorded for ${dateRange}.`);
      if (totalBookings && occupancy >= 75)
        parts.push(`Bookings are running at ${pct(occupancy)} occupancy, so make sure rota cover lines up with peak service.`);
      return parts.join(" ");
    }
    case "finance": {
      if (!revenue && !expenses && !profit) return null;
      const computedProfit = profit || revenue - expenses;
      const computedMargin = margin || (revenue ? (computedProfit / revenue) * 100 : 0);
      const parts: string[] = [];
      parts.push(
        `Finance snapshot for ${dateRange}: ${fmtMoney(revenue)} revenue, ${fmtMoney(expenses)} expenses, ${fmtMoney(computedProfit)} profit${computedMargin ? ` (${pct(computedMargin)} margin)` : ""}.`,
      );
      if (computedMargin && computedMargin < 12)
        parts.push("Margin is on the thin side — worth looking at labour, wastage, and discount leakage.");
      return parts.join(" ");
    }
    case "overview": {
      const parts: string[] = [];
      if (sales || totalBookings)
        parts.push(
          `For ${dateRange}: ${fmtMoney(sales)} in POS sales${txns ? ` (${Math.round(txns)} tx)` : ""}${totalBookings ? `, ${Math.round(totalBookings)} bookings${occupancy ? ` at ${pct(occupancy)} occupancy` : ""}` : ""}.`,
        );
      if (employees) parts.push(`${Math.round(employees)} active staff${overtime ? `, ${Math.round(overtime)}h overtime` : ""}.`);
      if (lowStockCount) parts.push(`${Math.round(lowStockCount)} low-stock item${lowStockCount === 1 ? "" : "s"} need attention.`);
      if (revenue || expenses) parts.push(`Finance: ${fmtMoney(revenue)} in, ${fmtMoney(expenses)} out.`);
      if (sites > 1) parts.push(`Across ${Math.round(sites)} sites with ${Math.round(totalEmployeesCompany)} total employees.`);
      if (derivedSalesPerCover > 0) parts.push(`Sales per cover is ${fmtMoney(derivedSalesPerCover)}.`);
      return parts.length ? parts.join(" ") : null;
    }
    case "unknown":
    default:
      return null;
  }
}

export async function generateAssistantReply(
  payload: AssistantGatewayPayload,
): Promise<string> {
  const { userMessage, snapshot, metricDictionary, learnedPreferences } =
    payload;

  const quickMetric = tryResolveMetricQuery(
    userMessage,
    metricDictionary,
    snapshot?.dateRange?.label,
    learnedPreferences || [],
  );
  if (quickMetric) return quickMetric;

  const dateRange =
    payload.dateRangeLabel || snapshot?.dateRange?.label || "the selected period";

  // Try conversational intent-based answer first — this is what makes the
  // assistant feel real on the demo company rather than dumping bullets.
  const intent = detectIntent(userMessage);
  const natural = composeNaturalAnswer(intent, snapshot, payload.derived || {}, dateRange);
  if (natural) return cleanAssistantResponse(natural);

  const responseMode = inferAssistantResponseMode(userMessage);

  const customReply = analyzeFromAssistantSnapshot(
    userMessage,
    toInsightContext(payload),
    responseMode,
  );
  if (customReply) return cleanAssistantResponse(customReply);

  const localReply = localAssistantReply(payload, responseMode);
  return cleanAssistantResponse(localReply);
}
