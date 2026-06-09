import React from "react"
import { IconButton, Typography } from "@mui/material"
import RefreshIcon from "@mui/icons-material/Refresh"
import { reloadShell } from "../../../utils/shellReload"
import { themeConfig } from "../../../theme/AppTheme"

type Props = {
  showRecovery: boolean
}

const LoaderRecoveryActions: React.FC<Props> = ({ showRecovery }) => {
  if (!showRecovery) return null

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
        Taking longer than expected. Reloading…
      </Typography>
      <IconButton
        aria-label="Reload now"
        title="Reload now"
        onClick={() => reloadShell()}
        sx={{ color: themeConfig.brandColors.offWhite }}
      >
        <RefreshIcon />
      </IconButton>
    </>
  )
}

export default LoaderRecoveryActions
