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
exports.sendLeadCaptureEmail = void 0;
const https_1 = require("firebase-functions/v2/https");
const nodemailer = __importStar(require("nodemailer"));
const admin_1 = require("./admin");
function normStr(value) {
    return String(value !== null && value !== void 0 ? value : "").trim();
}
function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
function escapeHtml(input) {
    return input
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
async function readLeadMailboxConfig() {
    const [settingsSnap, senderSnap] = await Promise.all([
        admin_1.db.ref("admin/ops/authEmails/settings").get(),
        admin_1.db.ref("admin/ops/authEmails/sender").get(),
    ]);
    const settings = (settingsSnap.val() || {});
    const sender = (senderSnap.val() || {});
    const recipient = normStr(settings.supportEmail) || normStr(sender.email);
    const senderEmail = normStr(sender.email);
    const senderName = normStr(sender.senderName) || undefined;
    const appPassword = normStr(sender.appPassword);
    const provider = normStr(sender.provider) || "gmailAppPassword";
    if (provider !== "gmailAppPassword") {
        throw new Error("Lead capture email must use the in-app Gmail App Password sender.");
    }
    if (!recipient || !isValidEmail(recipient)) {
        throw new Error("Lead recipient is not configured in app settings. Set Ops -> Auth Emails -> Support email.");
    }
    if (!senderEmail || !isValidEmail(senderEmail) || !appPassword) {
        throw new Error("Lead sender is not configured in app settings. Set Ops -> Auth Emails -> Sender with Gmail App Password.");
    }
    return {
        recipient,
        senderEmail,
        senderName,
        appPassword,
    };
}
function createTransport(config) {
    return nodemailer.createTransport({
        service: "gmail",
        auth: {
            user: config.senderEmail,
            pass: config.appPassword,
        },
    });
}
exports.sendLeadCaptureEmail = (0, https_1.onRequest)({ cors: true }, async (req, res) => {
    if (req.method === "OPTIONS") {
        res.status(204).send("");
        return;
    }
    if (req.method !== "POST") {
        res.status(405).json({ success: false, error: "Method not allowed" });
        return;
    }
    try {
        const payload = (req.body || {});
        const name = normStr(payload.name);
        const email = normStr(payload.email);
        const company = normStr(payload.company);
        const phone = normStr(payload.phone);
        const hearAboutUs = normStr(payload.hearAboutUs);
        const message = normStr(payload.message);
        if (!name || !email || !company || !phone) {
            res.status(400).json({ success: false, error: "name, email, company, and phone are required" });
            return;
        }
        if (!isValidEmail(email)) {
            res.status(400).json({ success: false, error: "A valid email address is required" });
            return;
        }
        const mailboxConfig = await readLeadMailboxConfig();
        const transporter = createTransport(mailboxConfig);
        const submittedAt = new Date().toISOString();
        const subject = `New 1Stop lead: ${company}`;
        const textBody = [
            "New lead form submission",
            "",
            `Name: ${name}`,
            `Email: ${email}`,
            `Company: ${company}`,
            `Phone: ${phone}`,
            `Heard about us: ${hearAboutUs || "Not provided"}`,
            `Submitted at: ${submittedAt}`,
            "",
            "Message:",
            message || "No extra details provided.",
        ].join("\n");
        const htmlBody = `
      <div style="font-family: Arial, sans-serif; line-height: 1.5;">
        <h2 style="margin-bottom: 16px;">New lead form submission</h2>
        <table style="border-collapse: collapse; width: 100%; max-width: 640px;">
          <tbody>
            <tr><td style="padding: 6px 0; font-weight: bold;">Name</td><td style="padding: 6px 0;">${escapeHtml(name)}</td></tr>
            <tr><td style="padding: 6px 0; font-weight: bold;">Email</td><td style="padding: 6px 0;">${escapeHtml(email)}</td></tr>
            <tr><td style="padding: 6px 0; font-weight: bold;">Company</td><td style="padding: 6px 0;">${escapeHtml(company)}</td></tr>
            <tr><td style="padding: 6px 0; font-weight: bold;">Phone</td><td style="padding: 6px 0;">${escapeHtml(phone)}</td></tr>
            <tr><td style="padding: 6px 0; font-weight: bold;">Heard about us</td><td style="padding: 6px 0;">${escapeHtml(hearAboutUs || "Not provided")}</td></tr>
            <tr><td style="padding: 6px 0; font-weight: bold;">Submitted at</td><td style="padding: 6px 0;">${escapeHtml(submittedAt)}</td></tr>
          </tbody>
        </table>
        <div style="margin-top: 18px;">
          <div style="font-weight: bold; margin-bottom: 8px;">Message</div>
          <div style="white-space: pre-wrap;">${escapeHtml(message || "No extra details provided.")}</div>
        </div>
      </div>
    `;
        const from = mailboxConfig.senderName
            ? `"${mailboxConfig.senderName}" <${mailboxConfig.senderEmail}>`
            : mailboxConfig.senderEmail;
        const info = await transporter.sendMail({
            from,
            to: mailboxConfig.recipient,
            replyTo: email,
            subject,
            text: textBody,
            html: htmlBody,
        });
        res.status(200).json({
            success: true,
            message: "Lead sent successfully",
            messageId: info.messageId || "",
        });
    }
    catch (error) {
        console.error("sendLeadCaptureEmail error", error);
        res.status(500).json({
            success: false,
            error: (error === null || error === void 0 ? void 0 : error.message) || "Failed to send lead email",
        });
    }
});
//# sourceMappingURL=sendLeadCaptureEmail.js.map