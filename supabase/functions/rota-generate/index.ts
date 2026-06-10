// @ts-ignore Deno resolves npm: specifiers at runtime in Supabase Edge Functions.
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  getFirebaseBearerToken,
  verifyFirebaseIdToken,
} from "../_shared/firebaseAuth.ts";
import { SERVER_KEYS, getEnv } from "../_shared/serverKeys.ts";
import { readAuthzMode, enforceCompanyAccess } from "../_shared/authz.ts";
import { DAYPARTS, DEFAULT_SETTINGS, RoleKey, DayPartKey, SolverSettings, ROLE_MODELS } from "./modules/config.ts";
import { forecastDays } from "./modules/forecast.ts";
import { buildDemandPlan, DayPartDemand } from "./modules/demand.ts";
import {
  addDays,
  asNumber,
  asString,
  dateKeyFromValue,
  hoursBetween,
  isWeekend,
  normalizeRoleKey,
  timeToMinutes,
} from "./modules/helpers.ts";

declare const Deno: {
  serve: (handler: (req: Request) => Response | Promise<Response>) => void;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-firebase-authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const supabaseAdmin = createClient(
  SERVER_KEYS.supabase.url,
  SERVER_KEYS.supabase.serviceRoleKey,
);

type SolverEmployee = {
  id: string;
  employeeName: string;
  role: string;
  department: string;
  hourlyRate: number;
  minHoursPerWeek: number;
  contractedHoursPerWeek: number;
  maxHoursPerWeek: number;
  maxConsecutiveDays: number;
  preferredShifts: DayPartKey[];
  unavailableDates: Set<string>;
  timeOffDates: Set<string>;
  existingByDate: Map<string, { startTime: string; endTime: string }>;
  assignedMinutes: number;
  assignedDays: Set<string>;
  weekendAssignments: number;
  closeAssignments: number;
};

type ShiftSuggestion = {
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
  aiConfidence: number;
  dayPart: DayPartKey;
  roleKey: RoleKey;
  covers: number;
  demandKey: string;
  penalty: number;
};

type ScoreBreakdown = {
  softScore: number;
  understaffPenalty: number;
  budgetPressure: number;
  swapCount: number;
  coveragePercent: number;
  qualityScore: number;
};

type StructuredWarning = {
  type: "understaff" | "budget" | "soft" | "other";
  message: string;
  detail?: string;
};

function buildDemandKey(demand: DayPartDemand): string {
  return `${demand.forecast.date}|${demand.dayPart}|${demand.role}`;
}

function assignShiftToEmployee(employee: SolverEmployee, shift: ShiftSuggestion, assign: boolean) {
  const direction = assign ? 1 : -1;
  const durationHours =
    hoursBetween(shift.startTime, shift.endTime) - (shift.breakDuration || 0) / 60;
  const minutes = Math.max(0, durationHours) * 60;
  employee.assignedMinutes += direction * minutes;
  if (assign) employee.assignedDays.add(shift.date);
  else employee.assignedDays.delete(shift.date);
  if (isWeekend(shift.date)) employee.weekendAssignments += direction;
  if (shift.dayPart === "dinner") employee.closeAssignments += direction;
}

function localSearch(
  suggestions: ShiftSuggestion[],
  employees: SolverEmployee[],
  demands: DayPartDemand[],
  settings: SolverSettings,
): number {
  const demandLookup = new Map<string, DayPartDemand>();
  demands.forEach((d) => demandLookup.set(buildDemandKey(d), d));
  const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
  let swaps = 0;
  const passes = 3;

  for (let pass = 0; pass < passes; pass++) {
    let improved = false;
    for (const shift of suggestions) {
      const demand = demandLookup.get(shift.demandKey);
      if (!demand) continue;
      const oldEmployee = employeeById.get(shift.employeeId);
      if (!oldEmployee) continue;
      const currentPenalty = shift.penalty;
      assignShiftToEmployee(oldEmployee, shift, false);

      let bestCandidate: SolverEmployee | null = null;
      let bestPenalty = currentPenalty;
      for (const candidate of employees) {
        if (candidate.id === oldEmployee.id) continue;
        if (normalizeRoleKey(candidate.role) !== demand.role) continue;
        if (!canAssign(candidate, shift.date, shift.dayPart, settings)) continue;
        const penalty = candidatePenalty(candidate, shift.date, shift.dayPart, settings);
        if (penalty < bestPenalty - 1e-6) {
          bestPenalty = penalty;
          bestCandidate = candidate;
        }
      }

      if (bestCandidate) {
        shift.employeeId = bestCandidate.id;
        shift.employeeName = bestCandidate.employeeName;
        shift.department = bestCandidate.department || shift.department;
        shift.role = bestCandidate.role;
        shift.payRate = bestCandidate.hourlyRate;
        shift.penalty = bestPenalty;
        assignShiftToEmployee(bestCandidate, shift, true);
        swaps += 1;
        improved = true;
        continue;
      }

      assignShiftToEmployee(oldEmployee, shift, true);
    }

    if (!improved) break;
  }

  return swaps;
}

function parseLegacyPath(path: string | null | undefined) {
  const source = String(path || "").trim();
  const mCompany = source.match(/\/?companies\/([^/]+)/);
  const mSite = source.match(/\/?sites\/([^/]+)/);
  const mSubsite = source.match(/\/?subsites\/([^/]+)/);
  return {
    companyId: mCompany?.[1] || "",
    siteId: mSite?.[1] || "",
    subsiteId: mSubsite?.[1] || "",
  };
}

function unwrapPayload(
  row: Record<string, unknown> | null | undefined,
): Record<string, unknown> {
  if (!row || typeof row !== "object") return {};
  const payload = row.payload;
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    return {
      ...(payload as Record<string, unknown>),
      id: row.id ?? (payload as Record<string, unknown>).id,
    };
  }
  return row;
}

