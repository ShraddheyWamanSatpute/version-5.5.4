import { onRequest } from "firebase-functions/v2/https"
import { getAuth } from "firebase-admin/auth"
import { FUNCTION_KEYS } from "./keys"
import { upsertIntegrationStaffUser } from "./supabaseMembership"

type BootstrapMode = "create" | "promote"

function isEmulator(): boolean {
  return Boolean(process.env.FUNCTIONS_EMULATOR) || Boolean(process.env.FIREBASE_EMULATOR_HUB)
}

function json(res: any, status: number, body: any) {
  res.status(status).set("Content-Type", "application/json").send(JSON.stringify(body))
}

function founderAdminStaff(now: number) {
  return {
    active: true,
    accountType: "owner",
    role: "Founder",
    accountRole: "founder",
    isOwner: true,
    positionId: "founder",
    position: "Founder",
    pages: {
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
    },
    permissions: {
      ops: {
        request: true,
        approveTest: true,
        approveProd: true,
        process: true,
        syncProviders: true,
        manageAuthEmails: true,
      },
    },
    joinedAt: now,
    updatedAt: now,
    source: "admin-bootstrap",
  }
}

export const bootstrapAdmin = onRequest({ cors: true }, async (req, res) => {
  if (req.method === "OPTIONS") {
    res.status(204).send("")
    return
  }
  if (req.method !== "POST") {
    json(res, 405, { success: false, error: "Method not allowed" })
    return
  }

  const body = (req.body || {}) as any
  const mode = String(body.mode || "") as BootstrapMode

  const enabledByKey = Boolean(FUNCTION_KEYS?.adminBootstrap?.enabled) &&
    String(body.bootstrapKey || "") === String(FUNCTION_KEYS?.adminBootstrap?.key || "")

  if (!isEmulator() && !enabledByKey) {
    json(res, 403, { success: false, error: "Admin bootstrap is disabled." })
    return
  }

  if (mode !== "create" && mode !== "promote") {
    json(res, 400, { success: false, error: "Invalid mode. Use 'create' or 'promote'." })
    return
  }

  try {
    const adminAuth = getAuth()
    const now = Date.now()

    let userRecord: any
    let passwordEcho: string | undefined
    let promotedFrom: "auth" = "auth"

    if (mode === "create") {
      const email = String(body.email || "").trim().toLowerCase()
      const password = String(body.password || "")
      const displayName = String(body.displayName || "Test Admin").trim()
      if (!email || !password) {
        json(res, 400, { success: false, error: "email and password are required for create." })
        return
      }

      userRecord = await adminAuth.createUser({
        email,
        password,
        displayName,
        emailVerified: true,
      })
      passwordEcho = password
    } else {
      const targetUid = String(body.uid || "").trim()
      const targetEmail = String(body.email || "").trim().toLowerCase()
      if (!targetUid && !targetEmail) {
        json(res, 400, { success: false, error: "uid or email is required for promote." })
        return
      }

      if (targetUid) {
        userRecord = await adminAuth.getUser(targetUid)
      } else {
        try {
          userRecord = await adminAuth.getUserByEmail(targetEmail)
        } catch {
          json(res, 404, { success: false, error: "No Firebase Auth user found for that email." })
          return
        }
      }
    }

    const uid = userRecord.uid
    const email = userRecord.email || ""

    try {
      await adminAuth.setCustomUserClaims(uid, {
        ...(userRecord.customClaims || {}),
        isAdmin: true,
      })
    } catch {
      // Claims are optional for this app; Supabase integration_staff_users is the access source of truth.
    }

    const adminStaff = founderAdminStaff(now)
    await upsertIntegrationStaffUser({
      user_uid: uid,
      is_super_admin: true,
      staff_active: true,
      staff_payload: {
        adminStaff,
        oneStopAdmin: true,
        oneStopAdminRole: "Founder",
        oneStopAdminPosition: "Founder",
      },
    })

    json(res, 200, {
      success: true,
      mode,
      uid,
      email,
      password: passwordEcho, // only present for create
      emulator: isEmulator(),
      promotedFrom,
    })
  } catch (e: any) {
    json(res, 500, { success: false, error: e?.message || String(e) })
  }
})

