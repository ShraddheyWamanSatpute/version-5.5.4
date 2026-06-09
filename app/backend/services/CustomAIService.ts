type CustomAIResponseMode = "metric" | "comparison" | "summary" | "action";

type CustomAIOptions = {
  responseMode?: CustomAIResponseMode;
  dateRangeLabel?: string;
  maxLocalBullets?: number;
};

type KPIRecord = Record<string, unknown>;

export type AssistantInsightContext = {
  snapshot?: Record<string, unknown>;
  derived?: KPIRecord;
  metricDictionary?: Array<{ key: string; label?: string; value?: unknown; formattedValue?: unknown; unit?: string }>;
  focusedData?: Record<string, unknown>;
  dateRangeLabel?: string;
  kpis?: KPIRecord;
  widgets?: { kpis?: KPIRecord; lowStockItems?: InsightItem[] };
  products?: unknown[];
  lowStockItems?: InsightItem[];
  bookings?: unknown[];
  employees?: unknown[];
  transactions?: unknown[];
  sales?: unknown[];
  bills?: unknown[];
  input?: string;
  options?: { tone?: string; language?: string };
};

type InsightContext = AssistantInsightContext;
type InsightItem = { name?: string; item?: string; productName?: string };

const safeArray = <T>(value: unknown): T[] =>
  Array.isArray(value) ? (value as T[]) : [];

function compactNumber(value: unknown): string {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return "0";
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 1 }).format(
    num,
  );
}

function compactCurrency(value: unknown): string {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return "GBP 0";
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency: "GBP",
    maximumFractionDigits: 0,
  }).format(num);
}

function kpisFromSnapshot(snapshot?: Record<string, unknown>): KPIRecord {
  if (!snapshot || typeof snapshot !== "object") return {};
  const modules = ["bookings", "pos", "finance", "hr", "stock", "company"] as const;
  const out: KPIRecord = {};
  for (const module of modules) {
    const block = snapshot[module];
    if (block && typeof block === "object" && (block as { kpis?: KPIRecord }).kpis) {
      Object.assign(out, (block as { kpis?: KPIRecord }).kpis);
    }
  }
  return out;
}

function getKpis(data: InsightContext): KPIRecord {
  return {
    ...kpisFromSnapshot(data?.snapshot),
    ...(data?.widgets?.kpis || {}),
    ...(data?.kpis || {}),
    ...(data?.derived || {}),
  };
}

const humaniseKey = (key: string) =>
  key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

function kpiEntries(kpis: KPIRecord) {
  return Object.entries(kpis)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .slice(0, 24)
    .map(([key, value]) => ({ key, label: humaniseKey(key), value }));
}

function inferReportRisks(kpis: KPIRecord): string[] {
  const risks: string[] = [];
  const lowStock = Number(kpis.lowStockCount || kpis.lowStockItems || 0);
  const occupancy = Number(kpis.occupancyRate || kpis.averageOccupancy || 0);
  const pendingTimeOff = Number(kpis.pendingTimeOff || 0);
  const expenses = Number(kpis.expenses || kpis.totalExpenses || 0);
  const revenue = Number(kpis.revenue || kpis.totalSales || kpis.totalRevenue || 0);
  const profit = Number(kpis.profit || (revenue && expenses ? revenue - expenses : 0));
  const cancellations = Number(kpis.cancelledBookings || kpis.cancellations || 0);

  if (lowStock > 0) risks.push(`${compactNumber(lowStock)} low-stock item${lowStock === 1 ? "" : "s"} could affect service or sales availability.`);
  if (occupancy >= 75) risks.push(`${compactNumber(occupancy)}% occupancy means staffing and table turn times need checking before peak periods.`);
  if (pendingTimeOff > 0) risks.push(`${compactNumber(pendingTimeOff)} pending time-off request${pendingTimeOff === 1 ? "" : "s"} may reduce rota cover.`);
  if (revenue > 0 && expenses / revenue >= 0.75) risks.push(`Expenses are ${compactNumber((expenses / revenue) * 100)}% of revenue, so margin needs attention.`);
  if (profit < 0) risks.push(`Profit is negative at ${compactCurrency(profit)} for the selected data.`);
  if (cancellations > 0) risks.push(`${compactNumber(cancellations)} cancellation/no-show record${cancellations === 1 ? "" : "s"} should be reviewed for demand quality.`);

  return risks;
}

