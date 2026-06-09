import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  Box,
  TextField,
  IconButton,
  Typography,
  List,
  ListItem,
  CircularProgress,
  Divider,
  useTheme,
  Paper,
  Avatar,
  Button,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { themeConfig } from "../../../theme/AppTheme";
import {
  Send as SendIcon,
  SmartToy as AssistantIcon,
  Person as PersonIcon,
  Place as PlaceIcon,
  DeleteSweep as DeleteSweepIcon,
} from "@mui/icons-material";
import { useCompany } from "../../../backend/context/CompanyContext";
import { useAnalytics } from "../../../backend/context/AnalyticsContext";
import {
  draftEmailResponse,
  generateBusinessReport,
} from "../../../backend/services/CustomAIService";
import { generateAssistantReply } from "../../../backend/services/AssistantGateway";
import { AI_FEATURE_KEYS } from "../../../backend/constants/AIFeatures";
import { recordAIFeedback } from "../../../backend/utils/aiFeedback";
import {
  buildMetricDictionary,
  calculateDerivedMetrics,
  defaultAssistantRange,
  parseAssistantDateRange,
  tryResolveMetricQuery,
  type AssistantDateRange,
} from "./assistantAnalytics";
import { getDemoAssistantFallback } from "./demoAssistantFallback";
import { isAdminDemoCompanyId } from "../../../backend/providers/supabase/adminDemoCompanyMeta";

type AssistantModule =
  | "bookings"
  | "pos"
  | "finance"
  | "hr"
  | "stock"
  | "company";

const ASSISTANT_MODULES: AssistantModule[] = [
  "bookings",
  "pos",
  "finance",
  "hr",
  "stock",
  "company",
];

const detectAssistantIntent = (message: string) => {
  const q = message.toLowerCase();
  const modules = new Set<AssistantModule | "comprehensive">();
  const focusedDataTypes: Array<{ module: AssistantModule; dataType: string }> = [];

  const addFocusedData = (module: AssistantModule, dataType: string) => {
    modules.add(module);
    if (
      !focusedDataTypes.some(
        (item) => item.module === module && item.dataType === dataType,
      )
    ) {
      focusedDataTypes.push({ module, dataType });
    }
  };

  if (
    /\b(all data|everything|every section|every page|whole business|entire business|comprehensive|cross[- ]?module|across modules)\b/.test(
      q,
    )
  )
    modules.add("comprehensive");

  if (
    /\b(bookings?|reservations?|covers?|tables?|floor ?plans?|floor ?plan|waitlist|occupancy|no[- ]?show|walk[- ]?ins?)\b/.test(
      q,
    )
  )
    modules.add("bookings");
  if (
    /\b(pos|sales|takings|revenue|transactions?|tops? sellers?|service charge|tips?|bills?|payments?|discounts?|refunds?|till|floor ?plans?)\b/.test(
      q,
    )
  )
    modules.add("pos");
  if (
    /\b(finance|profit|margin|expenses?|cash ?flow|bills?|budget|payables?|receivables?)\b/.test(
      q,
    )
  )
    modules.add("finance");
  if (
    /\b(hr|staff|staffing|rota|schedule|shifts?|employees?|attendance|training|time off|overtime|payroll|recruitment|departments?)\b/.test(
      q,
    )
  )
    modules.add("hr");
  if (
    /\b(stock|inventory|waste|supplier|purchase order|reorder|par level|low stock)\b/.test(
      q,
    )
  )
    modules.add("stock");
  if (
    /\b(company|overall|business|site|subsite|location|operation|operations|checklists?|users?|permissions?|settings?|reports?)\b/.test(q)
  )
    modules.add("company");

  if (/\b(top sellers?|best sellers?|popular items?|menu items?)\b/.test(q))
    addFocusedData("pos", "topSellingItems");
  if (/\b(low stock|reorder|par level|par levels|expired|expiry)\b/.test(q))
    addFocusedData("stock", q.includes("expired") || q.includes("expiry") ? "expiredItems" : "lowStockItems");
  if (/\b(time off|holiday|absence|leave requests?)\b/.test(q))
    addFocusedData("hr", "timeOffRequests");
  if (/\b(hourly|by hour|peak hour|peak time|rush)\b/.test(q)) {
    addFocusedData("pos", "salesByHour");
    addFocusedData("bookings", "bookingsByHour");
  }
  if (/\b(day by day|daily|by day|trend|trends)\b/.test(q)) {
    addFocusedData("pos", "salesByDay");
    addFocusedData("bookings", "bookingsByDay");
  }
  if (/\b(table utilisation|table utilization|table performance|floor plan)\b/.test(q)) {
    addFocusedData("bookings", "tableOccupancy");
    addFocusedData("pos", "tableUtilization");
  }
  if (/\b(expense categories|cost breakdown|expenses by category)\b/.test(q))
    addFocusedData("finance", "expensesByCategory");
  if (/\b(discounts?|promo|promos|promotion|refunds?|voids?|corrections?)\b/.test(q)) {
    addFocusedData("pos", "discountAnalysis");
    addFocusedData("pos", "refundAnalysis");
  }
  if (/\b(cancelled|canceled|cancellations?|no[- ]?shows?|waitlist)\b/.test(q)) {
    addFocusedData("bookings", q.includes("waitlist") ? "waitlistAnalytics" : "cancellationAnalysis");
  }
  if (/\b(attendance|late|absent|performance|training|recruitment)\b/.test(q)) {
    addFocusedData("hr", q.includes("training") ? "trainingProgress" : q.includes("recruitment") ? "recruitmentFunnel" : "attendanceTrends");
  }
  if (/\b(suppliers?|supplier spend|purchase history|stock trends?)\b/.test(q)) {
    addFocusedData("stock", q.includes("supplier") ? "stockBySupplier" : "purchaseHistory");
  }

  if (modules.size === 0) {
    ASSISTANT_MODULES.forEach((module) => modules.add(module));
  }

  return { modules: Array.from(modules), focusedDataTypes };
};
import {
  loadChatHistory,
  loadLearnedState,
  makeAssistantStorageKey,
  saveChatHistory,
  saveLearnedState,
  tryExtractPreference,
  type StoredMessage,
} from "./assistantMemory";

