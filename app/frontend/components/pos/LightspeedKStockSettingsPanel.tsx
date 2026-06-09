"use client"

import React from "react"
import { Box, FormControl, MenuItem, Select, Stack, Typography } from "@mui/material"
import IntegrationSettingChips from "../reusable/IntegrationSettingChips"
import { integrationFieldLabelSx } from "../reusable/integrationConnectionGuideLayout"

type DraftConfig = Record<string, any>

type Props = {
  enabled: boolean
  config: DraftConfig
  onEnabledChange: (enabled: boolean) => void
  onConfigChange: (config: DraftConfig) => void
  disabled?: boolean
}

const patchSync = (config: DraftConfig, key: string, value: boolean): DraftConfig => ({
  ...config,
  sync: { ...(config.sync || {}), [key]: value },
})

const patchPush = (config: DraftConfig, key: string, value: boolean): DraftConfig => ({
  ...config,
  push: { ...(config.push || {}), [key]: value },
})

const LightspeedKStockSettingsPanel: React.FC<Props> = ({
  enabled,
  config,
  onEnabledChange,
  onConfigChange,
  disabled,
}) => {
  const sync = (config.sync || {}) as Record<string, boolean | undefined>
  const push = (config.push || {}) as Record<string, boolean | undefined>
  const autoSync = config.autoSyncEnabled === true
  const interval = Number(config.syncIntervalMinutes) > 0 ? Number(config.syncIntervalMinutes) : 60

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Box>
        <Typography component="span" sx={integrationFieldLabelSx}>
          Enable
        </Typography>
        <IntegrationSettingChips
          disabled={disabled}
          options={[
            {
              id: "enabled",
              label: "Enabled",
              active: enabled,
              primaryWhenActive: true,
              onToggle: () => onEnabledChange(!enabled),
            },
          ]}
        />
      </Box>

      <Box>
        <Typography component="span" sx={integrationFieldLabelSx}>
          Sync
        </Typography>
        <IntegrationSettingChips
          disabled={disabled}
          options={[
            {
              id: "products",
              label: "Products",
              active: sync.products !== false,
              primaryWhenActive: false,
              onToggle: () => onConfigChange(patchSync(config, "products", sync.products === false)),
            },
            {
              id: "inventory",
              label: "Inventory",
              active: sync.inventory !== false,
              primaryWhenActive: false,
              onToggle: () => onConfigChange(patchSync(config, "inventory", sync.inventory === false)),
            },
            {
              id: "prices",
              label: "Prices",
              active: sync.prices === true,
              primaryWhenActive: false,
              onToggle: () => onConfigChange(patchSync(config, "prices", sync.prices !== true)),
            },
            {
              id: "sales",
              label: "Import sales",
              active: sync.sales !== false,
              primaryWhenActive: false,
              onToggle: () => onConfigChange(patchSync(config, "sales", sync.sales === false)),
            },
            {
              id: "customers",
              label: "Customers",
              active: sync.customers === true,
              primaryWhenActive: false,
              onToggle: () => onConfigChange(patchSync(config, "customers", sync.customers !== true)),
            },
            {
              id: "financials",
              label: "Import financials",
              active: config.overrideFinanceDataOnSync !== false,
              primaryWhenActive: false,
              onToggle: () =>
                onConfigChange({
                  ...config,
                  overrideFinanceDataOnSync: config.overrideFinanceDataOnSync === false,
                }),
            },
          ]}
        />
      </Box>

      <Box>
        <Typography component="span" sx={integrationFieldLabelSx}>
          Overwrite 1Stop
        </Typography>
        <IntegrationSettingChips
          disabled={disabled}
          options={[
            {
              id: "ow-stock",
              label: "Stock catalog",
              active: config.overrideStockDataOnSync !== false,
              primaryWhenActive: false,
              onToggle: () =>
                onConfigChange({
                  ...config,
                  overrideStockDataOnSync: config.overrideStockDataOnSync === false,
                }),
            },
            {
              id: "ow-bills",
              label: "POS bills",
              active: config.overridePosBillDataOnSync !== false,
              primaryWhenActive: false,
              onToggle: () =>
                onConfigChange({
                  ...config,
                  overridePosBillDataOnSync: config.overridePosBillDataOnSync === false,
                }),
            },
          ]}
        />
      </Box>

      <Box>
        <Typography component="span" sx={integrationFieldLabelSx}>
          Schedule
        </Typography>
        <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1} useFlexGap sx={{ pt: 0.25 }}>
          <IntegrationSettingChips
            disabled={disabled || !enabled}
            options={[
              {
                id: "auto-sync",
                label: "Auto sync",
                active: autoSync,
                primaryWhenActive: false,
                onToggle: () =>
                  onConfigChange({
                    ...config,
                    autoSyncEnabled: !autoSync,
                  }),
              },
            ]}
          />
          {enabled && autoSync ? (
            <FormControl size="small" sx={{ minWidth: 128 }} disabled={disabled}>
              <Select
                value={interval}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    syncIntervalMinutes: Number(e.target.value),
                  })
                }
              >
                <MenuItem value={15}>Every 15 min</MenuItem>
                <MenuItem value={30}>Every 30 min</MenuItem>
                <MenuItem value={60}>Every 1 hr</MenuItem>
                <MenuItem value={240}>Every 4 hr</MenuItem>
                <MenuItem value={1440}>Daily</MenuItem>
              </Select>
            </FormControl>
          ) : null}
        </Stack>
      </Box>

      <Box>
        <Typography component="span" sx={integrationFieldLabelSx}>
          Push to Lightspeed
        </Typography>
        <IntegrationSettingChips
          disabled={disabled}
          options={[
            {
              id: "push-products",
              label: "Products",
              active: push.products === true,
              primaryWhenActive: false,
              onToggle: () => onConfigChange(patchPush(config, "products", push.products !== true)),
            },
            {
              id: "push-inventory",
              label: "Inventory",
              active: push.inventory === true,
              primaryWhenActive: false,
              onToggle: () => onConfigChange(patchPush(config, "inventory", push.inventory !== true)),
            },
            {
              id: "push-prices",
              label: "Prices",
              active: push.prices === true,
              primaryWhenActive: false,
              onToggle: () => onConfigChange(patchPush(config, "prices", push.prices !== true)),
            },
          ]}
        />
      </Box>
    </Box>
  )
}

export default LightspeedKStockSettingsPanel
