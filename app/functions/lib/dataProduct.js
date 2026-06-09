"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleProductDataRequest = void 0;
const crypto_1 = require("crypto");
const lightspeedKSupabaseMirror_1 = require("./lightspeedKSupabaseMirror");
const squareKSupabaseMirror_1 = require("./squareKSupabaseMirror");
const posIntegrationEnabled_1 = require("./posIntegrationEnabled");
const supabaseMembership_1 = require("./supabaseMembership");
const json = (res, status, body) => {
    res.set("Cache-Control", "no-store");
    res.status(status).json(body);
};
const stripUndefinedDeep = (value) => {
    if (Array.isArray(value))
        return value.map(stripUndefinedDeep);
    if (value && typeof value === "object") {
        const out = {};
        for (const [key, child] of Object.entries(value)) {
            if (child === undefined)
                continue;
            out[key] = stripUndefinedDeep(child);
        }
        return out;
    }
    return value;
};
const normalizeBasePath = (raw) => String(raw || "").trim().replace(/\/+$/, "");
const parseScope = (rawBasePath) => {
    const basePath = normalizeBasePath(rawBasePath);
    const match = basePath.match(/^companies\/([^/]+)(?:\/sites\/([^/]+))?(?:\/subsites\/([^/]+))?(?:\/data\/[^/]+)?$/i);
    if (!match) {
        throw Object.assign(new Error("Invalid product basePath"), { status: 400 });
    }
    return {
        companyId: match[1],
        siteId: match[2] || null,
        subsiteId: match[3] || null,
        basePath,
    };
};
const getSupabaseConfig = () => {
    const url = String(process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
    const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
    if (!url || !serviceRoleKey) {
        throw Object.assign(new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for Product provider"), { status: 500 });
    }
    return { url, serviceRoleKey };
};
const supabaseRequest = async (path, init) => {
    const { url, serviceRoleKey } = getSupabaseConfig();
    const res = await fetch(`${url}/rest/v1/${path}`, Object.assign(Object.assign({}, init), { headers: Object.assign({ apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, Accept: "application/json", "Content-Type": "application/json" }, ((init === null || init === void 0 ? void 0 : init.headers) || {})) }));
    if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw Object.assign(new Error(text || `Supabase request failed (${res.status})`), { status: 502 });
    }
    const text = await res.text().catch(() => "");
    return text ? JSON.parse(text) : null;
};
const getSingleRow = async (table, filters) => {
    const params = new URLSearchParams();
    params.set("select", "*");
    params.set("limit", "1");
    for (const [key, value] of Object.entries(filters)) {
        params.set(key, `eq.${value}`);
    }
    const rows = (await supabaseRequest(`${table}?${params.toString()}`, { method: "GET" }));
    return (rows === null || rows === void 0 ? void 0 : rows[0]) || null;
};
const listRows = async (table, basePath) => {
    const params = new URLSearchParams();
    params.set("base_path", `eq.${basePath}`);
    params.set("select", "id,payload");
    params.set("order", "created_at.asc");
    const rows = (await supabaseRequest(`${table}?${params.toString()}`, { method: "GET" }));
    return (rows || []).map((row) => (Object.assign(Object.assign({}, ((row === null || row === void 0 ? void 0 : row.payload) || {})), { id: row === null || row === void 0 ? void 0 : row.id })));
};
const insertRow = async (table, row) => {
    const rows = (await supabaseRequest(`${table}`, {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(row),
    }));
    return (rows === null || rows === void 0 ? void 0 : rows[0]) || null;
};
const patchRow = async (table, filters, patch) => {
    const params = new URLSearchParams();
    params.set("select", "*");
    for (const [key, value] of Object.entries(filters)) {
        params.set(key, `eq.${value}`);
    }
    const rows = (await supabaseRequest(`${table}?${params.toString()}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(stripUndefinedDeep(patch)),
    }));
    return (rows === null || rows === void 0 ? void 0 : rows[0]) || null;
};
const deleteRow = async (table, filters) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
        params.set(key, `eq.${value}`);
    }
    await supabaseRequest(`${table}?${params.toString()}`, {
        method: "DELETE",
        headers: { Prefer: "return=minimal" },
    });
};
const createRow = (scope, id, payload) => {
    const cleaned = stripUndefinedDeep(payload);
    return {
        id,
        company_id: scope.companyId,
        site_id: scope.siteId,
        subsite_id: scope.subsiteId,
        base_path: scope.basePath,
        name: String((cleaned === null || cleaned === void 0 ? void 0 : cleaned.name) || id),
        code: (cleaned === null || cleaned === void 0 ? void 0 : cleaned.sku) || (cleaned === null || cleaned === void 0 ? void 0 : cleaned.barcode) || null,
        status: (cleaned === null || cleaned === void 0 ? void 0 : cleaned.active) === false ? "inactive" : "active",
        payload: Object.assign(Object.assign({}, cleaned), { id }),
        created_at: Date.parse((cleaned === null || cleaned === void 0 ? void 0 : cleaned.createdAt) || new Date().toISOString()),
        updated_at: Date.now(),
    };
};
const upsertEntity = async (table, scope, id, payload) => {
    const existing = await getSingleRow(table, { id, base_path: scope.basePath });
    const row = createRow(scope, id, Object.assign(Object.assign(Object.assign({}, ((existing === null || existing === void 0 ? void 0 : existing.payload) || {})), payload), { id }));
    if (!existing)
        await insertRow(table, row);
    else
        await patchRow(table, { id, base_path: scope.basePath }, row);
    return Object.assign(Object.assign({}, (row.payload || {})), { id });
};
async function listProductsMergedWithPosMirrors(scope) {
    const locals = await listRows("app_products", scope.basePath);
    const { site_key, subsite_key } = (0, lightspeedKSupabaseMirror_1.lsScopeKey)(scope.siteId, scope.subsiteId);
    const [lsOn, sqOn] = await Promise.all([
        (0, posIntegrationEnabled_1.isPosIntegrationEnabled)("lightspeed", scope.companyId, scope.siteId, scope.subsiteId),
        (0, posIntegrationEnabled_1.isPosIntegrationEnabled)("square", scope.companyId, scope.siteId, scope.subsiteId),
    ]);
    const lsMap = lsOn ? await (0, lightspeedKSupabaseMirror_1.fetchLightspeedStockProductMap)(scope.companyId, site_key, subsite_key) : {};
    const sqMap = sqOn ? await (0, squareKSupabaseMirror_1.fetchSquareStockProductMap)(scope.companyId, site_key, subsite_key) : {};
    const byId = new Map();
    for (const r of locals)
        byId.set(String(r.id), Object.assign({}, r));
    for (const [pid, payload] of Object.entries(lsMap)) {
        const id = String(pid);
        const prev = byId.get(id) || {};
        byId.set(id, Object.assign(Object.assign(Object.assign({}, prev), payload), { id }));
    }
    for (const [pid, payload] of Object.entries(sqMap)) {
        const id = String(pid);
        const prev = byId.get(id) || {};
        byId.set(id, Object.assign(Object.assign(Object.assign({}, prev), payload), { id }));
    }
    return Array.from(byId.values());
}
async function getSingleProductMergedWithPosMirrors(scope, productId) {
    const local = await getSingleRow("app_products", { id: productId, base_path: scope.basePath });
    const localFlat = local ? Object.assign(Object.assign({}, (local.payload || {})), { id: productId }) : null;
    const { site_key, subsite_key } = (0, lightspeedKSupabaseMirror_1.lsScopeKey)(scope.siteId, scope.subsiteId);
    const [lsOn, sqOn] = await Promise.all([
        (0, posIntegrationEnabled_1.isPosIntegrationEnabled)("lightspeed", scope.companyId, scope.siteId, scope.subsiteId),
        (0, posIntegrationEnabled_1.isPosIntegrationEnabled)("square", scope.companyId, scope.siteId, scope.subsiteId),
    ]);
    const lsMap = lsOn ? await (0, lightspeedKSupabaseMirror_1.fetchLightspeedStockProductMap)(scope.companyId, site_key, subsite_key) : {};
    const sqMap = sqOn ? await (0, squareKSupabaseMirror_1.fetchSquareStockProductMap)(scope.companyId, site_key, subsite_key) : {};
    const lsPayload = lsMap[productId];
    const sqPayload = sqMap[productId];
    if (!localFlat && !lsPayload && !sqPayload)
        return null;
    if (!localFlat)
        return Object.assign(Object.assign(Object.assign({}, lsPayload), sqPayload), { id: productId });
    return Object.assign(Object.assign(Object.assign(Object.assign({}, localFlat), lsPayload), sqPayload), { id: productId });
}
const handleProductDataRequest = async ({ req, res, path, body, user }) => {
    var _a;
    const method = String(req.method || "GET").toUpperCase();
    const pathname = String(path || "").replace(/\/+$/, "");
    const send = (status, payload) => json(res, status, payload);
    const getQuery = (name) => { var _a; return String(((_a = req.query) === null || _a === void 0 ? void 0 : _a[name]) || "").trim(); };
    const entityMap = {
        products: "app_products",
        productCategories: "app_product_categories",
    };
    const listMatch = pathname.match(/^\/data\/product\/(products|productCategories)$/);
    if (listMatch && method === "GET") {
        const scope = parseScope(getQuery("basePath"));
        await (0, supabaseMembership_1.assertCompanyMembership)(user.uid, scope.companyId);
        const key = listMatch[1];
        const rows = key === "products" ? await listProductsMergedWithPosMirrors(scope) : await listRows(entityMap[key], scope.basePath);
        send(200, { ok: true, rows });
        return;
    }
    if (listMatch && method === "POST") {
        const scope = parseScope(String((body === null || body === void 0 ? void 0 : body.basePath) || ""));
        await (0, supabaseMembership_1.assertCompanyMembership)(user.uid, scope.companyId);
        const table = entityMap[listMatch[1]];
        const id = String(((_a = body === null || body === void 0 ? void 0 : body.data) === null || _a === void 0 ? void 0 : _a.id) || (0, crypto_1.randomUUID)());
        const row = await upsertEntity(table, scope, id, (body === null || body === void 0 ? void 0 : body.data) || {});
        send(200, { ok: true, id, row });
        return;
    }
    const itemMatch = pathname.match(/^\/data\/product\/(products|productCategories)\/([^/]+)$/);
    if (itemMatch && method === "GET") {
        const scope = parseScope(getQuery("basePath"));
        await (0, supabaseMembership_1.assertCompanyMembership)(user.uid, scope.companyId);
        const key = itemMatch[1];
        const entityId = decodeURIComponent(itemMatch[2]);
        const table = entityMap[key];
        if (key === "products") {
            const row = await getSingleProductMergedWithPosMirrors(scope, entityId);
            send(200, { ok: true, row });
            return;
        }
        const raw = await getSingleRow(table, { id: entityId, base_path: scope.basePath });
        send(200, {
            ok: true,
            row: raw ? Object.assign(Object.assign({}, (raw.payload || {})), { id: entityId }) : null,
        });
        return;
    }
    if (itemMatch && method === "PATCH") {
        const scope = parseScope(String((body === null || body === void 0 ? void 0 : body.basePath) || ""));
        await (0, supabaseMembership_1.assertCompanyMembership)(user.uid, scope.companyId);
        const key = itemMatch[1];
        const table = entityMap[key];
        const id = decodeURIComponent(itemMatch[2]);
        const updates = (body === null || body === void 0 ? void 0 : body.updates) || {};
        if (key === "products") {
            const current = await getSingleProductMergedWithPosMirrors(scope, id);
            if (!current)
                throw Object.assign(new Error("Product not found"), { status: 404 });
            const row = await upsertEntity(table, scope, id, Object.assign(Object.assign(Object.assign({}, current), updates), { id }));
            send(200, { ok: true, row });
            return;
        }
        const row = await upsertEntity(table, scope, id, updates);
        send(200, { ok: true, row });
        return;
    }
    if (itemMatch && method === "DELETE") {
        const scope = parseScope(getQuery("basePath"));
        await (0, supabaseMembership_1.assertCompanyMembership)(user.uid, scope.companyId);
        const table = entityMap[itemMatch[1]];
        const id = decodeURIComponent(itemMatch[2]);
        await deleteRow(table, { id, base_path: scope.basePath });
        send(200, { ok: true });
        return;
    }
    throw Object.assign(new Error("Not found"), { status: 404 });
};
exports.handleProductDataRequest = handleProductDataRequest;
//# sourceMappingURL=dataProduct.js.map