"use client"

import { useEffect, useMemo, useState } from "react"
import { Alert, Avatar, Box, Card, CardContent, IconButton, Snackbar, Typography } from "@mui/material"
import { ContentCopy, Download } from "@mui/icons-material"
import { QRCodeSVG } from "qrcode.react"
import { fetchAdminProfile } from "../../backend/functions/AdminProfile"
import type { AdminProfile } from "../../backend/interfaces/AdminProfile"
import { useAdmin } from "../../backend/context/AdminContext"

const LOGO_NAVY_BLUE = "#1A2243"

const QRCodesPage = () => {
  const { state } = useAdmin()
  const currentUser = state.user
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null)
  const [feedback, setFeedback] = useState<{ open: boolean; severity: "success" | "error" | "info"; message: string }>({
    open: false,
    severity: "info",
    message: "",
  })

  const qrUrl = useMemo(() => {
    if (!currentUser?.uid) return ""
    return `${window.location.origin}/Qr/${currentUser.uid}`
  }, [currentUser?.uid])

  useEffect(() => {
    let cancelled = false

    const loadAdminProfile = async () => {
      if (!currentUser?.uid) return
      try {
        const profile = await fetchAdminProfile(currentUser.uid)
        if (!cancelled) setAdminProfile(profile)
      } catch (error) {
        console.error("Error loading admin profile:", error)
        if (!cancelled) {
          setFeedback({ open: true, severity: "error", message: "We couldn't load your admin profile just now." })
        }
      }
    }

    void loadAdminProfile()
    return () => {
      cancelled = true
    }
  }, [currentUser?.uid])

  const displayName = adminProfile?.name || currentUser?.email || "Your Profile"
  const subtitle = [adminProfile?.position, adminProfile?.company].filter(Boolean).join(" at ")

  const copyToClipboard = () => {
    if (!qrUrl) return
    void navigator.clipboard.writeText(qrUrl)
    setFeedback({ open: true, severity: "success", message: "QR code link copied." })
  }

  const downloadQR = () => {
    const svg = document.querySelector("#qr-code-svg") as SVGElement | null
    if (!svg) return

    const canvas = document.createElement("canvas")
    const ctx = canvas.getContext("2d")
    const data = new XMLSerializer().serializeToString(svg)
    const img = new Image()
    canvas.width = 320
    canvas.height = 320
    img.onload = () => {
      if (!ctx) return
      ctx.fillStyle = "white"
      ctx.fillRect(0, 0, 320, 320)
      ctx.drawImage(img, 0, 0, 320, 320)
      const link = document.createElement("a")
      link.download = `qr-code-${displayName.replace(/\s+/g, "-").toLowerCase()}-${Date.now()}.png`
      link.href = canvas.toDataURL()
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    }
    img.src = `data:image/svg+xml;base64,${btoa(data)}`
  }

  return (
    <Box sx={{ maxWidth: 520, mx: "auto", p: { xs: 0, sm: 1 } }}>
      <Card sx={{ textAlign: "center" }}>
        <CardContent sx={{ py: { xs: 3, sm: 4 } }}>
          <Typography variant="h5" sx={{ fontWeight: 700, mb: 0.5, color: LOGO_NAVY_BLUE }}>
            Your QR Code
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            This links straight to your public profile.
          </Typography>

          {qrUrl ? (
            <Box sx={{ mb: 3 }}>
              <QRCodeSVG id="qr-code-svg" value={qrUrl} size={220} level="H" includeMargin />
            </Box>
          ) : (
            <Alert severity="error" sx={{ mb: 3 }}>
              Sign in again to view your QR code.
            </Alert>
          )}

          <Avatar src={adminProfile?.photoURL || undefined} sx={{ width: 64, height: 64, mx: "auto", mb: 1.5, bgcolor: LOGO_NAVY_BLUE }}>
            {displayName.charAt(0).toUpperCase()}
          </Avatar>
          <Typography variant="h6" sx={{ color: LOGO_NAVY_BLUE }}>
            {displayName}
          </Typography>
          {subtitle ? (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {subtitle}
            </Typography>
          ) : null}

          <Typography variant="caption" display="block" sx={{ mb: 2, color: "text.secondary", overflowWrap: "anywhere" }}>
            {qrUrl}
          </Typography>

          <Box sx={{ display: "flex", gap: 1, justifyContent: "center" }}>
            <IconButton onClick={copyToClipboard} disabled={!qrUrl} sx={{ bgcolor: LOGO_NAVY_BLUE, color: "white", "&:hover": { bgcolor: "#101733" } }}>
              <ContentCopy />
            </IconButton>
            <IconButton onClick={downloadQR} disabled={!qrUrl} sx={{ bgcolor: LOGO_NAVY_BLUE, color: "white", "&:hover": { bgcolor: "#101733" } }}>
              <Download />
            </IconButton>
          </Box>
        </CardContent>
      </Card>

      <Snackbar
        open={feedback.open}
        autoHideDuration={4000}
        onClose={() => setFeedback((current) => ({ ...current, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert severity={feedback.severity} variant="filled" onClose={() => setFeedback((current) => ({ ...current, open: false }))}>
          {feedback.message}
        </Alert>
      </Snackbar>
    </Box>
  )
}

export default QRCodesPage
