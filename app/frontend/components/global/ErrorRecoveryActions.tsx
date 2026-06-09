import React from "react"
import { IconButton, Typography } from "@mui/material"
import RefreshIcon from "@mui/icons-material/Refresh"
import { reloadShell } from "../../../utils/shellReload"
import { themeConfig } from "../../../theme/AppTheme"
import { DEFAULT_AUTO_RELOAD_DELAY_MS } from "../../hooks/useShellLoadingRecovery"

/** Refresh icon + auto reload to the current shell root (/App, /Admin, /Mobile, /ESS, or /). */
const ErrorRecoveryActions: React.FC = () => {
  React.useEffect(() => {
    const timeout = window.setTimeout(() => reloadShell(), DEFAULT_AUTO_RELOAD_DELAY_MS)
    return () => window.clearTimeout(timeout)
  }, [])

  return (
    <>
      <Typography
        variant="body2"
        sx={{
          color: themeConfig.brandColors.offWhite,
          opacity: 0.85,
          textAlign: "center",
          maxWidth: 280,
        }}
      >
        Something went wrong. Reloading…
      </Typography>
      <IconButton
        aria-label="Reload now"
        title="Reload now"
        onClick={() => reloadShell()}
        sx={{ mt: 1, color: themeConfig.brandColors.offWhite }}
      >
        <RefreshIcon />
      </IconButton>
    </>
  )
}

export default ErrorRecoveryActions