function inferReportActions(kpis: KPIRecord): string[] {
  const actions = [
    "Check staffing, demand, and stock together before changing the operating plan.",
    "Review the highest-risk metric first, then assign one owner and one due date.",
  ];
  if (Number(kpis.lowStockCount || 0) > 0) actions.unshift("Build the next supplier order from low-stock items, fast sellers, and lead times.");
  if (Number(kpis.occupancyRate || 0) >= 75) actions.unshift("Validate rota cover for the busiest booked periods.");
  if (Number(kpis.pendingTimeOff || 0) > 0) actions.unshift("Hold conflicting leave approvals until schedule gaps are checked.");
  if (Number(kpis.expenses || 0) > 0) actions.push("Compare expense categories against revenue before approving non-essential spend.");
  return Array.from(new Set(actions)).slice(0, 6);
}

function buildLocalInsightResponse(
  request: string,
  context: InsightContext,
  options?: CustomAIOptions,
): string {
  const kpis = getKpis(context);
  const bullets: string[] = [];

  if (
    safeArray(context?.products).length ||
    kpis.lowStockCount ||
    safeArray(context?.lowStockItems).length
  ) {
    const lowStockItems = safeArray<InsightItem>(
      context?.widgets?.lowStockItems || context?.lowStockItems,
    );
    const lowStockCount = Number(
      kpis.lowStockCount || lowStockItems.length || 0,
    );
    const reorderRequired = Number(kpis.reorderRequired || 0);
    if (lowStockCount > 0) {
      const names = lowStockItems
        .slice(0, 3)
        .map((item) => item.name || item.item || item.productName)
        .filter(Boolean);
      bullets.push(
        `Stock needs attention: ${compactNumber(lowStockCount)} low-stock item${lowStockCount === 1 ? "" : "s"}${names.length ? ` (${names.join(", ")})` : ""}. Add them to the next order.`,
      );
    }
    if (reorderRequired > 0) {
      bullets.push(
        `${compactNumber(reorderRequired)} item${reorderRequired === 1 ? "" : "s"} are flagged for reorder; prioritise fast sellers and supplier lead times.`,
      );
    }
  }

  if (
    safeArray(context?.bookings).length ||
    kpis.totalBookings ||
    kpis.occupancyRate
  ) {
    const occupancy = Number(kpis.occupancyRate || 0);
    const totalBookings = Number(
      kpis.totalBookings || safeArray(context?.bookings).length || 0,
    );
    if (occupancy >= 75 || totalBookings >= 20) {
      bullets.push(
        `Bookings are busy for the selected period (${compactNumber(totalBookings)} bookings${occupancy ? `, ${compactNumber(occupancy)}% occupancy` : ""}); review rota cover before peak service.`,
      );
    }
  }

  if (
    safeArray(context?.employees).length ||
    kpis.activeEmployees ||
    kpis.pendingTimeOff
  ) {
    const pendingTimeOff = Number(kpis.pendingTimeOff || 0);
    const overtimeHours = Number(kpis.overtimeHours || 0);
    if (pendingTimeOff > 0)
      bullets.push(
        `${compactNumber(pendingTimeOff)} time-off request${pendingTimeOff === 1 ? "" : "s"} may affect cover; check schedule gaps before approving.`,
      );
    if (overtimeHours > 0)
      bullets.push(
        `${compactNumber(overtimeHours)} overtime hour${overtimeHours === 1 ? "" : "s"} detected; spread shifts or schedule extra staff where demand is peaking.`,
      );
  }

  if (
    safeArray(context?.transactions).length ||
    kpis.revenue ||
    kpis.expenses ||
    kpis.profit
  ) {
    const revenue = Number(kpis.revenue || 0);
    const expenses = Number(kpis.expenses || 0);
    const profit = Number(kpis.profit || revenue - expenses);
    if (revenue || expenses || profit) {
      bullets.push(
        `Finance snapshot: ${compactCurrency(revenue)} revenue, ${compactCurrency(expenses)} expenses, ${compactCurrency(profit)} profit. Watch any category where spend is rising faster than sales.`,
      );
    }
  }

  if (
    safeArray(context?.sales).length ||
    safeArray(context?.bills).length ||
    kpis.totalSales
  ) {
    const sales = Number(kpis.totalSales || kpis.dailySales || 0);
    const transactions = Number(kpis.totalTransactions || 0);
    if (sales || transactions) {
      bullets.push(
        `POS activity shows ${compactCurrency(sales)} sales${transactions ? ` across ${compactNumber(transactions)} transactions` : ""}; align stock orders and staffing with top-selling items.`,
      );
    }
  }

  if (bullets.length === 0) {
    bullets.push(
      "Data is available, but no urgent operational risks were detected. Keep monitoring stock, staffing, bookings, and cash flow together.",
    );
  }

  const limit = options?.maxLocalBullets || 5;
  return [
    "AI insights",
    ...bullets.slice(0, limit).map((bullet) => `- ${bullet}`),
    "",
    `Request: ${request}`,
  ]
    .join("\n")
    .trim();
}