async function loadRows(table: string, filters: Array<[string, unknown]>) {
  let query = supabaseAdmin.from(table).select("*");
  for (const [col, value] of filters) {
    if (value !== undefined && value !== null && String(value) !== "")
      query = query.eq(col, value);
  }
  const { data, error } = await query;
  if (error) throw new Error(`${table}: ${error.message}`);
  return (data || []) as Record<string, unknown>[];
}

async function safeLoadOptional(
  table: string,
  filters: Array<[string, unknown]>,
) {
  try {
    return await loadRows(table, filters);
  } catch {
    return [] as Record<string, unknown>[];
  }
}

async function loadSettings(basePath: string) {
  const { companyId, siteId, subsiteId } = parseLegacyPath(basePath);
  const candidates = [
    `${basePath}::rota`,
    `${companyId}:${siteId || ""}:${subsiteId || ""}:rota`,
    `${companyId}:${siteId || ""}:rota`,
    `${companyId}:rota`,
  ];

  for (const id of candidates) {
    const { data, error } = await supabaseAdmin
      .from("rota_solver_settings")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) continue;
    const payload = data?.payload;
    if (payload && typeof payload === "object" && !Array.isArray(payload)) {
      const p = payload as Record<string, unknown>;
      return {
        ...DEFAULT_SETTINGS,
        periodBudget: asNumber(p.periodBudget, DEFAULT_SETTINGS.periodBudget),
        lunchServiceRatio: asNumber(
          p.lunchServiceRatio,
          DEFAULT_SETTINGS.lunchServiceRatio,
        ),
        dinnerServiceRatio: asNumber(
          p.dinnerServiceRatio,
          DEFAULT_SETTINGS.dinnerServiceRatio,
        ),
        minRestHours: asNumber(p.minRestHours, DEFAULT_SETTINGS.minRestHours),
        maxConsecutiveDaysDefault: asNumber(
          p.maxConsecutiveDaysDefault,
          DEFAULT_SETTINGS.maxConsecutiveDaysDefault,
        ),
        roleModels: {
          front_of_house: {
            ...DEFAULT_SETTINGS.roleModels.front_of_house,
            ...((p.roleModels as any)?.front_of_house || {}),
          },
          back_of_house: {
            ...DEFAULT_SETTINGS.roleModels.back_of_house,
            ...((p.roleModels as any)?.back_of_house || {}),
          },
          manager: {
            ...DEFAULT_SETTINGS.roleModels.manager,
            ...((p.roleModels as any)?.manager || {}),
          },
        },
        weights: {
          ...DEFAULT_SETTINGS.weights,
          ...((p.weights as Record<string, unknown>) || {}),
        },
      } satisfies SolverSettings;
    }
  }

  return DEFAULT_SETTINGS;
}

