import React from "react"
import { useLocation } from "react-router-dom"
import BrandedAppLoader from "./BrandedAppLoader"

// Section to redirect path mapping
const SECTION_REDIRECTS: Record<string, string> = {
  pos: "/POS/ItemSales",
  hr: "/HR/Dashboard",
  finance: "/Finance/Dashboard",
  stock: "/Stock/Items",
  company: "/Company/Dashboard",
  bookings: "/Bookings/Dashboard",
  analytics: "/Analytics",
  dashboard: "/Dashboard",
  messenger: "/Messenger",
  settings: "/Settings/Personal",
  supply: "/Supply/Clients",
}

interface SectionLoadingScreenProps {
  section?: string
  message?: string
  onReload?: () => void
}

/**
 * Section-specific loading screen with reload redirect functionality
 * Automatically detects the section from the current route if not provided
 */
const SectionLoadingScreen: React.FC<SectionLoadingScreenProps> = ({
  section,
  message,
}) => {
  const location = useLocation()

  // Detect section from route if not provided
  const detectedSection = React.useMemo(() => {
    if (section) return section.toLowerCase()

    const path = location.pathname.toLowerCase()
    
    // Check for section matches
    for (const [sectionKey, sectionPath] of Object.entries(SECTION_REDIRECTS)) {
      if (path.includes(sectionPath.toLowerCase()) || path.includes(`/${sectionKey}/`)) {
        return sectionKey
      }
    }

    // Fallback: extract first segment after root
    const segments = path.split("/").filter(Boolean)
    if (segments.length > 0) {
      return segments[0]
    }

    return "dashboard"
  }, [section, location.pathname])

  // Single, consistent loading screen (blurred navy + centered logo + ring spinner)
  return <BrandedAppLoader message={message} />
}

export default SectionLoadingScreen