interface Message {
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  feedbackFeatureKey?: string;
  feedbackActionKey?: string;
}

type AssistantWidgetSnapshot = {
  requestedModules?: Array<AssistantModule | "comprehensive">;
  loadedModules?: AssistantModule[];
  availableDataTypes?: Record<string, Array<{ value: string; label: string; category: string }>>;
  focusedData?: Record<string, unknown>;
  bookings?: ({ kpis?: Record<string, unknown> } & Record<string, unknown>) | null;
  pos?: ({ kpis?: Record<string, unknown> } & Record<string, unknown>) | null;
  finance?: ({ kpis?: Record<string, unknown> } & Record<string, unknown>) | null;
  hr?: ({ kpis?: Record<string, unknown> } & Record<string, unknown>) | null;
  stock?: ({ kpis?: Record<string, unknown> } & Record<string, unknown>) | null;
  company?: ({ kpis?: Record<string, unknown> } & Record<string, unknown>) | null;
  comprehensive?: unknown | null;
  dateRange?: AssistantDateRange;
};

interface ImprovedAssistantProps {
  onClose?: () => void;
}

const ImprovedAssistant: React.FC<ImprovedAssistantProps> = () => {
  useTheme();
  const secondaryText = alpha(themeConfig.brandColors.navy, 0.7);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { getBasePath, state: companyState } = useCompany();
  const analytics = useAnalytics();

  // Surface the active scope so the user can see which site the assistant
  // is answering about. Falls back to the company name (multi-site view) or
  // a generic label when neither is loaded yet.
  const activeScopeLabel = useMemo(() => {
    if (companyState.selectedSiteName && companyState.selectedSubsiteID) {
      return `${companyState.selectedSiteName} - ${companyState.selectedSubsiteID}`;
    }
    if (companyState.selectedSiteName) return companyState.selectedSiteName;
    if (companyState.companyName) return `${companyState.companyName} (all sites)`;
    return "your business";
  }, [
    companyState.companyName,
    companyState.selectedSiteName,
    companyState.selectedSubsiteID,
  ]);

  const [, setLastEmail] = useState<{ subject: string; body: string } | null>(
    null,
  );
  const [, setLastReport] = useState<string | null>(null);
  type AssistantBundle = {
    snapshot: AssistantWidgetSnapshot;
    derived: Record<string, number>;
    metricDictionary: import("./assistantAnalytics").MetricEntry[];
  };
  const bundleCacheRef = useRef(new Map<string, AssistantBundle>());

  const basePath = getBasePath();
  const storageKey = useMemo(
    () => makeAssistantStorageKey(basePath || "unknown"),
    [basePath],
  );
  const learnedRef = useRef(loadLearnedState(storageKey));

  // The bundle cache is keyed by date range + intent. When the user switches
  // company / site / subsite the basePath changes, so the previously cached
  // snapshots no longer reflect the active scope. Drop them — otherwise the
  // assistant would happily answer questions about the previous site.
  useEffect(() => {
    bundleCacheRef.current = new Map();
  }, [basePath]);

  // Curated example prompts. Each one is deliberately chosen so the demo data
  // pipeline can answer it:
  //  - "Sales this week" → POS totalSales (matched by quick-metric alias)
  //  - "Top sellers"      → POS topSellingItems (intent loader + LLM)
  //  - "Bookings this week" → bookings.totalBookings (quick-metric alias)
  //  - "Any low stock?"   → stock.lowStockItems (intent loader + LLM)
  //  - "Profit margin"    → derived.profitMargin (quick-metric alias)
  //  - "Staff overview"   → HR snapshot via LLM
  const examplePrompts = useMemo(
    () => [
      "Sales this week",
      "Top sellers",
      "Bookings this week",
      "Any low stock?",
      "Profit margin",
      "Staff overview",
    ],
    [],
  );

  // Scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Load persisted chat on mount / basePath change
  useEffect(() => {
    const stored = loadChatHistory(storageKey);
    if (!stored.length) return;
    const restored = stored.map(
      (m): Message => ({
        role: m.role,
        content: m.content,
        timestamp: new Date(m.timestamp),
      }),
    );
    setMessages(restored);
    learnedRef.current = loadLearnedState(storageKey);
  }, [storageKey]);

  // Auto-remember defaults (per company/site/subsite) for consistent behaviour.
  useEffect(() => {
    // Default: takings should exclude tips/service (common ops view of "net takings").
    // User can override any time by saying e.g. "/remember takings include tips/service charge".
    const existing = (learnedRef.current.preferences || []).some((p) =>
      (p.text || "").toLowerCase().includes("takings"),
    );
    if (existing) return;

    const next = {
      preferences: [
        ...(learnedRef.current.preferences || []),
        {
          timestamp: new Date().toISOString(),
          text: "Takings exclude tips and service charge by default.",
        },
      ].slice(-50),
    };
    learnedRef.current = next;
    saveLearnedState(storageKey, next);
  }, [storageKey]);

  // Persist chat updates
  useEffect(() => {
    const serial: StoredMessage[] = messages.slice(-50).map((m) => ({
      role: m.role,
      content: m.content,
      timestamp: m.timestamp.toISOString(),
    }));
    saveChatHistory(storageKey, serial);
  }, [messages, storageKey]);

  const handleSend = async (messageOverride?: string) => {
    // Allow direct invocation with a message (used by example-prompt chips so a
    // single click submits the question instead of just populating the input).
    const candidate =
      typeof messageOverride === "string" && messageOverride.trim()
        ? messageOverride
        : input;
    if (!candidate.trim()) return;

    const userMessage = candidate.trim();
    setInput("");

    const userMsg: Message = {
      role: "user",
      content: userMessage,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      // Lightweight "learning": store explicit preferences/instructions the user states.
      const pref = tryExtractPreference(userMessage);
      if (pref) {
        const next = {
          preferences: [
            ...(learnedRef.current.preferences || []),
            { timestamp: new Date().toISOString(), text: pref },
          ].slice(-50),
        };
        learnedRef.current = next;
        saveLearnedState(storageKey, next);

        const assistantMsg: Message = {
          role: "assistant",
          content: "Got it — I’ll remember that.",
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, assistantMsg]);
        setLastEmail(null);
        setLastReport(null);
        return;
      }

      const resolveRange = (text: string): AssistantDateRange =>
        parseAssistantDateRange(text) || defaultAssistantRange(30);
      const dateRange = resolveRange(userMessage);
      const intent = detectAssistantIntent(userMessage);
      const focusedKey = intent.focusedDataTypes
        .map((item) => `${item.module}.${item.dataType}`)
        .sort()
        .join("_");
      const cacheKey = `${basePath || "no-scope"}|${dateRange.startDate}_${dateRange.endDate}_${[...intent.modules].sort().join("_")}_${focusedKey}`;

      const getAssistantBundle = async () => {
        const cached = bundleCacheRef.current.get(cacheKey);
        if (cached) return cached;

        const wants = (
          module: AssistantModule,
        ) => intent.modules.includes(module) || intent.modules.includes("comprehensive");
        const requestedModules = intent.modules;
        const loadedModules = ASSISTANT_MODULES.filter((module) => wants(module));

        // Narrow module loading using hospitality-friendly intent parsing before fetching data.
        const [
          bookings,
          pos,
          finance,
          hr,
          stock,
          company,
          comprehensive,
          dataTypeEntries,
          focusedDataEntries,
        ] = await Promise.all([
          wants("bookings")
            ? analytics
                .getBookingsWidgets({
                  startDate: dateRange.startDate,
                  endDate: dateRange.endDate,
                })
                .catch(() => null)
            : Promise.resolve(null),
          wants("pos")
            ? analytics
                .getPOSWidgets({
                  startDate: dateRange.startDate,
                  endDate: dateRange.endDate,
                })
                .catch(() => null)
            : Promise.resolve(null),
          wants("finance")
            ? analytics
                .getFinanceWidgets({
                  startDate: dateRange.startDate,
                  endDate: dateRange.endDate,
                })
                .catch(() => null)
            : Promise.resolve(null),
          wants("hr")
            ? analytics
                .getHRWidgets({
                  startDate: dateRange.startDate,
                  endDate: dateRange.endDate,
                })
                .catch(() => null)
            : Promise.resolve(null),
          wants("stock")
            ? analytics
                .getStockWidgets({
                  startDate: dateRange.startDate,
                  endDate: dateRange.endDate,
                })
                .catch(() => null)
            : Promise.resolve(null),
          wants("company")
            ? analytics.getCompanyWidgets().catch(() => null)
            : Promise.resolve(null),
          intent.modules.includes("comprehensive")
            ? analytics.getComprehensiveDataSnapshot().catch(() => null)
            : Promise.resolve(null),
          Promise.all(
            loadedModules.map(async (module) => [
              module,
              analytics.getAvailableDataTypes(module).slice(0, 30),
            ] as const),
          ).catch(() => []),
          Promise.all(
            intent.focusedDataTypes
              .filter((item) => wants(item.module))
              .map(async (item) => {
                const value = await analytics
                  .getWidgetData(item.dataType, {
                    dateRange: {
                      startDate: dateRange.startDate,
                      endDate: dateRange.endDate,
                    },
                    module: item.module,
                    limit: 20,
                  })
                  .catch(() => null);
                return [`${item.module}.${item.dataType}`, value] as const;
              }),
          ).catch(() => []),
        ]);

        const snapshot = {
          dateRange,
          requestedModules,
          loadedModules,
          availableDataTypes: Object.fromEntries(dataTypeEntries),
          focusedData: Object.fromEntries(
            focusedDataEntries.filter(([, value]) => value !== null),
          ),
          bookings: bookings
            ? {
                kpis: bookings.kpis,
                bookingsByDay: bookings.bookingsByDay?.slice?.(0, 31) || [],
                bookingsByHour: bookings.bookingsByHour?.slice?.(0, 24) || [],
                bookingsBySource:
                  bookings.bookingsBySource?.slice?.(0, 15) || [],
              }
            : null,
          pos: pos
            ? {
                kpis: pos.kpis,
                salesByDay: pos.salesByDay?.slice?.(0, 31) || [],
                salesByHour: pos.salesByHour?.slice?.(0, 24) || [],
                topSellingItems: pos.topSellingItems?.slice?.(0, 10) || [],
              }
            : null,
          finance: finance
            ? {
                kpis: finance.kpis,
                profitLossTrends:
                  finance.profitLossTrends?.slice?.(0, 24) || [],
                expensesByCategory:
                  finance.expensesByCategory?.slice?.(0, 20) || [],
              }
            : null,
          hr: hr ? { kpis: hr.kpis } : null,
          stock: stock ? { kpis: stock.kpis } : null,
          company: company ? { kpis: company.kpis } : null,
          comprehensive,
        };

        const derived = calculateDerivedMetrics(snapshot, dateRange);
        const metricDictionary = buildMetricDictionary(snapshot, derived);

        const bundle = { snapshot, derived, metricDictionary };
        bundleCacheRef.current.set(cacheKey, bundle);
        return bundle;
      };

      // Slash commands
      if (userMessage.startsWith("/email")) {
        const inputText = userMessage.replace("/email", "").trim();
        const email = await draftEmailResponse(
          inputText || "Create a reply to the above context.",
          {
            tone: "concise",
          },
        );
        setLastEmail(email);
        recordAIFeedback(storageKey, AI_FEATURE_KEYS.businessReport, "email-draft", "generated", {
          tone: "concise",
          inputLength: inputText.length,
        });
        const formatted = `Subject: ${email.subject}\n\n${email.body}`;

        const assistantMsg: Message = {
          role: "assistant",
          content: formatted,
          timestamp: new Date(),
          feedbackFeatureKey: AI_FEATURE_KEYS.businessReport,
          feedbackActionKey: "email-draft",
        };

        setMessages((prev) => [...prev, assistantMsg]);
        setLastReport(null);
        return;
      }

      // Demo fallback: when the active company is the admin demo tenant the
      // curated example prompts must always surface realistic mock data, even
      // if the seeded `authedDataFetch` intercept yields empty KPIs. This
      // intercept runs BEFORE the analytics bundle so it stays instant and
      // never gets clobbered by a 0/null value coming out of the real
      // pipeline. Non-curated questions fall through to the normal pipeline.
      if (isAdminDemoCompanyId(companyState.companyID)) {
        const demoAnswer = getDemoAssistantFallback(
          userMessage,
          {
            siteId: companyState.selectedSiteID,
            siteName: companyState.selectedSiteName,
            companyName: companyState.companyName,
          },
          dateRange,
        );
        if (demoAnswer) {
          recordAIFeedback(
            storageKey,
            AI_FEATURE_KEYS.analyticsAssistant,
            "demo-fallback",
            "generated",
            { dateRange: dateRange.label },
          );
          const assistantMsg: Message = {
            role: "assistant",
            content: demoAnswer,
            timestamp: new Date(),
            feedbackFeatureKey: AI_FEATURE_KEYS.analyticsAssistant,
            feedbackActionKey: "demo-fallback",
          };
          setMessages((prev) => [...prev, assistantMsg]);
          setLastEmail(null);
          setLastReport(null);
          return;
        }
      }

      if (userMessage.startsWith("/report")) {
        const request =
          userMessage.replace("/report", "").trim() ||
          "Generate a weekly summary.";
        const { snapshot, derived, metricDictionary } = await getAssistantBundle();
        const report = await generateBusinessReport(request, {
          snapshot,
          derived,
          metricDictionary,
          dateRangeLabel: snapshot?.dateRange?.label,
          kpis: {
            ...(snapshot?.bookings?.kpis || {}),
            ...(snapshot?.pos?.kpis || {}),
            ...(snapshot?.finance?.kpis || {}),
            ...(snapshot?.hr?.kpis || {}),
            ...(snapshot?.stock?.kpis || {}),
            ...(snapshot?.company?.kpis || {}),
            ...derived,
          },
          focusedData: snapshot?.focusedData,
        });
        setLastReport(report);
        recordAIFeedback(storageKey, AI_FEATURE_KEYS.businessReport, "assistant-report", "generated", {
          request,
          dataPoints: Object.keys({
            ...(snapshot?.bookings?.kpis || {}),
            ...(snapshot?.pos?.kpis || {}),
            ...(snapshot?.finance?.kpis || {}),
            ...(snapshot?.hr?.kpis || {}),
            ...(snapshot?.stock?.kpis || {}),
            ...(snapshot?.company?.kpis || {}),
            ...derived,
          }).length,
        });

        const assistantMsg: Message = {
          role: "assistant",
          content: report,
          timestamp: new Date(),
          feedbackFeatureKey: AI_FEATURE_KEYS.businessReport,
          feedbackActionKey: "assistant-report",
        };

        setMessages((prev) => [...prev, assistantMsg]);
        setLastEmail(null);
        return;
      }

      const { snapshot, derived, metricDictionary } =
        await getAssistantBundle();

      // /data — show exactly what the assistant has loaded right now, so users
      // can verify their analytics snapshot is wired up (especially on demo).
      if (userMessage.toLowerCase().startsWith("/data") || userMessage.toLowerCase().startsWith("/debug")) {
        const lines: string[] = [];
        lines.push(`Snapshot for ${snapshot?.dateRange?.label || "selected period"} (basePath: ${basePath || "n/a"})`);
        lines.push(`Loaded modules: ${(snapshot?.loadedModules || []).join(", ") || "none"}`);
        const sectionCounts: Array<[string, number]> = [
          ["Bookings KPIs", Object.keys(snapshot?.bookings?.kpis || {}).length],
          ["POS KPIs", Object.keys(snapshot?.pos?.kpis || {}).length],
          ["Finance KPIs", Object.keys(snapshot?.finance?.kpis || {}).length],
          ["HR KPIs", Object.keys(snapshot?.hr?.kpis || {}).length],
          ["Stock KPIs", Object.keys(snapshot?.stock?.kpis || {}).length],
          ["Company KPIs", Object.keys(snapshot?.company?.kpis || {}).length],
          ["Metric dictionary entries", metricDictionary.length],
          ["Derived metrics", Object.keys(derived || {}).length],
          ["Focused data series", Object.keys(snapshot?.focusedData || {}).length],
        ];
        sectionCounts.forEach(([label, count]) => {
          lines.push(`- ${label}: ${count}`);
        });
        const topKpis: string[] = [];
        const allKpis = {
          ...(snapshot?.bookings?.kpis || {}),
          ...(snapshot?.pos?.kpis || {}),
          ...(snapshot?.finance?.kpis || {}),
          ...(snapshot?.hr?.kpis || {}),
          ...(snapshot?.stock?.kpis || {}),
          ...(snapshot?.company?.kpis || {}),
        };
        for (const [key, value] of Object.entries(allKpis).slice(0, 12)) {
          if (value === null || value === undefined || value === "") continue;
          topKpis.push(`${key}: ${String(value)}`);
        }
        if (topKpis.length) {
          lines.push("");
          lines.push("Sample KPIs from your data:");
          topKpis.forEach((line) => lines.push(`- ${line}`));
        }
        const debugMsg: Message = {
          role: "assistant",
          content: lines.join("\n"),
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, debugMsg]);
        setLastEmail(null);
        setLastReport(null);
        return;
      }

      // Fast-path for “what is X” metric questions (less hallucination + more brief).
      const quick = tryResolveMetricQuery(
        userMessage,
        metricDictionary,
        snapshot?.dateRange?.label,
        learnedRef.current.preferences || [],
      );
      if (quick) {
        recordAIFeedback(storageKey, AI_FEATURE_KEYS.analyticsAssistant, "quick-metric", "generated", {
          dateRange: snapshot?.dateRange?.label,
        });
        const assistantMsg: Message = {
          role: "assistant",
          content: quick,
          timestamp: new Date(),
          feedbackFeatureKey: AI_FEATURE_KEYS.analyticsAssistant,
          feedbackActionKey: "quick-metric",
        };
        setMessages((prev) => [...prev, assistantMsg]);
        setLastEmail(null);
        setLastReport(null);
        return;
      }

      const response = await generateAssistantReply({
        userMessage,
        basePath,
        snapshot,
        derived,
        metricDictionary,
        chatHistory: messages
          .slice(-12)
          .map((m) => ({ role: m.role, content: m.content })),
        learnedPreferences: learnedRef.current.preferences || [],
        dateRangeLabel: snapshot?.dateRange?.label,
      });

      const assistantMsg: Message = {
        role: "assistant",
        content: response,
        timestamp: new Date(),
        feedbackFeatureKey: AI_FEATURE_KEYS.analyticsAssistant,
        feedbackActionKey: "assistant-reply",
      };

      recordAIFeedback(storageKey, AI_FEATURE_KEYS.analyticsAssistant, "assistant-reply", "generated", {
        mode: userMessage.toLowerCase().includes("compare") ? "comparison" : userMessage.toLowerCase().includes("what") ? "metric" : "summary",
        modules: snapshot.loadedModules,
        dateRange: snapshot?.dateRange?.label,
      });
      setMessages((prev) => [...prev, assistantMsg]);
      setLastEmail(null);
      setLastReport(null);
    } catch {
      const errorMsg: Message = {
        role: "assistant",
        content: "Sorry, I encountered an error. Please try again.",
        timestamp: new Date(),
      };

      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleClearChat = () => {
    setMessages([]);
    setInput("");
    setLastEmail(null);
    setLastReport(null);
    // Wipe the persisted transcript for this scope so a refresh stays clean,
    // and drop the data-snapshot cache so the very next question rebuilds the
    // snapshot from scratch (important after switching site/subsite).
    saveChatHistory(storageKey, []);
    bundleCacheRef.current = new Map();
  };

  const formatMessage = (content: string) => {
    // Simple formatting for better readability
    return content.split("\n").map((line, index) => (
      <span key={index}>
        {line}
        {index < content.split("\n").length - 1 && <br />}
      </span>
    ));
  };

  return (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column" }}>
      {/* Toolbar — sits above the conversation so the user always has access
          to bulk actions like clearing the transcript. */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
          px: 2,
          py: 1,
          bgcolor: themeConfig.brandColors.offWhite,
          borderBottom: `1px solid ${alpha(themeConfig.brandColors.navy, 0.08)}`,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, minWidth: 0 }}>
          <PlaceIcon
            sx={{ fontSize: 16, color: themeConfig.brandColors.navy, flexShrink: 0 }}
          />
          <Typography
            variant="caption"
            noWrap
            title={activeScopeLabel}
            sx={{
              fontWeight: 600,
              color: themeConfig.brandColors.navy,
              fontSize: "0.78rem",
            }}
          >
            {activeScopeLabel}
          </Typography>
        </Box>
        <Button
          size="small"
          variant="text"
          onClick={handleClearChat}
          disabled={loading || messages.length === 0}
          startIcon={<DeleteSweepIcon fontSize="small" />}
          sx={{
            textTransform: "none",
            color: themeConfig.brandColors.navy,
            fontSize: "0.78rem",
            minWidth: 0,
            "&:hover": {
              backgroundColor: alpha(themeConfig.brandColors.navy, 0.06),
            },
          }}
        >
          Clear chat
        </Button>
      </Box>

      {/* Chat Messages */}
      <Box
        sx={{
          flexGrow: 1,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {messages.length === 0 ? (
          <Box
            sx={{
              flexGrow: 1,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              alignItems: "center",
              p: 3,
              textAlign: "center",
              bgcolor: themeConfig.brandColors.offWhite,
            }}
          >
            <Avatar
              sx={{
                width: 64,
                height: 64,
                mb: 2,
                bgcolor: themeConfig.brandColors.navy,
                color: themeConfig.brandColors.offWhite,
                fontSize: "2rem",
              }}
            >
              <AssistantIcon />
            </Avatar>
            <Typography
              variant="h5"
              gutterBottom
              sx={{ fontWeight: 600, color: themeConfig.brandColors.navy }}
            >
              AI Assistant
            </Typography>
            <Typography
              variant="body1"
              sx={{ mb: 1.5, maxWidth: 400, color: secondaryText }}
            >
              Ask about your sales, bookings, stock, staff or finance — I answer from your live business data.
            </Typography>
            <Box
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 0.75,
                px: 1.25,
                py: 0.5,
                borderRadius: 999,
                bgcolor: alpha(themeConfig.brandColors.navy, 0.06),
                color: themeConfig.brandColors.navy,
                fontSize: "0.8rem",
              }}
            >
              <PlaceIcon sx={{ fontSize: 16 }} />
              <Typography
                variant="caption"
                sx={{ fontWeight: 600, fontSize: "0.78rem" }}
              >
                Answering for {activeScopeLabel}
              </Typography>
            </Box>
          </Box>
        ) : (
          <Box
            sx={{
              flexGrow: 1,
              overflowY: "auto",
              p: 2,
              "&::-webkit-scrollbar": {
                width: "8px",
              },
              "&::-webkit-scrollbar-track": {
                backgroundColor: alpha(themeConfig.brandColors.navy, 0.06),
                borderRadius: "4px",
              },
              "&::-webkit-scrollbar-thumb": {
                backgroundColor: alpha(themeConfig.brandColors.navy, 0.25),
                borderRadius: "4px",
                "&:hover": {
                  backgroundColor: alpha(themeConfig.brandColors.navy, 0.35),
                },
              },
            }}
          >
            <List sx={{ p: 0 }}>
              {messages.map((message, index) => (
                <ListItem
                  key={index}
                  sx={{
                    display: "flex",
                    flexDirection: "column",
                    alignItems:
                      message.role === "user" ? "flex-end" : "flex-start",
                    p: 0,
                    mb: 2,
                  }}
                >
                  <Paper
                    elevation={1}
                    sx={{
                      p: 2,
                      maxWidth: "80%",
                      backgroundColor:
                        message.role === "user"
                          ? themeConfig.brandColors.navy
                          : themeConfig.brandColors.offWhite,
                      color:
                        message.role === "user"
                          ? themeConfig.brandColors.offWhite
                          : themeConfig.brandColors.navy,
                      borderRadius: 2,
                      borderTopLeftRadius: message.role === "user" ? 2 : 8,
                      borderTopRightRadius: message.role === "user" ? 8 : 2,
                      border:
                        message.role === "user"
                          ? "none"
                          : `1px solid ${alpha(themeConfig.brandColors.navy, 0.12)}`,
                    }}
                  >
                    <Box
                      sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}
                    >
                      <Avatar
                        sx={{
                          width: 32,
                          height: 32,
                          bgcolor:
                            message.role === "user"
                              ? themeConfig.colors.primary.light
                              : themeConfig.colors.primary.light,
                          color: themeConfig.brandColors.offWhite,
                        }}
                      >
                        {message.role === "user" ? (
                          <PersonIcon />
                        ) : (
                          <AssistantIcon />
                        )}
                      </Avatar>
                      <Box sx={{ flexGrow: 1 }}>
                        <Typography
                          variant="body1"
                          sx={{
                            whiteSpace: "pre-wrap",
                            wordBreak: "break-word",
                            lineHeight: 1.5,
                          }}
                        >
                          {formatMessage(message.content)}
                        </Typography>
                        <Typography
                          variant="caption"
                          sx={{
                            display: "block",
                            mt: 1,
                            opacity: 0.7,
                            fontSize: "0.75rem",
                          }}
                        >
                          {message.timestamp.toLocaleTimeString()}
                        </Typography>
                      </Box>
                    </Box>
                  </Paper>
                </ListItem>
              ))}

              {loading && (
                <ListItem
                  sx={{
                    display: "flex",
                    justifyContent: "flex-start",
                    p: 0,
                    mb: 2,
                  }}
                >
                  <Paper
                    elevation={1}
                    sx={{
                      p: 2,
                      backgroundColor: themeConfig.brandColors.offWhite,
                      border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.12)}`,
                      borderRadius: 2,
                      borderTopLeftRadius: 8,
                    }}
                  >
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                      <Avatar
                        sx={{
                          width: 32,
                          height: 32,
                          bgcolor: themeConfig.colors.primary.light,
                          color: themeConfig.brandColors.offWhite,
                        }}
                      >
                        <AssistantIcon />
                      </Avatar>
                      <Box
                        sx={{ display: "flex", alignItems: "center", gap: 1 }}
                      >
                        <CircularProgress size={16} />
                        <Typography
                          variant="body2"
                          sx={{ color: secondaryText }}
                        >
                          Thinking...
                        </Typography>
                      </Box>
                    </Box>
                  </Paper>
                </ListItem>
              )}
            </List>
            <div ref={messagesEndRef} />
          </Box>
        )}
      </Box>

      <Divider />

      {/* Input Section */}
      <Box
        sx={{
          px: 2,
          pt: 1.5,
          pb: 2,
          bgcolor: themeConfig.brandColors.offWhite,
          borderTop: `1px solid ${alpha(themeConfig.brandColors.navy, 0.12)}`,
        }}
      >
        {/* Example prompt chips — always above the input bar so the user
            can see (and tap) demo-friendly questions at any time. */}
        <Box
          sx={{
            display: "flex",
            flexWrap: "wrap",
            gap: 0.75,
            mb: 1.25,
          }}
        >
          {examplePrompts.map((suggestion) => (
            <Button
              key={suggestion}
              size="small"
              variant="outlined"
              disabled={loading}
              onClick={() => handleSend(suggestion)}
              sx={{
                textTransform: "none",
                borderRadius: 999,
                py: 0.25,
                px: 1.25,
                fontSize: "0.75rem",
                lineHeight: 1.4,
                borderColor: alpha(themeConfig.brandColors.navy, 0.2),
                color: themeConfig.brandColors.navy,
                "&:hover": {
                  borderColor: themeConfig.brandColors.navy,
                  backgroundColor: alpha(themeConfig.brandColors.navy, 0.04),
                },
              }}
            >
              {suggestion}
            </Button>
          ))}
        </Box>

        <TextField
          fullWidth
          multiline
          maxRows={4}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyPress={handleKeyPress}
          placeholder="Ask anything"
          variant="outlined"
          size="small"
          disabled={loading}
          InputProps={{
            endAdornment: (
              <IconButton
                onClick={handleSend}
                disabled={!input.trim() || loading}
                color="primary"
                sx={{ ml: 1 }}
              >
                <SendIcon />
              </IconButton>
            ),
          }}
          sx={{
            "& .MuiOutlinedInput-root": {
              borderRadius: 3,
              backgroundColor: themeConfig.brandColors.offWhite,
            },
          }}
        />
      </Box>
    </Box>
  );
};

export default ImprovedAssistant;
