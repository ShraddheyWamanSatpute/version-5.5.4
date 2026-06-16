// @ts-ignore - Deno npm specifier, not resolvable by Node LSP
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  getFirebaseBearerToken,
  verifyFirebaseIdToken,
} from "../_shared/firebaseAuth.ts";
import {
  opsAuthEmailsGetConfig,
  opsAuthEmailsUpsertSender,
  opsAuthEmailsUpsertSettings,
  opsAuthEmailsUpsertTemplate,
  sendAuthEmailInternal,
} from "../_shared/authEmailsCore.ts";
import {
  buildOpsCatalog,
  readOpsConfig,
  writeOpsConfig,
} from "../_shared/opsConfigCore.ts";
import { SERVER_KEYS } from "../_shared/serverKeys.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-firebase-authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizePathname(req: Request): string {
  const url = new URL(req.url);
  let p = url.pathname || "/";
  const i = p.indexOf("/ops-router");
  if (i >= 0) p = p.slice(i + "/ops-router".length) || "/";
  return p || "/";
}

const supabaseAdmin = createClient(
  SERVER_KEYS.supabase.url,
  SERVER_KEYS.supabase.serviceRoleKey,
);

const TABLE_MAP: Record<string, Record<string, string | null>> = {
  company: {
    companies: "companies",
    configs: "company_configs",
    permissions: "company_permissions",
    setups: "company_setups",
    memberships: "company_user_memberships",
    sites: "company_sites",
    subsites: "company_subsites",
    dataConfiguration: "company_data_configuration",
    siteDataConfiguration: "company_site_data_configuration",
    sectionSettings: "company_section_settings",
    reports: "company_reports",
    siteInvites: "site_invites",
    employeeJoinCodes: "employee_join_codes",
    checklistCompletions: "checklist_completions",
    companySites: null,
  },
  hr: {
    employees: "employees",
    schedules: "schedules",
    attendances: "attendances",
    timeOffs: "time_off_requests",
    time_offs: "time_off_requests",
    timeOffRequests: "time_off_requests",
    payrolls: "payroll_runs",
    departments: "departments",
    roles: "roles",
    contracts: "hr_contracts",
    serviceChargeRules: "hr_service_charge_rules",
    serviceChargeAllocations: "hr_service_charge_allocations",
    serviceChargeEmployeeAllocations: "hr_service_charge_employee_allocations",
    trainings: null,
    benefits: null,
    performanceReviews: null,
    expenses: null,
    warnings: null,
    recruitment: null,
    onboarding: null,
    checklists: null,
  },
  supply: {
    clients: "supply_clients",
    orders: "supply_orders",
    deliveries: "supply_deliveries",
    clientInvites: "supply_client_invites",
    globalInvites: "supply_client_invites",
    supplierConnection: "supply_supplier_connections",
    supplierConnections: "supply_supplier_connections",
    settings: "supply_settings",
  },
  finance: {
    accounts: "finance_accounts",
    transactions: "finance_transactions",
    bills: "finance_bills",
    invoices: "finance_invoices",
    contacts: "finance_contacts",
    budgets: "finance_budgets",
    payments: "finance_payments",
    bankAccounts: null,
    exchangeRates: null,
    journals: null,
    expenses: null,
    purchases: null,
    sales: null,
    banking: null,
    forecasts: null,
    periodLocks: null,
    dimensions: null,
    openingBalances: null,
  },
  stock: {
    products: "stock_products",
    items: "stock_items",
    counts: "stock_counts",
    stockCounts: "stock_counts",
    locations: "stock_locations",
    transfers: "stock_transfers",
    stockTransfers: "stock_transfers",
    suppliers: "stock_suppliers",
    purchases: "stock_purchases",
    purchaseOrders: "purchase_orders",
    parLevels: "par_level_profiles",
    parLevelProfiles: "par_level_profiles",
    categories: "product_categories",
    subcategories: "product_categories",
    salesDivisions: "product_categories",
    courses: "stock_courses",
    measures: "stock_measures",
    settings: null,
    favoriteProducts: "stock_favorite_products",
    targets: null,
    integrations: null,
  },
  bookings: {
    bookings: "bookings",
    tables: "booking_tables",
    statuses: "booking_statuses",
    types: null,
    tags: null,
    waitlist: null,
    customers: null,
    floorPlans: null,
  },
  pos: {
    bills: "pos_bills",
    billItems: "pos_bill_items",
    sales: "pos_sales",
    paymentTypes: "pos_payment_types",
    devices: "pos_devices",
    tables: "pos_tables",
    tillScreens: "pos_till_screens",
    tillscreens: "pos_till_screens",
    floorplans: "pos_floor_plans",
    floorPlans: "pos_floor_plans",
    groups: "pos_groups",
    cards: "pos_cards",
    courses: "pos_courses",
    tickets: "pos_tickets",
    ticketSales: "pos_ticket_sales",
    locations: "pos_locations",
    bagCheckItems: "pos_bag_check_items",
    bagCheckConfig: "pos_bag_check_config",
    discounts: "pos_discounts",
    promotions: "pos_promotions",
    corrections: "pos_corrections",
    paymentTransactions: "pos_payment_transactions",
    paymentIntegrations: "pos_payment_integrations",
    transactions: "pos_payment_transactions",
    integrations: null,
    settings: null,
  },
  notifications: {
    notifications: "notifications",
    reads: "notification_reads",
    settings: "notification_settings",
  },
  messenger: {
    conversations: "conversations",
    messages: "messages",
    members: "conversation_members",
    reactions: null,
    drafts: null,
  },
  settings: {
    profiles: "user_profiles",
    personal: "personal_settings",
    preferences: "preferences",
    business: "business_settings",
    permissions: null,
    generic: "settings_kv",
    integrations: null,
  },
  location: {
    locations: "locations",
    products: "location_products",
  },
  analytics: {
    analytics: "analytics",
  },
  content: {
    content: "content",
  },
  admin: {
    profiles: "admin_profiles",
    users: null,
    audits: null,
    tenants: null,
  },
};

type MappingResult =
  | { kind: "table"; table: string }
  | { kind: "stub" }
  | { kind: "unknown" };

const resolveTable = (moduleName: string, resource: string): MappingResult => {
  const mod = TABLE_MAP[moduleName];
  if (!mod) return { kind: "unknown" };
  if (!(resource in mod)) return { kind: "unknown" };
  const table = mod[resource];
  return table ? { kind: "table", table } : { kind: "stub" };
};

const TABLES_WITH_BASE_PATH = new Set([
  "finance_accounts",
  "finance_bills",
  "finance_budgets",
  "finance_contacts",
  "finance_invoices",
  "finance_payments",
  "finance_transactions",
  "payroll_runs",
  "bookings",
  "booking_tables",
  "booking_statuses",
]);

/**
 * Tables that can legitimately exceed PostgREST's default 1000-row cap
 * (Supabase REST + supabase-js applies an implicit `max-rows`/`Range: 0-999`
 * unless `.range()` is provided). For these tables we MUST paginate explicitly
 * with a stable ORDER BY so the most recent rows are never truncated.
 *
 * Symptom we saw before adding this: Pick & Cheese - Camden had 2,743
 * checklist_completions; the page only ever rendered the first 1,000 in
 * arbitrary order, so completions from the past week (which sorted later)
 * were silently dropped.
 */
const TABLES_REQUIRING_FULL_PAGINATION = new Set(["checklist_completions"]);

const PAGINATION_PAGE_SIZE = 1000;
const PAGINATION_MAX_PAGES = 50; // safety cap = 50k rows per request

async function fetchAllRowsForLargeTable(
  buildQuery: () => ReturnType<typeof supabaseAdmin.from>,
  tableName: string,
): Promise<{ data: Record<string, unknown>[] | null; error: unknown }> {
  const all: Record<string, unknown>[] = [];
  for (let page = 0; page < PAGINATION_MAX_PAGES; page++) {
    const from = page * PAGINATION_PAGE_SIZE;
    const to = from + PAGINATION_PAGE_SIZE - 1;
    // Order by updated_at desc so newest rows are always included even if the
    // safety cap kicks in; fall back to id for stability if updated_at ties.
    const { data, error } = await buildQuery()
      .order("updated_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to);
    if (error) return { data: null, error };
    const chunk = (data || []) as Record<string, unknown>[];
    all.push(...chunk);
    if (chunk.length < PAGINATION_PAGE_SIZE) return { data: all, error: null };
  }
  console.warn(
    `ops-router: hit pagination safety cap for ${tableName} at ${PAGINATION_MAX_PAGES * PAGINATION_PAGE_SIZE} rows`,
  );
  return { data: all, error: null };
}

/** Messenger rows: jsonb payload + scope columns (no base_path — matches migrated Supabase schema). */
const MESSENGER_PAYLOAD_TABLES = new Set(["conversations", "messages"]);

/** Legacy RTDB-shaped rows stored as jsonb payload + base_path (HR, notifications, finance, etc.). */
const PAYLOAD_JSON_TABLES = new Set([
  "employees",
  "departments",
  "roles",
  "schedules",
  "attendances",
  "time_off_requests",
  "notifications",
  "payroll_runs",
  "finance_accounts",
  "finance_bills",
  "finance_budgets",
  "finance_contacts",
  "finance_invoices",
  "finance_payments",
  "finance_transactions",
  "conversations",
  "messages",
  "bookings",
  "booking_tables",
  "booking_statuses",
]);

/** Merge jsonb `value` into the row returned to the SPA (HR contracts, POS till screens, etc.). */
function flattenValueRow<T = Record<string, unknown>>(row: T): T {
  if (!row || typeof row !== "object" || Array.isArray(row)) return row;
  const record = row as Record<string, unknown>;
  const value = record.value;
  if (!value || typeof value !== "object" || Array.isArray(value)) return row;
  const { value: _ignored, ...rest } = record;
  // IMPORTANT: the jsonb `value` is the source of truth for the entity payload and
  // must WIN over colliding top-level columns. Some value-json tables (e.g.
  // pos_till_screens) also declare dedicated columns like `name`, `layout`,
  // `settings` that we never populate (writes only touch `value`). If `rest`
  // spread last, those empty columns ("", {}, null) would clobber the real
  // values from `value` — making e.g. layout.cards disappear on reload.
  const flat: Record<string, unknown> = {
    ...rest,
    ...(value as Record<string, unknown>),
  };
  // Preserve scope/id columns that only live at the top level.
  if (flat.id === undefined && rest.id !== undefined) flat.id = rest.id;
  if (flat.id === undefined && (value as Record<string, unknown>).id !== undefined) {
    flat.id = (value as Record<string, unknown>).id;
  }
  return flat as T;
}

/** Merge jsonb `payload` into the row returned to the SPA (finance budgets, HR, etc.). */
function flattenPayloadRow<T = Record<string, unknown>>(row: T): T {
  if (!row || typeof row !== "object" || Array.isArray(row)) return row;
  const record = row as Record<string, unknown>;
  const payload = record.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload))
    return row;
  const { payload: _ignored, ...rest } = record;
  const flat: Record<string, unknown> = {
    ...(payload as Record<string, unknown>),
    ...rest,
  };
  if (
    flat.id === undefined &&
    (payload as Record<string, unknown>).id !== undefined
  ) {
    flat.id = (payload as Record<string, unknown>).id;
  }
  return flat as T;
}

/** HR tables that store document bodies in a `value` jsonb column (scoped by company_id/site_id, no base_path). */
const VALUE_JSON_TABLES = new Set([
  "hr_contracts",
  "hr_service_charge_rules",
  "hr_service_charge_allocations",
  "hr_service_charge_employee_allocations",
  "pos_till_screens",
]);

const makeRowId = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

function errorFieldToString(value: unknown): string | null {
  if (typeof value === "string" && value.trim() && value !== "[object Object]")
    return value.trim();
  if (value && typeof value === "object") {
    try {
      const serialized = JSON.stringify(value);
      return serialized && serialized !== "{}" ? serialized : null;
    } catch {
      return null;
    }
  }
  return null;
}

function httpStatusFromError(e: unknown): number {
  const status = Number((e as { status?: unknown })?.status);
  if (Number.isFinite(status) && status >= 400 && status < 600) return status;
  const msg = formatThrownError(e).toLowerCase();
  if (msg.includes("forbidden")) return 403;
  if (msg.includes("unauthorized") || msg.includes("not authenticated")) return 401;
  return 500;
}

function formatThrownError(e: unknown): string {
  if (e instanceof Error) {
    if (e.message && e.message !== "[object Object]") return e.message;
    const cause = (e as { cause?: unknown }).cause;
    if (cause) return formatThrownError(cause);
  }
  if (e && typeof e === "object") {
    const o = e as Record<string, unknown>;
    const code = typeof o.code === "string" ? o.code : "";
    const parts: string[] = [];
    if (code) parts.push(`[${code}]`);
    const message = errorFieldToString(o.message);
    if (message) parts.push(message);
    const details = errorFieldToString(o.details);
    if (details) parts.push(details);
    const hint = errorFieldToString(o.hint);
    if (hint) parts.push(hint);
    if (parts.length > 0) return parts.join(" ");
    try {
      const serialized = JSON.stringify(o);
      if (serialized && serialized !== "{}") return serialized;
    } catch {
      // ignore
    }
  }
  return String(e);
}

/** Remove undefined / functions; keep jsonb-safe values only. */
function sanitizeForJsonb(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value === "function") return undefined;
  if (typeof value === "number" && !Number.isFinite(value)) return null;
  if (Array.isArray(value)) {
    return value.map(sanitizeForJsonb).filter((v) => v !== undefined);
  }
  if (typeof value === "object" && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const cleaned = sanitizeForJsonb(v);
      if (cleaned !== undefined) out[k] = cleaned;
    }
    return out;
  }
  return value;
}

