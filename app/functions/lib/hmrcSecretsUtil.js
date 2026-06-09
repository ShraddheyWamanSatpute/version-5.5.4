"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.decryptSecret = exports.encryptSecret = exports.getHMRCEncryptionKey = exports.findHMRCLevel = exports.getHMRCSettingsPath = exports.getHMRCSecretsPath = void 0;
const https_1 = require("firebase-functions/v2/https");
const hrCrypto_1 = require("./hrCrypto");
const hmrcPostgresStore_1 = require("./hmrcPostgresStore");
var hmrcPaths_1 = require("./hmrcPaths");
Object.defineProperty(exports, "getHMRCSecretsPath", { enumerable: true, get: function () { return hmrcPaths_1.getHMRCSecretsPath; } });
Object.defineProperty(exports, "getHMRCSettingsPath", { enumerable: true, get: function () { return hmrcPaths_1.getHMRCSettingsPath; } });
/** Prefer Postgres row, then legacy RTDB hmrcSettings path existence. */
async function findHMRCLevel(companyId, siteId, subsiteId) {
    var _a;
    const r = await (0, hmrcPostgresStore_1.resolveHmcrConfiguration)(companyId, siteId, subsiteId);
    return (_a = r === null || r === void 0 ? void 0 : r.level) !== null && _a !== void 0 ? _a : null;
}
exports.findHMRCLevel = findHMRCLevel;
function getHMRCEncryptionKey() {
    const key = String(process.env.HMRC_ENCRYPTION_KEY || "").trim();
    if (!key || key.length < 32) {
        throw new https_1.HttpsError("failed-precondition", "Missing HMRC_ENCRYPTION_KEY (min 32 chars)");
    }
    return key;
}
exports.getHMRCEncryptionKey = getHMRCEncryptionKey;
function encryptSecret(value, key) {
    if (!value)
        return value;
    if ((0, hrCrypto_1.isEncryptedValue)(value))
        return value;
    return (0, hrCrypto_1.encryptString)(value, key);
}
exports.encryptSecret = encryptSecret;
function decryptSecret(value, key) {
    if (!value)
        return undefined;
    if (!(0, hrCrypto_1.isEncryptedValue)(value))
        return value;
    return (0, hrCrypto_1.decryptString)(value, key);
}
exports.decryptSecret = decryptSecret;
//# sourceMappingURL=hmrcSecretsUtil.js.map