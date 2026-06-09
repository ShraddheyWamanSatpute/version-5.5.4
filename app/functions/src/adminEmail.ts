import { onRequest } from "firebase-functions/v2/https";
import { onValueCreated } from "firebase-functions/v2/database";
import { db as adminDb, firestore } from "./admin";
import { FUNCTION_KEYS } from "./keys";
import * as nodemailer from "nodemailer";

type Provider = "gmail" | "outlook";
type SenderAuthMethod = "gmailAppPassword" | "oauth";

function parseRecipients(value: string | undefined): string[] {
  return String(value || "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function appendSignatureText(body: string, signature?: string): string {
  const cleanSignature = String(signature || "").trim();
  if (!cleanSignature) return body;
  return `${body || ""}${body ? "\n\n" : ""}${cleanSignature}`;
}

function appendSignatureHtml(bodyHtml: string, bodyText: string, signature?: string): string {
  const cleanSignature = String(signature || "").trim();
  const base = String(bodyHtml || "").trim() || String(bodyText || "").replace(/\n/g, "<br>");
  if (!cleanSignature) return base;
  const signatureHtml = cleanSignature.replace(/\n/g, "<br>");
  return `${base}${base ? "<br><br>" : ""}${signatureHtml}`;
}

function encodeGmailHeader(value: string): string {
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

function formatFromHeader(email: string, displayName?: string): string {
  const cleanEmail = String(email || "").trim();
  const cleanDisplay = String(displayName || "").trim();
  if (!cleanDisplay) return cleanEmail;
  return `${encodeGmailHeader(cleanDisplay)} <${cleanEmail}>`;
}

function stripHtml(input: string): string {
  return String(input || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeGmailBodyData(value: string): string {
  const normalized = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
  if (!normalized) return "";
  try {
    return Buffer.from(normalized, "base64").toString("utf8");
  } catch {
    return "";
  }
}

function collectGmailBodyParts(part: any, acc: { text: string[]; html: string[] }) {
  if (!part || typeof part !== "object") return;
  const mimeType = String(part.mimeType || "").toLowerCase();
  const data = String(part.body?.data || "");
  if (data && mimeType === "text/plain") acc.text.push(decodeGmailBodyData(data));
  if (data && mimeType === "text/html") acc.html.push(decodeGmailBodyData(data));
  for (const child of Array.isArray(part.parts) ? part.parts : []) collectGmailBodyParts(child, acc);
}

function parseGmailBody(payload: any, snippet: string) {
  const parts = { text: [] as string[], html: [] as string[] };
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

function tokenDocIdFor(opts: { companyId: string; siteId?: string; subsiteId?: string; userId?: string; provider: Provider }) {
  return opts.userId
    ? `${opts.companyId}_${opts.siteId || "default"}_${opts.subsiteId || "default"}_${opts.userId}_${opts.provider}`
    : `${opts.companyId}_${opts.siteId || "default"}_${opts.subsiteId || "default"}_${opts.provider}`;
}

async function getOAuthTokenDoc(companyId: string, provider: Provider, siteId?: string, subsiteId?: string, userId?: string) {
  const docId = tokenDocIdFor({ companyId, provider, siteId, subsiteId, userId });
  const doc = await firestore.collection("oauth_tokens").doc(docId).get();
  if (!doc.exists) return null;
  return { id: docId, ...(doc.data() as any) } as any;
}

async function ensureOutlookAccessToken(tokenDoc: any): Promise<{ accessToken: string; tokenDocId: string; fromEmail: string }> {
  const tokens = tokenDoc.tokens || {};
  const fromEmail = tokenDoc.email || "";

  // If token looks usable, return it.
  if (tokens.access_token) return { accessToken: tokens.access_token, tokenDocId: tokenDoc.id, fromEmail };

  throw new Error("Missing outlook access token");
}

async function ensureGmailClient(tokenDoc: any) {
  // Lazy import to keep deploy-time export analysis fast.
  const { google } = await import("googleapis");
  const oauth2Client = new google.auth.OAuth2(FUNCTION_KEYS.google.clientId, FUNCTION_KEYS.google.clientSecret);
  oauth2Client.setCredentials(tokenDoc.tokens || {});
  return oauth2Client;
}

export const syncEmailInbox = onRequest({ cors: true }, async (req, res) => {
  try {
    const companyId = (req.query.company_id as string) || (req.body?.companyId as string) || "admin";
    const provider = ((req.query.provider as string) || req.body?.provider || "gmail") as Provider;
    const siteId = (req.query.site_id as string) || req.body?.siteId || "default";
    const subsiteId = (req.query.subsite_id as string) || req.body?.subsiteId || "default";
    const userId = (req.query.user_id as string) || req.body?.userId || "";
    const limit = Number((req.query.limit as string) || req.body?.limit || 25);

    const tokenDoc = await getOAuthTokenDoc(companyId, provider, siteId, subsiteId, userId || undefined);
    if (!tokenDoc) {
      res.status(404).json({ success: false, error: `No ${provider} OAuth token connected` });
      return;
    }

    if (provider === "gmail") {
      const client = await ensureGmailClient(tokenDoc);
      const { google } = await import("googleapis");
      const gmail = google.gmail({ version: "v1", auth: client });

      const list = await gmail.users.messages.list({
        userId: "me",
        maxResults: Math.min(Math.max(limit, 1), 50),
        q: "newer_than:30d",
      });

      const msgs = list.data.messages || [];
      const updates: Record<string, any> = {};

      for (const m of msgs) {
        const full = await gmail.users.messages.get({
          userId: "me",
          id: m.id as string,
          format: "full",
          metadataHeaders: ["Subject", "From", "To", "Date"],
        });

        const headers = full.data.payload?.headers || [];
        const h = (name: string) => headers.find((x: any) => String(x.name).toLowerCase() === name.toLowerCase())?.value || "";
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

      const basePath = userId ? `admin/email/users/${userId}/messages` : `admin/email/messages`
      await adminDb.ref(basePath).update(updates);
      res.json({ success: true, provider, count: Object.keys(updates).length });
      return;
    }

    // Outlook
    const { accessToken } = await ensureOutlookAccessToken(tokenDoc);
    const response = await fetch(
      `https://graph.microsoft.com/v1.0/me/messages?$top=${Math.min(Math.max(limit, 1), 50)}&$select=subject,from,toRecipients,receivedDateTime,bodyPreview`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );
    if (!response.ok) {
      const text = await response.text();
      res.status(500).json({ success: false, error: `Outlook sync failed: ${response.statusText}`, details: text });
      return;
    }
    const data: any = await response.json();
    const updates: Record<string, any> = {};
    for (const item of data.value || []) {
      const id = `outlook_${item.id}`;
      updates[id] = {
        provider: "outlook",
        direction: "inbound",
        from: item?.from?.emailAddress?.address || "",
        to: (item?.toRecipients || []).map((r: any) => r?.emailAddress?.address).filter(Boolean).join(", "),
        subject: item?.subject || "",
        bodyPreview: item?.bodyPreview || "",
        receivedAt: item?.receivedDateTime ? new Date(item.receivedDateTime).getTime() : Date.now(),
        createdAt: item?.receivedDateTime ? new Date(item.receivedDateTime).getTime() : Date.now(),
        updatedAt: Date.now(),
      };
    }

    const basePath = userId ? `admin/email/users/${userId}/messages` : `admin/email/messages`
    await adminDb.ref(basePath).update(updates);
    res.json({ success: true, provider, count: Object.keys(updates).length });
  } catch (e: any) {
    console.error("syncEmailInbox error", e);
    res.status(500).json({ success: false, error: e.message || "Unknown error" });
  }
});

async function readGmailAppPasswordConfig(userId?: string) {
  const userScopedPath = userId ? `admin/email/users/${userId}/gmailAppPasswordConfig` : ""
  const sharedPath = `admin/email/gmailAppPasswordConfig`
  const snap = await adminDb.ref(userScopedPath || sharedPath).get()
  const cfg = (snap.val() || {}) as any
  return {
    email: String(cfg?.email || "").trim(),
    appPassword: String(cfg?.appPassword || "").trim(),
    senderName: String(cfg?.senderName || "").trim(),
  }
}

async function sendWithGmail(opts: {
  companyId: string;
  userId?: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  bodyHtml?: string;
  senderEmail?: string;
  senderDisplayName?: string;
  senderSignature?: string;
  authMethod?: SenderAuthMethod;
}) {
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
    })
    const from = senderName ? `"${senderName}" <${email}>` : email
    await transporter.sendMail({
      from,
      to: opts.to,
      cc: opts.cc || undefined,
      bcc: opts.bcc || undefined,
      subject: opts.subject,
      text: bodyText,
      html: bodyHtml,
    })
    return { fromEmail: email, provider: "gmail" as const }
  }

  const tokenDoc = await getOAuthTokenDoc(opts.companyId, "gmail", "default", "default", opts.userId || undefined);
  if (!tokenDoc) throw new Error("No Gmail OAuth connected");
  const client = await ensureGmailClient(tokenDoc);
  // Lazy import to keep deploy-time export analysis fast.
  const { google } = await import("googleapis");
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

  return { fromEmail, provider: "gmail" as const };
}

async function sendWithOutlook(opts: {
  companyId: string;
  userId?: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  bodyHtml?: string;
  senderSignature?: string;
}) {
  const tokenDoc = await getOAuthTokenDoc(opts.companyId, "outlook", "default", "default", opts.userId || undefined);
  if (!tokenDoc) throw new Error("No Outlook OAuth connected");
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
  return { fromEmail, provider: "outlook" as const };
}

async function dispatchOutboxItem(opts: {
  companyId: string;
  userId?: string;
  to: string;
  cc?: string;
  bcc?: string;
  subject: string;
  body: string;
  bodyHtml?: string;
  senderProvider?: Provider;
  senderEmail?: string;
  senderDisplayName?: string;
  senderSignature?: string;
  senderAuthMethod?: SenderAuthMethod;
}) {
  if (opts.senderProvider === "outlook") {
    return sendWithOutlook(opts);
  }
  if (opts.senderProvider === "gmail" || opts.senderAuthMethod === "gmailAppPassword") {
    return sendWithGmail(opts);
  }

  try {
    return await sendWithGmail(opts);
  } catch {
    return sendWithOutlook(opts);
  }
}

export const processEmailOutbox = onValueCreated(
  { ref: "admin/email/outbox/{outboxId}", region: "europe-west1" },
  async (event) => {
    const companyId = "admin";
    const outboxId = event.params.outboxId as string;
    const val: any = event.data.val();

    const outRef = adminDb.ref(`admin/email/outbox/${outboxId}`);

    try {
      const to = String(val?.to || "").trim();
      const subject = String(val?.subject || "").trim();
      const body = String(val?.body || "");
      const bodyHtml = String(val?.bodyHtml || "");
      if (!to || !subject) {
        await outRef.update({ status: "failed", error: "Missing to/subject", updatedAt: Date.now() });
        return;
      }

      await outRef.update({ status: "sending", updatedAt: Date.now() });

      const sent = await dispatchOutboxItem({
        companyId,
        to,
        cc: String(val?.cc || ""),
        bcc: String(val?.bcc || ""),
        subject,
        body,
        bodyHtml,
        senderProvider: (String(val?.senderProvider || "").trim() as Provider) || undefined,
        senderEmail: String(val?.senderEmail || "").trim(),
        senderDisplayName: String(val?.senderDisplayName || "").trim(),
        senderSignature: String(val?.senderSignature || ""),
        senderAuthMethod: (String(val?.senderAuthMethod || "").trim() as SenderAuthMethod) || undefined,
      });

      const now = Date.now();
      const msgRef = adminDb.ref(`admin/email/messages`).push();
      await msgRef.set({
        provider: sent.provider,
        direction: "outbound",
        from: sent.fromEmail || "",
        fromName: String(val?.senderDisplayName || "").trim() || undefined,
        to,
        cc: String(val?.cc || ""),
        bcc: String(val?.bcc || ""),
        subject,
        bodyPreview: body.slice(0, 500),
        body,
        bodyHtml,
        createdAt: now,
        updatedAt: now,
      });

      await outRef.update({ status: "sent", sentAt: now, updatedAt: now });
    } catch (e: any) {
      console.error("processEmailOutbox error", e);
      await outRef.update({ status: "failed", error: e.message || "Unknown error", updatedAt: Date.now() });
    }
  },
);

// Per-user outbox processing (Admin Email should be per current account)
export const processEmailOutboxUser = onValueCreated(
  { ref: "admin/email/users/{userId}/outbox/{outboxId}", region: "europe-west1" },
  async (event) => {
    const companyId = "admin";
    const userId = String(event.params.userId || "");
    const outboxId = event.params.outboxId as string;
    const val: any = event.data.val();

    const outRef = adminDb.ref(`admin/email/users/${userId}/outbox/${outboxId}`);

    try {
      const to = String(val?.to || "").trim();
      const subject = String(val?.subject || "").trim();
      const body = String(val?.body || "");
      const bodyHtml = String(val?.bodyHtml || "");
      if (!to || !subject) {
        await outRef.update({ status: "failed", error: "Missing to/subject", updatedAt: Date.now() });
        return;
      }

      await outRef.update({ status: "sending", updatedAt: Date.now() });

      const sent = await dispatchOutboxItem({
        companyId,
        userId,
        to,
        cc: String(val?.cc || ""),
        bcc: String(val?.bcc || ""),
        subject,
        body,
        bodyHtml,
        senderProvider: (String(val?.senderProvider || "").trim() as Provider) || undefined,
        senderEmail: String(val?.senderEmail || "").trim(),
        senderDisplayName: String(val?.senderDisplayName || "").trim(),
        senderSignature: String(val?.senderSignature || ""),
        senderAuthMethod: (String(val?.senderAuthMethod || "").trim() as SenderAuthMethod) || undefined,
      });

      const now = Date.now();
      const msgRef = adminDb.ref(`admin/email/users/${userId}/messages`).push();
      await msgRef.set({
        provider: sent.provider,
        direction: "outbound",
        from: sent.fromEmail || "",
        fromName: String(val?.senderDisplayName || "").trim() || undefined,
        to,
        cc: String(val?.cc || ""),
        bcc: String(val?.bcc || ""),
        subject,
        bodyPreview: body.slice(0, 500),
        body,
        bodyHtml,
        createdAt: now,
        updatedAt: now,
      });

      await outRef.update({ status: "sent", sentAt: now, updatedAt: now });
    } catch (e: any) {
      console.error("processEmailOutboxUser error", e);
      await outRef.update({ status: "failed", error: e.message || "Unknown error", updatedAt: Date.now() });
    }
  },
);
