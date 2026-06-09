import * as jose from "npm:jose@5.9.6"

type ServiceAccount = {
  client_email: string
  private_key: string
}

export async function getGoogleAccessTokenFromServiceAccountJson(
  jsonStr: string,
  scopes: string[],
): Promise<string> {
  const sa = JSON.parse(jsonStr) as ServiceAccount
  const pk = String(sa.private_key || "")
  const email = String(sa.client_email || "").trim()
  if (!pk || !email) throw new Error("Invalid service account JSON")

  const key = await jose.importPKCS8(pk, "RS256")
  const scope = scopes.join(" ")
  const jwt = await new jose.SignJWT({ scope })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(email)
    .setSubject(email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt()
    .setExpirationTime("now + 45m")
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