function buildLocalReportResponse(
  request: string,
  context: InsightContext,
): string {
  const kpis = getKpis(context);
  const entries = kpiEntries(kpis);
  const metricEntries = Array.isArray(context.metricDictionary)
    ? context.metricDictionary
        .filter((m) => m.value !== null && m.value !== undefined)
        .slice(0, 12)
        .map((m) => ({
          key: m.key,
          label: m.label || humaniseKey(m.key),
          value: m.formattedValue ?? m.value,
        }))
    : [];
  const risks = inferReportRisks(kpis);
  const actions = inferReportActions(kpis);
  const dateRange = context.dateRangeLabel;
  const lines = [
    `Business report`,
    ``,
    `Scope`,
    `- Request: ${request}`,
    dateRange ? `- Period: ${dateRange}` : "",
    `- Data points considered: ${compactNumber(Math.max(entries.length, metricEntries.length))} KPI/derived metric${entries.length === 1 ? "" : "s"}`,
    ``,
    `Executive summary`,
  ].filter(Boolean);

  if (metricEntries.length) {
    metricEntries.slice(0, 8).forEach((entry) => {
      lines.push(`- ${entry.label}: ${String(entry.value)}`);
    });
  } else if (entries.length) {
    entries.slice(0, 8).forEach((entry) => {
      const lower = entry.key.toLowerCase();
      const formatted = lower.includes("sales") || lower.includes("revenue") || lower.includes("profit") || lower.includes("expense")
        ? compactCurrency(entry.value)
        : `${compactNumber(entry.value)}${lower.includes("rate") || lower.includes("percent") || lower.includes("occupancy") ? "%" : ""}`;
      lines.push(`- ${entry.label}: ${formatted}`);
    });
  } else {
    lines.push("- No KPI values were supplied, so this report is limited to qualitative operational guidance.");
  }

  lines.push(``, `Risks and opportunities`);
  (risks.length ? risks : ["No urgent deterministic risk threshold was crossed in the supplied metrics."]).forEach((risk) => {
    lines.push(`- ${risk}`);
  });

  lines.push(``, `Recommended next steps`);
  actions.forEach((action) => lines.push(`- ${action}`));

  lines.push(``, `Confidence`);
  lines.push(`- ${entries.length >= 6 ? "High" : entries.length >= 3 ? "Medium" : "Limited"} confidence based on the amount of structured KPI data supplied.`);

  return lines.join("\n").trim();
}

