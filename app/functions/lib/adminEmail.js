"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || function (mod) {
    if (mod && mod.__esModule) return mod;
    var result = {};
    if (mod != null) for (var k in mod) if (k !== "default" && Object.prototype.hasOwnProperty.call(mod, k)) __createBinding(result, mod, k);
    __setModuleDefault(result, mod);
    return result;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.processEmailOutboxUser = exports.processEmailOutbox = exports.syncEmailInbox = void 0;
const https_1 = require("firebase-functions/v2/https");
const database_1 = require("firebase-functions/v2/database");
const admin_1 = require("./admin");
const keys_1 = require("./keys");
const nodemailer = __importStar(require("nodemailer"));
function parseRecipients(value) {
    return String(value || "")
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean);
}
function appendSignatureText(body, signature) {
    const cleanSignature = String(signature || "").trim();
    if (!cleanSignature)
        return body;
    return `${body || ""}${body ? "\n\n" : ""}${cleanSignature}`;
}
function appendSignatureHtml(bodyHtml, bodyText, signature) {
    const cleanSignature = String(signature || "").trim();
    const base = String(bodyHtml || "").trim() || String(bodyText || "").replace(/\n/g, "<br>");
    if (!cleanSignature)
        return base;
    const signatureHtml = cleanSignature.replace(/\n/g, "<br>");
    return `${base}${base ? "<br><br>" : ""}${signatureHtml}`;
}
function encodeGmailHeader(value) {
    return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}
function formatFromHeader(email, displayName) {
    const cleanEmail = String(email || "").trim();
    const cleanDisplay = String(displayName || "").trim();
    if (!cleanDisplay)
        return cleanEmail;
    return `${encodeGmailHeader(cleanDisplay)} <${cleanEmail}>`;
}
function stripHtml(input) {
    return String(input || "")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}
