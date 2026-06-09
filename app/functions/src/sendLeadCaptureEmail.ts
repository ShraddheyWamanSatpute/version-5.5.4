import { onRequest } from "firebase-functions/v2/https"
import * as nodemailer from "nodemailer"
import { db as adminDb } from "./admin"

type LeadCapturePayload = {
  name?: string
  email?: string
  company?: string
  phone?: string
  hearAboutUs?: string
  message?: string
}

function normStr(value: unknown): string {
  return String(value ?? "").trim()
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
}

type LeadMailboxConfig = {
  recipient: string
  senderEmail: string
  senderName?: string
  appPassword: string
}

async function readLeadMailboxConfig(): Promise<LeadMailboxConfig> {
  const [settingsSnap, senderSnap] = await Promise.all([
    adminDb.ref("admin/ops/authEmails/settings").get(),
    adminDb.ref("admin/ops/authEmails/sender").get(),
  ])

  const settings = (settingsSnap.val() || {}) as any
  const sender = (senderSnap.val() || {}) as any

  const recipient = normStr(settings.supportEmail) || normStr(sender.email)
  const senderEmail = normStr(sender.email)
  const senderName = normStr(sender.senderName) || undefined
  const appPassword = normStr(sender.appPassword)
  const provider = normStr(sender.provider) || "gmailAppPassword"

  if (provider !== "gmailAppPassword") {
    throw new Error("Lead capture email must use the in-app Gmail App Password sender.")
  }

  if (!recipient || !isValidEmail(recipient)) {
    throw new Error("Lead recipient is not configured in app settings. Set Ops -> Auth Emails -> Support email.")
  }

  if (!senderEmail || !isValidEmail(senderEmail) || !appPassword) {
    throw new Error("Lead sender is not configured in app settings. Set Ops -> Auth Emails -> Sender with Gmail App Password.")
  }

  return {
    recipient,
    senderEmail,
    senderName,
    appPassword,
  }
}

function createTransport(config: LeadMailboxConfig) {
  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: config.senderEmail,
      pass: config.appPassword,
    },
  })
}

export const sendLeadCaptureEmail = onRequest({ cors: true }, async (req, res) => {
  if (req.method === "OPTIONS") {
    res.status(204).send("")
    return
  }

  if (req.method !== "POST") {
    res.status(405).json({ success: false, error: "Method not allowed" })
    return
  }

  try {
    const payload = (req.body || {}) as LeadCapturePayload
    const name = normStr(payload.name)
    const email = normStr(payload.email)
    const company = normStr(payload.company)
    const phone = normStr(payload.phone)
    const hearAboutUs = normStr(payload.hearAboutUs)
    const message = normStr(payload.message)

    if (!name || !email || !company || !phone) {
      res.status(400).json({ success: false, error: "name, email, company, and phone are required" })
      return
    }

    if (!isValidEmail(email)) {
      res.status(400).json({ success: false, error: "A valid email address is required" })
      return
    }

    const mailboxConfig = await readLeadMailboxConfig()
    const transporter = createTransport(mailboxConfig)
    const submittedAt = new Date().toISOString()
    const subject = `New 1Stop lead: ${company}`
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
    ].join("\n")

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
    `

    const from = mailboxConfig.senderName
      ? `"${mailboxConfig.senderName}" <${mailboxConfig.senderEmail}>`
      : mailboxConfig.senderEmail

    const info = await transporter.sendMail({
      from,
      to: mailboxConfig.recipient,
      replyTo: email,
      subject,
      text: textBody,
      html: htmlBody,
    })

    res.status(200).json({
      success: true,
      message: "Lead sent successfully",
      messageId: info.messageId || "",
    })
  } catch (error: any) {
    console.error("sendLeadCaptureEmail error", error)
    res.status(500).json({
      success: false,
      error: error?.message || "Failed to send lead email",
    })
  }
})