function buildLocalEmailResponse(
  input: string,
  options?: { tone?: string; language?: string },
): { subject: string; body: string } {
  const tone = (options?.tone || "formal").toLowerCase();
  const opening =
    tone === "friendly"
      ? "Thanks for your message."
      : tone === "concise"
        ? "Thanks for the update."
        : tone === "apologetic"
          ? "Thank you for your message, and I’m sorry for the inconvenience."
          : "Thank you for your email.";

  const subjectSeed = input
    .split(/[.!?\n]/)
    .map((part) => part.trim())
    .find((part) => part.length > 0);
  const subject = subjectSeed
    ? `Re: ${subjectSeed.slice(0, 58)}${subjectSeed.length > 58 ? "..." : ""}`
    : "Re: Your message";
  const body = [
    opening,
    "",
    input ? `Regarding your note: ${input}` : "I’ve reviewed your message.",
    "",
    "I’ll look into this and come back to you shortly.",
    "",
    "Kind regards,",
  ].join("\n");

  return { subject, body };
}

function formatAssistantMetricValue(metric: {
  value?: unknown;
  formattedValue?: unknown;
  unit?: string;
}): string {
  const value = metric.formattedValue ?? metric.value;
  if (value === null || value === undefined) return "not available";
  if (typeof value !== "number") return String(value);
  if (metric.unit === "currency") return compactCurrency(value);
  const rounded = Math.round(value * 100) / 100;
  return `${rounded}${metric.unit === "%" ? "%" : ""}`;
}

/**
 * In-app assistant analysis using the analytics snapshot already loaded in the
 * client. No external API keys or edge functions — answers are built from KPIs,
 * derived metrics, focused widget data, and trend series.
 */
