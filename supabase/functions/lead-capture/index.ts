import { createClient } from "npm:@supabase/supabase-js@2"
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

const supabaseAdmin = createClient(SERVER_KEYS.supabase.url, SERVER_KEYS.supabase.serviceRoleKey)

type LeadCaptureInput = {
  name: string
  email: string
  company: string
  phone?: string
  hearAboutUs?: string
  message?: string
}

function norm(v: unknown): string {
  return String(v ?? "").trim()
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405)

  try {
    const raw = await req.json().catch(() => ({}))
    const input = (raw && typeof raw === "object" && "data" in raw) ? (raw as any).data : raw
    const body = (input || {}) as Partial<LeadCaptureInput>

    const name = norm(body.name)
    const email = norm(body.email)
    const company = norm(body.company)
    const phone = norm(body.phone)
    const hearAboutUs = norm(body.hearAboutUs)
    const message = norm(body.message)

    if (!name || !email || !company) {
      return json({ success: false, error: "name, email, and company are required" }, 400)
    }

    const id = crypto.randomUUID()
    const now = Date.now()
    const path = `public/leads/${id}`
    const value = {
      id,
      name,
      email,
      company,
      phone: phone || null,
      hearAboutUs: hearAboutUs || null,
      message: message || null,
      createdAt: now,
    }

    const { error } = await supabaseAdmin
      .from("admin_kv")
      .upsert({ path, value, updated_at: now, created_at: now }, { onConflict: "path" })
    if (error) throw error

    return json({ success: true, id })
  } catch (e) {
    return json({ success: false, error: e instanceof Error ? e.message : String(e) }, 500)
  }
})

