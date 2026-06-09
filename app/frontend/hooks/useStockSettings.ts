"use client"

import { useEffect, useMemo, useState } from "react"
import { useCompany } from "../../backend/context/CompanyContext"
import { debugWarn } from "../../utils/debugLog"
import { fetchStockSettings } from "../../backend/data/Stock"

export type StockDecimalPlaces = 1 | 2 | 3

export interface StockSettingsSnapshot {
  stockDecimalPlaces: StockDecimalPlaces
  loading: boolean
  loaded: boolean
}

/**
 * Lightweight hook for reading stock module settings (site/subsite aware).
 * Kept intentionally small so components can safely format quantities consistently.
 */
export function useStockSettings(): StockSettingsSnapshot {
  const { state: companyState } = useCompany()
  const [stockDecimalPlaces, setStockDecimalPlaces] = useState<StockDecimalPlaces>(2)
  const [loading, setLoading] = useState(false)
  const [loaded, setLoaded] = useState(false)

  const settingsPath = useMemo(() => {
    if (!companyState.companyID) return null
    let path = `companies/${companyState.companyID}/settings/stock`
    if (companyState.selectedSiteID) {
      path += `/sites/${companyState.selectedSiteID}`
      if (companyState.selectedSubsiteID) {
        path += `/subsites/${companyState.selectedSubsiteID}`
      }
    }
    return path
  }, [companyState.companyID, companyState.selectedSiteID, companyState.selectedSubsiteID])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      if (!settingsPath) {
        setLoading(false)
        setLoaded(true)
        return
      }
      setLoading(true)
      setLoaded(false)
      try {
        const val: any = await fetchStockSettings(settingsPath)
        if (cancelled) return
        if (!val) return
        const dp = val.stockDecimalPlaces
        if (dp === 1 || dp === 2 || dp === 3) {
          setStockDecimalPlaces(dp)
        }
      } catch (err: any) {
        if (cancelled) return
        debugWarn("useStockSettings: failed to load stock settings", err)
      } finally {
        if (!cancelled) {
          setLoading(false)
          setLoaded(true)
        }
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [settingsPath])

  return { stockDecimalPlaces, loading, loaded }
}

