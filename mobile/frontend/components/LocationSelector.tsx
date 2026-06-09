/**
 * ESS Location Selector Dialog
 * 
 * Mobile-friendly dialog for selecting company/site/subsite
 * Similar to the main app's LocationSelector but optimized for mobile
 */

"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  Dialog,
  DialogContent,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Divider,
  Box,
  Typography,
  CircularProgress,
  IconButton,
  Collapse,
  useTheme,
} from "@mui/material"
import {
  Close as CloseIcon,
  Business as BusinessIcon,
  LocationOn as LocationIcon,
  Store as StoreIcon,
  ExpandMore as ExpandMoreIcon,
  ExpandLess as ExpandLessIcon,
} from "@mui/icons-material"
import { useCompany } from "../../../app/backend/context/CompanyContext"
import { useSettings } from "../../../app/backend/context/SettingsContext"

interface ESSLocationSelectorProps {
  open: boolean
  onClose: () => void
}

const ESSLocationSelector: React.FC<ESSLocationSelectorProps> = ({ open, onClose }) => {
  const theme = useTheme()
  const {
    state: companyState,
    setCompanyID,
    selectSite,
    selectSubsite,
    getUserAccessibleSites,
    isFullyLoaded,
  } = useCompany()
  const { state: settingsState } = useSettings()
  const [companyExpanded, setCompanyExpanded] = useState(!companyState.companyID)
  const [siteExpanded, setSiteExpanded] = useState(!!companyState.companyID && !companyState.selectedSiteID)
  const [subsiteExpanded, setSubsiteExpanded] = useState(!!companyState.selectedSiteID && !companyState.selectedSubsiteID)

  type UiCompany = { companyID: string; companyName: string }
  const [companies, setCompanies] = useState<UiCompany[]>([])
  const previousUserCompaniesRef = useRef<string>("")

  const normalizeCompanies = (rawCompanies: any[]): UiCompany[] => {
    const out: UiCompany[] = []
    const seen = new Set<string>()

    ;(rawCompanies || []).forEach((company: any) => {
      const companyID = String(company?.companyID || company?.companyId || company?.id || "").trim()
      if (!companyID) return
      if (seen.has(companyID)) return
      seen.add(companyID)

      const companyName = String(company?.companyName || company?.name || companyID).trim() || companyID
      out.push({ companyID, companyName })
    })

    return out
  }

  const userCompanies = useMemo(() => {
    if (!settingsState.user?.companies) return []
    const raw: any = (settingsState.user as any).companies
    const arr: any[] = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? Object.values(raw) : []
    return normalizeCompanies(arr)
  }, [settingsState.user?.companies])

  // Cache-first (same as app CompanyDropdown)
  useEffect(() => {
    if (!open) return
    try {
      const cachedState = localStorage.getItem("settingsState")
      if (cachedState) {
        const parsed = JSON.parse(cachedState)
        const raw = parsed?.user?.companies
        const arr: any[] = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? Object.values(raw) : []
        const cachedCompanies = normalizeCompanies(arr)
        if (cachedCompanies.length > 0) setCompanies(cachedCompanies)
      }
    } catch {
      // ignore
    }
  }, [open])

  // Update from SettingsContext when it changes (same as app CompanyDropdown)
  useEffect(() => {
    const newCompaniesStr = JSON.stringify(userCompanies.map((c) => ({ companyID: c.companyID, companyName: c.companyName })))
    if (previousUserCompaniesRef.current !== newCompaniesStr) {
      previousUserCompaniesRef.current = newCompaniesStr
      if (userCompanies.length > 0) setCompanies(userCompanies)
    }
  }, [userCompanies])

  const companiesForUi = useMemo(() => {
    const base = companies.length > 0 ? companies : []
    if (!companyState.companyID) return base
    if (base.some((c) => c.companyID === companyState.companyID)) return base
    return [
      ...base,
      {
        companyID: companyState.companyID,
        companyName:
          companyState.companyName ||
          companyState.company?.companyName ||
          (companyState.company as any)?.name ||
          companyState.companyID,
      },
    ]
  }, [companies, companyState.companyID, companyState.companyName, companyState.company])

  // Get sites for current company
  const [sites, setSites] = useState<any[]>([])
  const [subsites, setSubsites] = useState<any[]>([])
  const [loadingSites, setLoadingSites] = useState(false)
  const [sitesReady, setSitesReady] = useState(false)
  const lastCompanyIDRef = useRef<string | null>(null)
  const contextSitesKey = useMemo(
    () => (companyState.sites || []).map((site: any) => site?.siteID || site?.id || "").join("|"),
    [companyState.sites],
  )

  const normalizeSite = (site: any) => {
    const siteID = String(site?.siteID || site?.id || "").trim()
    const name = String(site?.name || site?.siteName || site?.site_name || "").trim()
    return {
      ...(site || {}),
      siteID,
      name: name || (siteID ? "Unnamed Site" : ""),
    }
  }

  const getSitesWithSelectedFallback = (rawSites: any[], includeNamedFallback = false) => {
    const normalized = (rawSites || []).map(normalizeSite).filter((site) => site.siteID)
    const selectedSiteID = String(companyState.selectedSiteID || "").trim()
    if (!selectedSiteID) return normalized
    if (normalized.some((site) => site.siteID === selectedSiteID)) return normalized

    const selectedSite = (companyState.sites || [])
      .map(normalizeSite)
      .find((site) => site.siteID === selectedSiteID)

    if (selectedSite) return [...normalized, selectedSite]
    if (!includeNamedFallback) return normalized

    return [
      ...normalized,
      {
        siteID: selectedSiteID,
        name: String(companyState.selectedSiteName || "").trim() || "Selected Site",
      },
    ]
  }

  useEffect(() => {
    if (!companyState.companyID || !open) {
      setSites([])
      setSubsites([])
      setSitesReady(false)
      lastCompanyIDRef.current = null
      return
    }

    if (companyState.companyID !== lastCompanyIDRef.current) {
      lastCompanyIDRef.current = companyState.companyID
      setSites([])
      setSubsites([])
      setSitesReady(false)
      setLoadingSites(true)
    }

    const contextSites = (companyState.sites || []).map(normalizeSite).filter((site) => site.siteID)
    if (contextSites.length === 0) {
      const stillLoadingCompany = companyState.loading || !isFullyLoaded
      setSites(getSitesWithSelectedFallback([], !stillLoadingCompany))
      setSitesReady(!stillLoadingCompany)
      setLoadingSites(stillLoadingCompany)
      return
    }

    setSites(getSitesWithSelectedFallback(contextSites))
    setSitesReady(true)
    setLoadingSites(false)

    let cancelled = false
    Promise.resolve().then(async () => {
      try {
        const accessibleSites = await getUserAccessibleSites()
        if (cancelled) return
        if (accessibleSites && accessibleSites.length > 0) {
          setSites(getSitesWithSelectedFallback(accessibleSites))
        }
      } catch (error) {
        console.error("Error loading sites:", error)
      }
    })

    return () => {
      cancelled = true
    }
  }, [
    companyState.companyID,
    companyState.loading,
    companyState.selectedSiteID,
    companyState.selectedSiteName,
    contextSitesKey,
    isFullyLoaded,
    open,
    getUserAccessibleSites,
  ])

  useEffect(() => {
    if (!open || loadingSites || !sitesReady) return
    if (!companyState.selectedSiteID) return

    const selectedSiteID = String(companyState.selectedSiteID)
    const existsInDropdown = sites.some((site) => String(site.siteID || site.id || "") === selectedSiteID)
    if (existsInDropdown) return

    const existsInCompanySites = (companyState.sites || []).some(
      (site: any) => String(site?.siteID || site?.id || "") === selectedSiteID,
    )
    if (existsInCompanySites) {
      setSites((current) => getSitesWithSelectedFallback(current))
      return
    }

    selectSite("", "")
  }, [
    open,
    loadingSites,
    sitesReady,
    companyState.selectedSiteID,
    companyState.sites,
    sites,
    selectSite,
  ])

  // Get subsites for selected site
  useEffect(() => {
    if (!companyState.selectedSiteID || !open) {
      setSubsites([])
      return
    }

    const normalizedFromState = (companyState.subsites || [])
      .filter((subsite: any) => subsite && (subsite.subsiteID || subsite.id) && (subsite.name || subsite.subsiteName))
      .map((subsite: any) => ({
        ...subsite,
        subsiteID: String(subsite.subsiteID || subsite.id || "").trim(),
        subsiteName: String(subsite.name || subsite.subsiteName || "").trim(),
      }))

    if (normalizedFromState.length > 0) {
      setSubsites(normalizedFromState)
      return
    }

    const site = companyState.sites?.find((s: any) => String(s?.siteID || s?.id || "") === String(companyState.selectedSiteID))
    if (!site?.subsites || typeof site.subsites !== "object") {
      setSubsites([])
      return
    }

    const subsitesArray = Object.entries(site.subsites)
      .filter(([, subsite]: [string, any]) => subsite && typeof subsite === "object")
      .map(([subsiteID, subsite]: [string, any]) => ({
        ...subsite,
        subsiteID: String(subsite.subsiteID || subsite.id || subsiteID).trim(),
        subsiteName: String(subsite.name || subsite.subsiteName || "Unknown Subsite").trim(),
      }))
      .filter((subsite) => subsite.subsiteID)

    setSubsites(subsitesArray)
  }, [companyState.selectedSiteID, companyState.subsites, companyState.sites, open])

  useEffect(() => {
    if (!open || !companyState.selectedSubsiteID) return
    if (subsites.length === 0) return

    const selectedSubsiteID = String(companyState.selectedSubsiteID)
    const isValidSubsite = subsites.some((subsite) => String(subsite.subsiteID) === selectedSubsiteID)
    if (isValidSubsite) return

    const fallback = subsites[0]
    if (fallback?.subsiteID) {
      selectSubsite(fallback.subsiteID, fallback.subsiteName || "")
    } else {
      selectSubsite("", "")
    }
  }, [open, companyState.selectedSubsiteID, subsites, selectSubsite])

  const handleCompanySelect = async (companyID: string) => {
    if (companyID === companyState.companyID) {
      onClose()
      return
    }

    setCompanyID(companyID)
    setCompanyExpanded(false) // Collapse companies when one is selected
    setSiteExpanded(true) // Expand sites when company is selected
    // Sites and subsites will reload automatically via useEffect
  }

  const handleSiteSelect = async (siteID: string, siteName: string) => {
    if (siteID === companyState.selectedSiteID) {
      onClose()
      return
    }

    // Ensure we always persist a non-empty display name so the header can show Site when no Subsite is selected.
    const resolvedSiteName =
      String(siteName || "").trim() ||
      String(sites.find((s) => s.siteID === siteID)?.name || sites.find((s) => s.siteID === siteID)?.siteName || "").trim() ||
      (siteID ? "Unnamed Site" : "")

    selectSite(siteID, resolvedSiteName)
    setSiteExpanded(false) // Collapse sites when one is selected
    setSubsiteExpanded(true) // Expand subsites when site is selected
    // Clear subsite when site changes
    selectSubsite("", "")
  }

  const handleSubsiteSelect = (subsiteID: string, subsiteName: string) => {
    if (subsiteID === companyState.selectedSubsiteID) {
      onClose()
      return
    }

    selectSubsite(subsiteID, subsiteName)
    onClose()
  }

  // Get current location display text
  const getCurrentLocation = (): string => {
    // Prefer explicit names if present
    if (companyState.selectedSubsiteName) return companyState.selectedSubsiteName
    if (companyState.selectedSiteName) return companyState.selectedSiteName

    // If an ID is selected but the name is missing, derive from loaded sites/subsites
    if (companyState.selectedSubsiteID && companyState.selectedSiteID && companyState.sites?.length) {
      const site = companyState.sites.find((s: any) => String(s?.siteID || s?.id || "") === String(companyState.selectedSiteID))
      const subsite =
        site?.subsites?.[String(companyState.selectedSubsiteID)] ||
        Object.values(site?.subsites || {}).find((ss: any) => String((ss as any)?.subsiteID) === String(companyState.selectedSubsiteID))
      const derived = String((subsite as any)?.name || (subsite as any)?.subsiteName || "").trim()
      if (derived) return derived
    }

    if (companyState.selectedSiteID && companyState.sites?.length) {
      const site = companyState.sites.find((s: any) => String(s?.siteID || s?.id || "") === String(companyState.selectedSiteID))
      const derived = String((site as any)?.name || (site as any)?.siteName || "").trim()
      if (derived) return derived
    }

    const companyName =
      companyState.company?.companyName ||
      (companyState.company as any)?.name ||
      (companyState as any).companyName ||
      ""
    if (companyName) return companyName
    return "Select Location"
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      fullScreen
      PaperProps={{
        sx: {
          m: 0,
          maxHeight: "100vh",
        }
      }}
    >
      <DialogContent sx={{ p: 0 }}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
            px: 2,
            py: 1.25,
            minHeight: 56,
          }}
        >
          {companyState.companyID ? (
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ lineHeight: 1.2 }}>
                Selected
              </Typography>
              <Typography variant="body1" fontWeight={600} noWrap title={getCurrentLocation()}>
                {getCurrentLocation()}
              </Typography>
            </Box>
          ) : (
            <Box sx={{ flex: 1 }} />
          )}
          <IconButton onClick={onClose} size="small" aria-label="Close" sx={{ flexShrink: 0 }}>
            <CloseIcon />
          </IconButton>
        </Box>

        {/* Company Selection - Collapsible */}
        <Box>
          <ListItemButton
            onClick={() => setCompanyExpanded(!companyExpanded)}
            sx={{
              bgcolor: "primary.main",
              color: "primary.contrastText",
              "&:hover": {
                bgcolor: "primary.dark",
              },
            }}
          >
            <BusinessIcon sx={{ mr: 1 }} />
            <ListItemText primary="Company" />
            {companyExpanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          </ListItemButton>
          <Collapse in={companyExpanded}>
            <List sx={{ pt: 0 }}>
              {companiesForUi.map((company) => (
                <ListItem key={company.companyID} disablePadding>
                  <ListItemButton
                    selected={company.companyID === companyState.companyID}
                    onClick={() => handleCompanySelect(company.companyID)}
                  >
                    <ListItemText
                      primary={company.companyName}
                    />
                  </ListItemButton>
                </ListItem>
              ))}
            </List>
          </Collapse>
        </Box>

        {/* Site Selection - Only show if company is selected, Collapsible */}
        {companyState.companyID && (
          <>
            <Divider />
            <Box>
              <ListItemButton
                onClick={() => setSiteExpanded(!siteExpanded)}
                sx={{
                  bgcolor: "primary.main",
                  color: "primary.contrastText",
                  "&:hover": {
                    bgcolor: "primary.dark",
                  },
                }}
              >
                <LocationIcon sx={{ mr: 1 }} />
                <ListItemText primary="Site" />
                {loadingSites && (
                  <CircularProgress
                    size={16}
                    sx={{ ml: 1, color: theme.palette.primary.contrastText }}
                  />
                )}
                {siteExpanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
              </ListItemButton>
              <Collapse in={siteExpanded}>
                <List sx={{ pt: 0 }}>
                  {loadingSites ? (
                    <ListItem>
                      <Box sx={{ display: "flex", justifyContent: "center", width: "100%", py: 2 }}>
                        <CircularProgress size={24} />
                      </Box>
                    </ListItem>
                  ) : sites.length > 0 ? (
                    <>
                      <ListItem disablePadding>
                        <ListItemButton
                          selected={!companyState.selectedSiteID}
                          onClick={() => handleSiteSelect("", "")}
                        >
                          <ListItemText primary="No Site" />
                        </ListItemButton>
                      </ListItem>
                      {sites.map((site) => {
                        const siteID = String(site.siteID || site.id || "").trim()
                        const siteName = site.name || site.siteName || "Unnamed Site"
                        return (
                          <ListItem key={siteID} disablePadding>
                            <ListItemButton
                              selected={siteID === companyState.selectedSiteID}
                              onClick={() => handleSiteSelect(siteID, siteName)}
                            >
                              <ListItemText primary={siteName} />
                            </ListItemButton>
                          </ListItem>
                        )
                      })}
                    </>
                  ) : (
                    <ListItem>
                      <ListItemText primary="No sites available" secondary="Select a company first" />
                    </ListItem>
                  )}
                </List>
              </Collapse>
            </Box>
          </>
        )}

        {/* Subsite Selection - Only show if site is selected, Collapsible */}
        {companyState.selectedSiteID && (
          <>
            <Divider />
            <Box>
              <ListItemButton
                onClick={() => setSubsiteExpanded(!subsiteExpanded)}
                sx={{
                  bgcolor: "primary.main",
                  color: "primary.contrastText",
                  "&:hover": {
                    bgcolor: "primary.dark",
                  },
                }}
              >
                <StoreIcon sx={{ mr: 1 }} />
                <ListItemText primary="Subsite" />
                {subsiteExpanded ? <ExpandLessIcon /> : <ExpandMoreIcon />}
              </ListItemButton>
              <Collapse in={subsiteExpanded}>
                <List sx={{ pt: 0 }}>
                  <ListItem disablePadding>
                    <ListItemButton
                      selected={!companyState.selectedSubsiteID}
                      onClick={() => handleSubsiteSelect("", "")}
                    >
                      <ListItemText primary="No Subsite" />
                    </ListItemButton>
                  </ListItem>
                  {subsites.map((subsite) => (
                    <ListItem key={subsite.subsiteID} disablePadding>
                      <ListItemButton
                        selected={subsite.subsiteID === companyState.selectedSubsiteID}
                        onClick={() => handleSubsiteSelect(subsite.subsiteID, subsite.subsiteName || subsite.name || "")}
                      >
                        <ListItemText primary={subsite.subsiteName || "Unnamed Subsite"} />
                      </ListItemButton>
                    </ListItem>
                  ))}
                </List>
              </Collapse>
            </Box>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

export default ESSLocationSelector
