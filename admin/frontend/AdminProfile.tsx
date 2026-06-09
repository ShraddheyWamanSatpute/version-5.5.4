import type React from "react"
import { useEffect, useMemo, useRef, useState } from "react"
import { Avatar, Box, Button, Card, CardContent, Divider, Grid, TextField, Typography, Alert, CircularProgress } from "@mui/material"
import { Person as PersonIcon, PhotoCamera as PhotoCameraIcon, Delete as DeleteIcon } from "@mui/icons-material"
import DataHeader from "../../app/frontend/components/reusable/DataHeader"
import { useAdmin } from "../backend/context/AdminContext"
import { saveAdminProfile } from "../backend/functions/AdminProfile"
import { listUnderPrefix, setCollectionItem } from "./shared/adminCollection"
import { adminGet } from "./shared/adminStore"
import { nowMs, rootUpdate } from "./shared/rtdb"

const STAFF_CARDS_PREFIX = "admin/staffCards"
import { AdminPageShell } from "./shared/AdminPageShell"

type StaffCardDoc = {
  uid: string
  // Public card fields (already used by landing page)
  displayName?: string
  title?: string
  company?: string
  email?: string
  phone?: string
  website?: string
  photoURL?: string

  // Profile fields requested
  firstName?: string
  lastName?: string
  linkedin?: string

  // Company + socials (managed here, used by QR/landing)
  companyWebsite?: string
  companyLinkedin?: string
  companyInstagram?: string
  companyFacebook?: string
  companyTwitter?: string

  createdAt?: number
  updatedAt?: number
}

