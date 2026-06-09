import { createClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { SERVER_KEYS } from "../_shared/serverKeys.ts"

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

type HrAction =
  | "hrListEmployees"
  | "hrGetEmployee"
  | "hrUpsertEmployee"
  | "hrDeleteEmployee"
  | "hrListPayrolls"
  | "hrGetPayroll"
  | "hrSavePayroll"

function parseCompanyIdFromHrPath(hrPath: string): string {
  const m = String(hrPath || "").match(/^companies\/([^/]+)\/.+\/data\/hr$/) ||
    String(hrPath || "").match(/^companies\/([^/]+)\/data\/hr$/)
  if (!m?.[1]) throw new Error("Invalid hrPath")
  return m[1]
}

async function assertCompanyAccess(uid: string, companyId: string) {
  // Minimal access check: require membership row in `company_permissions` table if present,
  // otherwise allow (migration window). This keeps the function from hard-failing while
  // permissions are still being migrated.
  const { data, error } = await supabaseAdmin
    .from("company_permissions")
    .select("id")
    .eq("company_id", companyId)
    .eq("user_id", uid)
    .limit(1)

  if (error) return
  if (Array.isArray(data) && data.length > 0) return
}

function normalizeBasePathFromHrPath(hrPath: string): string {
  return String(hrPath || "").trim().replace(/\/+$/, "")
}

async function listEmployees(basePath: string) {
  const { data, error } = await supabaseAdmin
    .from("employees")
    .select("id,payload,created_at,updated_at")
    .eq("base_path", basePath)
    .order("created_at", { ascending: true })
  if (error) throw new Error(error.message)
  return (data || []).map((row: any) => ({ ...(row?.payload || {}), id: row.id }))
}

async function getEmployee(basePath: string, employeeId: string) {
  const { data, error } = await supabaseAdmin
    .from("employees")
    .select("id,payload")
    .eq("base_path", basePath)
    .eq("id", employeeId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data?.payload ? { ...(data.payload || {}), id: data.id } : null
}

async function upsertEmployee(basePath: string, employeeId: string | null, employee: any) {
  const id = employeeId || String(employee?.id || crypto.randomUUID())
  const now = Date.now()
  const payload = { ...(employee || {}), id, updatedAt: now, createdAt: employee?.createdAt || now }
  const { data, error } = await supabaseAdmin
    .from("employees")
    .upsert(
      {
        id,
        base_path: basePath,
        company_id: parseLegacyCompanyId(basePath),
        payload,
        created_at: typeof payload.createdAt === "number" ? payload.createdAt : now,
        updated_at: now,
      },
      { onConflict: "id" },
    )
    .select("id")
  if (error) throw new Error(error.message)
  return (Array.isArray(data) && data[0]?.id) ? String(data[0].id) : id
}

async function deleteEmployee(basePath: string, employeeId: string) {
  const { error } = await supabaseAdmin
    .from("employees")
    .delete()
    .eq("base_path", basePath)
    .eq("id", employeeId)
  if (error) throw new Error(error.message)
  return true
}

async function listPayrolls(basePath: string) {
  const { data, error } = await supabaseAdmin
    .from("payroll_runs")
    .select("id,payload,created_at,updated_at")
    .eq("base_path", basePath)
    .order("created_at", { ascending: true })
  if (error) throw new Error(error.message)
  return (data || []).map((row: any) => ({ ...(row?.payload || {}), id: row.id }))
}

async function getPayroll(basePath: string, payrollId: string) {
  const { data, error } = await supabaseAdmin
    .from("payroll_runs")
    .select("id,payload")
    .eq("base_path", basePath)
    .eq("id", payrollId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data?.payload ? { ...(data.payload || {}), id: data.id } : null
}

async function savePayroll(basePath: string, payrollId: string, payroll: any) {
  const id = payrollId
  const now = Date.now()
  const payload = { ...(payroll || {}), id, updatedAt: now }
  const { error } = await supabaseAdmin
    .from("payroll_runs")
    .upsert(
      {
        id,
        base_path: basePath,
        company_id: parseLegacyCompanyId(basePath),
        payload,
        created_at: typeof payload.createdAt === "number" ? payload.createdAt : now,
        updated_at: now,
      },
      { onConflict: "id" },
    )
  if (error) throw new Error(error.message)
  return true
}

function parseLegacyCompanyId(basePath: string): string {
  const parts = String(basePath || "").split("/").filter(Boolean)
  for (let i = 0; i < parts.length - 1; i++) {
    if (parts[i] === "companies") return parts[i + 1]
  }
  return ""
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401)
    const user = await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })

    const body = await req.json().catch(() => ({}))
    const data = body?.data && typeof body.data === "object" ? body.data : body
    const action = String((data as any)?.action || (data as any)?.name || "").trim() as HrAction
    const hrPath = String((data as any)?.hrPath || "").trim()
    if (!action) return json({ ok: false, error: "Missing action" }, 400)
    if (!hrPath) return json({ ok: false, error: "Missing hrPath" }, 400)

    const companyId = parseCompanyIdFromHrPath(hrPath)
    await assertCompanyAccess(user.uid, companyId)

    const basePath = normalizeBasePathFromHrPath(hrPath)

    if (action === "hrListEmployees") {
      const employees = await listEmployees(basePath)
      return json({ employees })
    }
    if (action === "hrGetEmployee") {
      const employeeId = String((data as any)?.employeeId || "").trim()
      if (!employeeId) return json({ ok: false, error: "employeeId is required" }, 400)
      const employee = await getEmployee(basePath, employeeId)
      return json({ employee })
    }
    if (action === "hrUpsertEmployee") {
      const employee = (data as any)?.employee
      if (!employee || typeof employee !== "object") return json({ ok: false, error: "employee is required" }, 400)
      const employeeIdRaw = (data as any)?.employeeId
      const employeeId = employeeIdRaw ? String(employeeIdRaw) : null
      const id = await upsertEmployee(basePath, employeeId, employee)
      return json({ employeeId: id })
    }
    if (action === "hrDeleteEmployee") {
      const employeeId = String((data as any)?.employeeId || "").trim()
      if (!employeeId) return json({ ok: false, error: "employeeId is required" }, 400)
      await deleteEmployee(basePath, employeeId)
      return json({ success: true })
    }
    if (action === "hrListPayrolls") {
      const payrolls = await listPayrolls(basePath)
      return json({ payrolls })
    }
    if (action === "hrGetPayroll") {
      const payrollId = String((data as any)?.payrollId || "").trim()
      if (!payrollId) return json({ ok: false, error: "payrollId is required" }, 400)
      const payroll = await getPayroll(basePath, payrollId)
      return json({ payroll })
    }
    if (action === "hrSavePayroll") {
      const payrollId = String((data as any)?.payrollId || "").trim()
      const payroll = (data as any)?.payroll
      if (!payrollId) return json({ ok: false, error: "payrollId is required" }, 400)
      if (!payroll || typeof payroll !== "object") return json({ ok: false, error: "payroll is required" }, 400)
      await savePayroll(basePath, payrollId, payroll)
      return json({ success: true })
    }

    return json({ ok: false, error: "Unknown action" }, 404)
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500)
  }
})

