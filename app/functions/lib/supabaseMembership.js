"use strict";
/**
 * Company access via Postgres (Supabase REST), replacing RTDB
 * users/{uid}/companies/{companyId} checks in Cloud Functions.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.membershipWithPlatformSupport = exports.assertCompanyMemberOrIntegrationsSupport = exports.isIntegrationsSupportActor = exports.hasIntegrationStaffElevatedAccess = exports.upsertIntegrationStaffUser = exports.getIntegrationStaffRecord = exports.userSharesCompany = exports.getCompanyMembershipRole = exports.assertCompanyMembership = exports.hasCompanyMembership = exports.listUserMembershipCompanyIds = exports.restUpsertMerge = exports.restPost = exports.restPatch = exports.restGetRows = void 0;
function restConfig() {
    const baseUrl = String(process.env.SUPABASE_URL || "")
        .trim()
        .replace(/\/+$/, "");
    const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
    if (!baseUrl || !key) {
        throw Object.assign(new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY"), { status: 500 });
    }
    return {
        baseUrl,
        headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            Accept: "application/json",
            "Content-Type": "application/json",
        },
    };
}
async function restGetRows(pathAndQuery) {
    const { baseUrl, headers } = restConfig();
    const res = await fetch(`${baseUrl}/rest/v1/${pathAndQuery}`, { method: "GET", headers });
    const text = await res.text().catch(() => "");
    if (!res.ok) {
        throw Object.assign(new Error(text || `Supabase REST ${res.status}`), { status: 502 });
    }
    return text ? JSON.parse(text) : [];
}
exports.restGetRows = restGetRows;
async function restPatch(pathAndQuery, patch) {
    const { baseUrl, headers } = restConfig();
    const res = await fetch(`${baseUrl}/rest/v1/${pathAndQuery}`, {
        method: "PATCH",
        headers: Object.assign(Object.assign({}, headers), { Prefer: "return=minimal" }),
        body: JSON.stringify(patch),
    });
    const text = await res.text().catch(() => "");
    if (!res.ok) {
        throw Object.assign(new Error(text || `Supabase REST PATCH ${res.status}`), { status: 502 });
    }
}
exports.restPatch = restPatch;
async function restPost(pathOnly, body) {
    const { baseUrl, headers } = restConfig();
    const res = await fetch(`${baseUrl}/rest/v1/${pathOnly}`, {
        method: "POST",
        headers: Object.assign(Object.assign({}, headers), { Prefer: "return=minimal" }),
        body: JSON.stringify(body),
    });
    const text = await res.text().catch(() => "");
    if (!res.ok) {
        throw Object.assign(new Error(text || `Supabase REST POST ${res.status}`), { status: 502 });
    }
}
exports.restPost = restPost;
/** POST with merge on unique constraint (e.g. composite PK upsert). */
async function restUpsertMerge(table, onConflictColumnsCsv, row) {
    const { baseUrl, headers } = restConfig();
    const q = `?on_conflict=${encodeURIComponent(onConflictColumnsCsv)}`;
    const res = await fetch(`${baseUrl}/rest/v1/${table}${q}`, {
        method: "POST",
        headers: Object.assign(Object.assign({}, headers), { Prefer: "resolution=merge-duplicates,return=minimal" }),
        body: JSON.stringify(row),
    });
    const text = await res.text().catch(() => "");
    if (!res.ok) {
        throw Object.assign(new Error(text || `Supabase REST UPSERT ${res.status}`), { status: 502 });
    }
}
exports.restUpsertMerge = restUpsertMerge;
/** Distinct company IDs the user belongs to (Postgres source of truth for membership listing). */
async function listUserMembershipCompanyIds(uid) {
    var _a;
    if (!uid)
        return [];
    const params = new URLSearchParams({
        select: "company_id",
        user_id: `eq.${uid}`,
    });
    const rows = await restGetRows(`company_user_memberships?${params.toString()}`);
    const ids = new Set();
    for (const r of rows || []) {
        const id = String((_a = r === null || r === void 0 ? void 0 : r.company_id) !== null && _a !== void 0 ? _a : "").trim();
        if (id)
            ids.add(id);
    }
    return [...ids];
}
exports.listUserMembershipCompanyIds = listUserMembershipCompanyIds;
/** True if this user has a row in company_user_memberships for the company. */
async function hasCompanyMembership(uid, companyId) {
    if (!uid || !companyId)
        return false;
    const params = new URLSearchParams({
        select: "company_id",
        company_id: `eq.${companyId}`,
        user_id: `eq.${uid}`,
        limit: "1",
    });
    const rows = await restGetRows(`company_user_memberships?${params.toString()}`);
    return Array.isArray(rows) && rows.length > 0;
}
exports.hasCompanyMembership = hasCompanyMembership;
async function assertCompanyMembership(uid, companyId) {
    const ok = await hasCompanyMembership(uid, companyId);
    if (!ok)
        throw Object.assign(new Error("Forbidden"), { status: 403 });
}
exports.assertCompanyMembership = assertCompanyMembership;
/** Role column from memberships, if present. */
async function getCompanyMembershipRole(uid, companyId) {
    var _a, _b, _c;
    if (!uid || !companyId)
        return undefined;
    const params = new URLSearchParams({
        select: "role,data",
        company_id: `eq.${companyId}`,
        user_id: `eq.${uid}`,
        limit: "1",
    });
    const rows = await restGetRows(`company_user_memberships?${params.toString()}`);
    const row = Array.isArray(rows) && rows[0] ? rows[0] : null;
    if (!row)
        return undefined;
    const d = row.data && typeof row.data === "object" ? row.data : {};
    const accountRole = (_a = d.accountRole) !== null && _a !== void 0 ? _a : d.account_role;
    if (typeof accountRole === "string" && accountRole.trim())
        return accountRole.trim();
    if (typeof row.role === "string" && row.role.trim())
        return row.role.trim();
    const r = (_c = (_b = d.role) !== null && _b !== void 0 ? _b : d.userPermission) !== null && _c !== void 0 ? _c : d.user_permission;
    return typeof r === "string" && r.trim() ? r.trim() : undefined;
}
exports.getCompanyMembershipRole = getCompanyMembershipRole;
async function userSharesCompany(actorUid, targetUid) {
    if (actorUid === targetUid)
        return true;
    async function idsFor(uid) {
        const params = new URLSearchParams({
            select: "company_id",
            user_id: `eq.${uid}`,
        });
        const rows = await restGetRows(`company_user_memberships?${params.toString()}`);
        const set = new Set();
        for (const row of rows || []) {
            const id = (row === null || row === void 0 ? void 0 : row.company_id) != null ? String(row.company_id) : "";
            if (id)
                set.add(id);
        }
        return set;
    }
    const [actor, target] = await Promise.all([idsFor(actorUid), idsFor(targetUid)]);
    for (const id of target) {
        if (actor.has(id))
            return true;
    }
    return false;
}
exports.userSharesCompany = userSharesCompany;
/** Load integration staff row, or null. Used instead of RTDB users/{uid} for ops / integrations gates. */
async function getIntegrationStaffRecord(uid) {
    if (!uid)
        return null;
    const params = new URLSearchParams({
        select: "is_super_admin,staff_active,staff_payload",
        user_uid: `eq.${uid}`,
        limit: "1",
    });
    try {
        const rows = await restGetRows(`integration_staff_users?${params.toString()}`);
        const raw = Array.isArray(rows) && rows[0] ? rows[0] : null;
        if (!raw)
            return null;
        const sp = raw.staff_payload && typeof raw.staff_payload === "object" ? raw.staff_payload : {};
        return {
            is_super_admin: Boolean(raw.is_super_admin),
            staff_active: Boolean(raw.staff_active),
            staff_payload: sp,
        };
    }
    catch (_a) {
        return null;
    }
}
exports.getIntegrationStaffRecord = getIntegrationStaffRecord;
/** Upserts integration_staff_users (primary key user_uid). Used when admin staff RTDB profiles are written. */
async function upsertIntegrationStaffUser(input) {
    const uid = String(input.user_uid || "").trim();
    if (!uid)
        return;
    const { baseUrl, headers } = restConfig();
    const row = {
        user_uid: uid,
        is_super_admin: Boolean(input.is_super_admin),
        staff_active: Boolean(input.staff_active),
        staff_payload: input.staff_payload && typeof input.staff_payload === "object" ? input.staff_payload : {},
    };
    const res = await fetch(`${baseUrl}/rest/v1/integration_staff_users?on_conflict=user_uid`, {
        method: "POST",
        headers: Object.assign(Object.assign({}, headers), { Prefer: "resolution=merge-duplicates,return=minimal" }),
        body: JSON.stringify(row),
    });
    const text = await res.text().catch(() => "");
    if (!res.ok) {
        throw Object.assign(new Error(text || `Supabase REST upsert ${res.status}`), { status: 502 });
    }
}
exports.upsertIntegrationStaffUser = upsertIntegrationStaffUser;
function hasIntegrationsPageFromPayload(staffPayload) {
    var _a, _b, _c;
    const adminStaff = staffPayload === null || staffPayload === void 0 ? void 0 : staffPayload.adminStaff;
    if (adminStaff && typeof adminStaff === "object") {
        if (adminStaff.active === false)
            return false;
        const pages = (_c = (_a = adminStaff.pages) !== null && _a !== void 0 ? _a : (_b = adminStaff.permissions) === null || _b === void 0 ? void 0 : _b.pages) !== null && _c !== void 0 ? _c : adminStaff.permissions;
        if (Array.isArray(pages))
            return pages.includes("integrations");
        if (pages && typeof pages === "object") {
            const v = pages.integrations;
            if (typeof v === "boolean")
                return v;
            if (v && typeof v === "object" && typeof v.view === "boolean")
                return Boolean(v.view);
        }
    }
    return false;
}
/** Platform operator mirrored in Postgres: super-admin or any active integration_staff_users row (replaces loose RTDB isAdmin/adminStaff.active for migration paths). */
async function hasIntegrationStaffElevatedAccess(uid) {
    const row = await getIntegrationStaffRecord(uid);
    if (!row)
        return false;
    if (row.is_super_admin)
        return true;
    return Boolean(row.staff_active);
}
exports.hasIntegrationStaffElevatedAccess = hasIntegrationStaffElevatedAccess;
/** Mirrors Edge function integration_staff_users gate (Firebase uid in user_uid). */
async function isIntegrationsSupportActor(uid) {
    const row = await getIntegrationStaffRecord(uid);
    if (!row)
        return false;
    if (row.is_super_admin)
        return true;
    if (row.staff_active && hasIntegrationsPageFromPayload(row.staff_payload))
        return true;
    return false;
}
exports.isIntegrationsSupportActor = isIntegrationsSupportActor;
/** Global integrations/support actor OR member of company (Lightspeed OAuth, etc.). */
async function assertCompanyMemberOrIntegrationsSupport(uid, companyId) {
    if (await isIntegrationsSupportActor(uid))
        return;
    await assertCompanyMembership(uid, companyId);
}
exports.assertCompanyMemberOrIntegrationsSupport = assertCompanyMemberOrIntegrationsSupport;
/** For callable routes that previously used RTDB global admin + company membership (HMRC, mailbox, etc.). */
async function membershipWithPlatformSupport(uid, companyId) {
    const role = await getCompanyMembershipRole(uid, companyId);
    if (await isIntegrationsSupportActor(uid))
        return { role, isAdmin: true, isAdminStaff: true };
    if (await hasCompanyMembership(uid, companyId))
        return { role, isAdmin: false, isAdminStaff: false };
    const err = new Error("Forbidden");
    err.status = 403;
    throw err;
}
exports.membershipWithPlatformSupport = membershipWithPlatformSupport;
//# sourceMappingURL=supabaseMembership.js.map