/** Map payload fields onto legacy flat columns when the table still has them. */
function legacyFlatColumns(
  tableName: string,
  entity: Record<string, unknown>,
): Record<string, unknown> {
  if (tableName === "notifications") {
    const userId = String(entity.userId ?? entity.user_id ?? "").trim();
    return userId ? { user_id: userId } : {};
  }
  if (tableName === "roles") {
    return {
      title: entity.name ?? entity.label ?? entity.title ?? null,
      description: entity.description ?? null,
      department_id: entity.departmentId ?? null,
    };
  }
  if (tableName === "departments") {
    return {
      name: entity.name ?? entity.label ?? null,
      description: entity.description ?? null,
      manager_id: entity.managerId ?? null,
    };
  }
  if (tableName === "employees") {
    return {
      first_name: entity.firstName ?? null,
      last_name: entity.lastName ?? null,
      email: entity.email ?? null,
      phone: entity.phone ?? null,
      department_id: entity.departmentId ?? null,
      employment_type: entity.employmentType ?? null,
      status: entity.status ?? "active",
    };
  }
  return {};
}

function isLegacyNotNullError(error: unknown): boolean {
  const msg = formatThrownError(error).toLowerCase();
  return (
    msg.includes("not-null constraint") ||
    msg.includes("violates not-null") ||
    msg.includes("null value in column")
  );
}

async function upsertPayloadJsonRow(
  tableName: string,
  row: Record<string, unknown>,
  conflict: string,
): Promise<{ data: unknown[] | null; error: unknown }> {
  const entity =
    row.payload &&
    typeof row.payload === "object" &&
    !Array.isArray(row.payload)
      ? (row.payload as Record<string, unknown>)
      : {};
  let result = await supabaseAdmin
    .from(tableName)
    .upsert(row, { onConflict: conflict })
    .select();
  if (result.error && isLegacyNotNullError(result.error)) {
    const legacy = legacyFlatColumns(tableName, entity);
    if (Object.keys(legacy).length > 0) {
      result = await supabaseAdmin
        .from(tableName)
        .upsert({ ...row, ...legacy }, { onConflict: conflict })
        .select();
    }
  }
  return result;
}

function parseEntityTimestampMs(value: unknown, fallbackMs: number): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallbackMs;
}

async function hasPlatformAdminAccess(uid: string): Promise<boolean> {
  if (!uid) return false;
  const { data, error } = await supabaseAdmin
    .from("integration_staff_users")
    .select("is_super_admin,staff_active")
    .eq("user_uid", uid)
    .maybeSingle();
  if (error && !isMissingTableError(error))
    throw new Error(formatThrownError(error));
  return Boolean(data?.is_super_admin || data?.staff_active);
}

async function hasCompanyAccess(
  uid: string,
  companyId: string,
  allowCreator = true,
): Promise<boolean> {
  if (!uid || !companyId) return false;
  if (await hasPlatformAdminAccess(uid)) return true;

  const { data: membership, error: membershipError } = await supabaseAdmin
    .from("company_user_memberships")
    .select("company_id")
    .eq("company_id", companyId)
    .eq("user_id", uid)
    .limit(1);
  if (membershipError && !isMissingTableError(membershipError))
    throw new Error(formatThrownError(membershipError));
  if (Array.isArray(membership) && membership.length > 0) return true;

  if (allowCreator) {
    const { data: company, error: companyError } = await supabaseAdmin
      .from("companies")
      .select("created_by")
      .eq("id", companyId)
      .maybeSingle();
    if (companyError && !isMissingTableError(companyError))
      throw new Error(formatThrownError(companyError));
    if (company?.created_by === uid) return true;
  }

  return false;
}

async function assertCompanyAccess(
  uid: string,
  companyId: string,
  allowCreator = true,
): Promise<void> {
  if (await hasCompanyAccess(uid, companyId, allowCreator)) return;
  throw new Error("Forbidden");
}

async function assertPlatformAdmin(uid: string): Promise<void> {
  if (await hasPlatformAdminAccess(uid)) return;
  throw new Error("Forbidden");
}

async function canManageAuthEmails(uid: string): Promise<boolean> {
  if (await hasPlatformAdminAccess(uid)) return true;
  const { data, error } = await supabaseAdmin
    .from("integration_staff_users")
    .select("staff_payload")
    .eq("user_uid", uid)
    .maybeSingle();
  if (error && !isMissingTableError(error))
    throw new Error(formatThrownError(error));
  const staffPayload =
    data?.staff_payload && typeof data.staff_payload === "object"
      ? (data.staff_payload as Record<string, unknown>)
      : {};
  const adminStaff =
    staffPayload.adminStaff && typeof staffPayload.adminStaff === "object"
      ? (staffPayload.adminStaff as Record<string, unknown>)
      : {};
  const permissions =
    adminStaff.permissions && typeof adminStaff.permissions === "object"
      ? (adminStaff.permissions as Record<string, unknown>)
      : {};
  const ops =
    permissions.ops && typeof permissions.ops === "object"
      ? (permissions.ops as Record<string, unknown>)
      : {};
  return Boolean(ops.manageAuthEmails);
}

async function assertCanManageAuthEmails(uid: string): Promise<void> {
  if (await canManageAuthEmails(uid)) return;
  throw new Error("Forbidden");
}

