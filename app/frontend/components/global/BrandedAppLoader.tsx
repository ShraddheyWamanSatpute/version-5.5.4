import React from "react"
import { Box, CircularProgress, Typography } from "@mui/material"
import { alpha } from "@mui/material/styles"
import { themeConfig } from "../../../theme/AppTheme"
import { useShellLoadingRecovery } from "../../hooks/useShellLoadingRecovery"
import LoaderRecoveryActions from "./LoaderRecoveryActions"

interface BrandedAppLoaderProps {
  message?: string
  children?: React.ReactNode
  variant?: "fullscreen" | "inline"
  /** When true (default for fullscreen), slow loads show recovery UI and reload the shell root. */
  enableRecovery?: boolean
}

const BrandedAppLoader: React.FC<BrandedAppLoaderProps> = ({
  message: _message,
  children,
  variant = "fullscreen",
  enableRecovery,
}) => {
  const baseUrl = (import.meta.env.BASE_URL || "/").replace(/\/?$/, "/")
  const isFullscreen = variant === "fullscreen"
  const recoveryEnabled = enableRecovery ?? isFullscreen
  const { showRecovery } = useShellLoadingRecovery(recoveryEnabled)
  const logoSources = React.useMemo(
    () =>
      isFullscreen
        ? [`${baseUrl}logo.png`, `${baseUrl}App/logo.png`, `${baseUrl}images/logo.png`]
        : [
            `${baseUrl}logo-navy.png`,
            `${baseUrl}logo.png`,
            `${baseUrl}App/logo-navy.png`,
            `${baseUrl}App/logo.png`,
            `${baseUrl}images/logo.png`,
          ],
    [baseUrl, isFullscreen],
  )
  const [logoIndex, setLogoIndex] = React.useState(0)
  const logoSrc = logoSources[logoIndex] || null
  const spinnerColor = isFullscreen ? themeConfig.brandColors.offWhite : themeConfig.brandColors.navy

  React.useEffect(() => {
    setLogoIndex(0)
  }, [logoSources])

  return (
    <Box
      sx={{
        position: isFullscreen ? "fixed" : "relative",
        inset: isFullscreen ? 0 : "auto",
        width: "100%",
        minHeight: isFullscreen ? "100vh" : 0,
        py: isFullscreen ? 0 : 3,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        // Semi-transparent navy overlay without washing out foreground content.
        bgcolor: isFullscreen ? "rgba(22, 34, 79, 0.92)" : "background.default",
        backdropFilter: isFullscreen ? "blur(18px)" : "none",
        WebkitBackdropFilter: isFullscreen ? "blur(18px)" : "none",
        zIndex: isFullscreen ? 20000 : "auto",
        overflow: "hidden",
      }}
    >
      <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, zIndex: 1 }}>
        <Box sx={{ position: "relative", width: 140, height: 140 }}>
          {/* Center logo */}
          <Box
            sx={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 1,
            }}
          >
            <Box
              sx={{
                width: 96,
                height: 96,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {logoSrc ? (
                <Box
                  component="img"
                  src={logoSrc}
                  alt="1 Stop"
                  sx={{
                    width: 96,
                    height: 96,
                    objectFit: "contain",
                    borderRadius: 0,
                    boxShadow: "none",
                    opacity: 0.96,
                  }}
                  onError={() => {
                    setLogoIndex((current) => {
                      if (current >= logoSources.length - 1) return logoSources.length
                      return current + 1
                    })
                  }}
                />
              ) : (
                <Box
                  sx={{
                    width: 76,
                    height: 76,
                    borderRadius: "20px",
                    border: `2px solid ${alpha(spinnerColor, 0.28)}`,
                    backgroundColor: alpha(spinnerColor, isFullscreen ? 0.08 : 0.06),
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Typography
                    sx={{
                      color: spinnerColor,
                      fontWeight: 800,
                      fontSize: 28,
                      lineHeight: 1,
                    }}
                  >
                    1
                  </Typography>
                </Box>
              )}
            </Box>
          </Box>

          {/* Spinner ring (around logo) */}
          <CircularProgress
            size={140}
            thickness={3.5}
            disableShrink
            sx={{
              color: spinnerColor,
              position: "absolute",
              top: 0,
              left: 0,
              zIndex: 2,
              animationDuration: "1.8s",
              "& .MuiCircularProgress-circle": {
                strokeLinecap: "round",
              },
            }}
          />
        </Box>

        {children ?? <LoaderRecoveryActions showRecovery={showRecovery} />}
      </Box>
    </Box>
  )
}

export default BrandedAppLoader

