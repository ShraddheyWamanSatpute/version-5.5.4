import { auth } from "../services/Firebase";
import { APP_KEYS } from "../config/keys";
import { isAdminDemoBasePath } from "../providers/supabase/adminDemoCompanyMeta";

export interface GenerateRotaRequest {
  basePath: string;
  startDate: string;
  numDays: number;
  periodBudget?: number;
}

export interface SuggestedRotaShift {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  startTime: string;
  endTime: string;
  department: string;
  role?: string;
  notes: string;
  status: "draft";
  shiftType: "regular";
  payType: "hourly";
  payRate?: number;
  breakDuration?: number;
  aiConfidence?: number;
  dayPart?: "lunch" | "dinner";
  roleKey?: "front_of_house" | "back_of_house" | "manager";
  covers?: number;
  demandKey?: string;
  penalty?: number;
}

export interface StructuredWarning {
  type: "understaff" | "budget" | "soft" | "other";
  message: string;
  detail?: string;
}

export interface ScoreBreakdown {
  softScore: number;
  understaffPenalty: number;
  budgetPressure: number;
  swapCount: number;
  coveragePercent?: number;
  qualityScore?: number;
}

export interface GenerateRotaResponse {
  ok: boolean;
  startDate: string;
  numDays: number;
  basePath: string;
  estimatedCost: number;
  solverSettings?: {
    periodBudget: number;
    lunchServiceRatio: number;
    dinnerServiceRatio: number;
    minRestHours: number;
    maxConsecutiveDaysDefault: number;
    weights: {
      preferenceMiss: number;
      weekendFairness: number;
      closeFairness: number;
      overtime: number;
      hoursCapPressure: number;
    };
  };
  suggestions: SuggestedRotaShift[];
  rationale: Array<{ topic: string; detail: string }>;
  warnings: string[];
  structuredWarnings?: StructuredWarning[];
  coverageSummary?: {
    totalDemandSlots: number;
    totalIdealStaff: number;
    totalAssignedStaff: number;
    coveragePercent: number;
    qualityScore: number;
  };
  dataSummary?: {
    employees: number;
    schedules: number;
    timeOffRequests: number;
    roles: number;
    bookings: number;
    baselines: number;
    weather: number;
  };
  forecast: Array<{
    date: string;
    totalForecastCovers: number;
    baselineCovers: number;
    bookingsCovers: number;
    weatherMultiplier?: number;
    bankHoliday?: boolean;
    schoolHoliday?: boolean;
    factors: string[];
  }>;
  scoreBreakdown?: ScoreBreakdown;
}

export async function generateSuggestedRota(
  input: GenerateRotaRequest,
): Promise<GenerateRotaResponse> {
  // The admin demo dataset lives entirely client-side (intercepted in
  // `authedDataFetch`), so the Supabase Edge `rota-generate` function — which
  // queries Postgres directly — sees zero demo employees and warns
  // "0/1 Front of House available for minimum cover" for every shift.
  // Build the rota from the in-memory demo data instead so demo users get a
  // realistic suggestion set without ever touching the network.
  if (isAdminDemoBasePath(input.basePath)) {
    const { getAdminDemoRotaResponse } = await import(
      "../providers/supabase/adminDemoCompany"
    );
    return getAdminDemoRotaResponse(input) as GenerateRotaResponse;
  }

  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("Not authenticated");

  const root = String(APP_KEYS.supabase.url || "")
    .trim()
    .replace(/\/+$/, "");
  const anonKey = String(APP_KEYS.supabase.anonKey || "").trim();
  if (!root || !anonKey) throw new Error("Missing Supabase configuration");

  const response = await fetch(`${root}/functions/v1/rota-generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      "x-firebase-authorization": `Bearer ${token}`,
    },
    body: JSON.stringify({ data: input }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.ok === false) {
    throw new Error(
      String(payload?.error || `Request failed (${response.status})`),
    );
  }
  return payload as GenerateRotaResponse;
}
