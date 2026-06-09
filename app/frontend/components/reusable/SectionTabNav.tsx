import { themeConfig } from "../../../theme/AppTheme"
import React from "react"
import { Box, Paper, Tabs, Tab, IconButton } from "@mui/material"
import { ExpandMore as ExpandMoreIcon, ExpandLess as ExpandLessIcon } from "@mui/icons-material"

export interface SectionTabNavItem {
  label: string
  icon?: React.ReactElement
  slug?: string
  id?: string | number
}

interface SectionTabNavProps {
  tabs: SectionTabNavItem[]
  activeTab: number
  onTabChange: (event: React.SyntheticEvent, newValue: number) => void
  isExpanded: boolean
  onToggleExpanded: () => void
  onTabIntent?: (index: number) => void
}

/** Bookings/HR-style section tab bar with collapsible navigation. */
const SectionTabNav: React.FC<SectionTabNavProps> = ({
  tabs,
  activeTab,
  onTabChange,
  isExpanded,
  onToggleExpanded,
  onTabIntent,
}) => {
  return (
    <>
      {isExpanded && (
        <Paper
          sx={{
            borderBottom: 1,
            borderColor: "divider",
            bgcolor: themeConfig.brandColors.navy,
            color: themeConfig.brandColors.offWhite,
            m: 0,
            p: 0,
          }}
        >
          <Tabs
            value={activeTab}
            onChange={onTabChange}
            variant="scrollable"
            scrollButtons="auto"
            sx={{
              "& .MuiTab-root": {
                color: themeConfig.brandColors.offWhite,
                opacity: 0.7,
                "&.Mui-selected": {
                  color: themeConfig.brandColors.offWhite,
                  opacity: 1,
                },
              },
              "& .MuiTabs-indicator": {
                backgroundColor: themeConfig.brandColors.offWhite,
              },
            }}
          >
            {tabs.map((tab, index) => (
              <Tab
                key={tab.slug ?? tab.id ?? index}
                icon={tab.icon}
                label={tab.label}
                onMouseEnter={() => onTabIntent?.(index)}
                onFocus={() => onTabIntent?.(index)}
              />
            ))}
          </Tabs>
        </Paper>
      )}

      <Box
        sx={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          bgcolor: "background.paper",
          m: 0,
          p: 0,
          lineHeight: 0,
        }}
      >
        <IconButton
          onClick={onToggleExpanded}
          size="small"
          aria-label={isExpanded ? "Collapse section navigation" : "Expand section navigation"}
          sx={{
            color: "text.primary",
            m: 0,
            p: 0.5,
            "&:hover": {
              bgcolor: "transparent",
              opacity: 0.7,
            },
          }}
        >
          {isExpanded ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />}
        </IconButton>
      </Box>
    </>
  )
}

export default SectionTabNav
