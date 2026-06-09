"use client"

import React, { useCallback, useEffect, useMemo, useState } from "react"
import { Alert, Box, Chip, CircularProgress, Grid, Switch, Typography } from "@mui/material"
import { IntegrationInstructions as IntegrationIcon } from "@mui/icons-material"
import { useCompany } from "../../../backend/context/CompanyContext"
import { supabase } from "../../../backend/services/Supabase"
import CRUDModal from "./CRUDModal"
import type { Integration } from "./IntegrationManager"
import HospitalityIntegrationPhaseOnePanel from "../stock/HospitalityIntegrationPhaseOnePanel"
import {
  HOSPITALITY_INTEGRATIONS,
  defaultHospitalityIntegrationConfig,
  type HospitalityIntegrationId,
  type HospitalityIntegrationSection,
} from "../stock/hospitalityIntegrations"

type IntegrationDraft = {
  id: HospitalityIntegrationId
  name: string
  description: string
  icon: string
  logoUrl: string
  enabled: boolean
  connected?: boolean
  config?: Record<string, any>
}

type Props = {
  section: HospitalityIntegrationSection
  title?: string
  extraIntegrations?: Integration[]
  onExtraIntegrationClick?: (integration: Integration) => void
  onExtraIntegrationToggle?: (integration: Integration) => void | Promise<void>
}

const IntegrationLogo: React.FC<{ integration: Pick<IntegrationDraft, "name" | "icon" | "logoUrl"> }> = ({ integration }) => (
  <Box
    sx={{
      width: 34,
      height: 34,
      flex: "0 0 auto",
      borderRadius: 1,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
      position: "relative",
    }}
  >
    <Typography
      variant="caption"
      sx={{ position: "absolute", fontWeight: 800, fontSize: "0.68rem", color: "text.secondary" }}
    >
      {integration.icon}
    </Typography>
    <Box
      component="img"
      src={integration.logoUrl}
      alt={`${integration.name} logo`}
      loading="lazy"
      onError={(e) => {
        e.currentTarget.style.display = "none"
      }}
      sx={{
        position: "relative",
        width: "78%",
        height: "78%",
        objectFit: "contain",
      }}
    />
  </Box>
)

