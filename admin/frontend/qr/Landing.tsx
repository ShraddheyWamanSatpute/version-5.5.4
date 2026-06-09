"use client"

import { themeConfig } from "../../../app/backend/context/AppTheme"
import { alpha } from "@mui/material/styles"
import { useEffect, useState } from "react"
import { useLocation, useParams } from "react-router-dom"
import { Avatar, Box, Button, Card, CardContent, Fade, IconButton, Typography } from "@mui/material"
import { Email, Instagram, Language, LinkedIn, Phone, Schedule, Twitter } from "@mui/icons-material"
import { fetchAdminProfile } from "../../backend/functions/AdminProfile"
import type { AdminProfile } from "../../backend/interfaces/AdminProfile"
import { getSettings } from "../../backend/data/Settings"
import { getDefaultSettings, type AppSettings } from "../../backend/interfaces/Settings"
import { trackQRScan } from "../../backend/functions/QR"

const QRLandingPage = () => {
  const params = useParams()
  const location = useLocation()
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null)
  const [settings, setSettings] = useState<AppSettings>(getDefaultSettings())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [adminId, setAdminId] = useState("")
  const [showContent, setShowContent] = useState(false)

  useEffect(() => {
    const urlAdminId = params.adminId
    const pathSegments = location.pathname.split("/").filter((segment) => segment !== "")
    const qrIndex = pathSegments.findIndex((segment) => segment.toLowerCase() === "qr")
    const pathAdminId = qrIndex !== -1 && qrIndex + 1 < pathSegments.length ? pathSegments[qrIndex + 1] : ""
    const storedAdminId = localStorage.getItem("qr_admin_id")
    const finalAdminId = urlAdminId || pathAdminId || storedAdminId

    if (finalAdminId) {
      localStorage.setItem("qr_admin_id", finalAdminId)
      setAdminId(finalAdminId)
      void loadData(finalAdminId)
    } else {
      setError("No admin ID found. Please scan the QR code again.")
      setLoading(false)
    }
  }, [params.adminId, location.pathname, location.search])

  const loadData = async (adminIdToUse: string) => {
    try {
      if (!adminIdToUse) throw new Error("Admin ID is required")

      const profile = await fetchAdminProfile(adminIdToUse)
      const urlParams = new URLSearchParams(location.search)
      const qrId = urlParams.get("qr")
      if (qrId) await trackQRScan(qrId, true)
      if (!profile) throw new Error(`No profile found for admin ID: ${adminIdToUse}`)

      setAdminProfile(profile)
      const dbSettings = await getSettings()
      if (dbSettings) setSettings(dbSettings)
      setTimeout(() => setShowContent(true), 200)
    } catch (error) {
      console.error("Error loading data:", error)
      setError(error instanceof Error ? error.message : "Failed to load profile")
    } finally {
      setLoading(false)
    }
  }

  const safeName = (adminProfile?.name || "").trim()
  const companyName = (adminProfile?.company || settings.company.companyName || "").trim()
  const headlineName = safeName || companyName || "My Profile"
  const profileInitial = (safeName || companyName || "?").charAt(0).toUpperCase()
  const profileWebsite = adminProfile?.website || adminProfile?.companyWebsite || settings.company.website
  const hasSocialLinks = Boolean(
    adminProfile?.instagram ||
      adminProfile?.companyInstagram ||
      adminProfile?.linkedin ||
      adminProfile?.companyLinkedin ||
      adminProfile?.twitter ||
      adminProfile?.companyTwitter,
  )

  const handleCall = () => {
    if (adminProfile?.phone) window.location.href = `tel:${adminProfile.phone}`
  }

  const handleEmail = () => {
    if (adminProfile?.email) window.location.href = `mailto:${adminProfile.email}`
  }

  const handleWebsite = () => {
    if (!profileWebsite) return
    window.open(profileWebsite.startsWith("http") ? profileWebsite : `https://${profileWebsite}`, "_blank")
  }

  const handleSocialLink = (platform: string) => {
    if (!adminProfile) return
    let url = ""
    switch (platform) {
      case "instagram": {
        const value = String(adminProfile.instagram || adminProfile.companyInstagram || "").replace("@", "")
        if (value) url = value.startsWith("http") ? value : `https://instagram.com/${value}`
        break
      }
      case "linkedin": {
        const value = String(adminProfile.linkedin || adminProfile.companyLinkedin || "")
        if (value) url = value.startsWith("http") ? value : `https://${value}`
        break
      }
      case "twitter": {
        const value = String(adminProfile.twitter || adminProfile.companyTwitter || "").replace("@", "")
        if (value) url = value.startsWith("http") ? value : `https://twitter.com/${value}`
        break
      }
    }
    if (url) window.open(url, "_blank")
  }

  const handleAddToContacts = () => {
    if (!adminProfile) return
    const vCard = `BEGIN:VCARD
VERSION:3.0
FN:${safeName || companyName || "Contact"}
ORG:${companyName}
TITLE:${adminProfile.position || ""}
TEL:${adminProfile.phone || ""}
EMAIL:${adminProfile.email || ""}
URL:${profileWebsite || ""}
END:VCARD`
    const blob = new Blob([vCard], { type: "text/vcard" })
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `${(safeName || companyName || "contact").replace(/\s+/g, "-").toLowerCase()}.vcf`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)
  }

  const handleScheduleMeeting = () => {
    const contactName = (adminProfile?.name || adminProfile?.company || "there").trim()
    const subject = `Meeting Request - ${contactName}`
    const body = `Hi ${contactName},\n\nI'd like to schedule a meeting to discuss potential collaboration opportunities.\n\nBest regards`
    window.location.href = `mailto:${adminProfile?.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  }

  const detailItems = [
    adminProfile?.email
      ? { label: "Email", value: adminProfile.email, icon: <Email />, onClick: handleEmail, color: "#1976d2" }
      : null,
    adminProfile?.phone
      ? { label: "Phone", value: adminProfile.phone, icon: <Phone />, onClick: handleCall, color: "#2e7d32" }
      : null,
    profileWebsite
      ? { label: "Website", value: profileWebsite, icon: <Language />, onClick: handleWebsite, color: "#ed6c02" }
      : null,
  ].filter(Boolean) as Array<{ label: string; value: string; icon: JSX.Element; onClick: () => void; color: string }>

  if (loading) {
    return (
      <Box
        sx={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          height: "100vh",
          background: "linear-gradient(135deg, #17234E 0%, #2a3f6b 100%)",
        }}
      >
        <Fade in>
          <Box sx={{ textAlign: "center", color: "white" }}>
            <Box
              sx={{
                width: 60,
                height: 60,
                border: `4px solid ${alpha(themeConfig.brandColors.offWhite, 0.3)}`,
                borderTop: "4px solid white",
                borderRadius: "50%",
                animation: "spin 1s linear infinite",
                mx: "auto",
                mb: 3,
                "@keyframes spin": {
                  "0%": { transform: "rotate(0deg)" },
                  "100%": { transform: "rotate(360deg)" },
                },
              }}
            />
            <Typography variant="h6" sx={{ mb: 2, fontWeight: 600 }}>
              Loading Profile...
            </Typography>
            <Typography variant="body2" sx={{ opacity: 0.8 }}>
              Admin ID: {adminId || "Searching..."}
            </Typography>
          </Box>
        </Fade>
      </Box>
    )
  }

  if (error || !adminProfile) {
    return (
      <Box
        sx={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          height: "100vh",
          background: "linear-gradient(135deg, #17234E 0%, #2a3f6b 100%)",
          px: 3,
        }}
      >
        <Fade in>
          <Card sx={{ maxWidth: 400, textAlign: "center", p: 3 }}>
            <CardContent>
              <Typography variant="h5" sx={{ mb: 2, color: "error.main", fontWeight: 600 }}>
                Profile Not Available
              </Typography>
              <Typography variant="body1" sx={{ mb: 2, color: "text.secondary" }}>
                {error}
              </Typography>
              <Typography variant="body2" sx={{ color: "text.secondary", mb: 1 }}>
                Admin ID: {adminId || "Not found"}
              </Typography>
              <Button variant="contained" sx={{ mt: 3 }} onClick={() => (window.location.href = "/Admin/Profile")}>
                Complete Profile Setup
              </Button>
            </CardContent>
          </Card>
        </Fade>
      </Box>
    )
  }

  return (
    <Box
      sx={{
        height: "100dvh",
        position: "relative",
        overflow: "hidden",
        display: "grid",
        placeItems: "center",
        px: { xs: 0, sm: 2 },
        py: { xs: 0, sm: 2 },
        background:
          "radial-gradient(circle at 16% 12%, rgba(255,255,255,0.16), transparent 28%), radial-gradient(circle at 86% 82%, rgba(255,255,255,0.1), transparent 30%), linear-gradient(145deg, #101936 0%, #17234E 62%, #0f1730 100%)",
        "@keyframes cardRise": {
          "0%": { opacity: 0, transform: "translateY(22px) scale(0.98)" },
          "100%": { opacity: 1, transform: "translateY(0) scale(1)" },
        },
        "@keyframes profileFloat": {
          "0%": { transform: "translate(-50%, -50%) translateY(0)" },
          "50%": { transform: "translate(-50%, -50%) translateY(-7px)" },
          "100%": { transform: "translate(-50%, -50%) translateY(0)" },
        },
        "@keyframes softIn": {
          "0%": { opacity: 0, transform: "translateY(14px)" },
          "100%": { opacity: 1, transform: "translateY(0)" },
        },
        "@keyframes glowDrift": {
          "0%": { backgroundPosition: "0% 50%" },
          "50%": { backgroundPosition: "100% 50%" },
          "100%": { backgroundPosition: "0% 50%" },
        },
      }}
    >
      <Fade in={showContent} timeout={700}>
        <Box
          sx={{
            width: "min(560px, 100%)",
            height: { xs: "100dvh", sm: "min(800px, calc(100dvh - 32px))" },
            bgcolor: themeConfig.brandColors.offWhite,
            borderRadius: { xs: 0, sm: "34px" },
            overflow: "hidden",
            position: "relative",
            boxShadow: "0 34px 90px rgba(0,0,0,0.38)",
            display: "grid",
            gridTemplateRows: "36% 64%",
            animation: "cardRise 520ms ease-out both",
          }}
        >
          <Box
            sx={{
              position: "relative",
              overflow: "hidden",
              background:
                "radial-gradient(circle at 18% 28%, rgba(255,255,255,0.18), transparent 24%), radial-gradient(circle at 78% 22%, rgba(255,255,255,0.16), transparent 26%), linear-gradient(135deg, #22376D 0%, #17234E 70%)",
              backgroundSize: "180% 180%",
              animation: "glowDrift 10s ease-in-out infinite",
            }}
          >
            <Box
              component="img"
              src="/logo-navy.png"
              alt="One-Stop Solutions"
              sx={{
                position: "absolute",
                left: { xs: 20, sm: 28 },
                top: { xs: 16, sm: 22 },
                width: { xs: 112, sm: 142 },
                height: "auto",
                zIndex: 2,
                objectFit: "contain",
                filter: "brightness(0) invert(1)",
                opacity: 0.97,
                animation: "softIn 680ms ease-out 120ms both",
              }}
            />
          </Box>

          <Box
            sx={{
              position: "absolute",
              left: "50%",
              top: "32%",
              transform: "translate(-50%, -50%)",
              width: { xs: 238, sm: 292 },
              height: { xs: 238, sm: 292 },
              borderRadius: "50%",
              p: { xs: 0.9, sm: 1.1 },
              bgcolor: themeConfig.brandColors.offWhite,
              boxShadow: "0 22px 54px rgba(23,35,78,0.28)",
              zIndex: 4,
              animation: "profileFloat 5.5s ease-in-out 620ms infinite",
            }}
          >
            <Avatar
              src={adminProfile.photoURL || undefined}
              sx={{
                width: "100%",
                height: "100%",
                borderRadius: "50%",
                fontSize: { xs: "4.6rem", sm: "5.8rem" },
                bgcolor: alpha(themeConfig.brandColors.navy, 0.86),
                color: themeConfig.brandColors.offWhite,
                "& img": { objectFit: "cover" },
              }}
            >
              {profileInitial}
            </Avatar>
          </Box>

          <Box
            sx={{
              px: { xs: 2.4, sm: 4.4 },
              pt: { xs: 12.6, sm: 15.4 },
              pb: { xs: 2, sm: 2.6 },
              textAlign: "center",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              minHeight: 0,
              animation: "softIn 620ms ease-out 220ms both",
            }}
          >
            <Typography
              sx={{
                width: "100%",
                color: themeConfig.brandColors.navy,
                fontSize: { xs: "2rem", sm: "2.7rem" },
                fontWeight: 950,
                lineHeight: 1,
                overflowWrap: "anywhere",
              }}
            >
              {headlineName}
            </Typography>

            <Typography
              sx={{
                mt: { xs: 1, sm: 1.25 },
                color: alpha(themeConfig.brandColors.navy, 0.82),
                fontSize: { xs: "1rem", sm: "1.18rem" },
                fontWeight: 900,
                letterSpacing: 1.2,
                textTransform: "uppercase",
              }}
            >
              {adminProfile.position || companyName || "1Stop Profile"}
            </Typography>

            <Box sx={{ width: { xs: 170, sm: 220 }, height: 2, bgcolor: alpha(themeConfig.brandColors.navy, 0.32), mt: { xs: 1.15, sm: 1.55 }, mb: { xs: 1.3, sm: 1.75 } }} />

            <Box
              sx={{
                width: "100%",
                display: "grid",
                gap: { xs: 0.8, sm: 1 },
                color: alpha(themeConfig.brandColors.navy, 0.76),
                fontSize: { xs: "0.98rem", sm: "1.08rem" },
                fontWeight: 700,
                lineHeight: 1.2,
              }}
            >
              {detailItems.map((item) => (
                <Typography
                  key={item.label}
                  onClick={item.onClick}
                  sx={{
                    cursor: "pointer",
                    overflowWrap: "anywhere",
                    transition: "color 0.2s ease",
                    "&:hover": { color: themeConfig.brandColors.navy },
                  }}
                >
                  {item.value}
                </Typography>
              ))}
            </Box>

            {hasSocialLinks ? (
              <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", gap: { xs: 1.25, sm: 1.5 }, mt: { xs: 1.7, sm: 2.2 } }}>
                {(adminProfile.instagram || adminProfile.companyInstagram) && (
                  <IconButton
                    onClick={() => handleSocialLink("instagram")}
                    sx={{ color: themeConfig.brandColors.navy, border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.28)}`, width: { xs: 46, sm: 52 }, height: { xs: 46, sm: 52 }, transition: "transform 0.2s ease, background-color 0.2s ease", "&:hover": { transform: "translateY(-3px)", bgcolor: alpha(themeConfig.brandColors.navy, 0.06) } }}
                  >
                    <Instagram />
                  </IconButton>
                )}
                {(adminProfile.linkedin || adminProfile.companyLinkedin) && (
                  <IconButton
                    onClick={() => handleSocialLink("linkedin")}
                    sx={{ color: themeConfig.brandColors.navy, border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.28)}`, width: { xs: 46, sm: 52 }, height: { xs: 46, sm: 52 }, transition: "transform 0.2s ease, background-color 0.2s ease", "&:hover": { transform: "translateY(-3px)", bgcolor: alpha(themeConfig.brandColors.navy, 0.06) } }}
                  >
                    <LinkedIn />
                  </IconButton>
                )}
                {(adminProfile.twitter || adminProfile.companyTwitter) && (
                  <IconButton
                    onClick={() => handleSocialLink("twitter")}
                    sx={{ color: themeConfig.brandColors.navy, border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.28)}`, width: { xs: 46, sm: 52 }, height: { xs: 46, sm: 52 }, transition: "transform 0.2s ease, background-color 0.2s ease", "&:hover": { transform: "translateY(-3px)", bgcolor: alpha(themeConfig.brandColors.navy, 0.06) } }}
                  >
                    <Twitter />
                  </IconButton>
                )}
              </Box>
            ) : null}

            <Box
              sx={{
                width: "100%",
                mt: "auto",
                pt: { xs: 1.7, sm: 2.4 },
                display: "grid",
                gridTemplateColumns: adminProfile.email ? "1fr 1fr" : "1fr",
                gap: 1,
              }}
            >
              <Button
                variant="contained"
                onClick={handleAddToContacts}
                sx={{
                  bgcolor: themeConfig.brandColors.navy,
                  borderRadius: 999,
                  py: { xs: 1.15, sm: 1.3 },
                  textTransform: "none",
                  fontWeight: 900,
                  boxShadow: "0 12px 28px rgba(23,35,78,0.18)",
                  transition: "transform 0.2s ease, box-shadow 0.2s ease, background-color 0.2s ease",
                  "&:hover": { bgcolor: "#101936", transform: "translateY(-2px)", boxShadow: "0 16px 34px rgba(23,35,78,0.24)" },
                }}
              >
                Save contact
              </Button>
              {adminProfile.email ? (
                <Button
                  variant="outlined"
                  onClick={handleScheduleMeeting}
                  startIcon={<Schedule />}
                  sx={{
                    borderColor: alpha(themeConfig.brandColors.navy, 0.32),
                    color: themeConfig.brandColors.navy,
                    borderRadius: 999,
                    py: { xs: 1.15, sm: 1.3 },
                    textTransform: "none",
                    fontWeight: 900,
                    transition: "transform 0.2s ease, background-color 0.2s ease, border-color 0.2s ease",
                    "&:hover": { borderColor: themeConfig.brandColors.navy, bgcolor: alpha(themeConfig.brandColors.navy, 0.05), transform: "translateY(-2px)" },
                  }}
                >
                  Meet
                </Button>
              ) : null}
            </Box>
          </Box>
        </Box>
      </Fade>
    </Box>
  )
}

export default QRLandingPage
