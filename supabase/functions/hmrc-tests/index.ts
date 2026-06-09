import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { decryptSecret } from "../_shared/secretsCrypto.ts"
import { SERVER_KEYS } from "../_shared/serverKeys.ts"
import { createClient } from "npm:@supabase/supabase-js@2"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

const supabaseAdmin = createClient(
  SERVER_KEYS.supabase.url,
  SERVER_KEYS.supabase.serviceRoleKey,
)

type Action = "testHMRCAPIConnection" | "testHMRCEPSSubmission"

function normId(v: any, fallback: string): string {
  const s = String(v ?? "").trim()
  return s || fallback
}

async function loadHmrcSecrets(companyId: string, siteId: string, subsiteId: string) {
  const levels: Array<{ level: "subsite" | "site" | "company"; site: string; subsite: string }> = [
    { level: "subsite", site: siteId, subsite: subsiteId },
    { level: "site", site: siteId, subsite: "default" },
    { level: "company", site: "default", subsite: "default" },
  ]

  for (const l of levels) {
    const { data, error } = await supabaseAdmin
      .from("hmrc_secret_settings")
      .select("client_id,client_secret_enc,access_token_enc,refresh_token_enc,token_expiry,environment,level,site_id,subsite_id")
      .eq("company_id", companyId)
      .eq("site_id", l.site)
      .eq("subsite_id", l.subsite)
      .eq("level", l.level)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (data) return data as any
  }
  return null
}

