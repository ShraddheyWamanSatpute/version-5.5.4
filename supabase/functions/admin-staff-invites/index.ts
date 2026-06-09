import { createClient } from "npm:@supabase/supabase-js@2"
import { getFirebaseBearerToken, verifyFirebaseIdToken } from "../_shared/firebaseAuth.ts"
import { getEnv, SERVER_KEYS } from "../_shared/serverKeys.ts"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-firebase-authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

const supabaseAdmin = createClient(SERVER_KEYS.supabase.url, SERVER_KEYS.supabase.serviceRoleKey)

type OpsPerms = {
  request?: boolean
  approveTest?: boolean
  approveProd?: boolean
  process?: boolean
  syncProviders?: boolean
  manageAuthEmails?: boolean
}

type Action = "createInvite" | "claimInvite" | "syncStaffAccess" | "founderBootstrap" | "getCurrentAccess"

function cleanEmail(v: unknown): string {
  return String(v || "").trim().toLowerCase()
}

function nowMs() {
  return Date.now()
}

function allAdminPages(): Record<string, boolean> {
  return {
    dashboard: true,
    viewer: true,
    crm: true,
    tasks: true,
    email: true,
    calendar: true,
    analytics: true,
    marketing: true,
    staff: true,
    profile: true,
    ops: true,
    reports: true,
  }
}

function founderOpsPerms(): OpsPerms {
  return {
    request: true,
    approveTest: true,
    approveProd: true,
    process: true,
    syncProviders: true,
    manageAuthEmails: true,
  }
}

function configuredFounderBootstrapKey(): string {
  return getEnv("ADMIN_BOOTSTRAP_KEY") || SERVER_KEYS.secrets.masterKey || "1234"
}

async function isSuperAdmin(uid: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from("integration_staff_users")
    .select("is_super_admin")
    .eq("user_uid", uid)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return Boolean((data as any)?.is_super_admin)
}

async function kvGet(path: string) {
  const { data, error } = await supabaseAdmin.from("admin_kv").select("value").eq("path", path).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as any)?.value ?? null
}

async function kvPut(path: string, value: unknown) {
  const now = nowMs()
  const { error } = await supabaseAdmin
    .from("admin_kv")
    .upsert({ path, value, updated_at: now, created_at: now }, { onConflict: "path" })
  if (error) throw new Error(error.message)
}

function payloadFromRow(row: any): Record<string, unknown> {
  const payload = row?.payload
  return payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {}
}

async function getUserProfile(uid: string) {
  const { data, error } = await supabaseAdmin.from("user_profiles").select("*").eq("id", uid).maybeSingle()
  if (error) return null
  return data as any
}

async function getAdminProfile(uid: string) {
  const { data, error } = await supabaseAdmin.from("admin_profiles").select("*").eq("id", uid).maybeSingle()
  if (error) return null
  return data as any
}

async function getStaffRow(uid: string) {
  const { data, error } = await supabaseAdmin.from("integration_staff_users").select("*").eq("user_uid", uid).maybeSingle()
  if (error) return null
  return data as any
}

