"use client"

import React, { useState, useEffect, useMemo, useRef } from "react"
import {
  FormControl,
  MenuItem,
  Select,
  SelectChangeEvent,
  Box,
  Typography,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import { useSettings } from "../../../backend/context/SettingsContext"
import { useCompany } from "../../../backend/context/CompanyContext"
import { getCompanyFromDb } from "../../../backend/data/Company"
import { themeConfig } from "../../../theme/AppTheme"

// Define Company interface locally since it's not exported from the interface file
interface Company {
  companyID: string
  companyName: string
  userPermission: string
  uid?: string
}

const CompanyDropdown: React.FC = () => {
  const [companies, setCompanies] = useState<Company[]>([])
  const { state, dispatch } = useSettings()
  const { state: companyState, setCompanyID } = useCompany()
  const [selectedCompany, setSelectedCompany] = useState<string | null>(companyState.companyID || null)
  const previousUserCompaniesRef = useRef<string>("")

  const isUsableCompanyName = (companyName?: string, companyID?: string): boolean => {
    const name = String(companyName || "").trim()
    const id = String(companyID || "").trim()
    if (!name) return false
    if (id && name === id) return false
    return !/^-[A-Za-z0-9_]{10,}$/.test(name)
  }

  const resolveCompanyName = (company: any, companyID: string): string => {
    const candidates = [
      company?.companyName,
      company?.company_name,
      company?.businessName,
      company?.name,
      company?.payload?.companyName,
      company?.payload?.company_name,
      company?.payload?.businessName,
      company?.payload?.name,
    ]
    for (const candidate of candidates) {
      const name = String(candidate || "").trim()
      if (isUsableCompanyName(name, companyID)) return name
    }
    return ""
  }

  const normalizeCompanies = (rawCompanies: any[], uid?: string): Company[] => {
    const out: Company[] = []
    const seen = new Set<string>()

    ;(rawCompanies || []).forEach((company: any) => {
      const companyID = String(company?.companyID || company?.companyId || company?.id || "").trim()
      if (!companyID) return
      if (seen.has(companyID)) return
      seen.add(companyID)

      const companyName = resolveCompanyName(company, companyID)
      out.push({
        companyID,
        companyName,
        userPermission: String(company?.role || company?.userPermission || "user"),
        uid,
      })
    })

    return out
  }

  // Memoize user companies to prevent unnecessary recalculations
  const userCompanies = useMemo(() => {
    if (!state.auth.uid || !state.user?.companies) return []
    
    return normalizeCompanies(state.user.companies as any[], state.auth.uid || undefined)
  }, [state.auth.uid, state.user?.companies])

  // Ensure: if a company is selected, it must exist in the dropdown list.
  // This prevents "empty list" state when selection exists but user companies haven't loaded yet.
  const companiesForUi = useMemo(() => {
    const base = companies.length > 0 ? companies : []
    if (!companyState.companyID) return base

    const alreadyIncluded = base.some((c) => c.companyID === companyState.companyID)
    if (alreadyIncluded) return base

    return [
      ...base,
      {
        companyID: companyState.companyID,
        companyName: resolveCompanyName(
          {
            companyName: companyState.companyName,
            ...(companyState.company || {}),
          },
          companyState.companyID,
        ),
        userPermission: "user",
      },
    ] as Company[]
  }, [companies, companyState.companyID, companyState.companyName, companyState.company])

  useEffect(() => {
    const missing = companiesForUi.filter(
      (company) => company.companyID && !isUsableCompanyName(company.companyName, company.companyID),
    )
    if (missing.length === 0) return

    let cancelled = false

    Promise.all(
      missing.map(async (company) => {
        const record = await getCompanyFromDb(company.companyID).catch(() => null)
        const companyName = resolveCompanyName(record, company.companyID)
        return companyName ? { companyID: company.companyID, companyName } : null
      }),
    ).then((repairs) => {
      if (cancelled) return
      const resolved = repairs.filter(Boolean) as Array<{ companyID: string; companyName: string }>
      if (resolved.length === 0) return

      const nameById = new Map(resolved.map((company) => [company.companyID, company.companyName]))
      setCompanies((prev) => {
        const seen = new Set(prev.map((company) => company.companyID))
        const updated = prev.map((company) => {
          const companyName = nameById.get(company.companyID)
          return companyName ? { ...company, companyName } : company
        })
        for (const company of resolved) {
          if (!seen.has(company.companyID)) {
            updated.push({ ...company, userPermission: "user" })
          }
        }
        return updated
      })

      if (state.user?.companies) {
        const updatedCompanies = (state.user.companies as any[]).map((company) => {
          const companyID = String(company?.companyID || company?.companyId || company?.id || "").trim()
          const companyName = nameById.get(companyID)
          return companyName ? { ...company, companyName } : company
        })
        dispatch({ type: "UPDATE_USER", payload: { companies: updatedCompanies } as any })
      }
    })

    return () => {
      cancelled = true
    }
  }, [companiesForUi, dispatch, state.user?.companies])

  // Load companies from cache immediately on mount, then update from Firebase
  useEffect(() => {
    // Try to load from localStorage first for instant display
    try {
      const cachedState = localStorage.getItem('settingsState')
      if (cachedState) {
        const parsed = JSON.parse(cachedState)
        if (parsed.user?.companies && Array.isArray(parsed.user.companies)) {
            const cachedCompanies = normalizeCompanies(parsed.user.companies, parsed.auth?.uid)
          if (cachedCompanies.length > 0) {
            setCompanies(cachedCompanies)
          }
        }
      }
    } catch (error) {
      // Silent fail - cache is optional
    }
  }, []) // Only run once on mount

  // Update companies when userCompanies changes (from Firebase) - but only if different
  useEffect(() => {
    // Create a stable string representation for comparison
    const newCompaniesStr = JSON.stringify(userCompanies.map(c => ({ companyID: c.companyID, companyName: c.companyName })))
    
    // Only update if the data actually changed
    if (previousUserCompaniesRef.current !== newCompaniesStr) {
      previousUserCompaniesRef.current = newCompaniesStr
      
      if (userCompanies.length === 0) {
        // Only clear if user is logged in (don't clear if just loading)
        if (state.auth.isLoggedIn) {
          setCompanies([])
        }
      } else {
        setCompanies(userCompanies)
      }
    }
  }, [userCompanies, state.auth.isLoggedIn])

  // Update selected company when company state changes (for session restoration)
  useEffect(() => {
    if (companyState.companyID !== selectedCompany) {
      // Verify that the companyID exists in our companies list before setting it
      if (companyState.companyID) {
        const companyExists = companiesForUi.some((company) => company.companyID === companyState.companyID)
        if (companyExists) {
          setSelectedCompany(companyState.companyID)
        } else if (companiesForUi.length > 0) {
          // Company doesn't exist in list, clear selection
          setSelectedCompany("")
          setCompanyID("")
        }
        // If companies.length === 0, wait for companies to load before validating
      } else {
        setSelectedCompany("")
      }
    }
  }, [companyState.companyID, companiesForUi, selectedCompany, setCompanyID])

  const handleSelectCompany = (event: SelectChangeEvent<unknown>) => {
    const companyID = String(event.target.value || "")

    const selected = companiesForUi.find((c: Company) => c.companyID === companyID)
    if (selected) {
      // First set the company ID to ensure context updates properly
      if (typeof selected.companyID === "string") {
        try {
          // IMPORTANT: Update localStorage immediately before calling setCompanyID
          // This ensures the correct company is loaded on page refresh
          // setCompanyID will also update localStorage, but doing it here ensures consistency
          localStorage.setItem("selectedCompanyID", selected.companyID)
          if (isUsableCompanyName(selected.companyName, selected.companyID)) {
            localStorage.setItem("selectedCompanyName", selected.companyName)
          } else {
            localStorage.removeItem("selectedCompanyName")
          }
          localStorage.setItem("companyID", selected.companyID)
        } catch (error) {
          console.warn('Failed to update localStorage:', error)
        }
        
        // CompanyContext owns the switch: it clears old site/subsite state,
        // resets loaded module data, persists the new selection, and reloads sites.
        setCompanyID({
          companyID: selected.companyID,
          companyName: isUsableCompanyName(selected.companyName, selected.companyID) ? selected.companyName : "",
        })

        // Update local state
        setSelectedCompany(selected.companyID)
      } else {
      }
    } else {
      setSelectedCompany("")
    }
  }

  // Removed error handling since we're not using error state anymore

  return (
    <Box>
      {state.auth.isLoggedIn === false ? (
        // User is not logged in
        <Typography variant="caption" sx={{ color: themeConfig.brandColors.offWhite }}>
          Please log in
        </Typography>
      ) : companiesForUi.length === 0 ? (
        // If no companies are found, show empty state text
        <Typography variant="caption" sx={{ color: themeConfig.brandColors.offWhite }}>
          No companies
        </Typography>
      ) : (
        <Box sx={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <FormControl fullWidth size="small">
            <Select
              value={
                selectedCompany && companiesForUi.some((c: Company) => c.companyID === selectedCompany) 
                  ? selectedCompany 
                  : ""
              }
              onChange={handleSelectCompany}
              displayEmpty
              renderValue={(selected: unknown) => {
                if (!selected || selected === "") return "No company selected"

                // First try to find in loaded companies
                const selectedCompanyObj = companiesForUi.find((c: Company) => c.companyID === selected)
                if (isUsableCompanyName(selectedCompanyObj?.companyName, selectedCompanyObj?.companyID)) {
                  return selectedCompanyObj.companyName
                }

                // Fallback to session-stored company name for immediate display
                if (
                  selected === companyState.companyID &&
                  isUsableCompanyName(companyState.companyName, companyState.companyID)
                ) {
                  return companyState.companyName
                }

                return "Loading company..."
              }}
              sx={(theme) => ({
                color: themeConfig.brandColors.offWhite,
                ".MuiSelect-icon": { color: themeConfig.brandColors.offWhite },
                ".MuiOutlinedInput-notchedOutline": {
                  borderColor: alpha(themeConfig.brandColors.offWhite, 0.3),
                },
                "&:hover .MuiOutlinedInput-notchedOutline": {
                  borderColor: alpha(themeConfig.brandColors.offWhite, 0.5),
                },
                "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                  borderColor: themeConfig.brandColors.offWhite,
                },
              })}
            >
              {companiesForUi.map((company: Company, index: number) => (
                <MenuItem key={company.companyID || `company-${index}`} value={company.companyID}>
                  {isUsableCompanyName(company.companyName, company.companyID) ? company.companyName : "Loading company..."}
                </MenuItem>
              ))}
            </Select>
          </FormControl>


        </Box>
      )}
    </Box>
  )
}

export default CompanyDropdown