async function handleOpsConfigRequest(
  req: Request,
  p: string,
  user: { uid: string; email?: string },
): Promise<Response | null> {
  if (p !== "/config" && p !== "/config/") return null;

  if (req.method === "GET") {
    const config = await readOpsConfig();
    return json({ ok: true, config, catalog: buildOpsCatalog(config) });
  }

  if (req.method === "POST") {
    await assertPlatformAdmin(user.uid);
    const body = await req.json().catch(() => ({}));
    const config = await writeOpsConfig(
      { uid: user.uid, email: user.email },
      body as Record<string, unknown>,
    );
    return json({ ok: true, config, catalog: buildOpsCatalog(config) });
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
}

async function handleAuthEmailsAdminRequest(
  req: Request,
  p: string,
  user: { uid: string; email?: string },
): Promise<Response | null> {
  if (!p.startsWith("/authEmails")) return null;
  await assertCanManageAuthEmails(user.uid);

  const body =
    req.method === "GET" || req.method === "DELETE"
      ? {}
      : await req.json().catch(() => ({}));
  const actor = { uid: user.uid, email: user.email };

  if (req.method === "GET" && (p === "/authEmails/templates" || p === "/authEmails/templates/")) {
    return json({ ok: true, ...(await opsAuthEmailsGetConfig()) });
  }
  if (req.method === "POST" && (p === "/authEmails/settings" || p === "/authEmails/settings/")) {
    return json({
      ok: true,
      settings: await opsAuthEmailsUpsertSettings(actor, body as Record<string, unknown>),
    });
  }
  if (req.method === "POST" && (p === "/authEmails/sender" || p === "/authEmails/sender/")) {
    return json({
      ok: true,
      ...(await opsAuthEmailsUpsertSender(actor, body as Record<string, unknown>)),
    });
  }
  if (
    req.method === "POST" &&
    (p === "/authEmails/templates/upsert" || p === "/authEmails/templates/upsert/")
  ) {
    return json({
      ok: true,
      ...(await opsAuthEmailsUpsertTemplate(actor, body as Record<string, unknown>)),
    });
  }
  if (req.method === "POST" && (p === "/authEmails/send" || p === "/authEmails/send/")) {
    const r = await sendAuthEmailInternal(actor, body as Record<string, unknown>);
    return json({ ok: true, ...r });
  }

  return json({ ok: false, error: "Not found" }, 404);
}

function toCompanyRow(
  companyId: string,
  payload: Record<string, unknown>,
  existing?: Record<string, unknown> | null,
  uid?: string,
) {
  const now = Date.now();
  const previousPayload =
    existing?.payload &&
    typeof existing.payload === "object" &&
    !Array.isArray(existing.payload)
      ? (existing.payload as Record<string, unknown>)
      : {};
  const merged = sanitizeForJsonb({
    ...previousPayload,
    ...payload,
    companyID: companyId,
    id: companyId,
  }) as Record<string, unknown>;
  const createdAt =
    existing?.created_at ??
    parseEntityTimestampMs(merged.createdAt ?? merged.companyCreated, now);
  return {
    id: companyId,
    name: String(merged.companyName || merged.name || companyId),
    status: merged.companyStatus || null,
    payload: merged,
    created_by: existing?.created_by || uid || null,
    created_at: createdAt,
    updated_at: now,
  };
}

const DEFAULT_COMPANY_PERMISSIONS = {
  defaultPermissions: { modules: {} },
  roles: {},
  departments: {},
  accountRoles: {},
  users: {},
  employees: {},
  rolesMeta: {},
  departmentsMeta: {},
  accountRolesMeta: {},
  usersMeta: {},
  employeesMeta: {},
  defaultRole: "staff",
  defaultDepartment: "front-of-house",
};

function setNestedPayloadValue(
  source: unknown,
  path: string[],
  value: unknown,
): unknown {
  if (!path.length) return sanitizeForJsonb(value);
  const root =
    source && typeof source === "object" && !Array.isArray(source)
      ? structuredClone(source)
      : {};
  let cursor = root as Record<string, unknown>;
  for (let index = 0; index < path.length - 1; index += 1) {
    const key = path[index];
    const child = cursor[key];
    if (!child || typeof child !== "object" || Array.isArray(child)) {
      cursor[key] = {};
    }
    cursor = cursor[key] as Record<string, unknown>;
  }
  cursor[path[path.length - 1]] = sanitizeForJsonb(value);
  return root;
}

async function getCompanyPermissionsPayload(companyId: string): Promise<unknown | null> {
  return getScopedCompanyPermissionsPayload(companyId, null, null);
}

// Company permissions are a COMPANY-LEVEL document (the CompanyPermissions
// interface has no per-site shape), so the canonical row is keyed by the bare
// `companyId`. Site/subsite are accepted for signature compatibility but are
// intentionally ignored — scoping the row id fragments the document and makes
// the Permissions page read one row while writes land in another.
const companyPermissionsRowId = (companyId: string) => companyId;

/**
 * Some tenants were migrated with the legacy FLAT shape: one row per top-level
 * key of the CompanyPermissions object (id = "roles" | "departments" |
 * "defaultPermissions" | ...), instead of a single consolidated document.
 * Reassemble those into one object so reads find the real data.
 */
async function reconstructPermissionsFromFlatRows(
  companyId: string,
): Promise<Record<string, unknown> | null> {
  const { data, error } = await supabaseAdmin
    .from("company_permissions")
    .select("id,permissions")
    .eq("company_id", companyId);
  if (error && !isMissingTableError(error))
    throw new Error(formatThrownError(error));
  const rows = (data || []) as Array<{ id: string; permissions: unknown }>;
  const flat = rows.filter((r) => String(r.id) !== companyId);
  if (flat.length === 0) return null;
  const assembled: Record<string, unknown> = {};
  for (const r of flat) {
    assembled[String(r.id)] = r.permissions ?? {};
  }
  return assembled;
}

async function getScopedCompanyPermissionsPayload(
  companyId: string,
  _siteId?: string | null,
  _subsiteId?: string | null,
): Promise<unknown | null> {
  const { data, error } = await supabaseAdmin
    .from("company_permissions")
    .select("*")
    .eq("id", companyPermissionsRowId(companyId))
    .maybeSingle();
  if (error && !isMissingTableError(error))
    throw new Error(formatThrownError(error));
  const doc = (data as any)?.payload ?? (data as any)?.permissions ?? null;
  if (doc) return doc;
  // No consolidated document yet — fall back to legacy flat rows.
  return reconstructPermissionsFromFlatRows(companyId);
}

async function upsertCompanyPermissionsPayload(
  companyId: string,
  payload: unknown,
  _siteId?: string | null,
  _subsiteId?: string | null,
): Promise<unknown> {
  const now = Date.now();
  const rowId = companyPermissionsRowId(companyId);
  const row = {
    id: rowId,
    company_id: companyId,
    user_id: rowId,
    role: "company",
    permissions: sanitizeForJsonb(payload) || {},
    created_at: now,
    updated_at: now,
  };
  const { data, error } = await supabaseAdmin
    .from("company_permissions")
    .upsert(row, { onConflict: "id" })
    .select();
  if (error && !isMissingTableError(error))
    throw new Error(formatThrownError(error));
  // Remove legacy flat rows (and any stale scoped rows) so future reads always
  // resolve to this consolidated document instead of reconstructing stale data.
  const { error: cleanupError } = await supabaseAdmin
    .from("company_permissions")
    .delete()
    .eq("company_id", companyId)
    .neq("id", rowId);
  if (cleanupError && !isMissingTableError(cleanupError))
    throw new Error(formatThrownError(cleanupError));
  return (data?.[0] as any)?.permissions ?? row.permissions;
}

function normalizeSiteInviteRow(
  id: string,
  payload: Record<string, unknown>,
  existing?: Record<string, unknown> | null,
) {
  const now = Date.now();
  return sanitizeForJsonb({
    id,
    code:
      payload.code ||
      existing?.code ||
      crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase(),
    email: payload.email ?? existing?.email ?? null,
    company_id:
      payload.company_id ||
      payload.companyID ||
      payload.companyId ||
      existing?.company_id ||
      null,
    company_name:
      payload.company_name ||
      payload.companyName ||
      existing?.company_name ||
      null,
    site_id:
      payload.site_id ||
      payload.siteID ||
      payload.siteId ||
      existing?.site_id ||
      null,
    site_name:
      payload.site_name || payload.siteName || existing?.site_name || null,
    subsite_id:
      payload.subsite_id ||
      payload.subsiteID ||
      payload.subsiteId ||
      existing?.subsite_id ||
      null,
    subsite_name:
      payload.subsite_name ||
      payload.subsiteName ||
      existing?.subsite_name ||
      null,
    role: payload.role ?? existing?.role ?? null,
    department: payload.department ?? existing?.department ?? null,
    invited_by:
      payload.invited_by || payload.invitedBy || existing?.invited_by || null,
    invited_by_name:
      payload.invited_by_name ||
      payload.invitedByName ||
      existing?.invited_by_name ||
      null,
    invited_at:
      payload.invited_at || payload.invitedAt || existing?.invited_at || now,
    expires_at:
      payload.expires_at || payload.expiresAt || existing?.expires_at || null,
    status: payload.status || existing?.status || "pending",
    accepted_by:
      payload.accepted_by ||
      payload.acceptedBy ||
      existing?.accepted_by ||
      null,
    accepted_at:
      payload.accepted_at ||
      payload.acceptedAt ||
      existing?.accepted_at ||
      null,
    created_at: existing?.created_at || payload.created_at || now,
    updated_at: payload.updated_at || payload.updatedAt || now,
  }) as Record<string, unknown>;
}

const resolveBodyBasePath = (body: Record<string, unknown>): string | null => {
  const raw = body.basePath || body.supplyPath || body.path || body.companyPath;
  if (!raw || !String(raw).trim()) return null;
  try {
    return decodeURIComponent(String(raw).trim());
  } catch {
    return String(raw).trim();
  }
};

async function buildPayloadJsonRow(opts: {
  tableName: string;
  body: Record<string, unknown>;
  scope: Record<string, unknown>;
  method: string;
  id?: string;
}): Promise<Record<string, unknown>> {
  const { tableName, body, scope, method, id } = opts;
  const basePath = resolveBodyBasePath(body);
  const parsed = basePath ? parseLegacyPath(basePath) : {};
  const now = Date.now();

  const inbound =
    method === "PATCH" || method === "PUT"
      ? (body.updates ?? body.data)
      : (body.data ?? body.invite ?? body.params);

  let entity: Record<string, unknown> =
    inbound && typeof inbound === "object" && !Array.isArray(inbound)
      ? { ...(inbound as Record<string, unknown>) }
      : {};

  const decodedId = id ? decodeURIComponent(id) : "";
  const entityId =
    decodedId || String(entity.id || "").trim() || makeRowId(tableName);

  if ((method === "PATCH" || method === "PUT") && decodedId) {
    let q = supabaseAdmin
      .from(tableName)
      .select("payload,created_at")
      .eq("id", decodedId);
    if (basePath) q = q.eq("base_path", basePath);
    const { data: existing, error: loadErr } = await q.maybeSingle();
    if (loadErr && !isMissingTableError(loadErr))
      throw new Error(formatThrownError(loadErr));
    const prev =
      existing?.payload &&
      typeof existing.payload === "object" &&
      !Array.isArray(existing.payload)
        ? (existing.payload as Record<string, unknown>)
        : {};
    entity = { ...prev, ...entity, id: entityId };
    if (existing?.created_at !== undefined && entity.createdAt === undefined) {
      entity.createdAt = existing.created_at;
    }
  }

  entity.id = entityId;
  const createdMs = parseEntityTimestampMs(entity.createdAt, now);
  if (entity.createdAt === undefined) entity.createdAt = createdMs;
  entity.updatedAt = now;

  const companyId =
    (scope as { company_id?: string }).company_id ?? parsed.companyId ?? null;
  if (basePath && !companyId) {
    throw new Error(`Could not resolve company_id from basePath: ${basePath}`);
  }

  const sanitizedEntity = sanitizeForJsonb(entity) as Record<string, unknown>;

  if (tableName === "departments" && method === "POST") {
    const deptName = String(
      sanitizedEntity.name || sanitizedEntity.label || "",
    ).trim();
    if (!deptName) throw new Error("Department name is required");
  }
  if (tableName === "roles" && method === "POST") {
    const roleName = String(
      sanitizedEntity.name ||
        sanitizedEntity.label ||
        sanitizedEntity.title ||
        "",
    ).trim();
    if (!roleName) throw new Error("Role name is required");
  }

  const row: Record<string, unknown> = {
    id: entityId,
    base_path: basePath,
    company_id: companyId,
    site_id:
      (scope as { site_id?: string | null }).site_id ?? parsed.siteId ?? null,
    subsite_id:
      (scope as { subsite_id?: string | null }).subsite_id ??
      parsed.subsiteId ??
      null,
    payload: sanitizedEntity,
    created_at: createdMs,
    updated_at: now,
  };

  if (tableName === "notifications") {
    const notificationUserId = String(
      sanitizedEntity.userId ?? sanitizedEntity.user_id ?? "",
    ).trim();
    if (!notificationUserId && method === "POST") {
      throw new Error("Notification userId is required");
    }
    if (companyId && sanitizedEntity.companyId === undefined) {
      sanitizedEntity.companyId = companyId;
    }
    row.payload = sanitizedEntity;
    if (notificationUserId) {
      row.user_id = notificationUserId;
    }
  }

  return row;
}

async function buildValueJsonRow(opts: {
  tableName: string;
  body: Record<string, unknown>;
  scope: Record<string, unknown>;
  method: string;
  id?: string;
}): Promise<Record<string, unknown>> {
  const { tableName, body, scope, method, id } = opts;
  const basePath = resolveBodyBasePath(body);
  const parsed = basePath ? parseLegacyPath(basePath) : {};
  const now = Date.now();

  const inbound =
    method === "PATCH" || method === "PUT"
      ? (body.updates ?? body.data)
      : (body.data ?? body.invite ?? body.params);

  let rawInbound: Record<string, unknown> =
    inbound && typeof inbound === "object" && !Array.isArray(inbound)
      ? { ...(inbound as Record<string, unknown>) }
      : {};

  const topLevelExtras: Record<string, unknown> = {};
  if (rawInbound.allocation_id !== undefined)
    topLevelExtras.allocation_id = rawInbound.allocation_id;
  if (rawInbound.employee_id !== undefined)
    topLevelExtras.employee_id = rawInbound.employee_id;

  let entity: Record<string, unknown> = rawInbound;
  if (
    rawInbound.value &&
    typeof rawInbound.value === "object" &&
    !Array.isArray(rawInbound.value)
  ) {
    entity = { ...(rawInbound.value as Record<string, unknown>) };
  }

  const decodedId = id ? decodeURIComponent(id) : "";
  const entityId =
    decodedId ||
    String(entity.id || "").trim() ||
    makeRowId(tableName.replace(/^hr_/, ""));

  if ((method === "PATCH" || method === "PUT") && decodedId) {
    let q = supabaseAdmin
      .from(tableName)
      .select("value,created_at")
      .eq("id", decodedId);
    const companyId =
      (scope as { company_id?: string }).company_id ?? parsed.companyId;
    if (companyId) q = q.eq("company_id", companyId);
    const siteId =
      (scope as { site_id?: string | null }).site_id ?? parsed.siteId;
    if (siteId) q = q.eq("site_id", siteId);
    const { data: existing, error: loadErr } = await q.maybeSingle();
    if (loadErr && !isMissingTableError(loadErr))
      throw new Error(formatThrownError(loadErr));
    const prev =
      existing?.value &&
      typeof existing.value === "object" &&
      !Array.isArray(existing.value)
        ? (existing.value as Record<string, unknown>)
        : {};
    entity = { ...prev, ...entity, id: entityId };
    if (existing?.created_at !== undefined && entity.createdAt === undefined) {
      entity.createdAt = existing.created_at;
    }
  }

  entity.id = entityId;
  const createdMs = parseEntityTimestampMs(entity.createdAt, now);
  if (entity.createdAt === undefined) entity.createdAt = createdMs;
  entity.updatedAt = now;

  const companyId =
    (scope as { company_id?: string }).company_id ?? parsed.companyId ?? null;
  if (!companyId) {
    throw new Error(
      `Could not resolve company_id from basePath: ${basePath || "(missing)"}`,
    );
  }

  const row: Record<string, unknown> = {
    id: entityId,
    company_id: companyId,
    site_id:
      (scope as { site_id?: string | null }).site_id ?? parsed.siteId ?? null,
    subsite_id:
      (scope as { subsite_id?: string | null }).subsite_id ??
      parsed.subsiteId ??
      null,
    value: sanitizeForJsonb(entity),
    created_at: createdMs,
    updated_at: now,
    ...topLevelExtras,
  };

  return row;
}

const TABLES_WITH_SUPPLY_PATH = new Set([
  "supply_clients",
  "supply_orders",
  "supply_deliveries",
  "supply_client_invites",
]);

const TABLES_WITH_CODE_PK = new Set(["employee_join_codes"]);

const TABLES_WITH_COMPOSITE_PK = new Map<string, string>([
  ["company_sites", "company_id,id"],
  ["company_subsites", "company_id,site_id,id"],
]);

const TABLES_WITH_CODE_COLUMN = new Set([
  "employee_join_codes",
  "site_invites",
  "supply_client_invites",
]);

type LightspeedScope = {
  cid: string;
  site_key: string;
  subsite_key: string;
  siteIdNullable: string | null;
  subsiteIdNullable: string | null;
};

function resolveLightspeedBasePath(
  basePath: string | null,
  bodyBasePath?: string | null,
): string | null {
  const a = basePath && String(basePath).trim() ? String(basePath).trim() : "";
  if (a) return a;
  if (bodyBasePath && String(bodyBasePath).trim()) {
    const b = String(bodyBasePath).trim();
    try {
      return decodeURIComponent(b);
    } catch {
      return b;
    }
  }
  return null;
}

function lightspeedScopeFromRequest(
  basePath: string | null,
  url: URL,
  bodyBasePath?: string | null,
): LightspeedScope | null {
  const raw = resolveLightspeedBasePath(basePath, bodyBasePath);
  const parsed = raw ? parseLegacyPath(raw) : {};
  const cid = String(
    url.searchParams.get("companyId") || parsed.companyId || "",
  ).trim();
  if (!cid) return null;

  const siteFromQuery = url.searchParams.get("siteId");
  const effectiveSite =
    siteFromQuery !== null && siteFromQuery !== ""
      ? siteFromQuery
      : (parsed.siteId ?? null);
  const effectiveSubsite = parsed.subsiteId ?? null;
  const site_key = String(effectiveSite ?? "").trim() || "default";
  const subsite_key = String(effectiveSubsite ?? "").trim() || "default";
  const siteIdNullable =
    effectiveSite !== null && String(effectiveSite).trim() !== ""
      ? String(effectiveSite).trim()
      : null;
  const subsiteIdNullable =
    effectiveSubsite !== null && String(effectiveSubsite).trim() !== ""
      ? String(effectiveSubsite).trim()
      : null;
  return { cid, site_key, subsite_key, siteIdNullable, subsiteIdNullable };
}

async function mergeLightspeedIntoSingleRow(
  tableName: string,
  decodedId: string,
  basePath: string | null,
  url: URL,
  rowFromDb: Record<string, unknown> | null,
  bodyBasePath?: string | null,
): Promise<Record<string, unknown> | null> {
  if (tableName !== "stock_products" && tableName !== "pos_bills")
    return rowFromDb;

  const scope = lightspeedScopeFromRequest(basePath, url, bodyBasePath);
  if (!scope) return rowFromDb;

  const { isPosIntegrationEnabled } =
    await import("../_shared/posIntegrationGate.ts");
  if (
    !(await isPosIntegrationEnabled(
      supabaseAdmin,
      "lightspeed",
      scope.cid,
      scope.siteIdNullable ?? undefined,
      scope.subsiteIdNullable ?? undefined,
    ))
  ) {
    return rowFromDb;
  }

  const lsTable =
    tableName === "stock_products"
      ? "lightspeed_stock_products"
      : "lightspeed_pos_bills";
  const pkField = tableName === "stock_products" ? "product_id" : "bill_id";

  const { data: lr, error } = await supabaseAdmin
    .from(lsTable)
    .select("*")
    .eq("company_id", scope.cid)
    .eq("site_key", scope.site_key)
    .eq("subsite_key", scope.subsite_key)
    .eq(pkField, decodedId)
    .maybeSingle();

  if (error) {
    if (!isMissingTableError(error)) throw new Error(formatThrownError(error));
    return rowFromDb;
  }
  if (!lr) return rowFromDb;

  const lrRec = lr as Record<string, unknown>;
  const pload =
    lrRec.payload && typeof lrRec.payload === "object"
      ? (lrRec.payload as Record<string, unknown>)
      : {};

  const tsRaw = lrRec.updated_at;
  const ts =
    typeof tsRaw === "number" && Number.isFinite(tsRaw) ? tsRaw : Date.now();

  if (!rowFromDb) {
    return {
      id: decodedId,
      company_id: scope.cid,
      site_id: scope.siteIdNullable,
      subsite_id: scope.subsiteIdNullable,
      payload: { ...pload, id: decodedId },
      created_at: ts,
      updated_at: ts,
    };
  }

  const prevPayload =
    typeof rowFromDb.payload === "object" && rowFromDb.payload !== null
      ? (rowFromDb.payload as Record<string, unknown>)
      : {};

  return {
    ...rowFromDb,
    id: rowFromDb.id ?? decodedId,
    payload: { ...prevPayload, ...pload, id: decodedId },
  };
}

async function mergeLightspeedMirrorRows(opts: {
  tableName: string;
  basePath: string | null;
  url: URL;
  rowsIn: unknown[];
}): Promise<unknown[]> {
  const { tableName, basePath, url, rowsIn } = opts;
  if (tableName !== "stock_products" && tableName !== "pos_bills")
    return rowsIn;

  const scope = lightspeedScopeFromRequest(basePath, url, null);
  if (!scope) return rowsIn;

  const { isPosIntegrationEnabled } =
    await import("../_shared/posIntegrationGate.ts");
  if (
    !(await isPosIntegrationEnabled(
      supabaseAdmin,
      "lightspeed",
      scope.cid,
      scope.siteIdNullable ?? undefined,
      scope.subsiteIdNullable ?? undefined,
    ))
  ) {
    return rowsIn;
  }

  const lsTable =
    tableName === "stock_products"
      ? "lightspeed_stock_products"
      : "lightspeed_pos_bills";
  const pkField = tableName === "stock_products" ? "product_id" : "bill_id";

  const { data: lsRows, error: lsErr } = await supabaseAdmin
    .from(lsTable)
    .select("*")
    .eq("company_id", scope.cid)
    .eq("site_key", scope.site_key)
    .eq("subsite_key", scope.subsite_key);

  if (lsErr) {
    if (!isMissingTableError(lsErr)) throw new Error(formatThrownError(lsErr));
    return rowsIn;
  }

  const byId = new Map<string, Record<string, unknown>>();
  for (const row of rowsIn as Record<string, unknown>[]) {
    const rid = String(
      row?.id ?? (row.payload as { id?: string } | null | undefined)?.id ?? "",
    ).trim();
    if (rid) byId.set(rid, row);
  }

  const { siteIdNullable, subsiteIdNullable, cid } = scope;

  for (const lr of lsRows || []) {
    const lrRec = lr as Record<string, unknown>;
    const pid = String(lrRec[pkField] ?? "").trim();
    if (!pid) continue;
    const pload =
      lrRec.payload && typeof lrRec.payload === "object"
        ? (lrRec.payload as Record<string, unknown>)
        : {};
    const prev = byId.get(pid);
    if (prev) {
      const prevPayload =
        typeof prev.payload === "object" && prev.payload !== null
          ? (prev.payload as Record<string, unknown>)
          : {};
      byId.set(pid, {
        ...prev,
        id: prev.id ?? pid,
        payload: { ...prevPayload, ...pload, id: pid },
      });
    } else {
      const tsRaw = lrRec.updated_at;
      const ts =
        typeof tsRaw === "number" && Number.isFinite(tsRaw)
          ? tsRaw
          : Date.now();
      byId.set(pid, {
        id: pid,
        company_id: cid,
        site_id: siteIdNullable,
        subsite_id: subsiteIdNullable,
        payload: { ...pload, id: pid },
        created_at: ts,
        updated_at: ts,
      });
    }
  }

  return Array.from(byId.values());
}

async function mergeSquareIntoSingleRow(
  tableName: string,
  decodedId: string,
  basePath: string | null,
  url: URL,
  rowFromDb: Record<string, unknown> | null,
  bodyBasePath?: string | null,
): Promise<Record<string, unknown> | null> {
  if (tableName !== "stock_products" && tableName !== "pos_bills")
    return rowFromDb;

  const scope = lightspeedScopeFromRequest(basePath, url, bodyBasePath);
  if (!scope) return rowFromDb;

  const { isPosIntegrationEnabled } =
    await import("../_shared/posIntegrationGate.ts");
  if (
    !(await isPosIntegrationEnabled(
      supabaseAdmin,
      "square",
      scope.cid,
      scope.siteIdNullable ?? undefined,
      scope.subsiteIdNullable ?? undefined,
    ))
  ) {
    return rowFromDb;
  }

  const sqTable =
    tableName === "stock_products"
      ? "square_stock_products"
      : "square_pos_bills";
  const pkField = tableName === "stock_products" ? "product_id" : "bill_id";

  const { data: sr, error } = await supabaseAdmin
    .from(sqTable)
    .select("*")
    .eq("company_id", scope.cid)
    .eq("site_key", scope.site_key)
    .eq("subsite_key", scope.subsite_key)
    .eq(pkField, decodedId)
    .maybeSingle();

  if (error) {
    if (!isMissingTableError(error)) throw new Error(formatThrownError(error));
    return rowFromDb;
  }
  if (!sr) return rowFromDb;

  const srRec = sr as Record<string, unknown>;
  const pload =
    srRec.payload && typeof srRec.payload === "object"
      ? (srRec.payload as Record<string, unknown>)
      : {};

  const tsRaw = srRec.updated_at;
  const ts =
    typeof tsRaw === "number" && Number.isFinite(tsRaw) ? tsRaw : Date.now();

  if (!rowFromDb) {
    return {
      id: decodedId,
      company_id: scope.cid,
      site_id: scope.siteIdNullable,
      subsite_id: scope.subsiteIdNullable,
      payload: { ...pload, id: decodedId },
      created_at: ts,
      updated_at: ts,
    };
  }

  const prevPayload =
    typeof rowFromDb.payload === "object" && rowFromDb.payload !== null
      ? (rowFromDb.payload as Record<string, unknown>)
      : {};

  return {
    ...rowFromDb,
    id: rowFromDb.id ?? decodedId,
    payload: { ...prevPayload, ...pload, id: decodedId },
  };
}

async function mergeSquareMirrorRows(opts: {
  tableName: string;
  basePath: string | null;
  url: URL;
  rowsIn: unknown[];
}): Promise<unknown[]> {
  const { tableName, basePath, url, rowsIn } = opts;
  if (tableName !== "stock_products" && tableName !== "pos_bills")
    return rowsIn;

  const scope = lightspeedScopeFromRequest(basePath, url, null);
  if (!scope) return rowsIn;

  const { isPosIntegrationEnabled } =
    await import("../_shared/posIntegrationGate.ts");
  if (
    !(await isPosIntegrationEnabled(
      supabaseAdmin,
      "square",
      scope.cid,
      scope.siteIdNullable ?? undefined,
      scope.subsiteIdNullable ?? undefined,
    ))
  ) {
    return rowsIn;
  }

  const sqTable =
    tableName === "stock_products"
      ? "square_stock_products"
      : "square_pos_bills";
  const pkField = tableName === "stock_products" ? "product_id" : "bill_id";

  const { data: sqRows, error: sqErr } = await supabaseAdmin
    .from(sqTable)
    .select("*")
    .eq("company_id", scope.cid)
    .eq("site_key", scope.site_key)
    .eq("subsite_key", scope.subsite_key);

  if (sqErr) {
    if (!isMissingTableError(sqErr)) throw new Error(formatThrownError(sqErr));
    return rowsIn;
  }

  const byId = new Map<string, Record<string, unknown>>();
  for (const row of rowsIn as Record<string, unknown>[]) {
    const rid = String(
      row?.id ?? (row.payload as { id?: string } | null | undefined)?.id ?? "",
    ).trim();
    if (rid) byId.set(rid, row);
  }

  const { siteIdNullable, subsiteIdNullable, cid } = scope;

  for (const sr of sqRows || []) {
    const srRec = sr as Record<string, unknown>;
    const pid = String(srRec[pkField] ?? "").trim();
    if (!pid) continue;
    const pload =
      srRec.payload && typeof srRec.payload === "object"
        ? (srRec.payload as Record<string, unknown>)
        : {};
    const prev = byId.get(pid);
    if (prev) {
      const prevPayload =
        typeof prev.payload === "object" && prev.payload !== null
          ? (prev.payload as Record<string, unknown>)
          : {};
      byId.set(pid, {
        ...prev,
        id: prev.id ?? pid,
        payload: { ...prevPayload, ...pload, id: pid },
      });
    } else {
      const tsRaw = srRec.updated_at;
      const ts =
        typeof tsRaw === "number" && Number.isFinite(tsRaw)
          ? tsRaw
          : Date.now();
      byId.set(pid, {
        id: pid,
        company_id: cid,
        site_id: siteIdNullable,
        subsite_id: subsiteIdNullable,
        payload: { ...pload, id: pid },
        created_at: ts,
        updated_at: ts,
      });
    }
  }

  return Array.from(byId.values());
}

async function mergeAllPosMirrorsIntoSingleRow(
  tableName: string,
  decodedId: string,
  basePath: string | null,
  url: URL,
  rowFromDb: Record<string, unknown> | null,
  bodyBasePath?: string | null,
): Promise<Record<string, unknown> | null> {
  const afterLs = await mergeLightspeedIntoSingleRow(
    tableName,
    decodedId,
    basePath,
    url,
    rowFromDb,
    bodyBasePath,
  );
  return mergeSquareIntoSingleRow(
    tableName,
    decodedId,
    basePath,
    url,
    afterLs,
    bodyBasePath,
  );
}

async function mergeAllPosMirrorRows(opts: {
  tableName: string;
  basePath: string | null;
  url: URL;
  rowsIn: unknown[];
}): Promise<unknown[]> {
  const afterLs = await mergeLightspeedMirrorRows(opts);
  return mergeSquareMirrorRows({ ...opts, rowsIn: afterLs });
}

/** Messenger tables in production: id, company_id, site_id, subsite_id, payload, timestamps (no base_path). */
async function buildMessengerPayloadRow(opts: {
  tableName: string;
  body: Record<string, unknown>;
  scope: Record<string, unknown>;
  method: string;
  id?: string;
}): Promise<Record<string, unknown>> {
  const { tableName, body, scope, method, id } = opts;
  const basePath = resolveBodyBasePath(body);
  const parsed = basePath ? parseLegacyPath(basePath) : {};
  const now = Date.now();

  const inbound =
    method === "PATCH" || method === "PUT"
      ? (body.updates ?? body.data)
      : (body.data ?? body.invite ?? body.params);

  let entity: Record<string, unknown> =
    inbound && typeof inbound === "object" && !Array.isArray(inbound)
      ? { ...(inbound as Record<string, unknown>) }
      : {};

  const decodedId = id ? decodeURIComponent(id) : "";
  const entityId =
    decodedId || String(entity.id || "").trim() || makeRowId(tableName);

  if ((method === "PATCH" || method === "PUT") && decodedId) {
    let q = supabaseAdmin
      .from(tableName)
      .select("payload,created_at,company_id")
      .eq("id", decodedId);
    const companyIdFilter = String(
      scope.company_id ||
        parsed.companyId ||
        entity.companyId ||
        entity.company_id ||
        "",
    ).trim();
    if (companyIdFilter) q = q.eq("company_id", companyIdFilter);
    const { data: existing, error: loadErr } = await q.maybeSingle();
    if (loadErr && !isMissingTableError(loadErr))
      throw new Error(formatThrownError(loadErr));
    const prev =
      existing?.payload &&
      typeof existing.payload === "object" &&
      !Array.isArray(existing.payload)
        ? (existing.payload as Record<string, unknown>)
        : {};
    entity = { ...prev, ...entity, id: entityId };
    if (existing?.created_at !== undefined && entity.createdAt === undefined) {
      entity.createdAt = existing.created_at;
    }
  }

  entity.id = entityId;
  const createdMs = parseEntityTimestampMs(entity.createdAt, now);
  if (entity.createdAt === undefined) entity.createdAt = createdMs;
  entity.updatedAt = now;

  const companyId = String(
    scope.company_id ||
      parsed.companyId ||
      entity.companyId ||
      entity.company_id ||
      body.companyId ||
      "",
  ).trim();
  if (!companyId) {
    throw new Error(`Could not resolve company_id for ${tableName}`);
  }

  const siteIdRaw = String(
    scope.site_id ?? parsed.siteId ?? entity.siteId ?? entity.site_id ?? "",
  ).trim();
  const subsiteIdRaw = String(
    scope.subsite_id ??
      parsed.subsiteId ??
      entity.subsiteId ??
      entity.subsite_id ??
      "",
  ).trim();

  const sanitizedEntity = sanitizeForJsonb(entity) as Record<string, unknown>;

  return {
    id: entityId,
    company_id: companyId,
    site_id: siteIdRaw || null,
    subsite_id: subsiteIdRaw || null,
    payload: sanitizedEntity,
    created_at: createdMs,
    updated_at: now,
  };
}

const parseLegacyPath = (
  p: string,
): {
  companyId?: string;
  siteId?: string | null;
  subsiteId?: string | null;
} => {
  if (!p) return {};
  const parts = p.split("/").filter(Boolean);
  const out: {
    companyId?: string;
    siteId?: string | null;
    subsiteId?: string | null;
  } = {};
  for (let i = 0; i < parts.length - 1; i++) {
    const seg = parts[i];
    const next = parts[i + 1];
    if (seg === "companies") out.companyId = next;
    else if (seg === "sites") out.siteId = next;
    else if (seg === "subsites") out.subsiteId = next;
  }
  return out;
};

const pickScope = (
  body: any,
  tableName?: string,
): { basePath?: string; scope: Record<string, any> } => {
  if (!body || typeof body !== "object") return { scope: {} };
  const basePath =
    body.basePath ||
    body.supplyPath ||
    body.path ||
    body.companyPath ||
    undefined;
  const scope: Record<string, any> = {};
  if (basePath && tableName && TABLES_WITH_BASE_PATH.has(tableName)) {
    scope.base_path = basePath;
  }
  if (basePath && tableName && TABLES_WITH_SUPPLY_PATH.has(tableName)) {
    scope.supply_path = basePath;
  }
  const parsed = basePath ? parseLegacyPath(basePath) : {};
  const companyId = body.companyId || parsed.companyId;
  const siteId = body.siteId !== undefined ? body.siteId : parsed.siteId;
  if (companyId) scope.company_id = companyId;
  if (siteId) scope.site_id = siteId;
  if (parsed.subsiteId) scope.subsite_id = parsed.subsiteId;
  return { basePath, scope };
};

const isMissingTableError = (error: any): boolean => {
  if (!error) return false;
  const msg = String(error.message || "").toLowerCase();
  const code = String(error.code || "");
  return (
    msg.includes("could not find the table") ||
    msg.includes("not find the table") ||
    (msg.includes("relation") && msg.includes("does not exist")) ||
    code === "PGRST205" ||
    code === "42P01"
  );
};

type NotificationScope = {
  companyId: string;
  siteId: string | null;
  subsiteId: string | null;
  basePath: string;
};

type NotificationFilter = {
  type?: string[];
  action?: string[];
  priority?: string[];
  category?: string[];
  read?: boolean;
  dateFrom?: number;
  dateTo?: number;
  userId?: string;
  companyId?: string;
  siteId?: string;
  subsiteId?: string;
};

const parseNotificationScope = (rawBasePath: string): NotificationScope => {
  const basePath = String(rawBasePath || "")
    .trim()
    .replace(/\/+$/, "");
  const match = basePath.match(
    /^companies\/([^/]+)(?:\/sites\/([^/]+))?(?:\/subsites\/([^/]+))?$/i,
  );
  if (!match) {
    throw new Error(`Invalid notifications basePath: ${basePath}`);
  }
  return {
    companyId: match[1],
    siteId: match[2] || null,
    subsiteId: match[3] || null,
    basePath,
  };
};

const normalizeNotificationRow = (row: Record<string, unknown>) => {
  const flat = flattenPayloadRow(row);
  return flat;
};

const listNotificationRows = async (scope: NotificationScope) => {
  const { data, error } = await supabaseAdmin
    .from("notifications")
    .select("*")
    .eq("base_path", scope.basePath);
  if (error && !isMissingTableError(error))
    throw new Error(formatThrownError(error));
  return ((data || []) as Record<string, unknown>[])
    .map(normalizeNotificationRow)
    .sort((a, b) => Number(b?.timestamp || 0) - Number(a?.timestamp || 0));
};

const isUnreadNotificationForUser = (
  notification: Record<string, unknown>,
  userId: string,
) => {
  if (!userId) return false;
  if (String(notification.userId || "") !== userId) return false;
  const readBy = notification.readBy as
    | Record<string, { seen?: boolean }>
    | undefined;
  const seen = Boolean(readBy?.[userId]?.seen);
  const read = Boolean(notification.read);
  return !(seen || read);
};

const matchesNotificationFilter = (
  notification: Record<string, unknown>,
  filter: NotificationFilter,
) => {
  if (filter.userId && notification.userId !== filter.userId) return false;
  if (filter.companyId && notification.companyId !== filter.companyId)
    return false;
  if (filter.siteId && notification.siteId !== filter.siteId) return false;
  if (filter.subsiteId && notification.subsiteId !== filter.subsiteId)
    return false;
  if (
    filter.type?.length &&
    !filter.type.includes(String(notification.type || ""))
  )
    return false;
  if (
    filter.action?.length &&
    !filter.action.includes(String(notification.action || ""))
  )
    return false;
  if (
    filter.priority?.length &&
    !filter.priority.includes(String(notification.priority || ""))
  )
    return false;
  if (
    filter.category?.length &&
    !filter.category.includes(String(notification.category || ""))
  )
    return false;
  if (filter.read !== undefined && notification.read !== filter.read)
    return false;
  if (
    filter.dateFrom !== undefined &&
    Number(notification.timestamp || 0) < filter.dateFrom
  )
    return false;
  if (
    filter.dateTo !== undefined &&
    Number(notification.timestamp || 0) > filter.dateTo
  )
    return false;
  return true;
};

const upsertNotificationRecord = async (
  scope: NotificationScope,
  notificationId: string,
  updates: Record<string, unknown>,
) => {
  const { data: existing, error: loadErr } = await supabaseAdmin
    .from("notifications")
    .select("payload,created_at")
    .eq("id", notificationId)
    .eq("base_path", scope.basePath)
    .maybeSingle();
  if (loadErr && !isMissingTableError(loadErr))
    throw new Error(formatThrownError(loadErr));

  const prev =
    existing?.payload &&
    typeof existing.payload === "object" &&
    !Array.isArray(existing.payload)
      ? (existing.payload as Record<string, unknown>)
      : {};
  const merged = { ...prev, ...updates, id: notificationId };
  const row = await buildPayloadJsonRow({
    tableName: "notifications",
    body: { basePath: scope.basePath, data: merged },
    scope: {
      company_id: scope.companyId,
      site_id: scope.siteId,
      subsite_id: scope.subsiteId,
    },
    method: existing ? "PATCH" : "POST",
    id: notificationId,
  });
  const { data, error } = await upsertPayloadJsonRow(
    "notifications",
    row,
    "id",
  );
  if (error && !isMissingTableError(error))
    throw new Error(formatThrownError(error));
  const firstRow = Array.isArray(data) && data.length ? data[0] : row;
  return normalizeNotificationRow(firstRow as Record<string, unknown>);
};

async function handleNotificationsModule(
  req: Request,
  url: URL,
  segments: string[],
  method: string,
): Promise<Response | null> {
  if (segments[0] !== "notifications") return null;

  const resource = segments[1] || "";
  const body =
    method === "GET" || method === "DELETE"
      ? {}
      : await req.json().catch(() => ({}));

  const getQuery = (name: string) =>
    String(url.searchParams.get(name) || "").trim();

  if (resource === "unreadCount" && method === "GET") {
    const scope = parseNotificationScope(getQuery("basePath"));
    const userId = getQuery("userId");
    const rows = await listNotificationRows(scope);
    const count = rows.reduce(
      (sum, notification) =>
        sum + (isUnreadNotificationForUser(notification, userId) ? 1 : 0),
      0,
    );
    return json({ ok: true, count });
  }

  if (resource === "history" && method === "POST") {
    const scope = parseNotificationScope(String(body?.basePath || ""));
    const userId = String(body?.userId || "").trim();
    const filter = (body?.filter || {}) as NotificationFilter;
    let rows = await listNotificationRows(scope);
    if (userId)
      rows = rows.filter((notification) => notification.userId === userId);
    rows = rows
      .map((notification) => {
        const readBy = notification.readBy as
          | Record<string, { seen?: boolean; readAt?: number }>
          | undefined;
        return {
          ...notification,
          isReadByUser:
            Boolean(readBy?.[userId]?.seen) || Boolean(notification.read),
          readAtByUser: readBy?.[userId]?.readAt ?? null,
        };
      })
      .filter((notification: any) => {
        if (
          filter.read !== undefined &&
          notification.isReadByUser !== filter.read
        )
          return false;
        if (
          filter.type?.length &&
          !filter.type.includes(String(notification.type || ""))
        )
          return false;
        if (
          filter.dateFrom !== undefined &&
          Number(notification.timestamp || 0) < filter.dateFrom
        )
          return false;
        if (
          filter.dateTo !== undefined &&
          Number(notification.timestamp || 0) > filter.dateTo
        )
          return false;
        return true;
      });
    return json({ ok: true, rows });
  }

  if (resource === "cleanup" && method === "POST") {
    const scope = parseNotificationScope(String(body?.basePath || ""));
    const daysOld = Number(body?.daysOld || 30);
    const cutoffTime = Date.now() - daysOld * 24 * 60 * 60 * 1000;
    const rows = await listNotificationRows(scope);
    await Promise.all(
      rows
        .filter(
          (notification) => Number(notification.timestamp || 0) < cutoffTime,
        )
        .map((notification) =>
          supabaseAdmin
            .from("notifications")
            .delete()
            .eq("id", String(notification.id || ""))
            .eq("base_path", scope.basePath),
        ),
    );
    return json({ ok: true, success: true });
  }

  if (resource === "settings") {
    const settingsTable = "notification_settings";
    if (method === "GET") {
      const scope = parseNotificationScope(getQuery("basePath"));
      const userId = getQuery("userId");
      const { data, error } = await supabaseAdmin
        .from(settingsTable)
        .select("*")
        .eq("id", userId)
        .eq("base_path", scope.basePath)
        .maybeSingle();
      if (error && !isMissingTableError(error))
        throw new Error(formatThrownError(error));
      const row = data
        ? flattenPayloadRow(data as Record<string, unknown>)
        : null;
      return json({ ok: true, row });
    }
    if (method === "PUT") {
      const scope = parseNotificationScope(String(body?.basePath || ""));
      const settings = (body?.settings || {}) as Record<string, unknown>;
      const userId = String(settings?.userId || "").trim();
      if (!userId) throw new Error("Notification settings userId is required");
      const row = await buildPayloadJsonRow({
        tableName: settingsTable,
        body: { basePath: scope.basePath, data: { ...settings, userId } },
        scope: {
          company_id: scope.companyId,
          site_id: scope.siteId,
          subsite_id: scope.subsiteId,
        },
        method: "PUT",
        id: userId,
      });
      const { data, error } = await upsertPayloadJsonRow(
        settingsTable,
        row,
        "id",
      );
      if (error && !isMissingTableError(error))
        throw new Error(formatThrownError(error));
      const firstRow = Array.isArray(data) && data.length ? data[0] : row;
      return json({
        ok: true,
        row: flattenPayloadRow(firstRow as Record<string, unknown>),
      });
    }
    return json({ ok: false, error: "Method not allowed" }, 405);
  }

  if (resource !== "notifications") return null;

  const notificationId = segments[2] ? decodeURIComponent(segments[2]) : "";
  const action = segments[3] || "";

  if (notificationId === "filter" && method === "POST") {
    const scope = parseNotificationScope(String(body?.basePath || ""));
    const rows = (await listNotificationRows(scope)).filter((notification) =>
      matchesNotificationFilter(
        notification,
        (body?.filter || {}) as NotificationFilter,
      ),
    );
    return json({ ok: true, rows });
  }

  if (notificationId === "readAll" && method === "PATCH") {
    const scope = parseNotificationScope(String(body?.basePath || ""));
    const userId = String(body?.userId || "").trim();
    const rows = (await listNotificationRows(scope)).filter(
      (n) => n.userId === userId,
    );
    await Promise.all(
      rows
        .filter((notification) => !notification.read)
        .map((notification) =>
          upsertNotificationRecord(scope, String(notification.id || ""), {
            read: true,
            updatedAt: Date.now(),
          }),
        ),
    );
    return json({ ok: true, success: true });
  }

  if (method === "GET" && !notificationId) {
    const scope = parseNotificationScope(getQuery("basePath"));
    const userId = getQuery("userId");
    const limit = Number.parseInt(getQuery("limit"), 10);
    let rows = await listNotificationRows(scope);
    if (userId) rows = rows.filter((n) => n.userId === userId);
    if (Number.isFinite(limit) && limit > 0) rows = rows.slice(0, limit);
    return json({ ok: true, rows });
  }

  if (method === "POST" && !notificationId) {
    const scope = parseNotificationScope(String(body?.basePath || ""));
    const id = String(body?.data?.id || makeRowId("notifications"));
    const row = await upsertNotificationRecord(scope, id, body?.data || {});
    return json({ ok: true, id, row });
  }

  if (notificationId && action === "read" && method === "PATCH") {
    const scope = parseNotificationScope(String(body?.basePath || ""));
    const row = await upsertNotificationRecord(scope, notificationId, {
      read: true,
      updatedAt: Date.now(),
    });
    return json({ ok: true, row });
  }

  if (
    notificationId &&
    action === "readBy" &&
    segments[4] &&
    method === "PATCH"
  ) {
    const scope = parseNotificationScope(String(body?.basePath || ""));
    const targetUserId = decodeURIComponent(segments[4]);
    const { data: existing } = await supabaseAdmin
      .from("notifications")
      .select("payload")
      .eq("id", notificationId)
      .eq("base_path", scope.basePath)
      .maybeSingle();
    const prev =
      existing?.payload &&
      typeof existing.payload === "object" &&
      !Array.isArray(existing.payload)
        ? (existing.payload as Record<string, unknown>)
        : {};
    const readBy = {
      ...((prev.readBy as Record<string, unknown>) || {}),
      [targetUserId]: { readAt: Date.now(), seen: true },
    };
    const row = await upsertNotificationRecord(scope, notificationId, {
      readBy,
      updatedAt: Date.now(),
    });
    return json({ ok: true, row });
  }

  if (notificationId && !action && method === "DELETE") {
    const scope = parseNotificationScope(getQuery("basePath"));
    const { error } = await supabaseAdmin
      .from("notifications")
      .delete()
      .eq("id", notificationId)
      .eq("base_path", scope.basePath);
    if (error && !isMissingTableError(error))
      throw new Error(formatThrownError(error));
    return json({ ok: true, success: true });
  }

  if (!notificationId && method === "DELETE") {
    const scope = parseNotificationScope(getQuery("basePath"));
    const userId = getQuery("userId");
    const rows = (await listNotificationRows(scope)).filter(
      (n) => n.userId === userId,
    );
    await Promise.all(
      rows.map((notification) =>
        supabaseAdmin
          .from("notifications")
          .delete()
          .eq("id", String(notification.id || ""))
          .eq("base_path", scope.basePath),
      ),
    );
    return json({ ok: true, success: true });
  }

  return null;
}

// ---------------------------------------------------------------------------
// Admin console data (the admin/ shell).
//
// These tables are OWNER/ADMIN-scoped (owner_uid + admin_id, no base_path /
// company scope) and use NESTED resource paths (e.g. /content/posts,
// /qr/personal, /marketing/events) that the generic [module, resource, id]
// router cannot express. So the admin namespace gets its own handler instead
// of TABLE_MAP entries. Every admin_* row shares one shape:
//   id text, owner_uid, admin_id, name, path_key, table_prefix,
//   payload jsonb, created_at/updated_at (bigint epoch-ms).
//
// The admin client (admin/backend/providers/supabase/*) always derives
// adminId from the Firebase uid, so owner_uid === admin_id === uid for rows it
// creates; list reads filter by admin_id. The whole surface is gated to
// platform admins / active admin staff (assertPlatformAdmin).
// ---------------------------------------------------------------------------
const ADMIN_TABLE_MAP: Record<string, string> = {
  profile: "admin_profiles",
  profiles: "admin_profiles",
  settings: "admin_settings",
  notes: "admin_notes",
  "marketing/events": "admin_marketing_events",
  "content/posts": "admin_content_posts",
  "content/platforms": "admin_content_platforms",
  "qr/personal": "admin_qr_personal",
  "qr/generic": "admin_qr_generic",
  "qr/leads": "admin_qr_leads",
};

/** Resolve an admin sub-path (segments after "admin") into { table, id }. Supports 1- and 2-segment resources. */
function resolveAdminResource(
  rest: string[],
): { table: string; id?: string } | null {
  const twoKey = rest.length >= 2 ? `${rest[0]}/${rest[1]}` : "";
  if (twoKey && ADMIN_TABLE_MAP[twoKey])
    return { table: ADMIN_TABLE_MAP[twoKey], id: rest[2] };
  const oneKey = rest[0] || "";
  if (ADMIN_TABLE_MAP[oneKey])
    return { table: ADMIN_TABLE_MAP[oneKey], id: rest[1] };
  return null;
}

/** First non-empty stringifiable candidate, used to satisfy the NOT NULL `name` column. */
function pickAdminName(entity: Record<string, unknown>): string {
  for (const key of ["name", "title", "qrId", "platform", "qrUrl", "content"]) {
    const v = entity[key];
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, 200);
  }
  return "Untitled";
}