function hmrcBaseUrl(environment: "sandbox" | "production"): string {
  return environment === "production" ? "https://api.service.hmrc.gov.uk" : "https://test-api.service.hmrc.gov.uk"
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401)
    await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })

    const body = await req.json().catch(() => ({}))
    const data = body?.data && typeof body.data === "object" ? body.data : body
    const action = String((data as any)?.action || (data as any)?.name || "").trim() as Action

    const companyId = String((data as any)?.companyId || "").trim()
    if (!companyId) return json({ ok: false, error: "companyId is required" }, 400)
    const siteId = normId((data as any)?.siteId, "default")
    const subsiteId = normId((data as any)?.subsiteId, "default")
    const fraudHeaders = ((data as any)?.fraudHeaders && typeof (data as any).fraudHeaders === "object")
      ? (data as any).fraudHeaders as Record<string, string>
      : undefined

    const secrets = await loadHmrcSecrets(companyId, siteId, subsiteId)
    if (!secrets) return json({ ok: false, error: "HMRC secrets not found. Connect to HMRC first." }, 412)

    const env = (secrets.environment === "production" ? "production" : "sandbox") as "sandbox" | "production"
    const baseUrl = hmrcBaseUrl(env)
    const accessToken = secrets.access_token_enc ? await decryptSecret(String(secrets.access_token_enc)) : ""
    if (!accessToken) return json({ ok: false, error: "Missing HMRC access token. Connect to HMRC first." }, 412)

    const defaultFraudHeaders: Record<string, string> = {
      "Gov-Client-Connection-Method": "WEB_APP_VIA_SERVER",
      "Gov-Client-Device-ID": `edge-${Date.now()}`,
      "Gov-Client-Timezone": "UTC+00:00",
      "Gov-Client-Browser-Do-Not-Track": "false",
    }
    const finalFraudHeaders = fraudHeaders || defaultFraudHeaders

    if (action === "testHMRCAPIConnection") {
      const employerRef = String((data as any)?.employerRef || "").trim()
      if (!employerRef) {
        // Keep behavior aligned: treat as still “registered” call? Better to fail fast.
        return json({ ok: false, error: "Missing employerRef (PAYE reference)" }, 400)
      }
      const cleanPAYERef = employerRef.toUpperCase().replace(/\s+/g, "")
      const encodedEmployerRef = encodeURIComponent(cleanPAYERef.replace("/", "%2F"))
      const endpoint = `${baseUrl}/paye/employers/${encodedEmployerRef}/submissions`

      const apiResponse = await fetch(endpoint, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
          ...finalFraudHeaders,
        },
      })
      const text = await apiResponse.text().catch(() => "")
      let responseBody: any = {}
      try {
        responseBody = text ? JSON.parse(text) : {}
      } catch {
        responseBody = { raw: text }
      }

      if (apiResponse.status === 200 || apiResponse.status === 202 || apiResponse.status === 404) {
        return json({
          success: true,
          status: apiResponse.status,
          message: "✅ API call made to HMRC and registered.",
          data: responseBody,
          registered: true,
        })
      }
      if (apiResponse.status === 401 || apiResponse.status === 403) {
        return json({
          success: false,
          status: apiResponse.status,
          message: "Authentication error. Please reconnect to HMRC.",
          data: responseBody,
          registered: false,
          requiresReconnect: true,
        })
      }
      return json({
        success: apiResponse.status < 400,
        status: apiResponse.status,
        message: `HMRC returned ${apiResponse.status}`,
        data: responseBody,
        registered: apiResponse.status < 500,
      })
    }

    if (action === "testHMRCEPSSubmission") {
      // Minimal “No Payment For Period” EPS submission. Requires PAYE + AOR from caller.
      const employerRefRaw = String((data as any)?.employerRef || "").trim()
      const accountsOfficeRefRaw = String((data as any)?.accountsOfficeRef || "").trim()
      if (!employerRefRaw) return json({ ok: false, error: "Missing employerRef" }, 400)
      if (!accountsOfficeRefRaw) return json({ ok: false, error: "Missing accountsOfficeRef" }, 400)

      const cleanPAYERef = employerRefRaw.toUpperCase().replace(/\s+/g, "")
      const cleanAOR = accountsOfficeRefRaw.toUpperCase().replace(/\s+/g, "")
      const [officeNumber, officeReference] = cleanPAYERef.split("/")
      if (!officeNumber || !officeReference) return json({ ok: false, error: "Invalid employerRef" }, 400)

      const currentYear = new Date().getFullYear()
      const taxYear = `${String(currentYear).slice(-2)}-${String(currentYear + 1).slice(-2)}`
      const currentMonth = new Date().getMonth() + 1
      let taxMonth = currentMonth - 3
      if (taxMonth <= 0) taxMonth += 12
      if (taxMonth > 12) taxMonth -= 12

      const epsXML = `<?xml version="1.0" encoding="UTF-8"?>
<IRenvelope xmlns="http://www.govtalk.gov.uk/taxation/PAYE/RTI/EmployerPaymentSummary/14-15/1">
  <IRheader>
    <Keys>
      <Key Type="TaxOfficeNumber">${officeNumber}</Key>
      <Key Type="TaxOfficeReference">${officeReference}</Key>
    </Keys>
    <PeriodEnd>${new Date().toISOString().split("T")[0]}</PeriodEnd>
    <Sender>Software</Sender>
    <SenderID>1Stop Payroll v5</SenderID>
  </IRheader>
  <EmployerPaymentSummary>
    <EmpRefs>
      <OfficeNo>${officeNumber}</OfficeNo>
      <PayeRef>${officeReference}</PayeRef>
      <AORef>${cleanAOR}</AORef>
    </EmpRefs>
    <TaxYear>${taxYear}</TaxYear>
    <PayFrequency>M</PayFrequency>
    <PayId>${taxMonth}</PayId>
    <NoPaymentForPeriod>true</NoPaymentForPeriod>
  </EmployerPaymentSummary>
</IRenvelope>`

      const employerRef = cleanPAYERef.replace("/", "%2F")
      const endpoint = `${baseUrl}/paye/employers/${employerRef}/submissions/eps`

      const apiResponse = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/xml",
          Accept: "application/json",
          ...finalFraudHeaders,
        },
        body: epsXML,
      })
      const text = await apiResponse.text().catch(() => "")
      let responseBody: any = {}
      try {
        responseBody = text ? JSON.parse(text) : {}
      } catch {
        responseBody = { raw: text }
      }

      if (apiResponse.status === 200 || apiResponse.status === 202 || apiResponse.status === 404) {
        return json({
          success: true,
          status: apiResponse.status,
          message: "✅ EPS submission API call made to HMRC and registered.",
          data: responseBody,
          registered: true,
        })
      }
      if (apiResponse.status === 401 || apiResponse.status === 403) {
        return json({
          success: false,
          status: apiResponse.status,
          message: "Authentication error. Please reconnect to HMRC.",
          data: responseBody,
          registered: false,
          requiresReconnect: true,
        })
      }
      return json({
        success: apiResponse.status < 400,
        status: apiResponse.status,
        message: `HMRC returned ${apiResponse.status}`,
        data: responseBody,
        registered: apiResponse.status < 500,
      })
    }

    return json({ ok: false, error: "Unknown action" }, 404)
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500)
  }
})

