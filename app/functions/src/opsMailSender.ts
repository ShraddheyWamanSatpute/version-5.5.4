import * as nodemailer from "nodemailer"
import { db as adminDb } from "./admin"
import { FUNCTION_KEYS } from "./keys"

export type OpsSenderConfig = {
  provider?: "gmailAppPassword" | "smtp"
  email?: string
  senderName?: string
  appPassword?: string
}

function normStr(value: unknown): string {
  return String(value ?? "").trim()
}

function formatFromHeader(email: string, senderName?: string): string {
  const safeName = normStr(senderName)
  if (!safeName) return email
  const escaped = safeName.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
  return `"${escaped}" <${email}>`
}

export async function readOpsSender(): Promise<OpsSenderConfig> {
  const snap = await adminDb.ref("admin/ops/authEmails/sender").get()
  const value = (snap.val() || {}) as any
  return {
    provider: (normStr(value.provider) as "gmailAppPassword" | "smtp") || "gmailAppPassword",
    email: normStr(value.email) || undefined,
    senderName: normStr(value.senderName) || undefined,
    appPassword: normStr(value.appPassword) || undefined,
  }
}

export async function sendMailWithOpsSender(params: {
  to: string
  subject: string
  text: string
  html?: string
  replyTo?: string
}) {
  const sender = await readOpsSender()
  const provider = sender.provider || "gmailAppPassword"

  if (provider === "gmailAppPassword") {
    if (!sender.email || !sender.appPassword) {
      throw new Error("Ops sender is not configured. Set Ops -> Auth Emails -> Sender with Gmail App Password.")
    }

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: sender.email,
        pass: sender.appPassword,
      },
    })

    return transporter.sendMail({
      from: formatFromHeader(sender.email, sender.senderName || "1Stop"),
      to: params.to,
      replyTo: params.replyTo || undefined,
      subject: params.subject,
      text: params.text,
      html: params.html || params.text.replace(/\n/g, "<br>"),
    })
  }

  const mail = FUNCTION_KEYS.mail
  if (!mail?.host || !mail?.user || !mail?.pass || !mail?.from) {
    throw new Error("Ops sender is set to SMTP but mail credentials are not configured.")
  }

  const transporter = nodemailer.createTransport({
    host: mail.host,
    port: Number(mail.port),
    secure: Boolean(mail.secure),
    auth: {
      user: mail.user,
      pass: mail.pass,
    },
  })

  return transporter.sendMail({
    from: mail.from,
    to: params.to,
    replyTo: params.replyTo || undefined,
    subject: params.subject,
    text: params.text,
    html: params.html || params.text.replace(/\n/g, "<br>"),
  })
}