async function handleAdminModule(
  req: Request,
  url: URL,
  segments: string[],
  method: string,
  uid: string,
): Promise<Response | null> {
  if (segments[0] !== "admin") return null;

  // Internal admin-console surface: platform admins / active admin staff only.
  await assertPlatformAdmin(uid);

  const rest = segments.slice(1);
  const getQuery = (name: string) =>
    String(url.searchParams.get(name) || "").trim();

  // Analytics is a computed aggregation, not a backing table — return an empty
  // payload here (real aggregation lives in analytics-usage / future work).
  if (rest[0] === "analytics") return json({ ok: true, row: null });

  const resolved = resolveAdminResource(rest);
  if (!resolved) {
    // Unknown admin resource: stay non-breaking, like the generic stub path.
    if (method === "GET")
      return json({ ok: true, ...(rest.length > 1 ? { row: null } : { rows: [] }) });
    return json({ ok: true, success: true });
  }

  const { table, id } = resolved;
  const body =
    method === "GET" || method === "DELETE"
      ? {}
      : ((await req.json().catch(() => ({}))) as Record<string, unknown>);

  // ---- admin_profiles: keyed by uid (row id === uid) ----
  if (table === "admin_profiles") {
    const profileId = id || getQuery("uid") || uid;

    if (method === "GET") {
      const { data, error } = await supabaseAdmin
        .from(table)
        .select("*")
        .eq("id", profileId)
        .maybeSingle();
      if (error && !isMissingTableError(error))
        throw new Error(formatThrownError(error));
      return json({ ok: true, row: data ? flattenPayloadRow(data) : null });
    }

    if (method === "PUT" || method === "POST" || method === "PATCH") {
      const incoming = ((body.profile ||
        body.data ||
        body.updates ||
        {}) as Record<string, unknown>);
      let prevPayload: Record<string, unknown> = {};
      if (method === "PATCH") {
        const { data: existing } = await supabaseAdmin
          .from(table)
          .select("payload")
          .eq("id", profileId)
          .maybeSingle();
        if (
          existing?.payload &&
          typeof existing.payload === "object" &&
          !Array.isArray(existing.payload)
        )
          prevPayload = existing.payload as Record<string, unknown>;
      }
      const mergedPayload = { ...prevPayload, ...incoming, uid: profileId };
      const now = Date.now();
      const row = {
        id: profileId,
        owner_uid: uid,
        admin_id: profileId,
        name: pickAdminName(mergedPayload),
        payload: (sanitizeForJsonb(mergedPayload) as Record<string, unknown>) || {},
        created_at: now,
        updated_at: now,
      };
      const { error } = await supabaseAdmin
        .from(table)
        .upsert(row, { onConflict: "id" });
      if (error && !isMissingTableError(error))
        throw new Error(formatThrownError(error));
      return json({ ok: true, success: true, id: profileId });
    }

    if (method === "DELETE") {
      const { error } = await supabaseAdmin
        .from(table)
        .delete()
        .eq("id", profileId);
      if (error && !isMissingTableError(error))
        throw new Error(formatThrownError(error));
      return json({ ok: true, success: true });
    }

    return json({ ok: false, error: "Method not allowed" }, 405);
  }

  // ---- admin_settings: singleton; GET returns the most recent row ----
  if (table === "admin_settings" && method === "GET" && !id) {
    const { data, error } = await supabaseAdmin
      .from(table)
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error && !isMissingTableError(error))
      throw new Error(formatThrownError(error));
    return json({ ok: true, row: data ? flattenPayloadRow(data) : null });
  }

  // ---- generic admin CRUD (notes, marketing events, content, qr) ----

  // GET single (by id) -> { row }
  if (method === "GET" && id) {
    const { data, error } = await supabaseAdmin
      .from(table)
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error && !isMissingTableError(error))
      throw new Error(formatThrownError(error));
    return json({ ok: true, row: data ? flattenPayloadRow(data) : null });
  }

  // GET list -> { rows }, optionally filtered by adminId (defaults to the caller).
  if (method === "GET") {
    const adminId = getQuery("adminId") || getQuery("uid");
    let q = supabaseAdmin.from(table).select("*");
    if (adminId) q = q.eq("admin_id", adminId);
    const { data, error } = await q.order("updated_at", { ascending: false });
    if (error && !isMissingTableError(error))
      throw new Error(formatThrownError(error));
    const rows = (data || []).map((r) =>
      flattenPayloadRow(r as Record<string, unknown>),
    );
    return json({ ok: true, rows });
  }

  // POST -> insert a new row
  if (method === "POST") {
    const incoming = (body.data || {}) as Record<string, unknown>;
    const now = Date.now();
    const rowId = String(incoming.id || makeRowId("admin"));
    const adminId = String(incoming.adminId ?? incoming.admin_id ?? uid);
    const payload = { ...incoming, id: rowId };
    const row = {
      id: rowId,
      owner_uid: uid,
      admin_id: adminId,
      name: pickAdminName(incoming),
      payload: (sanitizeForJsonb(payload) as Record<string, unknown>) || {},
      created_at: now,
      updated_at: now,
    };
    const { error } = await supabaseAdmin.from(table).insert(row);
    if (error && !isMissingTableError(error))
      throw new Error(formatThrownError(error));
    return json({ ok: true, id: rowId });
  }

  // PATCH -> merge updates into the existing payload (id required)
  if (method === "PATCH") {
    if (!id) return json({ ok: false, error: "Missing record id" }, 400);
    const updates = (body.updates || body.data || {}) as Record<string, unknown>;
    const { data: existing, error: loadErr } = await supabaseAdmin
      .from(table)
      .select("payload,admin_id,owner_uid")
      .eq("id", id)
      .maybeSingle();
    if (loadErr && !isMissingTableError(loadErr))
      throw new Error(formatThrownError(loadErr));
    const prev =
      existing?.payload &&
      typeof existing.payload === "object" &&
      !Array.isArray(existing.payload)
        ? (existing.payload as Record<string, unknown>)
        : {};
    const mergedPayload = { ...prev, ...updates, id };
    const now = Date.now();
    const row = {
      owner_uid: (existing?.owner_uid as string) || uid,
      admin_id: String(
        updates.adminId ?? updates.admin_id ?? existing?.admin_id ?? uid,
      ),
      name: pickAdminName(mergedPayload),
      payload: (sanitizeForJsonb(mergedPayload) as Record<string, unknown>) || {},
      updated_at: now,
    };
    const { error } = await supabaseAdmin.from(table).update(row).eq("id", id);
    if (error && !isMissingTableError(error))
      throw new Error(formatThrownError(error));
    return json({ ok: true, success: true });
  }

  // DELETE -> by id
  if (method === "DELETE") {
    if (id) {
      const { error } = await supabaseAdmin.from(table).delete().eq("id", id);
      if (error && !isMissingTableError(error))
        throw new Error(formatThrownError(error));
    }
    return json({ ok: true, success: true });
  }

  return json({ ok: false, error: "Method not allowed" }, 405);
}