export function analyzeFromAssistantSnapshot(
  userMessage: string,
  context: AssistantInsightContext,
  responseMode: CustomAIResponseMode = "summary",
): string | null {
  const kpis = getKpis(context);
  const metrics = Array.isArray(context.metricDictionary)
    ? context.metricDictionary.filter((m) => m.value !== null && m.value !== undefined)
    : [];
  const dateRange = context.dateRangeLabel || "selected period";
  const snapshot = context.snapshot || {};
  const focusedData = context.focusedData || (snapshot.focusedData as Record<string, unknown> | undefined) || {};

  if (!metrics.length && !Object.keys(kpis).length && !Object.keys(focusedData).length) {
    return null;
  }

  const metricLines = metrics
    .slice(0, responseMode === "metric" ? 8 : 10)
    .map((metric) => `${metric.label || metric.key}: ${formatAssistantMetricValue(metric)}`);

  const focusedLines = Object.entries(focusedData)
    .slice(0, 4)
    .map(([key, value]) => describeFocusedAssistantValue(key, value));

  if (responseMode === "action") {
    const actions = inferReportActions(kpis);
    return [
      `Recommended actions for ${dateRange}.`,
      ...actions.map((line) => `- ${line}`),
      focusedLines.length ? "Focused data:" : "",
      ...focusedLines.map((line) => `- ${line}`),
      "",
      `Question: ${userMessage}`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (responseMode === "comparison") {
    return [
      `Comparison for ${dateRange}.`,
      ...metricLines.map((line) => `- ${line}`),
      focusedLines.length ? "Focused data:" : "",
      ...focusedLines.map((line) => `- ${line}`),
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (responseMode === "metric" && metricLines.length) {
    return [`Answer for ${dateRange}.`, ...metricLines.map((line) => `- ${line}`)].join("\n");
  }

  const insight = buildLocalInsightResponse(userMessage, context, {
    responseMode,
    dateRangeLabel: dateRange,
    maxLocalBullets: 6,
  });

  if (metricLines.length) {
    return [
      insight,
      "",
      "Key metrics from your data:",
      ...metricLines.slice(0, 6).map((line) => `- ${line}`),
    ].join("\n");
  }

  return insight;
}

function describeFocusedAssistantValue(key: string, value: unknown): string {
  if (Array.isArray(value)) {
    if (!value.length) return `${key}: no rows`;
    const sample = value.slice(0, 3).map((row) => {
      if (!row || typeof row !== "object") return String(row);
      return Object.entries(row as Record<string, unknown>)
        .filter(([, v]) => v !== undefined && v !== null && v !== "")
        .slice(0, 3)
        .map(([k, v]) => `${k} ${String(v)}`)
        .join(", ");
    });
    return `${key}: ${value.length} rows (${sample.join(" | ")})`;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).slice(0, 6);
    return `${key}: ${entries.map(([k, v]) => `${k} ${String(v)}`).join(", ")}`;
  }
  return `${key}: ${String(value)}`;
}

async function generateCustomAIAnalysis(
  request: string,
  context: InsightContext,
  options?: CustomAIOptions,
): Promise<string> {
  if (request.toLowerCase().includes("draft a professional email reply")) {
    const email = buildLocalEmailResponse(context.input || "", context.options);
    return `Subject: ${email.subject}\n\n${email.body}`;
  }

  if (request.toLowerCase().includes("create a practical business report")) {
    return buildLocalReportResponse(request, context);
  }

  const fromSnapshot = analyzeFromAssistantSnapshot(
    request,
    context,
    options?.responseMode || "summary",
  );
  if (fromSnapshot) return fromSnapshot;

  return buildLocalInsightResponse(request, context, options);
}

export async function generateBusinessReport(
  request: string,
  context: InsightContext,
): Promise<string> {
  return generateCustomAIAnalysis(
    `Create a practical business report. ${request}`,
    context,
    { responseMode: "summary", maxLocalBullets: 8 },
  );
}

export async function analyzeHRData(hrData: InsightContext): Promise<string> {
  return generateCustomAIAnalysis(
    "Analyse HR data and recommend staffing, rota, training, and retention actions.",
    hrData,
    { responseMode: "action" },
  );
}

export async function analyzeStockData(
  stockData: InsightContext,
): Promise<string> {
  return generateCustomAIAnalysis(
    "Analyse stock data and recommend order, par-level, waste, and supplier actions.",
    stockData,
    { responseMode: "action" },
  );
}

export async function analyzeBookingsData(
  bookingsData: InsightContext,
): Promise<string> {
  return generateCustomAIAnalysis(
    "Analyse bookings data and recommend staffing, capacity, and demand actions.",
    bookingsData,
    { responseMode: "action" },
  );
}

export async function analyzeFinanceData(
  financeData: InsightContext,
): Promise<string> {
  return generateCustomAIAnalysis(
    "Analyse finance data and recommend cash-flow, spend, and revenue actions.",
    financeData,
    { responseMode: "action" },
  );
}

export async function analyzePOSData(posData: InsightContext): Promise<string> {
  return generateCustomAIAnalysis(
    "Analyse POS data and recommend sales, stock, staffing, and promotion actions.",
    posData,
    { responseMode: "action" },
  );
}

export async function analyzeCompanyData(
  companyData: InsightContext,
): Promise<string> {
  return generateCustomAIAnalysis(
    "Analyse company operations and recommend cross-module actions.",
    companyData,
    { responseMode: "action" },
  );
}

export async function draftEmailResponse(
  input: string,
  options?: {
    tone?: "formal" | "friendly" | "concise" | "apologetic";
    language?: string;
  },
): Promise<{ subject: string; body: string }> {
  const tone = options?.tone || "formal";
  const language = options?.language || "English";
  return buildLocalEmailResponse(input, { tone, language });
}
