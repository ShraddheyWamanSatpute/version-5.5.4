"use strict";
/**
 * HMRC OAuth + settings mirrored in public.hmrc_secret_settings (Supabase REST).
 * Uses ENC:* blobs compatible with firebase-functions hrCrypto/hmrcSecretsUtil.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.persistHmrcPgFields = exports.loadHmrcSettingsSecretsMerged = exports.secretsFromPgRow = exports.settingsFromPgRow = exports.resolveHmcrConfiguration = exports.findHmrcPostgresScope = exports.fetchHmrcPgRowSingle = exports.normHmrcSubsiteId = exports.normHmrcSiteId = void 0;
const admin_1 = require("./admin");
const hmrcPaths_1 = require("./hmrcPaths");
const supabaseMembership_1 = require("./supabaseMembership");
function normHmrcSiteId(siteId) {
    const s = String(siteId !== null && siteId !== void 0 ? siteId : "").trim();
    return s || "default";
}
exports.normHmrcSiteId = normHmrcSiteId;
function normHmrcSubsiteId(subsiteId) {
    const s = String(subsiteId !== null && subsiteId !== void 0 ? subsiteId : "").trim();
    return s || "default";
}
exports.normHmrcSubsiteId = normHmrcSubsiteId;
function postgresKeysForLevel(level, siteId, subsiteId) {
    if (level === "company")
        return { siteKey: "default", subsiteKey: "default" };
    if (level === "site")
        return { siteKey: normHmrcSiteId(siteId), subsiteKey: "default" };
    return { siteKey: normHmrcSiteId(siteId), subsiteKey: normHmrcSubsiteId(subsiteId) };
}
function rtdbPathIds(level, siteId, subsiteId) {
    if (level === "subsite")
        return { siteId: String(siteId || "").trim() || null, subsiteId: String(subsiteId || "").trim() || null };
    if (level === "site")
        return { siteId: String(siteId || "").trim() || null, subsiteId: null };
    return { siteId: null, subsiteId: null };
}
async function fetchHmrcPgRowSingle(companyId, siteKey, subsiteKey, level) {
    const params = new URLSearchParams({
        select: "*",
        company_id: `eq.${companyId}`,
        site_id: `eq.${siteKey}`,
        subsite_id: `eq.${subsiteKey}`,
        level: `eq.${level}`,
        limit: "1",
    });
    const rows = await (0, supabaseMembership_1.restGetRows)(`hmrc_secret_settings?${params.toString()}`);
    const row = Array.isArray(rows) && rows[0] ? rows[0] : null;
    return row !== null && row !== void 0 ? row : null;
}
exports.fetchHmrcPgRowSingle = fetchHmrcPgRowSingle;
/** Walk subsite → site → company; first existing Postgres row. */
async function findHmrcPostgresScope(companyId, siteId, subsiteId) {
    try {
        const s = normHmrcSiteId(siteId);
        const ss = normHmrcSubsiteId(subsiteId);
        const order = [];
        if (s !== "default" && ss !== "default")
            order.push({ level: "subsite", siteKey: s, subsiteKey: ss });
        if (s !== "default")
            order.push({ level: "site", siteKey: s, subsiteKey: "default" });
        order.push({ level: "company", siteKey: "default", subsiteKey: "default" });
        for (const o of order) {
            const row = await fetchHmrcPgRowSingle(companyId, o.siteKey, o.subsiteKey, o.level);
            if (row)
                return Object.assign(Object.assign({}, o), { row });
        }
    }
    catch (_a) {
        /* SUPABASE_* missing or network — fall through to RTDB detection */
    }
    return null;
}
exports.findHmrcPostgresScope = findHmrcPostgresScope;
async function resolveHmcrConfiguration(companyId, siteId, subsiteId) {
    const pg = await findHmrcPostgresScope(companyId, siteId, subsiteId);
    if (pg) {
        const ids = rtdbPathIds(pg.level, siteId, subsiteId);
        return {
            level: pg.level,
            pgRow: pg.row,
            postgresSiteKey: pg.siteKey,
            postgresSubsiteKey: pg.subsiteKey,
            rtdbSiteId: ids.siteId,
            rtdbSubsiteId: ids.subsiteId,
        };
    }
    const candidates = [];
    if (siteId && subsiteId)
        candidates.push({ level: "subsite", si: String(siteId), su: String(subsiteId) });
    if (siteId)
        candidates.push({ level: "site", si: String(siteId), su: null });
    candidates.push({ level: "company", si: null, su: null });
    for (const c of candidates) {
        const path = (0, hmrcPaths_1.getHMRCSettingsPath)({ companyId, siteId: c.si, subsiteId: c.su, level: c.level });
        const snap = await admin_1.db.ref(path).get();
        if (snap.exists()) {
            const keys = postgresKeysForLevel(c.level, c.si, c.su);
            return {
                level: c.level,
                pgRow: null,
                postgresSiteKey: keys.siteKey,
                postgresSubsiteKey: keys.subsiteKey,
                rtdbSiteId: rtdbPathIds(c.level, c.si, c.su).siteId,
                rtdbSubsiteId: rtdbPathIds(c.level, c.si, c.su).subsiteId,
            };
        }
    }
    return null;
}
exports.resolveHmcrConfiguration = resolveHmcrConfiguration;
function settingsFromPgRow(row) {
    var _a;
    const p = row && row.settings_payload && typeof row.settings_payload === "object" ? row.settings_payload : {};
    const out = Object.assign({}, p);
    const cid = String((_a = row === null || row === void 0 ? void 0 : row.client_id) !== null && _a !== void 0 ? _a : "").trim();
    if (cid)
        out.hmrcClientId = cid;
    if (typeof (row === null || row === void 0 ? void 0 : row.environment) === "string" && row.environment)
        out.hmrcEnvironment = row.environment;
    return out;
}
exports.settingsFromPgRow = settingsFromPgRow;
function secretsFromPgRow(row) {
    var _a, _b, _c, _d;
    if (!row)
        return {};
    return {
        hmrcClientSecret: (_a = row.client_secret_enc) !== null && _a !== void 0 ? _a : null,
        hmrcAccessToken: (_b = row.access_token_enc) !== null && _b !== void 0 ? _b : null,
        hmrcRefreshToken: (_c = row.refresh_token_enc) !== null && _c !== void 0 ? _c : null,
        hmrcTokenExpiry: typeof row.token_expiry === "number" ? row.token_expiry : 0,
        hmrcEnvironment: (_d = row.environment) !== null && _d !== void 0 ? _d : null,
    };
}
exports.secretsFromPgRow = secretsFromPgRow;
async function loadHmrcSettingsSecretsMerged(companyId, siteId, subsiteId) {
    const resolved = await resolveHmcrConfiguration(companyId, siteId, subsiteId);
    if (!resolved)
        return null;
    const pgSettings = resolved.pgRow ? settingsFromPgRow(resolved.pgRow) : {};
    const pgSecrets = resolved.pgRow ? secretsFromPgRow(resolved.pgRow) : {};
    const sPath = (0, hmrcPaths_1.getHMRCSettingsPath)({
        companyId,
        siteId: resolved.rtdbSiteId,
        subsiteId: resolved.rtdbSubsiteId,
        level: resolved.level,
    });
    const secretsPath = (0, hmrcPaths_1.getHMRCSecretsPath)({
        companyId,
        siteId: resolved.rtdbSiteId,
        subsiteId: resolved.rtdbSubsiteId,
        level: resolved.level,
    });
    const [stSnap, seSnap] = await Promise.all([admin_1.db.ref(sPath).get(), admin_1.db.ref(secretsPath).get()]);
    const rtSettings = (stSnap.val() || {}) || {};
    const rtSecrets = (seSnap.val() || {}) || {};
    return {
        level: resolved.level,
        settings: Object.assign(Object.assign({}, rtSettings), pgSettings),
        secrets: Object.assign(Object.assign({}, rtSecrets), pgSecrets),
    };
}
exports.loadHmrcSettingsSecretsMerged = loadHmrcSettingsSecretsMerged;
function omitUndefined(patch) {
    return Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
}
function mapSecretsToPgColumns(patch) {
    const out = {};
    if ("hmrcClientSecret" in patch)
        out.client_secret_enc = patch.hmrcClientSecret;
    if ("hmrcAccessToken" in patch)
        out.access_token_enc = patch.hmrcAccessToken;
    if ("hmrcRefreshToken" in patch)
        out.refresh_token_enc = patch.hmrcRefreshToken;
    if ("hmrcTokenExpiry" in patch)
        out.token_expiry = patch.hmrcTokenExpiry;
    if ("hmrcEnvironment" in patch)
        out.environment = patch.hmrcEnvironment;
    return out;
}
/** Upsert HMRC row at explicit scope using Postgres composite keys aligned with Edge. */
async function persistHmrcPgFields(companyId, level, patch, siteId, subsiteId) {
    var _a, _b;
    const { siteKey, subsiteKey } = postgresKeysForLevel(level, siteId, subsiteId);
    const now = Date.now();
    const row = await fetchHmrcPgRowSingle(companyId, siteKey, subsiteKey, level);
    const pgPatch = Object.assign(Object.assign({}, mapSecretsToPgColumns(patch)), { updated_at: now });
    if ("client_id" in patch || "hmrcClientId" in patch) {
        const cid = String((_b = (_a = patch.client_id) !== null && _a !== void 0 ? _a : patch.hmrcClientId) !== null && _b !== void 0 ? _b : "").trim();
        if (cid)
            pgPatch.client_id = cid;
    }
    if ("settings_payload" in patch && patch.settings_payload && typeof patch.settings_payload === "object") {
        pgPatch.settings_payload = patch.settings_payload;
    }
    if (!(row === null || row === void 0 ? void 0 : row.id)) {
        const merged = omitUndefined(Object.assign(Object.assign({}, pgPatch), { company_id: companyId, site_id: siteKey, subsite_id: subsiteKey, level, created_at: now, updated_at: now, settings_payload: pgPatch.settings_payload && typeof pgPatch.settings_payload === "object"
                ? pgPatch.settings_payload
                : {} }));
        await (0, supabaseMembership_1.restPost)("hmrc_secret_settings", merged);
        return;
    }
    delete pgPatch.created_at;
    await (0, supabaseMembership_1.restPatch)(`hmrc_secret_settings?id=eq.${encodeURIComponent(String(row.id))}`, omitUndefined(pgPatch));
}
exports.persistHmrcPgFields = persistHmrcPgFields;
//# sourceMappingURL=hmrcPostgresStore.js.map