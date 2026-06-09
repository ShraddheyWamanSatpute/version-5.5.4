/**
 * ESS Header
 *
 * - Profile avatar on the left (replaces logo)
 * - Location name centered
 * - Notifications + owner tools on the right
 */

"use client"

import React, { useState, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import {
  Box,
  AppBar,
  Toolbar,
  Typography,
  IconButton,
  Avatar,
  useTheme,
  Chip,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import { People as PeopleIcon } from "@mui/icons-material"
import { useESS } from "../../backend/context/MobileContext"
import { useCompany } from "../../../app/backend/context/CompanyContext"
import { useSettings } from "../../../app/backend/context/SettingsContext"
import ESSLocationSelector from "../components/LocationSelector"
import ESSEmployeeSelector from "../components/EmployeeSelector"
import MobileNotificationBell from "../components/MobileNotificationBell"
import { getESSPath } from "../utils/mobileRouteUtils"

interface ESSHeaderProps {
  title: string
  actionButton?: React.ReactNode
}

const ESSHeader: React.FC<ESSHeaderProps> = ({
  title: _title,
  actionButton,
}) => {
  const theme = useTheme()
  const navigate = useNavigate()
  const { state: essState } = useESS()
  const { state: companyState } = useCompany()
  const { state: settingsState } = useSettings()
  const [locationSelectorOpen, setLocationSelectorOpen] = useState(false)
  const [employeeSelectorOpen, setEmployeeSelectorOpen] = useState(false)

  const isOwner = useMemo(() => {
    const currentCompanyId = companyState.companyID || settingsState.user?.currentCompanyID
    return (
      settingsState?.user?.companies?.find((c: { companyID?: string; role?: string }) => c.companyID === currentCompanyId)
        ?.role === "owner" || companyState.user?.role?.toLowerCase() === "owner"
    )
  }, [settingsState?.user?.companies, companyState.companyID, companyState.user?.role])

  const handleProfileClick = () => {
    navigate(getESSPath("Profile"))
  }

  const getCurrentLocation = (): string => {
    if (companyState.selectedSubsiteName) return companyState.selectedSubsiteName
    if (companyState.selectedSiteName) return companyState.selectedSiteName

    if (companyState.selectedSubsiteID && companyState.selectedSiteID && companyState.sites?.length) {
      const site = companyState.sites.find(
        (s: { siteID?: string }) => String(s?.siteID) === String(companyState.selectedSiteID),
      )
      const subsite =
        site?.subsites?.[String(companyState.selectedSubsiteID)] ||
        Object.values(site?.subsites || {}).find(
          (ss: { subsiteID?: string }) => String(ss?.subsiteID) === String(companyState.selectedSubsiteID),
        )
      const derived = String((subsite as { name?: string; subsiteName?: string })?.name || "").trim()
      if (derived) return derived
    }

    if (companyState.selectedSiteID && companyState.sites?.length) {
      const site = companyState.sites.find(
        (s: { siteID?: string }) => String(s?.siteID) === String(companyState.selectedSiteID),
      )
      const derived = String((site as { name?: string; siteName?: string })?.name || "").trim()
      if (derived) return derived
    }

    const companyName =
      companyState.company?.companyName ||
      (companyState.company as { name?: string })?.name ||
      ""
    if (companyName) return companyName
    return "Select Location"
  }

  const profileAvatar = (
    <IconButton
      onClick={handleProfileClick}
      sx={{
        p: 0.5,
        flexShrink: 0,
        "&:active": { transform: "scale(0.95)" },
      }}
      aria-label="Go to profile"
    >
      <Avatar
        src={essState.currentEmployee?.profilePicture || undefined}
        sx={{
          width: { xs: 40, sm: 44 },
          height: { xs: 40, sm: 44 },
          bgcolor: essState.currentEmployee?.profilePicture
            ? "transparent"
            : theme.palette.primary.contrastText,
          border: essState.isClockedIn
            ? `2px solid ${theme.palette.success.main}`
            : `2px solid ${alpha(theme.palette.primary.contrastText, 0.35)}`,
        }}
      >
        {!essState.currentEmployee?.profilePicture && (
          <Typography
            sx={{
              fontSize: { xs: 16, sm: 17 },
              color: theme.palette.primary.main,
              fontWeight: 600,
            }}
          >
            {essState.currentEmployee?.firstName?.[0] || ""}
            {essState.currentEmployee?.lastName?.[0] || ""}
          </Typography>
        )}
      </Avatar>
    </IconButton>
  )

  return (
    <>
      <AppBar
        position="static"
        elevation={0}
        sx={{
          backgroundColor: theme.palette.primary.main,
          color: theme.palette.primary.contrastText,
          zIndex: (t) => t.zIndex.appBar,
          flexShrink: 0,
        }}
      >
        <Toolbar
          sx={{
            minHeight: { xs: 64, sm: 72 },
            px: { xs: 1.5, sm: 2 },
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            position: "relative",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", flexShrink: 0, minWidth: 48 }}>
            {profileAvatar}
          </Box>

          <Box
            onClick={() => setLocationSelectorOpen(true)}
            sx={{
              position: "absolute",
              left: "50%",
              transform: "translateX(-50%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              maxWidth: { xs: "48%", sm: "52%" },
              cursor: "pointer",
              px: 1,
              py: 0.5,
              borderRadius: 1,
              "&:hover": { bgcolor: alpha(theme.palette.primary.contrastText, 0.12) },
              "&:active": { bgcolor: alpha(theme.palette.primary.contrastText, 0.2) },
            }}
          >
            <Typography
              variant="body1"
              sx={{
                fontWeight: 500,
                color: theme.palette.primary.contrastText,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                maxWidth: { xs: 180, sm: 250 },
                fontSize: { xs: "1.05rem", sm: "1.2rem" },
                textAlign: "center",
              }}
            >
              {getCurrentLocation()}
            </Typography>
          </Box>

          <Box
            sx={{
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "center",
              gap: 0.5,
              flexShrink: 0,
              minWidth: 48,
            }}
          >
            {actionButton}
            {isOwner && (
              <IconButton
                onClick={() => setEmployeeSelectorOpen(true)}
                sx={{ p: 0.5, flexShrink: 0, "&:active": { transform: "scale(0.95)" } }}
                aria-label="Select employee to view as"
              >
                <Chip
                  icon={<PeopleIcon sx={{ fontSize: { xs: 16, sm: 18 } }} />}
                  label={essState.emulatedEmployeeId ? "Viewing As" : "Select"}
                  size="small"
                  sx={{
                    bgcolor: essState.emulatedEmployeeId
                      ? alpha(theme.palette.primary.contrastText, 0.2)
                      : alpha(theme.palette.primary.contrastText, 0.12),
                    color: theme.palette.primary.contrastText,
                    fontSize: { xs: "0.7rem", sm: "0.75rem" },
                    height: { xs: 24, sm: 28 },
                    "& .MuiChip-icon": { color: theme.palette.primary.contrastText },
                  }}
                />
              </IconButton>
            )}
            <MobileNotificationBell />
          </Box>
        </Toolbar>
      </AppBar>
      <ESSLocationSelector open={locationSelectorOpen} onClose={() => setLocationSelectorOpen(false)} />
      {isOwner && (
        <ESSEmployeeSelector open={employeeSelectorOpen} onClose={() => setEmployeeSelectorOpen(false)} />
      )}
    </>
  )
}

export default ESSHeader