async function loadContext(
  basePath: string,
  startDate: string,
  numDays: number,
) {
  const { companyId, siteId, subsiteId } = parseLegacyPath(basePath);
  if (!companyId) throw new Error("Missing company scope");
  const endDate = addDays(startDate, numDays - 1);
  const scoped = [
    ["company_id", companyId],
    ["site_id", siteId || undefined],
    ["subsite_id", subsiteId || undefined],
  ] as Array<[string, unknown]>;

  const [
    employeesRows,
    schedulesRows,
    timeOffRows,
    rolesRows,
    bookingsRows,
    baselineRows,
    weatherRows,
  ] = await Promise.all([
    loadRows("employees", scoped),
    loadRows("schedules", scoped),
    loadRows("time_off_requests", scoped),
    loadRows("roles", scoped),
    loadRows("bookings", scoped),
    safeLoadOptional("covers_baseline", []),
    safeLoadOptional("weather_forecast", []),
  ]);

  return {
    employees: employeesRows.map(unwrapPayload),
    schedules: schedulesRows.map(unwrapPayload).filter((row) => {
      const key = dateKeyFromValue(row.date);
      return key >= startDate && key <= endDate;
    }),
    timeOffs: timeOffRows.map(unwrapPayload),
    roles: rolesRows.map(unwrapPayload),
    bookings: bookingsRows.map(unwrapPayload).filter((row) => {
      const key = dateKeyFromValue(
        row.booking_date || row.date || row.startDate || row.arrivalTime,
      );
      return key >= startDate && key <= endDate;
    }),
    baselines: baselineRows.map(unwrapPayload),
    weather: weatherRows.map(unwrapPayload).filter((row) => {
      const key = dateKeyFromValue(row.forecast_date || row.date);
      return key >= startDate && key <= endDate;
    }),
  };
}