const EditableHospitalityIntegrationsPanel: React.FC<Props> = ({
  section,
  title = "Section integrations",
  extraIntegrations = [],
  onExtraIntegrationClick,
  onExtraIntegrationToggle,
}) => {
  const { state: companyState } = useCompany()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [integrations, setIntegrations] = useState<IntegrationDraft[]>([])
  const [draft, setDraft] = useState<IntegrationDraft | null>(null)
  const [modalOpen, setModalOpen] = useState(false)

  const specs = useMemo(
    () => HOSPITALITY_INTEGRATIONS.filter((spec) => spec.sections.includes(section)),
    [section],
  )

  const baseCards = useMemo(
    () =>
      specs.map((spec) => ({
        id: spec.id,
        name: spec.name,
        description: spec.description,
        icon: spec.icon,
        logoUrl: spec.logoUrl,
        enabled: false,
        connected: false,
        config: defaultHospitalityIntegrationConfig(spec.id),
      })),
    [specs],
  )

  const load = useCallback(async () => {
    const companyId = companyState.companyID
    if (!companyId) {
      setIntegrations(baseCards)
      return
    }

    setLoading(true)
    setError(null)
    try {
      const siteId = companyState.selectedSiteID
      const subsiteId = companyState.selectedSubsiteID
      const sid = siteId || "company"
      const ssid = subsiteId || "none"
      const rowIds = specs.map((spec) => `${spec.provider}:${companyId}:${sid}:${ssid}`)
      if (!rowIds.length) {
        setIntegrations([])
        return
      }

      const { data, error: loadError } = await supabase
        .from("pos_integration_settings")
        .select("id, provider, value")
        .in("id", rowIds)
      if (loadError) throw loadError

      const rowByProvider = new Map<string, Record<string, any>>()
      for (const row of data || []) {
        const value = (row as any).value
        if (value && typeof value === "object" && !Array.isArray(value)) {
          rowByProvider.set(String((row as any).provider || ""), value)
        }
      }

      setIntegrations(
        baseCards.map((card) => {
          const spec = specs.find((item) => item.id === card.id)
          const value = spec ? rowByProvider.get(spec.provider) : null
          if (!spec || !value) return card
          return {
            ...card,
            enabled: value.isEnabled === true,
            connected: value.isConnected === true,
            config: {
              ...defaultHospitalityIntegrationConfig(card.id),
              authMethod: value.authMethod || card.config?.authMethod,
              environment: value.environment || card.config?.environment,
              baseUrl: value.baseUrl || "",
              webhookUrl: value.webhookUrl || "",
              externalLocationId: value.externalLocationId || "",
              externalLocationName: value.externalLocationName || "",
              syncIntervalMinutes: Number(value.syncIntervalMinutes) > 0 ? Number(value.syncIntervalMinutes) : 60,
              autoSyncEnabled: value.autoSyncEnabled === true,
              inboundEnabled: value.inboundEnabled !== false,
              outboundEnabled: value.outboundEnabled === true,
              pull: value.pull || card.config?.pull || {},
              push: value.push || card.config?.push || {},
              sections: value.sections || card.config?.sections || {},
              credentials: {
                ...(card.config?.credentials || {}),
                ...(value.credentials || {}),
              },
              notes: value.notes || card.config?.notes,
            },
          }
        }),
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load integration cards")
      setIntegrations(baseCards)
    } finally {
      setLoading(false)
    }
  }, [baseCards, companyState.companyID, companyState.selectedSiteID, companyState.selectedSubsiteID, specs])

  useEffect(() => {
    void load()
  }, [load])

  const saveDraft = async () => {
    if (!draft) return
    const companyId = companyState.companyID
    if (!companyId) {
      setError("Select a company before saving an integration.")
      return
    }

    const spec = specs.find((item) => item.id === draft.id)
    if (!spec) return

    try {
      setError(null)
      const siteId = companyState.selectedSiteID
      const subsiteId = companyState.selectedSubsiteID
      const sid = siteId || "company"
      const ssid = subsiteId || "none"
      const rowId = `${spec.provider}:${companyId}:${sid}:${ssid}`
      const defaults = defaultHospitalityIntegrationConfig(draft.id)
      const cfg = { ...defaults, ...(draft.config || {}) }
      const now = Date.now()

      const { data: existing, error: existingError } = await supabase
        .from("pos_integration_settings")
        .select("value, created_at")
        .eq("id", rowId)
        .maybeSingle()
      if (existingError) throw existingError

      const previous =
        existing?.value && typeof existing.value === "object" && !Array.isArray(existing.value)
          ? (existing.value as Record<string, unknown>)
          : {}

      const nextValue: Record<string, unknown> = {
        ...previous,
        provider: spec.provider,
        providerName: spec.name,
        phase: 1,
        isEnabled: draft.enabled === true,
        isConnected: previous.isConnected === true,
        syncStatus: previous.syncStatus || "not_configured",
        authMethod: cfg.authMethod,
        environment: cfg.environment,
        baseUrl: cfg.baseUrl || undefined,
        webhookUrl: cfg.webhookUrl || undefined,
        externalLocationId: cfg.externalLocationId || undefined,
        externalLocationName: cfg.externalLocationName || undefined,
        syncIntervalMinutes: Number(cfg.syncIntervalMinutes) > 0 ? Number(cfg.syncIntervalMinutes) : 60,
        autoSyncEnabled: draft.enabled === true && cfg.autoSyncEnabled === true,
        inboundEnabled: cfg.inboundEnabled !== false,
        outboundEnabled: cfg.outboundEnabled === true,
        pull: cfg.pull || {},
        push: cfg.push || {},
        sections: cfg.sections || {},
        credentials: {
          clientId: cfg.credentials?.clientId || "",
          username: cfg.credentials?.username || "",
          accountId: cfg.credentials?.accountId || "",
          apiKeyLabel: cfg.credentials?.apiKeyLabel || "",
          hasApiKey: cfg.credentials?.hasApiKey === true,
          hasClientSecret: cfg.credentials?.hasClientSecret === true,
          hasWebhookSecret: cfg.credentials?.hasWebhookSecret === true,
        },
        notes: cfg.notes || spec.phaseOneNotes,
        updatedAt: now,
      }

      const createdAt = (existing as { created_at?: number } | null)?.created_at
      const { error: saveError } = await supabase.from("pos_integration_settings").upsert(
        {
          id: rowId,
          company_id: companyId,
          site_id: siteId || null,
          subsite_id: subsiteId || null,
          provider: spec.provider,
          value: nextValue,
          updated_at: now,
          created_at: typeof createdAt === "number" && Number.isFinite(createdAt) ? createdAt : now,
        } as any,
      )
      if (saveError) throw saveError

      setIntegrations((prev) =>
        prev.map((item) =>
          item.id === draft.id
            ? { ...draft, enabled: draft.enabled, connected: nextValue.isConnected === true }
            : item,
        ),
      )
      setSuccess("Integration saved")
      setModalOpen(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save integration")
      throw e
    }
  }

  if (!specs.length && !extraIntegrations.length) return null

  const renderCard = (
    integration: IntegrationDraft | Integration,
    options: {
      key: string
      onClick: () => void
      onToggle?: () => void | Promise<void>
    },
  ) => {
    const enabled = integration.enabled === true
    const connected = integration.connected === true
    return (
      <Grid key={options.key} item xs={12} sm={6} md={4} lg={3}>
        <Box
          role="button"
          tabIndex={0}
          onClick={options.onClick}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault()
              options.onClick()
            }
          }}
          sx={{
            height: "100%",
            p: 1.5,
            borderRadius: 1,
            border: 1,
            borderColor: "divider",
            cursor: "pointer",
            transition: "background-color 0.15s ease, border-color 0.15s ease",
            "&:hover": {
              bgcolor: "action.hover",
              borderColor: "action.selected",
            },
          }}
        >
          <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 1 }}>
            <Box sx={{ display: "flex", gap: 1, minWidth: 0 }}>
              <IntegrationLogo
                integration={{
                  name: integration.name,
                  icon: integration.icon || "IN",
                  logoUrl: integration.logoUrl || "",
                }}
              />
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 900 }} noWrap>
                  {integration.name}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ fontSize: "0.8rem" }}>
                  {integration.description}
                </Typography>
              </Box>
            </Box>
            <Chip
              size="small"
              variant="outlined"
              label={enabled ? (connected ? "Connected" : "Enabled") : "Disabled"}
              color={enabled ? (connected ? "success" : "info") : "default"}
            />
          </Box>
          {options.onToggle ? (
            <Box
              sx={{ display: "flex", justifyContent: "flex-end", mt: 1 }}
              onClick={(e) => {
                e.stopPropagation()
              }}
            >
              <Switch
                size="small"
                checked={enabled}
                onChange={() => {
                  void options.onToggle?.()
                }}
              />
            </Box>
          ) : null}
        </Box>
      </Grid>
    )
  }

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
      {title ? (
        <Box>
          <Typography variant="subtitle2" sx={{ fontWeight: 900 }}>
            {title}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Configure integrations for the selected company, site, and subsite.
          </Typography>
        </Box>
      ) : null}

      {error ? <Alert severity="error">{error}</Alert> : null}
      {success ? <Alert severity="success" onClose={() => setSuccess(null)}>{success}</Alert> : null}
      {loading ? (
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, py: 1 }}>
          <CircularProgress size={18} />
          <Typography variant="body2" color="text.secondary">
            Loading integrations...
          </Typography>
        </Box>
      ) : (
        <Grid container spacing={1.5}>
          {extraIntegrations.map((integration) =>
            renderCard(integration, {
              key: `extra-${integration.id}`,
              onClick: () => onExtraIntegrationClick?.(integration),
              onToggle: onExtraIntegrationToggle ? () => onExtraIntegrationToggle(integration) : undefined,
            }),
          )}
          {integrations.map((integration) =>
            renderCard(integration, {
              key: `hospitality-${integration.id}`,
              onClick: () => {
                setDraft(integration)
                setModalOpen(true)
              },
            }),
          )}
        </Grid>
      )}

      <CRUDModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={draft?.name || "Integration"}
        subtitle="Configure this integration."
        icon={<IntegrationIcon />}
        mode="edit"
        onSave={saveDraft}
        saveButtonText="Save"
        maxWidth="md"
        fullWidth
      >
        {draft ? (
          <HospitalityIntegrationPhaseOnePanel
            draft={draft}
            companyId={companyState.companyID}
            siteId={companyState.selectedSiteID}
            subsiteId={companyState.selectedSubsiteID}
            onChange={(next) => setDraft(next as IntegrationDraft)}
          />
        ) : null}
      </CRUDModal>
    </Box>
  )
}

export default EditableHospitalityIntegrationsPanel