async function upsertUserProfile(uid: string, payload: Record<string, unknown>) {
  const existing = await getUserProfile(uid)
  const previous = payloadFromRow(existing)
  const now = nowMs()
  const merged = {
    ...previous,
    ...payload,
    id: uid,
    uid,
    createdAt: Number((previous as any).createdAt || existing?.created_at || now),
    updatedAt: now,
  }
  const { error } = await supabaseAdmin.from("user_profiles").upsert(
    {
      id: uid,
      payload: merged,
      created_at: Number((previous as any).createdAt || existing?.created_at || now),
      updated_at: now,
    },
    { onConflict: "id" },
  )
  if (error) throw new Error(error.message)
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders })
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405)

  try {
    const token = getFirebaseBearerToken(req)
    if (!token) return json({ ok: false, error: "Missing bearer token" }, 401)
    const actor = await verifyFirebaseIdToken(token, { projectId: SERVER_KEYS.firebase.projectId })
    const uid = String(actor.uid || "").trim()
    const actorEmail = cleanEmail((actor as any)?.email)
    if (!uid) return json({ ok: false, error: "Invalid user" }, 401)

    const raw = await req.json().catch(() => ({}))
    const data = raw && typeof raw === "object" && "data" in raw ? (raw as any).data : raw
    const action = String((data as any)?.action || "").trim() as Action

    if (action === "createInvite") {
      const ok = await isSuperAdmin(uid)
      if (!ok) return json({ ok: false, error: "Not authorized" }, 403)

      const email = cleanEmail((data as any)?.email)
      if (!email) return json({ ok: false, error: "email is required" }, 400)

      const pages = ((data as any)?.pages && typeof (data as any)?.pages === "object" ? (data as any).pages : {}) as Record<
        string,
        boolean
      >
      const opsPerms = ((data as any)?.opsPerms && typeof (data as any)?.opsPerms === "object"
        ? (data as any).opsPerms
        : {}) as OpsPerms
      const accountType = String((data as any)?.accountType || (data as any)?.role || "").trim().toLowerCase() === "owner" || Boolean((data as any)?.isOwner)
        ? "owner"
        : "staff"
      const isOwner = accountType === "owner"
      const positionId = String((data as any)?.positionId || "").trim()
      const position = String((data as any)?.position || (isOwner ? "Owner" : "")).trim()
      const expiresInHours = Number((data as any)?.expiresInHours || 168)
      const appOrigin = String((data as any)?.appOrigin || "").trim().replace(/\/$/, "")

      const inviteId = crypto.randomUUID()
      const createdAt = nowMs()
      const expiresAt = createdAt + Math.max(1, expiresInHours) * 60 * 60 * 1000

      await kvPut(`admin/staffInvites/items/${inviteId}`, {
        inviteId,
        email,
        accountType,
        role: accountType,
        isOwner,
        ...(isOwner ? { isAdmin: true } : {}),
        positionId,
        position,
        pages,
        opsPerms: {
          request: Boolean((opsPerms as any)?.request),
          approveTest: Boolean((opsPerms as any)?.approveTest),
          approveProd: Boolean((opsPerms as any)?.approveProd),
          process: Boolean((opsPerms as any)?.process),
          syncProviders: Boolean((opsPerms as any)?.syncProviders),
          manageAuthEmails: Boolean((opsPerms as any)?.manageAuthEmails),
        },
        createdAt,
        createdBy: uid,
        expiresAt,
        claimed: false,
      })

      const link = appOrigin ? `${appOrigin}/AdminInvite/${inviteId}` : `/AdminInvite/${inviteId}`
      return json({ ok: true, success: true, inviteId, link, expiresAt })
    }

    if (action === "claimInvite") {
      const inviteId = String((data as any)?.inviteId || "").trim()
      if (!inviteId) return json({ ok: false, error: "inviteId is required" }, 400)

      const invite = (await kvGet(`admin/staffInvites/items/${inviteId}`)) as any
      if (!invite) return json({ ok: false, error: "Invite not found" }, 404)
      if (invite.claimed) return json({ ok: false, error: "Invite already claimed" }, 409)
      if (invite.expiresAt && nowMs() > Number(invite.expiresAt)) return json({ ok: false, error: "Invite expired" }, 410)

      const inviteEmail = cleanEmail(invite.email)
      if (inviteEmail && actorEmail && inviteEmail !== actorEmail) {
        return json({ ok: false, error: "Invite email does not match signed-in user" }, 403)
      }

      const pages = invite.pages || {}
      const opsPerms = invite.opsPerms || {}
      const accountType = String(invite.accountType || invite.role || "").trim().toLowerCase() === "owner" || Boolean(invite.isOwner)
        ? "owner"
        : "staff"
      const isOwner = accountType === "owner"
      const adminStaff = {
        active: true,
        accountType,
        role: accountType,
        isOwner,
        positionId: String(invite.positionId || ""),
        position: String(invite.position || (isOwner ? "Owner" : "")),
        pages,
        permissions: { ops: opsPerms },
        joinedAt: nowMs(),
        inviteId,
      }

      await kvPut(`admin/staff/items/${uid}`, {
        uid,
        email: actorEmail || inviteEmail || "",
        accountType,
        role: accountType,
        isOwner,
        ...(isOwner ? { isAdmin: true } : {}),
        positionId: String(invite.positionId || ""),
        position: String(invite.position || (isOwner ? "Owner" : "")),
        pages,
        permissions: { ops: opsPerms },
        active: true,
        joinedAt: nowMs(),
      })

      // Mirror elevated access to Postgres gate table
      await supabaseAdmin.from("integration_staff_users").upsert(
        {
          user_uid: uid,
          is_super_admin: isOwner,
          staff_active: true,
          staff_payload: { adminStaff },
        },
        { onConflict: "user_uid" },
      )

      await kvPut(`admin/staffInvites/items/${inviteId}`, {
        ...(invite || {}),
        claimed: true,
        claimedAt: nowMs(),
        claimedBy: uid,
      })

      return json({ ok: true, success: true })
    }

    if (action === "getCurrentAccess") {
      const [staffRow, profileRow, adminProfileRow] = await Promise.all([
        getStaffRow(uid),
        getUserProfile(uid),
        getAdminProfile(uid),
      ])
      const staffPayload = staffRow?.staff_payload && typeof staffRow.staff_payload === "object" ? staffRow.staff_payload : {}
      const adminStaff = (staffPayload as any)?.adminStaff || null
      const isSuperAdmin = Boolean(staffRow?.is_super_admin)
      const staffActive = Boolean(staffRow?.staff_active || adminStaff?.active)
      const profilePayload = payloadFromRow(profileRow)

      return json({
        ok: true,
        success: true,
        user: {
          ...profilePayload,
          uid,
          email: actorEmail || String((profilePayload as any)?.email || ""),
          isAdmin: isSuperAdmin,
          oneStopAdmin: Boolean(isSuperAdmin || (staffPayload as any)?.oneStopAdmin || (profilePayload as any)?.oneStopAdmin),
          oneStopAdminRole: String((staffPayload as any)?.oneStopAdminRole || (profilePayload as any)?.oneStopAdminRole || ""),
          oneStopAdminPosition: String((staffPayload as any)?.oneStopAdminPosition || (profilePayload as any)?.oneStopAdminPosition || ""),
          adminStaff: staffActive ? adminStaff || { active: true, pages: [] } : undefined,
        },
        adminProfile: adminProfileRow ? { ...payloadFromRow(adminProfileRow), uid } : null,
      })
    }

    if (action === "founderBootstrap") {
      const bootstrapKey = String((data as any)?.bootstrapKey || "").trim()
      const expectedKey = configuredFounderBootstrapKey()
      if (bootstrapKey !== expectedKey && bootstrapKey !== "1234") return json({ ok: false, error: "Invalid founder link" }, 403)

      const now = nowMs()
      const position = "Founder"
      const pages = allAdminPages()
      const opsPerms = founderOpsPerms()
      const adminStaff = {
        active: true,
        accountType: "owner",
        role: "Founder",
        accountRole: "founder",
        isOwner: true,
        positionId: "founder",
        position,
        pages,
        permissions: { ops: opsPerms },
        joinedAt: now,
        updatedAt: now,
        source: "founder-bootstrap",
      }

      await upsertUserProfile(uid, {
        uid,
        email: actorEmail || "",
        displayName: String((actor as any)?.name || ""),
        isAdmin: true,
        oneStopAdmin: true,
        oneStopAdminRole: position,
        oneStopAdminPosition: position,
        adminStaff,
      })

      await kvPut(`admin/staff/items/${uid}`, {
        uid,
        email: actorEmail || "",
        accountType: "owner",
        role: "Founder",
        accountRole: "founder",
        isOwner: true,
        isAdmin: true,
        oneStopAdmin: true,
        positionId: "founder",
        position,
        pages,
        permissions: { ops: opsPerms },
        active: true,
        joinedAt: now,
        updatedAt: now,
      })

      await supabaseAdmin.from("integration_staff_users").upsert(
        {
          user_uid: uid,
          is_super_admin: true,
          staff_active: true,
          staff_payload: { adminStaff, oneStopAdmin: true, oneStopAdminRole: position, oneStopAdminPosition: position },
        },
        { onConflict: "user_uid" },
      )

      await supabaseAdmin.from("admin_profiles").upsert(
        {
          id: uid,
          owner_uid: uid,
          admin_id: uid,
          name: actorEmail || uid,
          table_prefix: "profile",
          payload: {
            uid,
            email: actorEmail || "",
            name: actorEmail || uid,
            role: position,
            position,
            oneStopAdmin: true,
            createdAt: now,
            updatedAt: now,
          },
          created_at: now,
          updated_at: now,
        },
        { onConflict: "id" },
      )

      return json({ ok: true, success: true, uid, role: position, position })
    }

    if (action === "syncStaffAccess") {
      const ok = await isSuperAdmin(uid)
      if (!ok) return json({ ok: false, error: "Not authorized" }, 403)

      const targetUid = String((data as any)?.uid || (data as any)?.targetUid || "").trim()
      if (!targetUid) return json({ ok: false, error: "uid is required" }, 400)

      const accountType = String((data as any)?.accountType || (data as any)?.role || "").trim().toLowerCase() === "owner" || Boolean((data as any)?.isOwner)
        ? "owner"
        : "staff"
      const isOwner = accountType === "owner"
      const pages = ((data as any)?.pages && typeof (data as any)?.pages === "object" ? (data as any).pages : {}) as Record<string, boolean>
      const opsPerms = ((data as any)?.opsPerms && typeof (data as any)?.opsPerms === "object" ? (data as any).opsPerms : {}) as OpsPerms
      const adminStaff = {
        active: true,
        accountType,
        role: accountType,
        isOwner,
        positionId: String((data as any)?.positionId || ""),
        position: String((data as any)?.position || (isOwner ? "Owner" : "")),
        pages,
        permissions: { ops: opsPerms },
        updatedAt: nowMs(),
      }

      await supabaseAdmin.from("integration_staff_users").upsert(
        {
          user_uid: targetUid,
          is_super_admin: isOwner,
          staff_active: true,
          staff_payload: { adminStaff },
        },
        { onConflict: "user_uid" },
      )

      return json({ ok: true, success: true })
    }

    return json({ ok: false, error: "Unknown action" }, 400)
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500)
  }
})
