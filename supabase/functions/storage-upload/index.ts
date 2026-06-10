import { createClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { SERVER_KEYS, getEnv } from "../_shared/serverKeys.ts"
import { readAuthzMode, enforceCompanyAccess } from "../_shared/authz.ts"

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

const BUCKET = "app-files"

const supabaseAdmin = createClient(SERVER_KEYS.supabase.url, SERVER_KEYS.supabase.serviceRoleKey)

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("", { status: 204, headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing Authorization bearer token" }, 401)
    const user = await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })

    const form = await req.formData()
    const file = form.get("file")
    const folder = String(form.get("folder") || "").trim()

    if (!file || !(file instanceof File)) return json({ ok: false, error: "Missing file" }, 400)
    if (!folder) return json({ ok: false, error: "Missing folder" }, 400)

    // Authorize against the company in the destination folder. Company-scoped
    // folders look like `companies/<id>/...` or `<category>/<companyId>/...`
    // (e.g. checklist-photos/<companyId>/...); an explicit `companyId` field wins.
    const folderParts = folder.replace(/^\/+|\/+$/g, "").split("/").filter(Boolean)
    const companiesIdx = folderParts.indexOf("companies")
    const companyId =
      String(form.get("companyId") || "").trim() ||
      (companiesIdx >= 0 ? folderParts[companiesIdx + 1] : "") ||
      (folderParts.length >= 3 ? folderParts[1] : "") ||
      null
    await enforceCompanyAccess(
      supabaseAdmin,
      user.uid,
      companyId,
      readAuthzMode(getEnv),
      `storage-upload folder=${folder}`,
    )

    const safeName = String(file.name || "file").replace(/[^a-zA-Z0-9._-]/g, "_")
    const unique = `${Date.now()}_${crypto.randomUUID()}_${safeName}`
    const objectPath = `${folder.replace(/^\/+|\/+$/g, "")}/${unique}`

    const bytes = new Uint8Array(await file.arrayBuffer())
    const { error: uploadError } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(objectPath, bytes, { contentType: file.type || "application/octet-stream", upsert: false })
    if (uploadError) throw uploadError

    // Create a long-lived signed URL (1 year) so we don't need public buckets.
    const { data: signed, error: signedErr } = await supabaseAdmin.storage
      .from(BUCKET)
      .createSignedUrl(objectPath, 60 * 60 * 24 * 365)
    if (signedErr) throw signedErr

    return json({ ok: true, bucket: BUCKET, path: objectPath, url: signed?.signedUrl || null })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    const status = msg.toLowerCase().includes("forbidden") ? 403 : 500
    return json({ ok: false, error: msg }, status)
  }
})

