export type AIFeatureCategory = "assistant" | "insight" | "generator" | "optimiser";

export const AI_FEATURE_CATEGORIES: Record<
  AIFeatureCategory,
  { label: string; description: string }
> = {
  assistant: {
    label: "AI Assistant",
    description: "Chat and analytics answers from business data.",
  },
  insight: {
    label: "AI Insights",
    description: "Automatic warnings, recommendations, and operational prompts.",
  },
  generator: {
    label: "AI Generator",
    description: "Creates operational plans such as rotas, schedules, and draft content.",
  },
  optimiser: {
    label: "AI Optimiser",
    description: "Improves allocation, layout, staffing, stock, and booking decisions.",
  },
};

export const AI_FEATURE_KEYS = {
  analyticsAssistant: "analytics-assistant",
  businessReport: "business-report",
  insightNotifications: "insight-notifications",
  rotaGenerator: "rota-generator",
  floorPlanOptimiser: "floor-plan-optimiser",
  stockExpiration: "stock-expiration",
  stockUsageSuggestions: "stock-usage-suggestions",
  posPromotionAnalysis: "pos-promotion-analysis",
} as const;
