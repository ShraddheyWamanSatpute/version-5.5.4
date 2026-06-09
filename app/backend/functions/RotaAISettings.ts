import { auth } from "../services/Firebase";
import { APP_KEYS } from "../config/keys";

export interface RotaSolverSettings {
  periodBudget: number;
  lunchServiceRatio: number;
  dinnerServiceRatio: number;
  minRestHours: number;
  maxConsecutiveDaysDefault: number;
  roleModels: {
    front_of_house: { base: number; coversPerExtraHead: number; label: string };
    back_of_house: { base: number; coversPerExtraHead: number; label: string };
    manager: { base: number; coversPerExtraHead: number; label: string };
  };
  weights: {
    preferenceMiss: number;
    weekendFairness: number;
    closeFairness: number;
    overtime: number;
    hoursCapPressure: number;
  };
}

export const DEFAULT_ROTA_SOLVER_SETTINGS: RotaSolverSettings = {
  periodBudget: 5000,
  lunchServiceRatio: 0.42,
  dinnerServiceRatio: 0.58,
  minRestHours: 11,
  maxConsecutiveDaysDefault: 5,
  roleModels: {
    front_of_house: {
      base: 1,
      coversPerExtraHead: 30,
      label: "Front of House",
    },
    back_of_house: { base: 1, coversPerExtraHead: 35, label: "Back of House" },
    manager: { base: 1, coversPerExtraHead: 120, label: "Manager" },
  },
  weights: {
    preferenceMiss: 8,
    weekendFairness: 4,
    closeFairness: 3,
    overtime: 5,
    hoursCapPressure: 1,
  },
};

async function authedSettingsFetch(path: string, init?: RequestInit) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("Not authenticated");

  const root = String(APP_KEYS.supabase.url || "")
    .trim()
    .replace(/\/+$/, "");
  const anonKey = String(APP_KEYS.supabase.anonKey || "").trim();
  if (!root || !anonKey) throw new Error("Missing Supabase configuration");

  const response = await fetch(`${root}/functions/v1/ops-router/data${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      "x-firebase-authorization": `Bearer ${token}`,
      ...(init?.headers || {}),
    },
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload?.ok === false) {
    throw new Error(
      String(payload?.error || `Request failed (${response.status})`),
    );
  }
  return payload;
}

function parseBasePath(basePath: string) {
  const normalized = String(basePath || "").replace(/\/+$/, "");
  const mCompany = normalized.match(/companies\/([^/]+)/);
  const mSite = normalized.match(/\/sites\/([^/]+)/);
  const mSubsite = normalized.match(/\/subsites\/([^/]+)/);
  return {
    normalized,
    companyId: mCompany?.[1] || "",
    siteId: mSite?.[1] || "",
    subsiteId: mSubsite?.[1] || "",
  };
}

function mergeSettings(row: any): RotaSolverSettings {
  if (!row || typeof row !== "object") return DEFAULT_ROTA_SOLVER_SETTINGS;
  return {
    ...DEFAULT_ROTA_SOLVER_SETTINGS,
    ...(row || {}),
    roleModels: {
      ...DEFAULT_ROTA_SOLVER_SETTINGS.roleModels,
      ...((row as any).roleModels || {}),
    },
    weights: {
      ...DEFAULT_ROTA_SOLVER_SETTINGS.weights,
      ...((row as any).weights || {}),
    },
  };
}

export async function loadRotaSolverSettings(
  basePath: string,
): Promise<RotaSolverSettings> {
  const normalized = String(basePath || "").replace(/\/+$/, "");
  const payload = await authedSettingsFetch(
    `/rota/settings?basePath=${encodeURIComponent(`${normalized}/data/hr`)}`,
    { method: "GET" },
  ).catch(() => null as any);
  const row = payload?.row?.payload;
  if (!row || typeof row !== "object") return DEFAULT_ROTA_SOLVER_SETTINGS;
  return mergeSettings(row);
}

export async function saveRotaSolverSettings(
  basePath: string,
  settings: RotaSolverSettings,
): Promise<void> {
  const normalized = String(basePath || "").replace(/\/+$/, "");
  await authedSettingsFetch(`/rota/settings`, {
    method: "PUT",
    body: JSON.stringify({
      basePath: `${normalized}/data/hr`,
      data: settings,
    }),
  });
}
