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
exports.sendMailWithOpsSender = exports.readOpsSender = void 0;
const nodemailer = __importStar(require("nodemailer"));
const admin_1 = require("./admin");
const keys_1 = require("./keys");
function normStr(value) {
    return String(value !== null && value !== void 0 ? value : "").trim();
}
function formatFromHeader(email, senderName) {
    const safeName = normStr(senderName);
    if (!safeName)
        return email;
    const escaped = safeName.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    return `"${escaped}" <${email}>`;
}
async function readOpsSender() {
    const snap = await admin_1.db.ref("admin/ops/authEmails/sender").get();
    const value = (snap.val() || {});
    return {
        provider: normStr(value.provider) || "gmailAppPassword",
        email: normStr(value.email) || undefined,
        senderName: normStr(value.senderName) || undefined,
        appPassword: normStr(value.appPassword) || undefined,
    };
}
exports.readOpsSender = readOpsSender;
async function sendMailWithOpsSender(params) {
    const sender = await readOpsSender();
    const provider = sender.provider || "gmailAppPassword";
    if (provider === "gmailAppPassword") {
        if (!sender.email || !sender.appPassword) {
            throw new Error("Ops sender is not configured. Set Ops -> Auth Emails -> Sender with Gmail App Password.");
        }
        const transporter = nodemailer.createTransport({
            service: "gmail",
            auth: {
                user: sender.email,
                pass: sender.appPassword,
            },
        });
        return transporter.sendMail({
            from: formatFromHeader(sender.email, sender.senderName || "1Stop"),
            to: params.to,
            replyTo: params.replyTo || undefined,
            subject: params.subject,
            text: params.text,
            html: params.html || params.text.replace(/\n/g, "<br>"),
        });
    }
    const mail = keys_1.FUNCTION_KEYS.mail;
    if (!(mail === null || mail === void 0 ? void 0 : mail.host) || !(mail === null || mail === void 0 ? void 0 : mail.user) || !(mail === null || mail === void 0 ? void 0 : mail.pass) || !(mail === null || mail === void 0 ? void 0 : mail.from)) {
        throw new Error("Ops sender is set to SMTP but mail credentials are not configured.");
    }
    const transporter = nodemailer.createTransport({
        host: mail.host,
        port: Number(mail.port),
        secure: Boolean(mail.secure),
        auth: {
            user: mail.user,
            pass: mail.pass,
        },
    });
    return transporter.sendMail({
        from: mail.from,
        to: params.to,
        replyTo: params.replyTo || undefined,
        subject: params.subject,
        text: params.text,
        html: params.html || params.text.replace(/\n/g, "<br>"),
    });
}
exports.sendMailWithOpsSender = sendMailWithOpsSender;
//# sourceMappingURL=opsMailSender.js.map