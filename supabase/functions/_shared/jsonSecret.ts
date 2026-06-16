/** Normalize secrets pasted via CLI, PowerShell, or Supabase dashboard. */
export function normalizeSecretJsonInput(rawInput: string): string {
  let raw = String(rawInput ?? "").trim()
  if (!raw) return ""

  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1).trim()

  if (raw.toLowerCase().startsWith("base64:")) {
    raw = atob(raw.slice(7).trim())
  }

  // Peel JSON-string wrappers (single or double-encoded).
  for (let layer = 0; layer < 3; layer++) {
    if (
      (raw.startsWith('"') && raw.endsWith('"')) ||
      (raw.startsWith("'") && raw.endsWith("'"))
    ) {
      try {
        const unwrapped = JSON.parse(raw)
        if (typeof unwrapped === "string" && unwrapped.trim()) {
          raw = unwrapped.trim()
          continue
        }
      } catch {
        raw = raw.slice(1, -1).trim()
      }
      break
    }
    break
  }

  // Common when the secret was shell-escaped: {\"type\":\"service_account\",...}
  if (raw.startsWith("{\\") || /^[\[{]\\"/.test(raw)) {
    raw = raw.replace(/\\"/g, '"').replace(/\\\\n/g, "\\n")
  }

  return raw
}

export function parseJsonSecret<T = unknown>(rawInput: string, label = "JSON secret"): T {
  const first = normalizeSecretJsonInput(rawInput)
  if (!first) throw new Error(`Empty ${label}`)

  let parsed: unknown
  try {
    parsed = JSON.parse(first)
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    throw new Error(
      `${label} is invalid JSON (${msg}). Re-upload with: .\\app\\backend\\scripts\\upload-firebase-sa-secret.ps1 -KeyPath C:\\path\\to\\key.json`,
    )
  }

  if (typeof parsed === "string") {
    const second = normalizeSecretJsonInput(parsed)
    if (!second) throw new Error(`${label} decoded to an empty string`)
    try {
      parsed = JSON.parse(second)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      throw new Error(`${label} is double-encoded but still invalid (${msg})`)
    }
  }

  return parsed as T
}
