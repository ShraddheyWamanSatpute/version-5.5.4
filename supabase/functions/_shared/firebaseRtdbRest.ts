import { getGoogleAccessTokenFromServiceAccountJson } from "./googleAccessToken.ts"

let cachedToken: { token: string; expMs: number } | undefined

async function getRtdbAccessToken(saJson: string): Promise<string> {
  const now = Date.now()
  if (cachedToken && cachedToken.expMs > now + 60_000) return cachedToken.token
  const token = await getGoogleAccessTokenFromServiceAccountJson(saJson, [
    "https://www.googleapis.com/auth/firebase.database",
    "https://www.googleapis.com/auth/userinfo.email",
  ])
  cachedToken = { token, expMs: now + 50 * 60 * 1000 }
  return token
}

function encodeRtdbPath(path: string): string {
  return String(path || "")
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("%2F")
}

export async function rtdbGetJson(opts: {
  databaseUrl: string
  serviceAccountJson: string
  path: string
}): Promise<unknown> {
  const base = opts.databaseUrl.replace(/\/+$/, "")
  const enc = encodeRtdbPath(opts.path)
  const token = await getRtdbAccessToken(opts.serviceAccountJson)
  const url = `${base}/${enc}.json?access_token=${encodeURIComponent(token)}`
  const res = await fetch(url)
  const txt = await res.text()
  if (!res.ok) throw new Error(`RTDB GET ${opts.path} (${res.status}): ${txt.slice(0, 400)}`)
  if (!txt || txt === "null") return null
  return JSON.parse(txt)
}

export async function rtdbPatchJson(opts: {
  databaseUrl: string
  serviceAccountJson: string
  path: string
  body: unknown
}): Promise<void> {
  const base = opts.databaseUrl.replace(/\/+$/, "")
  const enc = encodeRtdbPath(opts.path)
  const token = await getRtdbAccessToken(opts.serviceAccountJson)
  const url = `${base}/${enc}.json?access_token=${encodeURIComponent(token)}`
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts.body ?? {}),
  })
  if (!res.ok) {
    const t = await res.text()
    throw new Error(`RTDB PATCH ${opts.path} (${res.status}): ${t.slice(0, 400)}`)
  }
}

export async function rtdbPutJson(opts: {
  databaseUrl: string
  serviceAccountJson: string
  path: string
  body: unknown
}): Promise<void> {
  const base = opts.databaseUrl.replace(/\/+$/, "")
  const enc = encodeRtdbPath(opts.path)
  const token = await getRtdbAccessToken(opts.serviceAccountJson)
  const url = `${base}/${enc}.json?access_token=${encodeURIComponent(token)}`
  const res = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts.body ?? {}),
  })
  if (!res.ok) {
    const t = await res.text()
    throw new Error(`RTDB PUT ${opts.path} (${res.status}): ${t.slice(0, 400)}`)
  }
}
