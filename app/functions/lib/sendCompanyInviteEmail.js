"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendCompanyInviteEmail = void 0;
const https_1 = require("firebase-functions/v2/https");
const opsMailSender_1 = require("./opsMailSender");
exports.sendCompanyInviteEmail = (0, https_1.onRequest)({ cors: true }, async (req, res) => {
    if (req.method === "OPTIONS") {
        res.status(204).send("");
        return;
    }
    if (req.method !== "POST") {
        res.status(405).json({ success: false, error: "Method not allowed" });
        return;
    }
    try {
        const { recipientEmail, inviteLink, companyName } = req.body || {};
        if (!recipientEmail || !inviteLink) {
            res.status(400).json({ success: false, error: "recipientEmail and inviteLink are required" });
            return;
        }
        const safeCompanyName = String(companyName || "your company");
        const subject = `You're invited to manage ${safeCompanyName} on 1Stop`;
        const textBody = `Hello,

You have been invited to manage ${safeCompanyName} on 1Stop.

To accept the invitation, click the link below:
${inviteLink}

If you weren't expecting this email, you can ignore it.

Thanks,
1Stop Team`;
        const htmlBody = `
      <div style="font-family: Arial, sans-serif; line-height: 1.5;">
        <p>Hello,</p>
        <p>You have been invited to manage <strong>${escapeHtml(safeCompanyName)}</strong> on 1Stop.</p>
        <p>
          <a href="${escapeHtml(inviteLink)}" style="display:inline-block;padding:10px 14px;background:#1976d2;color:#fff;text-decoration:none;border-radius:6px;">
            Accept invitation
          </a>
        </p>
        <p style="word-break: break-all;">
          Or paste this link into your browser:<br/>
          <a href="${escapeHtml(inviteLink)}">${escapeHtml(inviteLink)}</a>
        </p>
        <p>If you weren't expecting this email, you can ignore it.</p>
        <p>Thanks,<br/>1Stop Team</p>
      </div>
    `;
        const info = await (0, opsMailSender_1.sendMailWithOpsSender)({
            to: String(recipientEmail),
            subject,
            text: textBody,
            html: htmlBody,
        });
        res.status(200).json({ success: true, messageId: info.messageId });
    }
    catch (error) {
        console.error("sendCompanyInviteEmail error", error);
        res.status(500).json({ success: false, error: (error === null || error === void 0 ? void 0 : error.message) || "Failed to send email" });
    }
});
function escapeHtml(input) {
    return input
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
//# sourceMappingURL=sendCompanyInviteEmail.js.map