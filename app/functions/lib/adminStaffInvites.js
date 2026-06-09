"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.claimAdminInvite = exports.createAdminInvite = void 0;
const https_1 = require("firebase-functions/v2/https");
const admin_1 = require("./admin");
const auth_1 = require("firebase-admin/auth");
const supabaseMembership_1 = require("./supabaseMembership");
function nowMs() {
    return Date.now();
}
function toBool(value) {
    return Boolean(value);
}
function buildAllowedPages(pages) {
    const viewer = toBool(pages.viewer);
    const crm = toBool(pages.crm);
    const tasks = toBool(pages.tasks);
    return {
        dashboard: true,
        profile: true,
        viewer,
        companyViewer: viewer,
        calendar: toBool(pages.calendar),
        integrations: toBool(pages.integrations),
        crm,
        clients: crm || toBool(pages.clients),
        contracts: crm || toBool(pages.contracts),
        qr: crm || toBool(pages.qr),
        tasks,
        projects: tasks || toBool(pages.projects),
        notes: tasks || toBool(pages.notes),
        social: toBool(pages.social),
        content: toBool(pages.content),
        marketing: toBool(pages.marketing),
        email: toBool(pages.email),
        referrals: toBool(pages.referrals),
        analytics: toBool(pages.analytics),
        createCompany: toBool(pages.createCompany),
        createAdmin: toBool(pages.createAdmin),
        staff: toBool(pages.staff),
        ops: toBool(pages.ops),
    };
}
async function requireUser(req) {
    var _a;
    const authHeader = String(((_a = req.headers) === null || _a === void 0 ? void 0 : _a.authorization) || "");
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : "";
    if (!token)
        throw new Error("Missing Authorization Bearer token");
    const decoded = await (0, auth_1.getAuth)().verifyIdToken(token);
    return decoded;
}
async function isSuperAdmin(uid) {
    const row = await (0, supabaseMembership_1.getIntegrationStaffRecord)(uid);
    return Boolean(row === null || row === void 0 ? void 0 : row.is_super_admin);
}
exports.createAdminInvite = (0, https_1.onRequest)({ cors: true }, async (req, res) => {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k;
    try {
        if (req.method === "OPTIONS") {
            res.status(204).send("");
            return;
        }
        if (req.method !== "POST") {
            res.status(405).json({ success: false, error: "Method not allowed" });
            return;
        }
        const decoded = await requireUser(req);
        const uid = decoded.uid;
        const ok = await isSuperAdmin(uid);
        if (!ok) {
            res.status(403).json({ success: false, error: "Not authorized" });
            return;
        }
        const email = String(((_a = req.body) === null || _a === void 0 ? void 0 : _a.email) || "").trim().toLowerCase();
        const pages = (((_b = req.body) === null || _b === void 0 ? void 0 : _b.pages) || {});
        const opsPerms = (((_c = req.body) === null || _c === void 0 ? void 0 : _c.opsPerms) || {});
        const accountType = String(((_d = req.body) === null || _d === void 0 ? void 0 : _d.accountType) || ((_e = req.body) === null || _e === void 0 ? void 0 : _e.role) || "").trim().toLowerCase() === "owner" || Boolean((_f = req.body) === null || _f === void 0 ? void 0 : _f.isOwner)
            ? "owner"
            : "staff";
        const isOwner = accountType === "owner";
        const positionId = String(((_g = req.body) === null || _g === void 0 ? void 0 : _g.positionId) || "").trim();
        const position = String(((_h = req.body) === null || _h === void 0 ? void 0 : _h.position) || (isOwner ? "Owner" : "")).trim();
        const expiresInHours = Number(((_j = req.body) === null || _j === void 0 ? void 0 : _j.expiresInHours) || 168); // default 7 days
        const appOrigin = String(((_k = req.body) === null || _k === void 0 ? void 0 : _k.appOrigin) || req.headers.origin || "").trim();
        if (!email) {
            res.status(400).json({ success: false, error: "email is required" });
            return;
        }
        const allowedPages = buildAllowedPages(pages);
        const inviteRef = admin_1.db.ref("admin/staffInvites").push();
        const inviteId = inviteRef.key;
        const createdAt = nowMs();
        const expiresAt = createdAt + Math.max(1, expiresInHours) * 60 * 60 * 1000;
        await inviteRef.set(Object.assign(Object.assign({ inviteId,
            email,
            accountType, role: accountType, isOwner }, (isOwner ? { isAdmin: true } : {})), { positionId,
            position, pages: allowedPages, opsPerms: {
                request: Boolean(opsPerms === null || opsPerms === void 0 ? void 0 : opsPerms.request),
                approveTest: Boolean(opsPerms === null || opsPerms === void 0 ? void 0 : opsPerms.approveTest),
                approveProd: Boolean(opsPerms === null || opsPerms === void 0 ? void 0 : opsPerms.approveProd),
                process: Boolean(opsPerms === null || opsPerms === void 0 ? void 0 : opsPerms.process),
                syncProviders: Boolean(opsPerms === null || opsPerms === void 0 ? void 0 : opsPerms.syncProviders),
                manageAuthEmails: Boolean(opsPerms === null || opsPerms === void 0 ? void 0 : opsPerms.manageAuthEmails),
            }, createdAt, createdBy: uid, expiresAt, claimed: false }));
        const link = appOrigin ? `${appOrigin.replace(/\/$/, "")}/AdminInvite/${inviteId}` : `/AdminInvite/${inviteId}`;
        res.json({ success: true, inviteId, link, expiresAt });
    }
    catch (e) {
        console.error("createAdminInvite error", e);
        res.status(500).json({ success: false, error: e.message || "Unknown error" });
    }
});
exports.claimAdminInvite = (0, https_1.onRequest)({ cors: true }, async (req, res) => {
    var _a;
    try {
        if (req.method === "OPTIONS") {
            res.status(204).send("");
            return;
        }
        if (req.method !== "POST") {
            res.status(405).json({ success: false, error: "Method not allowed" });
            return;
        }
        const decoded = await requireUser(req);
        const uid = decoded.uid;
        const userEmail = String(decoded.email || "").toLowerCase();
        const inviteId = String(((_a = req.body) === null || _a === void 0 ? void 0 : _a.inviteId) || "").trim();
        if (!inviteId) {
            res.status(400).json({ success: false, error: "inviteId is required" });
            return;
        }
        const inviteRef = admin_1.db.ref(`admin/staffInvites/${inviteId}`);
        const inviteSnap = await inviteRef.get();
        if (!inviteSnap.exists()) {
            res.status(404).json({ success: false, error: "Invite not found" });
            return;
        }
        const invite = inviteSnap.val() || {};
        if (invite.claimed) {
            res.status(409).json({ success: false, error: "Invite already claimed" });
            return;
        }
        if (invite.expiresAt && nowMs() > Number(invite.expiresAt)) {
            res.status(410).json({ success: false, error: "Invite expired" });
            return;
        }
        if (invite.email && userEmail && String(invite.email).toLowerCase() !== userEmail) {
            res.status(403).json({ success: false, error: "Invite email does not match signed-in user" });
            return;
        }
        const pages = invite.pages || {};
        const opsPerms = invite.opsPerms || {};
        const accountType = String(invite.accountType || invite.role || "").trim().toLowerCase() === "owner" || Boolean(invite.isOwner)
            ? "owner"
            : "staff";
        const isOwner = accountType === "owner";
        const adminStaff = {
            active: true,
            accountType,
            role: accountType,
            isOwner,
            positionId: String(invite.positionId || ""),
            position: String(invite.position || (isOwner ? "Owner" : "")),
            pages,
            permissions: {
                ops: opsPerms,
            },
            joinedAt: nowMs(),
            inviteId,
        };
        await admin_1.db.ref(`users/${uid}/adminStaff`).set(adminStaff);
        if (isOwner)
            await admin_1.db.ref(`users/${uid}`).update({ isAdmin: true });
        await admin_1.db.ref(`admin/staff/${uid}`).set(Object.assign(Object.assign({ uid, email: userEmail || invite.email || "", accountType, role: accountType, isOwner }, (isOwner ? { isAdmin: true } : {})), { positionId: String(invite.positionId || ""), position: String(invite.position || (isOwner ? "Owner" : "")), pages, permissions: {
                ops: opsPerms,
            }, active: true, joinedAt: nowMs() }));
        try {
            await (0, supabaseMembership_1.upsertIntegrationStaffUser)({
                user_uid: uid,
                is_super_admin: isOwner,
                staff_active: true,
                staff_payload: { adminStaff },
            });
        }
        catch (syncErr) {
            console.error("claimAdminInvite: integration_staff_users upsert failed", (syncErr === null || syncErr === void 0 ? void 0 : syncErr.message) || syncErr);
        }
        await inviteRef.update({
            claimed: true,
            claimedAt: nowMs(),
            claimedBy: uid,
        });
        res.json({ success: true });
    }
    catch (e) {
        console.error("claimAdminInvite error", e);
        res.status(500).json({ success: false, error: e.message || "Unknown error" });
    }
});
//# sourceMappingURL=adminStaffInvites.js.map