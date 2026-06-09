import { AI_FEATURE_KEYS } from "../constants/AIFeatures";

export type AIFeatureKey = (typeof AI_FEATURE_KEYS)[keyof typeof AI_FEATURE_KEYS];
export type AIFeedbackSignal =
  | "generated"
  | "surfaced"
  | "accepted"
  | "dismissed"
  | "copied"
  | "downloaded"
  | "failed";

export type AIFeedbackRecord = {
  featureKey: AIFeatureKey | string;
  actionKey: string;
  signal: AIFeedbackSignal;
  timestamp: number;
  weight?: number;
  metadata?: Record<string, unknown>;
};

export type AIFeedbackSummary = {
  generated: number;
  surfaced: number;
  accepted: number;
  dismissed: number;
  copied: number;
  downloaded: number;
  failed: number;
  scoreAdjustment: number;
  lastSignal?: AIFeedbackSignal;
  lastTimestamp?: number;
};

const STORAGE_PREFIX = "1stop.ai.feedback.v1";
const MAX_RECORDS = 500;

const emptySummary = (): AIFeedbackSummary => ({
  generated: 0,
  surfaced: 0,
  accepted: 0,
  dismissed: 0,
  copied: 0,
  downloaded: 0,
  failed: 0,
  scoreAdjustment: 0,
});

const safeKeyPart = (value: string) => value.replace(/[^\w.-]+/g, "_");

export function makeAIFeedbackStorageKey(scope: string) {
  return `${STORAGE_PREFIX}.${safeKeyPart(scope || "global")}`;
}

function safeParseRecords(raw: string | null): AIFeedbackRecord[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item === "object") : [];
  } catch {
    return [];
  }
}

export function loadAIFeedback(scope: string): AIFeedbackRecord[] {
  if (typeof window === "undefined") return [];
  return safeParseRecords(window.localStorage.getItem(makeAIFeedbackStorageKey(scope)));
}

export function saveAIFeedback(scope: string, records: AIFeedbackRecord[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      makeAIFeedbackStorageKey(scope),
      JSON.stringify(records.slice(-MAX_RECORDS)),
    );
  } catch {
    // Storage can fail in private mode or when quota is full; the AI feature should still work.
  }
}

export function recordAIFeedback(
  scope: string,
  featureKey: AIFeatureKey | string,
  actionKey: string,
  signal: AIFeedbackSignal,
  metadata?: Record<string, unknown>,
) {
  const records = loadAIFeedback(scope);
  records.push({
    featureKey,
    actionKey,
    signal,
    timestamp: Date.now(),
    metadata,
  });
  saveAIFeedback(scope, records);
}

export function summarizeAIFeedback(records: AIFeedbackRecord[]) {
  const summaries: Record<string, AIFeedbackSummary> = {};

  records.forEach((record) => {
    const key = `${record.featureKey}:${record.actionKey}`;
    const summary = summaries[key] || emptySummary();
    summary[record.signal] += 1;
    summary.lastSignal = record.signal;
    summary.lastTimestamp = record.timestamp;
    summaries[key] = summary;
  });

  Object.values(summaries).forEach((summary) => {
    summary.scoreAdjustment =
      summary.accepted * 12 +
      summary.copied * 5 +
      summary.downloaded * 8 -
      summary.dismissed * 10 -
      summary.failed * 12;
  });

  return summaries;
}

export function getAIFeedbackSummary(
  scope: string,
  featureKey: AIFeatureKey | string,
  actionKey: string,
) {
  const summaries = summarizeAIFeedback(loadAIFeedback(scope));
  return summaries[`${featureKey}:${actionKey}`] || emptySummary();
}

export function getAIFeedbackAdjustment(
  scope: string,
  featureKey: AIFeatureKey | string,
  actionKey: string,
) {
  return getAIFeedbackSummary(scope, featureKey, actionKey).scoreAdjustment;
}