// @ts-ignore - Deno global, not known to Node LSP
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });

  try {
    const token = getFirebaseBearerToken(req);
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401);
    const verifiedUser = await verifyFirebaseIdToken(token, {
      projectId: SERVER_KEYS.firebase.projectId,
    });

    const p = normalizePathname(req);
    const url = new URL(req.url);

    const authEmailsResponse = await handleAuthEmailsAdminRequest(req, p, {
      uid: verifiedUser.uid,
      email: verifiedUser.email,
    });
    if (authEmailsResponse) return authEmailsResponse;

    const opsConfigResponse = await handleOpsConfigRequest(req, p, {
      uid: verifiedUser.uid,
      email: verifiedUser.email,
    });
    if (opsConfigResponse) return opsConfigResponse;

    const segments = p.split("/").filter(Boolean);
    if (segments[0] === "data") segments.shift();

    const method = req.method.toUpperCase();

    if (segments[0] === "notifications") {
      const notificationsResponse = await handleNotificationsModule(
        req,
        url,
        segments,
        method,
      );
      if (notificationsResponse) return notificationsResponse;
    }

    if (segments[0] === "admin") {
      const adminResponse = await handleAdminModule(
        req,
        url,
        segments,
        method,
        verifiedUser.uid,
      );
      if (adminResponse) return adminResponse;
    }

    if (segments[0] === "rota" && segments[1] === "settings") {
      const body =
        method === "GET" || method === "DELETE"
          ? {}
          : await req.json().catch(() => ({}));
      const rawBasePath = String(
        url.searchParams.get("basePath") || (body as any)?.basePath || "",
      ).trim();
      const basePath = /\/data\/hr$/.test(rawBasePath)
        ? rawBasePath
        : `${rawBasePath.replace(/\/+$/, "")}/data/hr`;
      const parsed = parseLegacyPath(basePath);
      if (!parsed.companyId)
        return json({ ok: false, error: "Missing company scope" }, 400);
      const rowId = `${basePath}::rota`;

      if (method === "GET") {
        const { data, error } = await supabaseAdmin
          .from("rota_solver_settings")
          .select("*")
          .eq("id", rowId)
          .maybeSingle();
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        return json({ ok: true, row: data || null });
      }

      if (method === "PUT" || method === "POST" || method === "PATCH") {
        const incoming = ((body as any)?.data ||
          (body as any)?.updates ||
          {}) as Record<string, unknown>;
        const now = Date.now();
        const row = {
          id: rowId,
          company_id: parsed.companyId,
          site_id: parsed.siteId || null,
          subsite_id: parsed.subsiteId || null,
          base_path: basePath,
          payload: sanitizeForJsonb(incoming) || {},
          created_at: now,
          updated_at: now,
        };
        const { data, error } = await supabaseAdmin
          .from("rota_solver_settings")
          .upsert(row, { onConflict: "id" })
          .select();
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        return json({ ok: true, row: data?.[0] || row, id: rowId });
      }

      return json({ ok: false, error: "Method not allowed" }, 405);
    }

    if (segments.length < 2) {
      return json({ ok: false, error: "Not found" }, 404);
    }

    const [moduleName, resource, id] = segments;
    const resolved = resolveTable(moduleName, resource);

    if (resolved.kind === "stub") {
      if (method === "GET")
        return json({ ok: true, ...(id ? { row: null } : { rows: [] }) });
      return json({ ok: true, success: true });
    }
    if (resolved.kind === "unknown") {
      if (method === "GET")
        return json({ ok: true, ...(id ? { row: null } : { rows: [] }) });
      return json({ ok: true, success: true });
    }

    const tableName = resolved.table;

    if (moduleName === "company" && resource === "companies") {
      if (method === "GET" && !id) {
        await assertPlatformAdmin(verifiedUser.uid);
        const { data, error } = await supabaseAdmin
          .from("companies")
          .select("*")
          .order("updated_at", { ascending: false });
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        return json({ ok: true, rows: data || [] });
      }

      if (method === "POST" && !id) {
        const body = await req.json().catch(() => ({}));
        const incoming =
          body?.data && typeof body.data === "object"
            ? (body.data as Record<string, unknown>)
            : {};
        const companyId = String(
          incoming.companyID ||
            incoming.companyId ||
            incoming.id ||
            crypto.randomUUID(),
        );
        const row = toCompanyRow(companyId, incoming, null, verifiedUser.uid);
        const { data, error } = await supabaseAdmin
          .from("companies")
          .insert(row)
          .select();
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        const membershipNow = Date.now();
        const { error: membershipError } = await supabaseAdmin
          .from("company_user_memberships")
          .upsert(
            {
              company_id: companyId,
              user_id: verifiedUser.uid,
              role: "owner",
              access_level: "owner",
              joined_at: membershipNow,
              is_default: false,
              data: {
                accountRole: "owner",
                source: "admin_company_create",
              },
              created_at: membershipNow,
              updated_at: membershipNow,
            },
            { onConflict: "company_id,user_id" },
          );
        if (membershipError && !isMissingTableError(membershipError))
          throw new Error(formatThrownError(membershipError));
        return json({ ok: true, id: companyId, row: data?.[0] || row });
      }

      if (id && segments[3] === "permissions") {
        const companyId = decodeURIComponent(id);
        await assertCompanyAccess(verifiedUser.uid, companyId);
        const body =
          method === "GET" || method === "DELETE"
            ? {}
            : await req.clone().json().catch(() => ({}));
        const siteId = String(
          url.searchParams.get("siteId") || (body as any)?.siteId || "",
        ).trim() || null;
        const subsiteId = String(
          url.searchParams.get("subsiteId") || (body as any)?.subsiteId || "",
        ).trim() || null;

        if (method === "GET") {
          const payload = await getScopedCompanyPermissionsPayload(companyId, siteId, subsiteId);
          return json({
            ok: true,
            permissions: payload,
            row: payload ? { id: companyId, payload } : null,
          });
        }

        if (method === "POST" && segments[4] === "initialize") {
          const current = await getScopedCompanyPermissionsPayload(companyId, siteId, subsiteId);
          const payload = current || structuredClone(DEFAULT_COMPANY_PERMISSIONS);
          await upsertCompanyPermissionsPayload(companyId, payload, siteId, subsiteId);
          return json({ ok: true, row: { id: companyId, payload } });
        }

        if (method === "PATCH") {
          const current =
            (await getScopedCompanyPermissionsPayload(companyId, siteId, subsiteId)) ||
            structuredClone(DEFAULT_COMPANY_PERMISSIONS);
          const next =
            (body as any)?.payload !== undefined
              ? sanitizeForJsonb((body as any).payload)
              : setNestedPayloadValue(
                  current,
                  Array.isArray((body as any)?.path) ? (body as any).path.map(String) : [],
                  (body as any)?.value,
                );
          const payload = await upsertCompanyPermissionsPayload(companyId, next, siteId, subsiteId);
          return json({ ok: true, row: { id: companyId, payload } });
        }

        return json({ ok: false, error: "Method not allowed" }, 405);
      }

      if (id && (method === "PATCH" || method === "PUT")) {
        const companyId = decodeURIComponent(id);
        await assertCompanyAccess(verifiedUser.uid, companyId);
        const body = await req.json().catch(() => ({}));
        const incoming = (body?.updates || body?.data || {}) as Record<
          string,
          unknown
        >;
        const { data: existing, error: loadError } = await supabaseAdmin
          .from("companies")
          .select("*")
          .eq("id", companyId)
          .maybeSingle();
        if (loadError && !isMissingTableError(loadError))
          throw new Error(formatThrownError(loadError));
        if (!existing) return json({ ok: false, error: "Not found" }, 404);
        const row = toCompanyRow(
          companyId,
          incoming,
          existing as Record<string, unknown>,
          verifiedUser.uid,
        );
        const { data, error } = await supabaseAdmin
          .from("companies")
          .update(row)
          .eq("id", companyId)
          .select();
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        return json({ ok: true, row: data?.[0] || row, id: companyId });
      }

      if (id && method === "DELETE") {
        const companyId = decodeURIComponent(id);
        await assertCompanyAccess(verifiedUser.uid, companyId);
        const { error } = await supabaseAdmin
          .from("companies")
          .delete()
          .eq("id", companyId);
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        return json({ ok: true, success: true });
      }
    }

    if (moduleName === "company" && resource === "siteInvites") {
      if (method === "GET" && !id) {
        const companyId = url.searchParams.get("companyId") || "";
        const code = url.searchParams.get("code") || "";
        // A code-scoped lookup is how an invitee (who is NOT yet a company member
        // or platform admin) resolves their invite on the JoinCompany screen. The
        // secret code itself is the authorization, so we only require the row to be
        // filtered by that exact code. Listing invites for a company still needs
        // company access, and an unscoped "list all" still needs platform admin.
        if (companyId) await assertCompanyAccess(verifiedUser.uid, companyId);
        else if (!code) await assertPlatformAdmin(verifiedUser.uid);
        let q = supabaseAdmin
          .from("site_invites")
          .select("*")
          .order("created_at", { ascending: false });
        if (companyId) q = q.eq("company_id", companyId);
        if (code) q = q.eq("code", code);
        const { data, error } = await q;
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        return json({ ok: true, rows: data || [] });
      }

      if (id && (method === "POST" || method === "PUT" || method === "PATCH")) {
        const inviteId = decodeURIComponent(id);
        const body = await req.json().catch(() => ({}));
        const incoming = (body?.updates || body?.data || body || {}) as Record<
          string,
          unknown
        >;
        const { data: existing, error: loadError } = await supabaseAdmin
          .from("site_invites")
          .select("*")
          .eq("id", inviteId)
          .maybeSingle();
        if (loadError && !isMissingTableError(loadError))
          throw new Error(formatThrownError(loadError));
        const row = normalizeSiteInviteRow(
          inviteId,
          incoming,
          existing as Record<string, unknown> | null,
        );
        const companyId = String(row.company_id || "");
        if (companyId) await assertCompanyAccess(verifiedUser.uid, companyId);
        else await assertPlatformAdmin(verifiedUser.uid);
        const { data, error } = await supabaseAdmin
          .from("site_invites")
          .upsert(row, { onConflict: "id" })
          .select();
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        return json({ ok: true, id: inviteId, row: data?.[0] || row });
      }
    }

    if (method === "GET") {
      const rawBasePathEarly =
        url.searchParams.get("basePath") ||
        url.searchParams.get("supplyPath") ||
        url.searchParams.get("path");
      const basePathDecoded = rawBasePathEarly
        ? decodeURIComponent(rawBasePathEarly)
        : null;

      // settings_kv is keyed by legacy path; allow reading by ?path=... (so callers don't need to URL-encode it into /:id)
      if (tableName === "settings_kv") {
        const rawPath = url.searchParams.get("path");
        const kvId = rawPath ? decodeURIComponent(rawPath) : null;
        if (kvId) {
          const { data, error } = await supabaseAdmin
            .from(tableName)
            .select("*")
            .eq("id", kvId)
            .maybeSingle();
          if (error && !isMissingTableError(error))
            throw new Error(formatThrownError(error));
          return json({ ok: true, row: data || null });
        }
      }

      if (id) {
        const decodedId = decodeURIComponent(id);
        let data: Record<string, unknown> | null = null;
        if (TABLES_WITH_CODE_PK.has(tableName)) {
          const res = await supabaseAdmin
            .from(tableName)
            .select("*")
            .eq("code", decodedId)
            .maybeSingle();
          if (res.error && !isMissingTableError(res.error))
            throw new Error(formatThrownError(res.error));
          data = (res.data as Record<string, unknown> | null) ?? null;
        } else if (TABLES_WITH_COMPOSITE_PK.has(tableName)) {
          const companyId = url.searchParams.get("companyId");
          const siteId = url.searchParams.get("siteId");
          let q = supabaseAdmin.from(tableName).select("*").eq("id", decodedId);
          if (companyId) q = q.eq("company_id", companyId);
          if (siteId) q = q.eq("site_id", siteId);
          const res = await q.maybeSingle();
          if (res.error && !isMissingTableError(res.error))
            throw new Error(formatThrownError(res.error));
          data = (res.data as Record<string, unknown> | null) ?? null;
        } else {
          const res = await supabaseAdmin
            .from(tableName)
            .select("*")
            .eq("id", decodedId)
            .maybeSingle();
          if (res.error && !isMissingTableError(res.error))
            throw new Error(formatThrownError(res.error));
          data = (res.data as Record<string, unknown> | null) ?? null;
        }
        const mergedRow = await mergeAllPosMirrorsIntoSingleRow(
          tableName,
          decodedId,
          basePathDecoded,
          url,
          data,
          null,
        );
        const rowOut = PAYLOAD_JSON_TABLES.has(tableName)
          ? flattenPayloadRow(mergedRow)
          : VALUE_JSON_TABLES.has(tableName)
          ? flattenValueRow(mergedRow)
          : mergedRow;
        return json({ ok: true, row: rowOut });
      }

      let q = supabaseAdmin.from(tableName).select("*");
      const basePath = basePathDecoded;

      // Messenger tables use company_id/site_id/subsite_id — not base_path (production schema).
      if (basePath && MESSENGER_PAYLOAD_TABLES.has(tableName)) {
        const parsed = parseLegacyPath(basePath);
        if (parsed.companyId) q = q.eq("company_id", parsed.companyId);
        if (parsed.siteId) q = q.eq("site_id", parsed.siteId);
        if (parsed.subsiteId && tableName === "conversations") {
          q = q.or(`subsite_id.eq.${parsed.subsiteId},subsite_id.is.null`);
        } else if (parsed.subsiteId) {
          q = q.eq("subsite_id", parsed.subsiteId);
        }
      } else if (
        basePath &&
        (TABLES_WITH_BASE_PATH.has(tableName) ||
          PAYLOAD_JSON_TABLES.has(tableName))
      ) {
        q = q.eq("base_path", basePath);
      } else if (basePath && TABLES_WITH_SUPPLY_PATH.has(tableName)) {
        q = q.eq("supply_path", basePath);
      } else if (basePath) {
        const parsed = parseLegacyPath(basePath);
        if (parsed.companyId) q = q.eq("company_id", parsed.companyId);
        if (parsed.siteId) q = q.eq("site_id", parsed.siteId);
        if (parsed.subsiteId) q = q.eq("subsite_id", parsed.subsiteId);
      }

      const companyId = url.searchParams.get("companyId");
      if (companyId) q = q.eq("company_id", companyId);
      const siteId = url.searchParams.get("siteId");
      if (siteId) q = q.eq("site_id", siteId);
      const code = url.searchParams.get("code");
      if (code && TABLES_WITH_CODE_COLUMN.has(tableName))
        q = q.eq("code", code);
      const userId = url.searchParams.get("userId");
      if (userId && tableName !== "notifications") q = q.eq("user_id", userId);

      // For tables that can exceed PostgREST's 1000-row cap (e.g. checklist_completions
      // for long-lived sites) we MUST paginate explicitly with a stable ORDER BY.
      // Without this the response is silently truncated to a 1000-row arbitrary slice
      // and the newest rows can fall off the end. See TABLES_REQUIRING_FULL_PAGINATION.
      let data: Record<string, unknown>[] | null;
      let error: unknown;
      if (TABLES_REQUIRING_FULL_PAGINATION.has(tableName)) {
        // Re-issue the exact same filters per page so .range() can iterate fully.
        const filters: Array<{
          kind: "eq" | "or";
          col?: string;
          val?: unknown;
          expr?: string;
        }> = [];
        if (basePath && MESSENGER_PAYLOAD_TABLES.has(tableName)) {
          const parsed = parseLegacyPath(basePath);
          if (parsed.companyId)
            filters.push({
              kind: "eq",
              col: "company_id",
              val: parsed.companyId,
            });
          if (parsed.siteId)
            filters.push({ kind: "eq", col: "site_id", val: parsed.siteId });
          if (parsed.subsiteId && tableName === "conversations") {
            filters.push({
              kind: "or",
              expr: `subsite_id.eq.${parsed.subsiteId},subsite_id.is.null`,
            });
          } else if (parsed.subsiteId) {
            filters.push({
              kind: "eq",
              col: "subsite_id",
              val: parsed.subsiteId,
            });
          }
        } else if (
          basePath &&
          (TABLES_WITH_BASE_PATH.has(tableName) ||
            PAYLOAD_JSON_TABLES.has(tableName))
        ) {
          filters.push({ kind: "eq", col: "base_path", val: basePath });
        } else if (basePath && TABLES_WITH_SUPPLY_PATH.has(tableName)) {
          filters.push({ kind: "eq", col: "supply_path", val: basePath });
        } else if (basePath) {
          const parsed = parseLegacyPath(basePath);
          if (parsed.companyId)
            filters.push({
              kind: "eq",
              col: "company_id",
              val: parsed.companyId,
            });
          if (parsed.siteId)
            filters.push({ kind: "eq", col: "site_id", val: parsed.siteId });
          if (parsed.subsiteId)
            filters.push({
              kind: "eq",
              col: "subsite_id",
              val: parsed.subsiteId,
            });
        }
        if (companyId)
          filters.push({ kind: "eq", col: "company_id", val: companyId });
        if (siteId) filters.push({ kind: "eq", col: "site_id", val: siteId });
        if (code && TABLES_WITH_CODE_COLUMN.has(tableName))
          filters.push({ kind: "eq", col: "code", val: code });
        if (userId && tableName !== "notifications")
          filters.push({ kind: "eq", col: "user_id", val: userId });

        const buildQuery = () => {
          let qp: any = supabaseAdmin.from(tableName).select("*");
          for (const f of filters) {
            if (f.kind === "eq" && f.col) qp = qp.eq(f.col, f.val);
            else if (f.kind === "or" && f.expr) qp = qp.or(f.expr);
          }
          return qp;
        };
        const result = await fetchAllRowsForLargeTable(buildQuery, tableName);
        data = result.data;
        error = result.error;
      } else {
        const result = await q;
        data = result.data as Record<string, unknown>[] | null;
        error = result.error;
      }

      // Fallback: for tables that filter by base_path or supply_path, if no results returned,
      // try filtering by company_id/site_id/subsite_id parsed from the basePath.
      // This handles migrated data where base_path/supply_path may not be populated.
      if (
        !error &&
        basePath &&
        (PAYLOAD_JSON_TABLES.has(tableName) || TABLES_WITH_BASE_PATH.has(tableName) || TABLES_WITH_SUPPLY_PATH.has(tableName)) &&
        (!data || data.length === 0)
      ) {
        const parsed = parseLegacyPath(basePath);
        if (parsed.companyId || parsed.siteId || parsed.subsiteId) {
          let fallbackQ = supabaseAdmin.from(tableName).select("*");
          if (parsed.companyId) fallbackQ = fallbackQ.eq("company_id", parsed.companyId);
          if (parsed.siteId) fallbackQ = fallbackQ.eq("site_id", parsed.siteId);
          if (parsed.subsiteId) fallbackQ = fallbackQ.eq("subsite_id", parsed.subsiteId);
          // Re-apply other filters from query params
          if (companyId) fallbackQ = fallbackQ.eq("company_id", companyId);
          if (siteId) fallbackQ = fallbackQ.eq("site_id", siteId);
          const fallbackResult = await fallbackQ;
          if (!fallbackResult.error && fallbackResult.data && fallbackResult.data.length > 0) {
            data = fallbackResult.data as Record<string, unknown>[];
          }
        }
      }

      if (error && !isMissingTableError(error))
        throw new Error(formatThrownError(error));

      const chatIdParam = url.searchParams.get("chatId");
      const limitParam = url.searchParams.get("limit");
      let rowsIn = (data || []) as Record<string, unknown>[];
      if (chatIdParam && tableName === "messages") {
        rowsIn = rowsIn.filter((row) => {
          const payload =
            row.payload &&
            typeof row.payload === "object" &&
            !Array.isArray(row.payload)
              ? (row.payload as Record<string, unknown>)
              : {};
          const cid =
            payload.chatId ??
            payload.conversation_id ??
            row.chatId ??
            row.conversation_id;
          return String(cid || "") === chatIdParam;
        });
      }
      if (limitParam && tableName === "messages") {
        const limit = Math.max(1, Math.min(500, Number(limitParam) || 50));
        rowsIn = rowsIn.slice(-limit);
      }
      if (userId && tableName === "notifications") {
        rowsIn = rowsIn.filter((row) => {
          const payload =
            row.payload &&
            typeof row.payload === "object" &&
            !Array.isArray(row.payload)
              ? (row.payload as Record<string, unknown>)
              : {};
          return (
            String(payload.userId ?? payload.user_id ?? "").trim() === userId
          );
        });
      }
      if (limitParam && tableName === "notifications") {
        const limit = Math.max(1, Math.min(500, Number(limitParam) || 50));
        rowsIn = rowsIn.slice(0, limit);
      }

      const merged = await mergeAllPosMirrorRows({
        tableName,
        basePath: basePathDecoded,
        url,
        rowsIn,
      });
      const rowsOut = PAYLOAD_JSON_TABLES.has(tableName)
        ? (merged || []).map((row) => flattenPayloadRow(row))
        : VALUE_JSON_TABLES.has(tableName)
        ? (merged || []).map((row) => flattenValueRow(row))
        : merged;
      return json({ ok: true, rows: rowsOut });
    }

    if (method === "POST" || method === "PUT" || method === "PATCH") {
      const body = await req.json().catch(() => ({}));
      const { scope } = pickScope(body, tableName);
      const payload =
        body.data || body.updates || body.invite || body.params || body;

      // PATCH/PUT: SPA sends basePath only in JSON body (Stock/POS PATCH omits URL query). Merge Postgres row + Lightspeed mirror + inbound patch.
      if (
        (method === "PATCH" || method === "PUT") &&
        id &&
        (tableName === "stock_products" || tableName === "pos_bills") &&
        payload &&
        typeof payload === "object"
      ) {
        const decodedId = decodeURIComponent(id);
        const rawBodyPath = body?.basePath ? String(body.basePath) : null;
        let parsedPath: string | null = rawBodyPath;
        if (rawBodyPath) {
          try {
            parsedPath = decodeURIComponent(rawBodyPath.trim());
          } catch {
            parsedPath = rawBodyPath.trim() || null;
          }
        }
        const pathParsed = parsedPath ? parseLegacyPath(parsedPath) : {};

        let qRow = supabaseAdmin
          .from(tableName)
          .select("*")
          .eq("id", decodedId);
        if (pathParsed.companyId)
          qRow = qRow.eq("company_id", pathParsed.companyId);
        if (pathParsed.siteId) qRow = qRow.eq("site_id", pathParsed.siteId);
        if (pathParsed.subsiteId)
          qRow = qRow.eq("subsite_id", pathParsed.subsiteId);
        const { data: dbRow, error: loadErr } = await qRow.maybeSingle();
        if (loadErr && !isMissingTableError(loadErr))
          throw new Error(formatThrownError(loadErr));

        const mergedBase = await mergeAllPosMirrorsIntoSingleRow(
          tableName,
          decodedId,
          parsedPath,
          url,
          (dbRow as Record<string, unknown> | null) ?? null,
          rawBodyPath,
        );

        if (mergedBase || dbRow) {
          const incoming = payload as Record<string, unknown>;
          const inner =
            incoming.payload && typeof incoming.payload === "object"
              ? ({ ...incoming.payload } as Record<string, unknown>)
              : incoming;

          const basePayload =
            mergedBase?.payload && typeof mergedBase.payload === "object"
              ? ({ ...mergedBase.payload } as Record<string, unknown>)
              : dbRow?.payload && typeof dbRow.payload === "object"
                ? { ...(dbRow.payload as Record<string, unknown>) }
                : {};

          const mergedPayload = { ...basePayload, ...inner, id: decodedId };

          const row: Record<string, unknown> = {
            id: decodedId,
            ...scope,
            company_id:
              (scope as { company_id?: string }).company_id ??
              mergedBase?.company_id ??
              (dbRow as { company_id?: string } | null)?.company_id,
            site_id:
              (scope as { site_id?: string | null }).site_id ??
              mergedBase?.site_id ??
              (dbRow as { site_id?: string | null } | null)?.site_id ??
              null,
            subsite_id:
              (scope as { subsite_id?: string | null }).subsite_id ??
              mergedBase?.subsite_id ??
              (dbRow as { subsite_id?: string | null } | null)?.subsite_id ??
              null,
            payload: mergedPayload,
            created_at:
              (incoming.created_at as number | undefined) ??
              (dbRow as { created_at?: number } | null)?.created_at ??
              mergedBase?.created_at ??
              Date.now(),
            updated_at: Date.now(),
          };

          const conflict = TABLES_WITH_COMPOSITE_PK.get(tableName) || "id";
          const { data: upData, error: upErr } = await supabaseAdmin
            .from(tableName)
            .upsert(row, {
              onConflict: conflict,
            })
            .select();
          if (upErr && !isMissingTableError(upErr))
            throw new Error(formatThrownError(upErr));
          const firstRow =
            Array.isArray(upData) && upData.length ? upData[0] : row;
          return json({ ok: true, row: firstRow, id: decodedId });
        }
      }

      // settings_kv stores arbitrary payload under "payload" with key = legacy path
      if (tableName === "settings_kv") {
        const kvIdRaw = body.path || url.searchParams.get("path") || id;
        const kvId = kvIdRaw ? decodeURIComponent(String(kvIdRaw)) : "";
        if (!kvId)
          return json({ ok: false, error: "Missing settings path" }, 400);
        const parsed = parseLegacyPath(kvId);
        const row: Record<string, unknown> = {
          id: kvId,
          ...scope,
          company_id: (scope as any)?.company_id ?? parsed.companyId ?? null,
          site_id: (scope as any)?.site_id ?? parsed.siteId ?? null,
          subsite_id: (scope as any)?.subsite_id ?? parsed.subsiteId ?? null,
          payload: payload && typeof payload === "object" ? payload : {},
          updated_at: Date.now(),
        };
        if (!("created_at" in row)) row.created_at = Date.now();

        const { data, error } = await supabaseAdmin
          .from(tableName)
          .upsert(row, { onConflict: "id" })
          .select();
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        const firstRow = Array.isArray(data) && data.length ? data[0] : row;
        return json({ ok: true, row: firstRow, id: (firstRow as any)?.id });
      }

      if (PAYLOAD_JSON_TABLES.has(tableName)) {
        const row = MESSENGER_PAYLOAD_TABLES.has(tableName)
          ? await buildMessengerPayloadRow({
              tableName,
              body: body && typeof body === "object" ? body : {},
              scope,
              method,
              id,
            })
          : await buildPayloadJsonRow({
              tableName,
              body: body && typeof body === "object" ? body : {},
              scope,
              method,
              id,
            });
        const conflict = TABLES_WITH_COMPOSITE_PK.get(tableName) || "id";
        const { data, error } = await upsertPayloadJsonRow(
          tableName,
          row,
          conflict,
        );
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        const firstRow = Array.isArray(data) && data.length ? data[0] : row;
        const rowOut = flattenPayloadRow(firstRow);
        return json({
          ok: true,
          row: rowOut,
          id: (rowOut as { id?: string })?.id,
        });
      }

      if (VALUE_JSON_TABLES.has(tableName)) {
        const row = await buildValueJsonRow({
          tableName,
          body: body && typeof body === "object" ? body : {},
          scope,
          method,
          id,
        });
        const conflict = TABLES_WITH_COMPOSITE_PK.get(tableName) || "id";
        const { data, error } = await supabaseAdmin
          .from(tableName)
          .upsert(row, { onConflict: conflict })
          .select();
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        const firstRow = Array.isArray(data) && data.length ? data[0] : row;
        return json({
          ok: true,
          row: firstRow,
          id: (firstRow as { id?: string })?.id,
        });
      }

      // Finance / HR / payroll rows store the entity in jsonb `payload` only — never spread
      // fields like `actual` or `budgeted` onto the table (PGRST204 if column missing).
      if (
        PAYLOAD_JSON_TABLES.has(tableName) ||
        TABLES_WITH_BASE_PATH.has(tableName)
      ) {
        const row = await buildPayloadJsonRow({
          tableName,
          body: body && typeof body === "object" ? body : {},
          scope,
          method,
          id,
        });
        const conflict = TABLES_WITH_COMPOSITE_PK.get(tableName) || "id";
        const { data, error } = await upsertPayloadJsonRow(
          tableName,
          row,
          conflict,
        );
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        const firstRow = Array.isArray(data) && data.length ? data[0] : row;
        const rowOut = flattenPayloadRow(firstRow);
        return json({
          ok: true,
          row: rowOut,
          id: (rowOut as { id?: string })?.id,
        });
      }

      const row: Record<string, unknown> = {
        ...(id ? { id: decodeURIComponent(id) } : {}),
        ...scope,
        ...(payload && typeof payload === "object" ? payload : {}),
      };
      row.updated_at = Date.now();
      if (!("created_at" in row)) row.created_at = Date.now();

      const isMemberships = tableName === "company_user_memberships";
      const conflict = isMemberships
        ? "company_id,user_id"
        : TABLES_WITH_CODE_PK.has(tableName)
          ? "code"
          : TABLES_WITH_COMPOSITE_PK.get(tableName) || "id";
      const { data, error } = await supabaseAdmin
        .from(tableName)
        .upsert(row, { onConflict: conflict })
        .select();
      if (error && !isMissingTableError(error))
        throw new Error(formatThrownError(error));
      const firstRow = Array.isArray(data) && data.length ? data[0] : row;
      const rowOut = PAYLOAD_JSON_TABLES.has(tableName)
        ? flattenPayloadRow(firstRow)
        : firstRow;
      const returnedId = isMemberships
        ? `${(rowOut as any)?.company_id ?? ""}:${(rowOut as any)?.user_id ?? ""}`
        : TABLES_WITH_CODE_PK.has(tableName)
          ? (rowOut as any)?.code
          : (rowOut as any)?.id;
      return json({ ok: true, row: rowOut, id: returnedId });
    }

    if (method === "DELETE") {
      const isMemberships = tableName === "company_user_memberships";
      if (isMemberships) {
        const companyId = url.searchParams.get("companyId");
        const userId = url.searchParams.get("userId");
        if (!companyId || !userId) return json({ ok: true, success: true });
        const { error } = await supabaseAdmin
          .from(tableName)
          .delete()
          .eq("company_id", companyId)
          .eq("user_id", userId);
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        return json({ ok: true, success: true });
      }

      if (TABLES_WITH_COMPOSITE_PK.has(tableName)) {
        // Delete needs scope to avoid deleting another company's row with same id.
        const companyId = url.searchParams.get("companyId");
        const siteId = url.searchParams.get("siteId");
        if (!id) return json({ ok: true, success: true });
        let q = supabaseAdmin
          .from(tableName)
          .delete()
          .eq("id", decodeURIComponent(id));
        if (companyId) q = q.eq("company_id", companyId);
        if (siteId) q = q.eq("site_id", siteId);
        const { error } = await q;
        if (error && !isMissingTableError(error))
          throw new Error(formatThrownError(error));
        return json({ ok: true, success: true });
      }

      if (!id) return json({ ok: true, success: true });
      const { error } = await supabaseAdmin
        .from(tableName)
        .delete()
        .eq("id", decodeURIComponent(id));
      if (error && !isMissingTableError(error))
        throw new Error(formatThrownError(error));
      return json({ ok: true, success: true });
    }

    return json({ ok: false, error: "Method not allowed" }, 405);
  } catch (e) {
    const msg = formatThrownError(e);
    return json({ ok: false, error: msg }, httpStatusFromError(e));
  }
});