function buildEmployees(
  employeesRows: Record<string, unknown>[],
  schedulesRows: Record<string, unknown>[],
  timeOffRows: Record<string, unknown>[],
  rolesRows: Record<string, unknown>[],
) {
  const roleLookup = new Map(
    rolesRows.map((role) => [
      asString(role.id || role.roleID || role.key).trim(),
      asString(role.label || role.name || role.title).trim(),
    ]),
  );

  return employeesRows
    .map((row) => {
      const id = asString(row.id || row.employeeID || row.employeeId).trim();
      const firstName = asString(row.firstName || row.first_name).trim();
      const lastName = asString(row.lastName || row.last_name).trim();
      const employeeName =
        `${firstName} ${lastName}`.trim() ||
        asString(row.name || row.fullName || row.employeeName).trim() ||
        id;
      const roleId = asString(row.roleId || row.roleID || row.role_id).trim();
      const role =
        asString(row.position || row.jobTitle || row.role).trim() ||
        roleLookup.get(roleId) ||
        "Team Member";
      const department =
        asString(
          row.department || row.departmentName || row.departmentId,
        ).trim() || "Operations";
      const hourlyRate = asNumber(
        row.hourlyRate || row.payRate || row.wage,
        12.5,
      );
      const contractedHoursPerWeek = asNumber(
        row.hoursPerWeek || row.contractedHoursPerWeek || row.weeklyHours,
        40,
      );
      const minHoursPerWeek = Math.max(
        0,
        asNumber(row.minHoursPerWeek || row.minimumHoursPerWeek, 0),
      );
      const visaCap = asNumber(
        row.studentVisaWeeklyCap || row.visaWeeklyCap,
        0,
      );
      const explicitMax = asNumber(row.maxHoursPerWeek || row.maximumHoursPerWeek, NaN);
      const maxHoursBeforeVisa =
        Number.isFinite(explicitMax) && explicitMax > 0
          ? explicitMax
          : Math.max(contractedHoursPerWeek, 40);
      const maxHoursPerWeek =
        visaCap > 0 ? Math.min(maxHoursBeforeVisa, visaCap) : maxHoursBeforeVisa;
      const maxConsecutiveDays = Math.max(
        3,
        Math.min(
          6,
          asNumber(
            row.maxConsecutiveDays,
            DEFAULT_SETTINGS.maxConsecutiveDaysDefault,
          ),
        ),
      );
      const preferredShifts = (
        Array.isArray(row.preferredShifts) ? row.preferredShifts : []
      )
        .map(String)
        .filter((v): v is DayPartKey => v === "lunch" || v === "dinner");
      const unavailableDates = new Set<string>();
      const timeOffDates = new Set<string>();
      const existingByDate = new Map<
        string,
        { startTime: string; endTime: string }
      >();
      for (const sched of schedulesRows) {
        if (asString(sched.employeeId || sched.employeeID) !== id) continue;
        const date = dateKeyFromValue(sched.date);
        if (date)
          existingByDate.set(date, {
            startTime: asString(sched.startTime),
            endTime: asString(sched.endTime),
          });
      }
      for (const timeOff of timeOffRows) {
        if (
          asString(
            timeOff.employeeId || timeOff.employeeID || timeOff.userId,
          ) !== id
        )
          continue;
        const start = dateKeyFromValue(timeOff.startDate || timeOff.start_date);
        const end = dateKeyFromValue(
          timeOff.endDate ||
            timeOff.end_date ||
            timeOff.startDate ||
            timeOff.start_date,
        );
        if (!start || !end) continue;
        for (let d = start; d <= end; d = addDays(d, 1)) {
          unavailableDates.add(d);
          timeOffDates.add(d);
        }
      }
      return {
        id,
        employeeName,
        role,
        department,
        hourlyRate,
        minHoursPerWeek,
        contractedHoursPerWeek,
        maxHoursPerWeek,
        maxConsecutiveDays,
        preferredShifts,
        unavailableDates,
        timeOffDates,
        existingByDate,
        assignedMinutes: 0,
        assignedDays: new Set<string>(),
        weekendAssignments: 0,
        closeAssignments: 0,
      } satisfies SolverEmployee;
    })
    .filter((e, index) => {
      if (!e.id) return false;
      const row = employeesRows[index] || {};
      const status = asString(row.status || row.employmentStatus || row.state).toLowerCase();
      if (status && ["inactive", "terminated", "left", "archived"].includes(status))
        return false;
      if (row.isActive === false || row.active === false) return false;
      return true;
    });
}

function consecutiveDaysIfAssigned(employee: SolverEmployee, date: string) {
  let total = 1;
  for (let i = 1; i <= 7; i++) {
    if (employee.assignedDays.has(addDays(date, -i))) total++;
    else break;
  }
  for (let i = 1; i <= 7; i++) {
    if (employee.assignedDays.has(addDays(date, i))) total++;
    else break;
  }
  return total;
}

function restBreakHours(prevEnd: string, nextStart: string) {
  const prev = timeToMinutes(prevEnd);
  let next = timeToMinutes(nextStart);
  if (next < prev) next += 24 * 60;
  return (next - prev) / 60;
}

function candidatePenalty(
  employee: SolverEmployee,
  date: string,
  dayPart: DayPartKey,
  settings: SolverSettings,
) {
  let score = 0;
  if (
    employee.preferredShifts.length > 0 &&
    !employee.preferredShifts.includes(dayPart)
  )
    score += settings.weights.preferenceMiss;
  if (isWeekend(date))
    score += employee.weekendAssignments * settings.weights.weekendFairness;
  if (dayPart === "dinner")
    score += employee.closeAssignments * settings.weights.closeFairness;
  const projectedHours =
    employee.assignedMinutes / 60 +
    DAYPARTS.find((d) => d.key === dayPart)!.durationHours;
  if (projectedHours > employee.contractedHoursPerWeek)
    score +=
      (projectedHours - employee.contractedHoursPerWeek) *
      settings.weights.overtime;
  score +=
    (projectedHours / Math.max(1, employee.maxHoursPerWeek)) *
    settings.weights.hoursCapPressure;
  return score;
}