function decodeGmailBodyData(value) {
    const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    if (!normalized)
        return "";
    try {
        return Buffer.from(normalized, "base64").toString("utf8");
    }
    catch (_a) {
        return "";
    }
}
function collectGmailBodyParts(part, acc) {
    var _a;
    if (!part || typeof part !== "object")
        return;
    const mimeType = String(part.mimeType || "").toLowerCase();
    const data = String(((_a = part.body) === null || _a === void 0 ? void 0 : _a.data) || "");
    if (data && mimeType === "text/plain")
        acc.text.push(decodeGmailBodyData(data));
    if (data && mimeType === "text/html")
        acc.html.push(decodeGmailBodyData(data));
    for (const child of Array.isArray(part.parts) ? part.parts : [])
        collectGmailBodyParts(child, acc);
}
function parseGmailBody(payload, snippet) {
    const parts = { text: [], html: [] };
    collectGmailBodyParts(payload, parts);
    const body = parts.text.join("\n\n").trim();
    const bodyHtml = parts.html.join("\n\n").trim();
    const fallback = String(snippet || "");
    const previewSource = body || bodyHtml || fallback;
    return {
        body: body || stripHtml(bodyHtml) || fallback,
        bodyHtml,
        bodyPreview: stripHtml(previewSource).slice(0, 500),
    };
}
function tokenDocIdFor(opts) {
    return opts.userId
        ? `${opts.companyId}_${opts.siteId || "default"}_${opts.subsiteId || "default"}_${opts.userId}_${opts.provider}`
        : `${opts.companyId}_${opts.siteId || "default"}_${opts.subsiteId || "default"}_${opts.provider}`;
}
async function getOAuthTokenDoc(companyId, provider, siteId, subsiteId, userId) {
    const docId = tokenDocIdFor({ companyId, provider, siteId, subsiteId, userId });
    const doc = await admin_1.firestore.collection("oauth_tokens").doc(docId).get();
    if (!doc.exists)
        return null;
    return Object.assign({ id: docId }, doc.data());
}
async function ensureOutlookAccessToken(tokenDoc) {
    const tokens = tokenDoc.tokens || {};
    const fromEmail = tokenDoc.email || "";
    // If token looks usable, return it.
    if (tokens.access_token)
        return { accessToken: tokens.access_token, tokenDocId: tokenDoc.id, fromEmail };
    throw new Error("Missing outlook access token");
}
async function ensureGmailClient(tokenDoc) {
    // Lazy import to keep deploy-time export analysis fast.
    const { google } = await Promise.resolve().then(() => __importStar(require("googleapis")));
    const oauth2Client = new google.auth.OAuth2(keys_1.FUNCTION_KEYS.google.clientId, keys_1.FUNCTION_KEYS.google.clientSecret);
    oauth2Client.setCredentials(tokenDoc.tokens || {});
    return oauth2Client;
}
exports.syncEmailInbox = (0, https_1.onRequest)({ cors: true }, async (req, res) => {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j;
    try {
        const companyId = req.query.company_id || ((_a = req.body) === null || _a === void 0 ? void 0 : _a.companyId) || "admin";
        const provider = (req.query.provider || ((_b = req.body) === null || _b === void 0 ? void 0 : _b.provider) || "gmail");
        const siteId = req.query.site_id || ((_c = req.body) === null || _c === void 0 ? void 0 : _c.siteId) || "default";
        const subsiteId = req.query.subsite_id || ((_d = req.body) === null || _d === void 0 ? void 0 : _d.subsiteId) || "default";
        const userId = req.query.user_id || ((_e = req.body) === null || _e === void 0 ? void 0 : _e.userId) || "";
        const limit = Number(req.query.limit || ((_f = req.body) === null || _f === void 0 ? void 0 : _f.limit) || 25);
        const tokenDoc = await getOAuthTokenDoc(companyId, provider, siteId, subsiteId, userId || undefined);
        if (!tokenDoc) {
            res.status(404).json({ success: false, error: `No ${provider} OAuth token connected` });
            return;
        }
        if (provider === "gmail") {
            const client = await ensureGmailClient(tokenDoc);
            const { google } = await Promise.resolve().then(() => __importStar(require("googleapis")));
            const gmail = google.gmail({ version: "v1", auth: client });
            const list = await gmail.users.messages.list({
                userId: "me",
                maxResults: Math.min(Math.max(limit, 1), 50),
                q: "newer_than:30d",
            });
            const msgs = list.data.messages || [];
            const updates = {};
            for (const m of msgs) {
                const full = await gmail.users.messages.get({
                    userId: "me",
                    id: m.id,
                    format: "full",
                    metadataHeaders: ["Subject", "From", "To", "Date"],
                });
                const headers = ((_g = full.data.payload) === null || _g === void 0 ? void 0 : _g.headers) || [];
                const h = (name) => { var _a; return ((_a = headers.find((x) => String(x.name).toLowerCase() === name.toLowerCase())) === null || _a === void 0 ? void 0 : _a.value) || ""; };
                const internalDate = Number(full.data.internalDate || Date.now());
                const parsedBody = parseGmailBody(full.data.payload, full.data.snippet || "");
                const id = `gmail_${full.data.id}`;
                updates[id] = {
                    provider: "gmail",
                    direction: "inbound",
                    from: h("From"),
                    to: h("To"),
                    subject: h("Subject"),
                    bodyPreview: parsedBody.bodyPreview,
                    body: parsedBody.body,
                    bodyHtml: parsedBody.bodyHtml,
                    receivedAt: internalDate,
                    createdAt: internalDate,
                    updatedAt: Date.now(),
                };
            }
            const basePath = userId ? `admin/email/users/${userId}/messages` : `admin/email/messages`;
            await admin_1.db.ref(basePath).update(updates);
            res.json({ success: true, provider, count: Object.keys(updates).length });
            return;
        }
        // Outlook
        const { accessToken } = await ensureOutlookAccessToken(tokenDoc);
        const response = await fetch(`https://graph.microsoft.com/v1.0/me/messages?$top=${Math.min(Math.max(limit, 1), 50)}&$select=subject,from,toRecipients,receivedDateTime,bodyPreview`, {
            headers: {
                Authorization: `Bearer ${accessToken}`,
            },
        });
        if (!response.ok) {
            const text = await response.text();
            res.status(500).json({ success: false, error: `Outlook sync failed: ${response.statusText}`, details: text });
            return;
        }
        const data = await response.json();
        const updates = {};
        for (const item of data.value || []) {
            const id = `outlook_${item.id}`;
            updates[id] = {
                provider: "outlook",
                direction: "inbound",
                from: ((_j = (_h = item === null || item === void 0 ? void 0 : item.from) === null || _h === void 0 ? void 0 : _h.emailAddress) === null || _j === void 0 ? void 0 : _j.address) || "",
                to: ((item === null || item === void 0 ? void 0 : item.toRecipients) || []).map((r) => { var _a; return (_a = r === null || r === void 0 ? void 0 : r.emailAddress) === null || _a === void 0 ? void 0 : _a.address; }).filter(Boolean).join(", "),
                subject: (item === null || item === void 0 ? void 0 : item.subject) || "",
                bodyPreview: (item === null || item === void 0 ? void 0 : item.bodyPreview) || "",
                receivedAt: (item === null || item === void 0 ? void 0 : item.receivedDateTime) ? new Date(item.receivedDateTime).getTime() : Date.now(),
                createdAt: (item === null || item === void 0 ? void 0 : item.receivedDateTime) ? new Date(item.receivedDateTime).getTime() : Date.now(),
                updatedAt: Date.now(),
            };
        }
        const basePath = userId ? `admin/email/users/${userId}/messages` : `admin/email/messages`;
        await admin_1.db.ref(basePath).update(updates);
        res.json({ success: true, provider, count: Object.keys(updates).length });
    }
    catch (e) {
        console.error("syncEmailInbox error", e);
        res.status(500).json({ success: false, error: e.message || "Unknown error" });
    }
});
async function readGmailAppPasswordConfig(userId) {
    const userScopedPath = userId ? `admin/email/users/${userId}/gmailAppPasswordConfig` : "";
    const sharedPath = `admin/email/gmailAppPasswordConfig`;
    const snap = await admin_1.db.ref(userScopedPath || sharedPath).get();
    const cfg = (snap.val() || {});
    return {
        email: String((cfg === null || cfg === void 0 ? void 0 : cfg.email) || "").trim(),
        appPassword: String((cfg === null || cfg === void 0 ? void 0 : cfg.appPassword) || "").trim(),
        senderName: String((cfg === null || cfg === void 0 ? void 0 : cfg.senderName) || "").trim(),
    };
}
async function sendWithGmail(opts) {
    const bodyText = appendSignatureText(opts.body, opts.senderSignature);
    const bodyHtml = appendSignatureHtml(opts.bodyHtml || "", opts.body, opts.senderSignature);
    const appConfig = await readGmailAppPasswordConfig(opts.userId);
    if (opts.authMethod === "gmailAppPassword" || (!opts.authMethod && appConfig.email && appConfig.appPassword)) {
        const email = appConfig.email;
        const appPassword = appConfig.appPassword;
        const senderName = String(opts.senderDisplayName || appConfig.senderName || "").trim();
        if (!email || !appPassword) {
            throw new Error("Selected Gmail App Password sender is not configured");
        }
        if (opts.senderEmail && opts.senderEmail.toLowerCase() !== email.toLowerCase()) {
            throw new Error("Selected Gmail App Password sender does not match configured mailbox");
        }
        const transporter = nodemailer.createTransport({
            service: "gmail",
            auth: { user: email, pass: appPassword },
        });
        const from = senderName ? `"${senderName}" <${email}>` : email;
        await transporter.sendMail({
            from,
            to: opts.to,
            cc: opts.cc || undefined,
            bcc: opts.bcc || undefined,
            subject: opts.subject,
            text: bodyText,
            html: bodyHtml,
        });
        return { fromEmail: email, provider: "gmail" };
    }
    const tokenDoc = await getOAuthTokenDoc(opts.companyId, "gmail", "default", "default", opts.userId || undefined);
    if (!tokenDoc)
        throw new Error("No Gmail OAuth connected");
    const client = await ensureGmailClient(tokenDoc);
    // Lazy import to keep deploy-time export analysis fast.
    const { google } = await Promise.resolve().then(() => __importStar(require("googleapis")));
    const gmail = google.gmail({ version: "v1", auth: client });
    const fromEmail = String(opts.senderEmail || tokenDoc.email || "me").trim();
    const fromHeader = formatFromHeader(fromEmail, opts.senderDisplayName);
    const headers = [
        `To: ${opts.to}`,
        opts.cc ? `Cc: ${opts.cc}` : "",
        opts.bcc ? `Bcc: ${opts.bcc}` : "",
        `From: ${fromHeader}`,
        `Subject: ${encodeGmailHeader(opts.subject)}`,
        "MIME-Version: 1.0",
        "Content-Type: text/html; charset=UTF-8",
        "Content-Transfer-Encoding: 7bit",
        "",
        bodyHtml,
    ].filter(Boolean);
    const message = headers.join("\n");
    const encoded = Buffer.from(message)
        .toString("base64")
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
    await gmail.users.messages.send({
        userId: "me",
        requestBody: { raw: encoded },
    });
    return { fromEmail, provider: "gmail" };
}
async function sendWithOutlook(opts) {
    const tokenDoc = await getOAuthTokenDoc(opts.companyId, "outlook", "default", "default", opts.userId || undefined);
    if (!tokenDoc)
        throw new Error("No Outlook OAuth connected");
    const { accessToken, fromEmail } = await ensureOutlookAccessToken(tokenDoc);
    const html = appendSignatureHtml(opts.bodyHtml || "", opts.body, opts.senderSignature);
    const payload = {
        message: {
            subject: opts.subject,
            body: { contentType: "HTML", content: html },
            toRecipients: [{ emailAddress: { address: opts.to } }],
            ccRecipients: parseRecipients(opts.cc).map((address) => ({ emailAddress: { address } })),
            bccRecipients: parseRecipients(opts.bcc).map((address) => ({ emailAddress: { address } })),
        },
        saveToSentItems: "true",
    };
    const resp = await fetch("https://graph.microsoft.com/v1.0/me/sendMail", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    if (!resp.ok) {
        const text = await resp.text();
        throw new Error(`Outlook send failed: ${resp.statusText} ${text}`);
    }
    return { fromEmail, provider: "outlook" };
}
async function dispatchOutboxItem(opts) {
    if (opts.senderProvider === "outlook") {
        return sendWithOutlook(opts);
    }
    if (opts.senderProvider === "gmail" || opts.senderAuthMethod === "gmailAppPassword") {
        return sendWithGmail(opts);
    }
    try {
        return await sendWithGmail(opts);
    }
    catch (_a) {
        return sendWithOutlook(opts);
    }
}
exports.processEmailOutbox = (0, database_1.onValueCreated)({ ref: "admin/email/outbox/{outboxId}", region: "europe-west1" }, async (event) => {
    const companyId = "admin";
    const outboxId = event.params.outboxId;
    const val = event.data.val();
    const outRef = admin_1.db.ref(`admin/email/outbox/${outboxId}`);
    try {
        const to = String((val === null || val === void 0 ? void 0 : val.to) || "").trim();
        const subject = String((val === null || val === void 0 ? void 0 : val.subject) || "").trim();
        const body = String((val === null || val === void 0 ? void 0 : val.body) || "");
        const bodyHtml = String((val === null || val === void 0 ? void 0 : val.bodyHtml) || "");
        if (!to || !subject) {
            await outRef.update({ status: "failed", error: "Missing to/subject", updatedAt: Date.now() });
            return;
        }
        await outRef.update({ status: "sending", updatedAt: Date.now() });
        const sent = await dispatchOutboxItem({
            companyId,
            to,
            cc: String((val === null || val === void 0 ? void 0 : val.cc) || ""),
            bcc: String((val === null || val === void 0 ? void 0 : val.bcc) || ""),
            subject,
            body,
            bodyHtml,
            senderProvider: String((val === null || val === void 0 ? void 0 : val.senderProvider) || "").trim() || undefined,
            senderEmail: String((val === null || val === void 0 ? void 0 : val.senderEmail) || "").trim(),
            senderDisplayName: String((val === null || val === void 0 ? void 0 : val.senderDisplayName) || "").trim(),
            senderSignature: String((val === null || val === void 0 ? void 0 : val.senderSignature) || ""),
            senderAuthMethod: String((val === null || val === void 0 ? void 0 : val.senderAuthMethod) || "").trim() || undefined,
        });
        const now = Date.now();
        const msgRef = admin_1.db.ref(`admin/email/messages`).push();
        await msgRef.set({
            provider: sent.provider,
            direction: "outbound",
            from: sent.fromEmail || "",
            fromName: String((val === null || val === void 0 ? void 0 : val.senderDisplayName) || "").trim() || undefined,
            to,
            cc: String((val === null || val === void 0 ? void 0 : val.cc) || ""),
            bcc: String((val === null || val === void 0 ? void 0 : val.bcc) || ""),
            subject,
            bodyPreview: body.slice(0, 500),
            body,
            bodyHtml,
            createdAt: now,
            updatedAt: now,
        });
        await outRef.update({ status: "sent", sentAt: now, updatedAt: now });
    }
    catch (e) {
        console.error("processEmailOutbox error", e);
        await outRef.update({ status: "failed", error: e.message || "Unknown error", updatedAt: Date.now() });
    }
});
// Per-user outbox processing (Admin Email should be per current account)
exports.processEmailOutboxUser = (0, database_1.onValueCreated)({ ref: "admin/email/users/{userId}/outbox/{outboxId}", region: "europe-west1" }, async (event) => {
    const companyId = "admin";
    const userId = String(event.params.userId || "");
    const outboxId = event.params.outboxId;
    const val = event.data.val();
    const outRef = admin_1.db.ref(`admin/email/users/${userId}/outbox/${outboxId}`);
    try {
        const to = String((val === null || val === void 0 ? void 0 : val.to) || "").trim();
        const subject = String((val === null || val === void 0 ? void 0 : val.subject) || "").trim();
        const body = String((val === null || val === void 0 ? void 0 : val.body) || "");
        const bodyHtml = String((val === null || val === void 0 ? void 0 : val.bodyHtml) || "");
        if (!to || !subject) {
            await outRef.update({ status: "failed", error: "Missing to/subject", updatedAt: Date.now() });
            return;
        }
        await outRef.update({ status: "sending", updatedAt: Date.now() });
        const sent = await dispatchOutboxItem({
            companyId,
            userId,
            to,
            cc: String((val === null || val === void 0 ? void 0 : val.cc) || ""),
            bcc: String((val === null || val === void 0 ? void 0 : val.bcc) || ""),
            subject,
            body,
            bodyHtml,
            senderProvider: String((val === null || val === void 0 ? void 0 : val.senderProvider) || "").trim() || undefined,
            senderEmail: String((val === null || val === void 0 ? void 0 : val.senderEmail) || "").trim(),
            senderDisplayName: String((val === null || val === void 0 ? void 0 : val.senderDisplayName) || "").trim(),
            senderSignature: String((val === null || val === void 0 ? void 0 : val.senderSignature) || ""),
            senderAuthMethod: String((val === null || val === void 0 ? void 0 : val.senderAuthMethod) || "").trim() || undefined,
        });
        const now = Date.now();
        const msgRef = admin_1.db.ref(`admin/email/users/${userId}/messages`).push();
        await msgRef.set({
            provider: sent.provider,
            direction: "outbound",
            from: sent.fromEmail || "",
            fromName: String((val === null || val === void 0 ? void 0 : val.senderDisplayName) || "").trim() || undefined,
            to,
            cc: String((val === null || val === void 0 ? void 0 : val.cc) || ""),
            bcc: String((val === null || val === void 0 ? void 0 : val.bcc) || ""),
            subject,
            bodyPreview: body.slice(0, 500),
            body,
            bodyHtml,
            createdAt: now,
            updatedAt: now,
        });
        await outRef.update({ status: "sent", sentAt: now, updatedAt: now });
    }
    catch (e) {
        console.error("processEmailOutboxUser error", e);
        await outRef.update({ status: "failed", error: e.message || "Unknown error", updatedAt: Date.now() });
    }
});
//# sourceMappingURL=adminEmail.js.map