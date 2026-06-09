"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bootstrapAdmin = void 0;
const https_1 = require("firebase-functions/v2/https");
const auth_1 = require("firebase-admin/auth");
const keys_1 = require("./keys");
const supabaseMembership_1 = require("./supabaseMembership");
function isEmulator() {
    return Boolean(process.env.FUNCTIONS_EMULATOR) || Boolean(process.env.FIREBASE_EMULATOR_HUB);
}
function json(res, status, body) {
    res.status(status).set("Content-Type", "application/json").send(JSON.stringify(body));
}
function founderAdminStaff(now) {
    return {
        active: true,
        accountType: "owner",
        role: "Founder",
        accountRole: "founder",
        isOwner: true,
        positionId: "founder",
        position: "Founder",
        pages: {
            dashboard: true,
            viewer: true,
            crm: true,
            tasks: true,
            email: true,
            calendar: true,
            analytics: true,
            marketing: true,
            staff: true,
            profile: true,
            ops: true,
            reports: true,
        },
        permissions: {
            ops: {
                request: true,
                approveTest: true,
                approveProd: true,
                process: true,
                syncProviders: true,
                manageAuthEmails: true,
            },
        },
        joinedAt: now,
        updatedAt: now,
        source: "admin-bootstrap",
    };
}
exports.bootstrapAdmin = (0, https_1.onRequest)({ cors: true }, async (req, res) => {
    var _a, _b;
    if (req.method === "OPTIONS") {
        res.status(204).send("");
        return;
    }
    if (req.method !== "POST") {
        json(res, 405, { success: false, error: "Method not allowed" });
        return;
    }
    const body = (req.body || {});
    const mode = String(body.mode || "");
    const enabledByKey = Boolean((_a = keys_1.FUNCTION_KEYS === null || keys_1.FUNCTION_KEYS === void 0 ? void 0 : keys_1.FUNCTION_KEYS.adminBootstrap) === null || _a === void 0 ? void 0 : _a.enabled) &&
        String(body.bootstrapKey || "") === String(((_b = keys_1.FUNCTION_KEYS === null || keys_1.FUNCTION_KEYS === void 0 ? void 0 : keys_1.FUNCTION_KEYS.adminBootstrap) === null || _b === void 0 ? void 0 : _b.key) || "");
    if (!isEmulator() && !enabledByKey) {
        json(res, 403, { success: false, error: "Admin bootstrap is disabled." });
        return;
    }
    if (mode !== "create" && mode !== "promote") {
        json(res, 400, { success: false, error: "Invalid mode. Use 'create' or 'promote'." });
        return;
    }
    try {
        const adminAuth = (0, auth_1.getAuth)();
        const now = Date.now();
        let userRecord;
        let passwordEcho;
        let promotedFrom = "auth";
        if (mode === "create") {
            const email = String(body.email || "").trim().toLowerCase();
            const password = String(body.password || "");
            const displayName = String(body.displayName || "Test Admin").trim();
            if (!email || !password) {
                json(res, 400, { success: false, error: "email and password are required for create." });
                return;
            }
            userRecord = await adminAuth.createUser({
                email,
                password,
                displayName,
                emailVerified: true,
            });
            passwordEcho = password;
        }
        else {
            const targetUid = String(body.uid || "").trim();
            const targetEmail = String(body.email || "").trim().toLowerCase();
            if (!targetUid && !targetEmail) {
                json(res, 400, { success: false, error: "uid or email is required for promote." });
                return;
            }
            if (targetUid) {
                userRecord = await adminAuth.getUser(targetUid);
            }
            else {
                try {
                    userRecord = await adminAuth.getUserByEmail(targetEmail);
                }
                catch (_c) {
                    json(res, 404, { success: false, error: "No Firebase Auth user found for that email." });
                    return;
                }
            }
        }
        const uid = userRecord.uid;
        const email = userRecord.email || "";
        try {
            await adminAuth.setCustomUserClaims(uid, Object.assign(Object.assign({}, (userRecord.customClaims || {})), { isAdmin: true }));
        }
        catch (_d) {
            // Claims are optional for this app; Supabase integration_staff_users is the access source of truth.
        }
        const adminStaff = founderAdminStaff(now);
        await (0, supabaseMembership_1.upsertIntegrationStaffUser)({
            user_uid: uid,
            is_super_admin: true,
            staff_active: true,
            staff_payload: {
                adminStaff,
                oneStopAdmin: true,
                oneStopAdminRole: "Founder",
                oneStopAdminPosition: "Founder",
            },
        });
        json(res, 200, {
            success: true,
            mode,
            uid,
            email,
            password: passwordEcho,
            emulator: isEmulator(),
            promotedFrom,
        });
    }
    catch (e) {
        json(res, 500, { success: false, error: (e === null || e === void 0 ? void 0 : e.message) || String(e) });
    }
});
//# sourceMappingURL=bootstrapAdmin.js.map