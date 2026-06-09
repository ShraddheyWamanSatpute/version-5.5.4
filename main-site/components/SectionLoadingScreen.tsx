import React from "react"
import BrandedAppLoader from "./BrandedAppLoader"

interface SectionLoadingScreenProps {
  section?: string
  message?: string
  onReload?: () => void
}

/** Fullscreen loader with shell-aware slow-load recovery (reloads to `/` on main site). */
const SectionLoadingScreen: React.FC<SectionLoadingScreenProps> = ({ message }) => {
  return <BrandedAppLoader message={message} />
}

export default SectionLoadingScreen