function canAssign(
  employee: SolverEmployee,
  date: string,
  dayPart: DayPartKey,
  settings: SolverSettings,
) {
  if (employee.unavailableDates.has(date) || employee.timeOffDates.has(date))
    return false;
  if (employee.existingByDate.has(date) || employee.assignedDays.has(date))
    return false;
  const part = DAYPARTS.find((d) => d.key === dayPart)!;
  const projectedHours = employee.assignedMinutes / 60 + part.durationHours;
  if (projectedHours > employee.maxHoursPerWeek) return false;
  if (consecutiveDaysIfAssigned(employee, date) > employee.maxConsecutiveDays)
    return false;
  const prev = employee.existingByDate.get(addDays(date, -1));
  if (
    prev &&
    restBreakHours(prev.endTime, part.startTime) < settings.minRestHours
  )
    return false;
  const next = employee.existingByDate.get(addDays(date, 1));
  if (
    next &&
    restBreakHours(part.endTime, next.startTime) < settings.minRestHours
  )
    return false;
  return true;
}

function buildShift(
  employee: SolverEmployee,
  date: string,
  dayPart: DayPartKey,
  covers: number,
  roleKey: RoleKey,
  demandKey: string,
  penalty: number,
): ShiftSuggestion {
  const part = DAYPARTS.find((d) => d.key === dayPart)!;
  return {
    id: `ai-suggestion-${employee.id}-${date}-${dayPart}`,
    employeeId: employee.id,
    employeeName: employee.employeeName,
    date,
    startTime: part.startTime,
    endTime: part.endTime,
    department: employee.department || ROLE_MODELS[roleKey].label,
    role: employee.role,
    notes: `AI rota suggestion for ${dayPart} based on forecast ${covers} covers`,
    status: "draft",
    shiftType: "regular",
    payType: "hourly",
    payRate: employee.hourlyRate,
    breakDuration: part.durationHours >= 6 ? 30 : 0,
    aiConfidence:
      roleKey === "manager" ? 0.92 : roleKey === "back_of_house" ? 0.84 : 0.8,
    dayPart,
    roleKey,
    covers,
    demandKey,
    penalty,
  };
}

function trimToBudget(suggestions: ShiftSuggestion[], periodBudget: number) {
  let total = suggestions.reduce(
    (sum, shift) =>
      sum +
      (hoursBetween(shift.startTime, shift.endTime) -
        (shift.breakDuration || 0) / 60) *
        (shift.payRate || 0),
    0,
  );
  if (total <= periodBudget) return { suggestions, total, removed: 0 };

  const indexed = suggestions
    .map((shift, index) => ({
      shift,
      index,
      cost:
        (hoursBetween(shift.startTime, shift.endTime) -
          (shift.breakDuration || 0) / 60) *
        (shift.payRate || 0),
      score: shift.aiConfidence - (shift.payRate || 0) / 100,
    }))
    .sort((a, b) => a.score - b.score);

  const removed = new Set<number>();
  for (const item of indexed) {
    if (total <= periodBudget) break;
    const sameSlotCount = suggestions.filter(
      (s, idx) =>
        !removed.has(idx) &&
        s.date === item.shift.date &&
        s.startTime === item.shift.startTime,
    ).length;
    if (sameSlotCount <= 1) continue;
    removed.add(item.index);
    total -= item.cost;
  }

  return {
    suggestions: suggestions.filter((_, index) => !removed.has(index)),
    total,
    removed: removed.size,
  };
}

