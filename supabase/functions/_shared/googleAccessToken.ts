import * as jose from "npm:jose@5.9.6"
import { parseJsonSecret } from "./jsonSecret.ts"

type ServiceAccount = {
  client_email: string
  private_key: string
}

/** Strip BOM / accidental wrapping quotes from secrets pasted via env files or dashboards. */
export function parseServiceAccountJson(jsonStr: string): ServiceAccount {
  const sa = parseJsonSecret<ServiceAccount>(jsonStr, "FIREBASE_SERVICE_ACCOUNT_JSON")
  let pk = String(sa.private_key || "")
  if (pk.includes("\\n")) pk = pk.replace(/\\n/g, "\n")
  const email = String(sa.client_email || "").trim()
  if (!pk || !email) throw new Error("Invalid service account JSON (missing client_email or private_key)")
  return { client_email: email, private_key: pk }
}

export async function getGoogleAccessTokenFromServiceAccountJson(
  jsonStr: string,
  scopes: string[],
): Promise<string> {
  const sa = parseServiceAccountJson(jsonStr)
  const pk = String(sa.private_key || "")
  const email = String(sa.client_email || "").trim()
  if (!pk || !email) throw new Error("Invalid service account JSON")

  const key = await jose.importPKCS8(pk, "RS256")
  const scope = scopes.join(" ")
  const issuedAt = Math.floor(Date.now() / 1000)
  const jwt = await new jose.SignJWT({ scope })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(email)
    .setSubject(email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + 45 * 60)
    .sign(key)

  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  })
  const txt = await resp.text()
  if (!resp.ok) throw new Error(`Google token exchange failed (${resp.status}): ${txt.slice(0, 500)}`)
  const body = JSON.parse(txt) as { access_token?: string }
  const at = String(body.access_token || "").trim()
  if (!at) throw new Error("Missing access_token from Google")
  return at
}