export default function AdminProfile() {
  const { state } = useAdmin()
  const uid = state.user?.uid || ""

  const [loading, setLoading] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [maintenanceBusy, setMaintenanceBusy] = useState(false)
  const [maintenanceMsg, setMaintenanceMsg] = useState<string | null>(null)

  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    linkedin: "",
    photoURL: "",
    title: "",
    companyName: "",
    companyWebsite: "",
    companyLinkedin: "",
    companyInstagram: "",
    companyFacebook: "",
    companyTwitter: "",
  })

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)

  const displayName = useMemo(() => {
    const fromNames = `${form.firstName} ${form.lastName}`.trim()
    return fromNames || state.user?.email || "Admin"
  }, [form.firstName, form.lastName, state.user?.email])

  const handlePhotoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    setPhotoError(null)
    const file = event.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith("image/")) {
      setPhotoError("Please choose an image file.")
      return
    }
    // Photos are stored inline as data URLs; keep them reasonably small.
    if (file.size > 2 * 1024 * 1024) {
      setPhotoError("Image is too large. Please pick one under 2MB.")
      return
    }

    const reader = new FileReader()
    reader.onload = (e) => {
      const result = e.target?.result as string
      setForm((p) => ({ ...p, photoURL: result }))
    }
    reader.onerror = () => setPhotoError("We couldn't read that image. Please try another file.")
    reader.readAsDataURL(file)
  }

  const clearPhoto = () => {
    setForm((p) => ({ ...p, photoURL: "" }))
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  useEffect(() => {
    const run = async () => {
      if (!uid) return
      setLoading(true)
      setError(null)
      setSaved(false)
      try {
        const raw = await adminGet(`${STAFF_CARDS_PREFIX}/items/${uid}`)
        const v: StaffCardDoc = (raw && typeof raw === "object" ? raw : {}) as StaffCardDoc

        const inferredName =
          v.displayName ||
          `${v.firstName || ""} ${v.lastName || ""}`.trim() ||
          state.user?.displayName ||
          ""

        const inferredFirst = v.firstName || (inferredName || "").split(" ").slice(0, 1).join(" ")
        const inferredLast = v.lastName || (inferredName || "").split(" ").slice(1).join(" ")

        setForm({
          firstName: inferredFirst || "",
          lastName: inferredLast || "",
          email: v.email || state.user?.email || "",
          phone: v.phone || "",
          linkedin: v.linkedin || "",
          photoURL: v.photoURL || state.user?.photoURL || "",
          title: v.title || "",
          companyName: v.company || "",
          companyWebsite: v.companyWebsite || v.website || "",
          companyLinkedin: v.companyLinkedin || "",
          companyInstagram: v.companyInstagram || "",
          companyFacebook: v.companyFacebook || "",
          companyTwitter: v.companyTwitter || "",
        })
      } catch (e: any) {
        setError(e?.message || "Failed to load profile")
      } finally {
        setLoading(false)
      }
    }
    run()
  }, [uid, state.user?.email, state.user?.photoURL, state.user])

  const save = async () => {
    if (!uid) return
    setLoading(true)
    setError(null)
    setSaved(false)
    try {
      const now = Date.now()

      const doc: StaffCardDoc = {
        uid,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        displayName: `${form.firstName} ${form.lastName}`.trim() || displayName,
        title: form.title.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        linkedin: form.linkedin.trim(),
        photoURL: form.photoURL.trim(),

        // Public-facing company fields (kept for backward compatibility)
        company: form.companyName.trim(),
        website: form.companyWebsite.trim(),

        // Company socials
        companyWebsite: form.companyWebsite.trim(),
        companyLinkedin: form.companyLinkedin.trim(),
        companyInstagram: form.companyInstagram.trim(),
        companyFacebook: form.companyFacebook.trim(),
        companyTwitter: form.companyTwitter.trim(),

        updatedAt: now,
      }

      const existing = await adminGet(`${STAFF_CARDS_PREFIX}/items/${uid}`)
      doc.createdAt = (existing && typeof existing === "object" ? (existing as any)?.createdAt : null) || now
      await Promise.all([
        setCollectionItem(STAFF_CARDS_PREFIX, uid, doc),
        saveAdminProfile({
          uid,
          name: doc.displayName || doc.email || "Admin",
          email: doc.email || "",
          position: doc.title || "",
          photoURL: doc.photoURL || "",
          phone: doc.phone || "",
          company: doc.company || "",
          linkedin: doc.linkedin || "",
          website: doc.companyWebsite || "",
          companyWebsite: doc.companyWebsite || "",
          companyLinkedin: doc.companyLinkedin || "",
          companyInstagram: doc.companyInstagram || "",
          companyFacebook: doc.companyFacebook || "",
          companyTwitter: doc.companyTwitter || "",
          createdAt: doc.createdAt,
          updatedAt: doc.updatedAt,
        }),
      ])
      setSaved(true)
    } catch (e: any) {
      setError(e?.message || "Failed to save profile")
    } finally {
      setLoading(false)
    }
  }

  const runBackfill = async () => {
    setMaintenanceBusy(true)
    setMaintenanceMsg(null)
    try {
      const now = nowMs()

      const [projects, tasks, opps, taskLinksRows, internalEvents] = await Promise.all([
        listUnderPrefix("admin/projects"),
        listUnderPrefix("admin/tasks"),
        listUnderPrefix("admin/crm/opportunities"),
        listUnderPrefix("admin/calendar/taskLinks"),
        listUnderPrefix("admin/calendar/events"),
      ])

      const updates: Record<string, any> = {}

      for (const { id: projectId, value: raw } of projects) {
        const clientId = String(raw?.clientId || "").trim()
        if (!clientId) continue
        updates[`admin/index/projectsByClient/${clientId}/${projectId}`] = true
        const ownerUserId = String(raw?.ownerUserId || "").trim()
        if (ownerUserId) updates[`admin/index/projectsByOwner/${ownerUserId}/${projectId}`] = true
      }

      for (const { id: taskId, value: raw } of tasks) {
        const clientId = String(raw?.clientId || "").trim()
        const projectId = String(raw?.projectId || "").trim()
        if (clientId) updates[`admin/index/tasksByClient/${clientId}/${taskId}`] = true
        if (projectId) updates[`admin/index/tasksByProject/${projectId}/${taskId}`] = true
        const assignees = Array.isArray(raw?.assigneeUserIds) ? raw.assigneeUserIds : []
        for (const assigneeUid of assignees) {
          const v = String(assigneeUid || "").trim()
          if (v) updates[`admin/index/tasksByAssignee/${v}/${taskId}`] = true
        }
      }

      for (const { id: oppId, value: raw } of opps) {
        const clientId = String(raw?.clientId || "").trim()
        if (!clientId) continue
        updates[`admin/index/opportunitiesByClient/${clientId}/${oppId}`] = true
        const ownerUserId = String(raw?.ownerUserId || "").trim()
        if (ownerUserId) updates[`admin/index/opportunitiesByOwner/${ownerUserId}/${oppId}`] = true
      }

      for (const { id: taskId, value: byProvider } of taskLinksRows) {
        const providers = (byProvider as any) || {}
        for (const [provider, link] of Object.entries(providers)) {
          const calendarId = String((link as any)?.calendarId || "").trim()
          const eventId = String((link as any)?.eventId || "").trim()
          if (!calendarId || !eventId) continue
          updates[`admin/calendar/links/task/${taskId}/${provider}/${eventId}`] = { calendarId, eventId, updatedAt: now }
        }
      }

      for (const { id: eventId, value: e } of internalEvents) {
        const updatedAt = Number(e?.updatedAt || e?.startAt || now)
        const writeLink = (entityType: string, entityId: any) => {
          const id = String(entityId || "").trim()
          if (!id) return
          updates[`admin/calendar/links/${entityType}/${id}/internal/${String(e?.id || eventId)}`] = { eventId: String(e?.id || eventId), updatedAt }
        }
        writeLink("task", e.taskId)
        writeLink("project", e.projectId)
        writeLink("contact", e.contactId)
        writeLink("client", e.clientId)
        writeLink("opportunity", e.opportunityId)
      }

      // Chunk large updates to avoid payload limits
      const entries = Object.entries(updates)
      const chunkSize = 500
      for (let i = 0; i < entries.length; i += chunkSize) {
        const chunk = entries.slice(i, i + chunkSize)
        await rootUpdate(Object.fromEntries(chunk))
      }

      setMaintenanceMsg(`Backfill complete. Wrote ${entries.length} index/link updates.`)
    } catch (e: any) {
      setMaintenanceMsg(`Backfill failed: ${e?.message || "unknown error"}`)
    } finally {
      setMaintenanceBusy(false)
    }
  }

  const syncAdminStaffPermissions = async () => {
    setMaintenanceBusy(true)
    setMaintenanceMsg(null)
    try {
      const now = nowMs()
      const staffRows = await listUnderPrefix("admin/staff")

      const updates: Record<string, any> = {}
      for (const { id: staffUid, value: raw } of staffRows) {
        const uidKey = String(staffUid || "").trim()
        if (!uidKey) continue
        const pages = raw?.pages
        if (pages && typeof pages === "object") {
          updates[`users/${uidKey}/adminStaff/pages`] = pages
        }
        updates[`users/${uidKey}/adminStaff/active`] = true
        updates[`users/${uidKey}/updatedAt`] = now
      }

      const entries = Object.entries(updates)
      const chunkSize = 500
      for (let i = 0; i < entries.length; i += chunkSize) {
        const chunk = entries.slice(i, i + chunkSize)
        await rootUpdate(Object.fromEntries(chunk))
      }
      setMaintenanceMsg(`Staff permissions sync complete. Wrote ${entries.length} user adminStaff updates.`)
    } catch (e: any) {
      setMaintenanceMsg(`Staff permissions sync failed: ${e?.message || "unknown error"}`)
    } finally {
      setMaintenanceBusy(false)
    }
  }

  return (
    <AdminPageShell
      title="Profile"
      description="Public staff card details, referral-ready profile data, and admin maintenance tools now sit inside the shared admin shell."
      metrics={[
        { label: "Display name", value: displayName || "Admin", icon: <PersonIcon fontSize="small" /> },
        { label: "Profile email", value: form.email || "Not set", icon: <PersonIcon fontSize="small" /> },
        { label: "Company", value: form.companyName || "Not set", icon: <PersonIcon fontSize="small" /> },
      ]}
    >
      <DataHeader
        showDateControls={false}
        showDateTypeSelector={false}
        onCreateNew={undefined}
        additionalButtons={[
          {
            label: "Save",
            icon: <PersonIcon />,
            onClick: () => save(),
            variant: "contained",
            disabled: loading || !uid,
          },
        ]}
      />

      {error ? (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error}
        </Alert>
      ) : null}
      {saved ? (
        <Alert severity="success" sx={{ mt: 2 }}>
          Profile saved. Your QR page and public staff page will now use these details.
        </Alert>
      ) : null}

      <Card sx={{ mt: 2 }}>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 0.5 }}>
            Personal details
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Every field is optional. Fill in only what you'd like to appear on your QR profile.
          </Typography>

          <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 3, flexWrap: "wrap" }}>
            <Avatar src={form.photoURL || undefined} sx={{ width: 88, height: 88, fontSize: "2rem" }}>
              {displayName.charAt(0).toUpperCase()}
            </Avatar>
            <Box>
              <input
                ref={fileInputRef}
                accept="image/*"
                style={{ display: "none" }}
                id="admin-profile-photo-upload"
                type="file"
                onChange={handlePhotoUpload}
              />
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                <label htmlFor="admin-profile-photo-upload">
                  <Button component="span" variant="outlined" startIcon={<PhotoCameraIcon />}>
                    {form.photoURL ? "Change photo" : "Upload photo"}
                  </Button>
                </label>
                {form.photoURL ? (
                  <Button variant="text" color="error" startIcon={<DeleteIcon />} onClick={clearPhoto}>
                    Remove
                  </Button>
                ) : null}
              </Box>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
                Optional. JPG or PNG up to 2MB.
              </Typography>
              {photoError ? (
                <Typography variant="caption" color="error" sx={{ display: "block", mt: 0.5 }}>
                  {photoError}
                </Typography>
              ) : null}
            </Box>
          </Box>

          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <TextField
                label="First name (optional)"
                fullWidth
                value={form.firstName}
                onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Surname (optional)"
                fullWidth
                value={form.lastName}
                onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Email (optional)"
                fullWidth
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Phone (optional)"
                fullWidth
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="LinkedIn profile URL (optional)"
                fullWidth
                value={form.linkedin}
                onChange={(e) => setForm((p) => ({ ...p, linkedin: e.target.value }))}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Title (optional)"
                fullWidth
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                label="Profile picture URL (optional)"
                fullWidth
                value={form.photoURL}
                onChange={(e) => setForm((p) => ({ ...p, photoURL: e.target.value }))}
                helperText="Paste a link instead of uploading, if you prefer."
              />
            </Grid>
          </Grid>

          <Divider sx={{ my: 3 }} />

          <Typography variant="h6" sx={{ mb: 0.5 }}>
            Company (shown on your public staff page)
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            All company details are optional too.
          </Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <TextField
                label="Company name (optional)"
                fullWidth
                value={form.companyName}
                onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Company website (optional)"
                fullWidth
                value={form.companyWebsite}
                onChange={(e) => setForm((p) => ({ ...p, companyWebsite: e.target.value }))}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Company LinkedIn URL (optional)"
                fullWidth
                value={form.companyLinkedin}
                onChange={(e) => setForm((p) => ({ ...p, companyLinkedin: e.target.value }))}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Company Instagram URL (optional)"
                fullWidth
                value={form.companyInstagram}
                onChange={(e) => setForm((p) => ({ ...p, companyInstagram: e.target.value }))}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Company Facebook URL (optional)"
                fullWidth
                value={form.companyFacebook}
                onChange={(e) => setForm((p) => ({ ...p, companyFacebook: e.target.value }))}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Company Twitter/X URL (optional)"
                fullWidth
                value={form.companyTwitter}
                onChange={(e) => setForm((p) => ({ ...p, companyTwitter: e.target.value }))}
              />
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      <Card sx={{ mt: 2 }}>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1 }}>
            Admin maintenance
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Safe backfill tool. Creates missing index nodes for CRM/PM linking and migrates legacy calendar task links.
          </Typography>

          <Box sx={{ mt: 2, display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
            <Button variant="contained" onClick={() => void runBackfill()} disabled={maintenanceBusy}>
              {maintenanceBusy ? <CircularProgress size={16} sx={{ mr: 1 }} /> : null}
              Backfill indexes
            </Button>
                <Button variant="outlined" onClick={() => void syncAdminStaffPermissions()} disabled={maintenanceBusy}>
                  Sync staff permissions
                </Button>
          </Box>

          {maintenanceMsg ? (
            <Alert severity={maintenanceMsg.startsWith("Backfill complete") ? "success" : "warning"} sx={{ mt: 2 }}>
              {maintenanceMsg}
            </Alert>
          ) : null}
        </CardContent>
      </Card>
    </AdminPageShell>
  )
}