function solve(
  employees: SolverEmployee[],
  demands: DayPartDemand[],
  settings: SolverSettings,
) {
  const suggestions: ShiftSuggestion[] = [];
  const rationale: Array<{ topic: string; detail: string }> = [];
  const warnings: string[] = [];

  for (const demand of demands) {
    const { forecast, dayPart, role, covers, minStaff, idealStaff } = demand;
    const date = forecast.date;
    const eligible = employees
      .filter((employee) => normalizeRoleKey(employee.role) === role)
      .filter((employee) => canAssign(employee, date, dayPart, settings))
      .sort(
        (a, b) =>
          candidatePenalty(a, date, dayPart, settings) -
          candidatePenalty(b, date, dayPart, settings),
      );

    if (eligible.length < minStaff)
      warnings.push(
        `${date} ${dayPart}: only ${eligible.length}/${minStaff} ${ROLE_MODELS[role].label} available for minimum cover`,
      );

    const demandKey = buildDemandKey(demand);
    const chosen = eligible.slice(0, Math.min(idealStaff, eligible.length));
    for (const employee of chosen) {
      const roleKey = normalizeRoleKey(employee.role);
      const penalty = candidatePenalty(employee, date, dayPart, settings);
      const shift = buildShift(
        employee,
        date,
        dayPart,
        covers,
        roleKey,
        demandKey,
        penalty,
      );
      suggestions.push(shift);
      assignShiftToEmployee(employee, shift, true);
    }

    rationale.push({
      topic: `${date} ${dayPart} ${ROLE_MODELS[role].label}`,
      detail: `Forecast ${covers} covers → min ${minStaff}, ideal ${idealStaff}, assigned ${chosen.length}. Factors: ${forecast.factors.join(", ")}.`,
    });
  }

  const swapCount = localSearch(suggestions, employees, demands, settings);
  if (swapCount > 0) {
    rationale.push({
      topic: "Local search",
      detail: `${swapCount} reassignment${swapCount === 1 ? "" : "s"} applied to reduce soft-constraint penalties.`,
    });
  }

  const trimmed = trimToBudget(suggestions, settings.periodBudget);
  if (trimmed.removed > 0) {
    warnings.push(
      `Budget trim removed ${trimmed.removed} lower-value shifts to approach £${settings.periodBudget.toFixed(2)}.`,
    );
  }
  rationale.push({
    topic: "Budget",
    detail: `Estimated wage cost £${trimmed.total.toFixed(2)} against period budget £${settings.periodBudget.toFixed(2)}.`,
  });

  const finalCounts = new Map<string, number>();
  trimmed.suggestions.forEach((shift) => {
    finalCounts.set(shift.demandKey, (finalCounts.get(shift.demandKey) || 0) + 1);
  });

  let understaffPenalty = 0;
  const structuredWarnings: StructuredWarning[] = [];
  let totalIdealStaff = 0;
  let totalAssignedStaff = 0;
  demands.forEach((demand) => {
    const key = buildDemandKey(demand);
    const count = finalCounts.get(key) || 0;
    totalIdealStaff += demand.idealStaff;
    totalAssignedStaff += Math.min(count, demand.idealStaff);
    const shortage = Math.max(0, demand.idealStaff - count);
    if (shortage > 0) {
      const penalty = shortage * settings.weights.preferenceMiss;
      understaffPenalty += penalty;
      structuredWarnings.push({
        type: "understaff",
        message: `${demand.forecast.date} ${demand.dayPart} ${ROLE_MODELS[demand.role].label} short by ${shortage}.`,
        detail: `Ideal ${demand.idealStaff}, assigned ${count}.`,
      });
    }
  });

  if (trimmed.removed > 0) {
    const budgetGap = Math.max(0, settings.periodBudget - trimmed.total);
    structuredWarnings.push({
      type: "budget",
      message: "Budget trim reduced the rota to fit the period budget.",
      detail: `${trimmed.removed} shifts removed to stay under £${settings.periodBudget.toFixed(2)} (estimated £${trimmed.total.toFixed(2)}).`,
    });
  }

  const softScore = trimmed.suggestions.reduce((sum, shift) => sum + shift.penalty, 0);
  const budgetPressure = Math.max(0, trimmed.total - settings.periodBudget);
  const coveragePercent = totalIdealStaff
    ? Math.round((totalAssignedStaff / totalIdealStaff) * 100)
    : 100;
  const budgetScore =
    settings.periodBudget > 0
      ? Math.max(0, 100 - (budgetPressure / settings.periodBudget) * 100)
      : 100;
  const softScorePenalty = Math.min(30, softScore / Math.max(1, trimmed.suggestions.length));
  const qualityScore = Math.max(
    0,
    Math.round(coveragePercent * 0.72 + budgetScore * 0.18 + (100 - softScorePenalty) * 0.1),
  );
  if (softScore > settings.weights.preferenceMiss * 5) {
    structuredWarnings.push({
      type: "soft",
      message: "Soft constraints produced notable penalty compared to ideal assignments.",
      detail: `Total soft score ${softScore.toFixed(1)} (higher is worse).`,
    });
  }

  const scoreBreakdown: ScoreBreakdown = {
    softScore,
    understaffPenalty,
    budgetPressure,
    swapCount,
    coveragePercent,
    qualityScore,
  };

  return {
    suggestions: trimmed.suggestions,
    rationale,
    warnings,
    structuredWarnings,
    estimatedCost: trimmed.total,
    scoreBreakdown,
    coverageSummary: {
      totalDemandSlots: demands.length,
      totalIdealStaff,
      totalAssignedStaff,
      coveragePercent,
      qualityScore,
    },
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST")
    return json({ ok: false, error: "Method not allowed" }, 405);
  try {
    const token = getFirebaseBearerToken(req);
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401);
    const user = await verifyFirebaseIdToken(token, {
      projectId: SERVER_KEYS.firebase.projectId,
    });
    const body = (await req.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const data = (
      body.data && typeof body.data === "object" ? body.data : body
    ) as Record<string, unknown>;
    const startDate = dateKeyFromValue(data.startDate);
    const numDays = Math.max(1, Math.min(31, asNumber(data.numDays, 14)));
    const basePathInput = asString(data.basePath || "").trim();
    const basePath = /\/data\/hr$/.test(basePathInput)
      ? basePathInput
      : `${basePathInput.replace(/\/+$/, "")}/data/hr`;
    const requestedBudget = asNumber(data.periodBudget, NaN);
    if (!startDate) return json({ ok: false, error: "Missing startDate" }, 400);
    if (!basePathInput)
      return json({ ok: false, error: "Missing basePath" }, 400);
    await enforceCompanyAccess(
      supabaseAdmin,
      user.uid,
      parseLegacyPath(basePath).companyId || null,
      readAuthzMode(getEnv),
      "rota-generate",
    );
    const settings = await loadSettings(basePath);
    if (Number.isFinite(requestedBudget) && requestedBudget >= 0)
      settings.periodBudget = requestedBudget;
    const context = await loadContext(basePath, startDate, numDays);
    const employees = buildEmployees(
      context.employees,
      context.schedules,
      context.timeOffs,
      context.roles,
    );
    const forecast = forecastDays(
      startDate,
      numDays,
      context.bookings,
      context.baselines,
      context.weather,
    );
    const demands = buildDemandPlan(forecast, settings);
    const result = solve(employees, demands, settings);
    return json({
      ok: true,
      startDate,
      numDays,
      basePath,
      estimatedCost: result.estimatedCost,
      solverSettings: settings,
      suggestions: result.suggestions,
      rationale: result.rationale,
      warnings: result.warnings,
      structuredWarnings: result.structuredWarnings,
      scoreBreakdown: result.scoreBreakdown,
      coverageSummary: result.coverageSummary,
      dataSummary: {
        employees: employees.length,
        schedules: context.schedules.length,
        timeOffRequests: context.timeOffs.length,
        roles: context.roles.length,
        bookings: context.bookings.length,
        baselines: context.baselines.length,
        weather: context.weather.length,
      },
      forecast,
    });
  } catch (e) {
    const status =
      (e as { status?: number })?.status === 403 ||
      (e instanceof Error && e.message === "Forbidden")
        ? 403
        : 500;
    return json(
      { ok: false, error: e instanceof Error ? e.message : String(e) },
      status,
    );
  }
});
