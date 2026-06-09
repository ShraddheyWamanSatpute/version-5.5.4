"use client"
import { useLocation } from "react-router-dom"

import React, { useRef, useState } from "react"
import { alpha } from "@mui/material/styles"
import { Box, Typography, Grid, Chip, Alert, Snackbar, IconButton, Tooltip } from "@mui/material"
import {
  Edit as EditIcon,
  Delete as DeleteIcon,
  Notifications as NotificationsIcon,
} from "@mui/icons-material"
import { themeConfig } from "../../../theme/AppTheme"
import { useHR } from "../../../backend/context/HRContext"
import CRUDModal, { isCrudModalHardDismiss, removeWorkspaceFormDraft } from "../reusable/CRUDModal"
import DataHeader from "../reusable/DataHeader"
import AnnouncementCRUDForm, { type AnnouncementCRUDFormHandle } from "./forms/AnnouncementCRUDForm"
import EmptyStateCard from "../reusable/EmptyStateCard"
import { usePermission } from "../../hooks/usePermission"
import { THEME_COLORS } from "../../styles/themeColors"
import { Announcement } from "../../../backend/interfaces/HRs"
import { toPascalCaseWords } from "../../utils/notificationLabels"

const announcementCardSx = {
  bgcolor: themeConfig.brandColors.offWhite,
  border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.12)}`,
  borderRadius: 1,
  p: 1.5,
  height: "100%",
  display: "flex",
  flexDirection: "column",
  boxShadow: "none",
  transition: "border-color 0.15s ease",
  "&:hover": {
    borderColor: alpha(themeConfig.brandColors.navy, 0.28),
  },
} as const

const formatPriority = (priority: string | undefined) =>
  toPascalCaseWords(String(priority || "").replace(/_/g, " ")) || "Medium"

const formatAnnouncementDate = (announcement: Announcement): string => {
  const ts =
    announcement.publishDate ??
    (announcement.date ? new Date(announcement.date).getTime() : 0)
  if (!ts) return "—"
  return new Date(ts).toLocaleDateString("en-GB")
}

const formatAudienceLabel = (announcement: Announcement): string => {
  const audience = String(announcement.audience || "All")
  if (audience.toLowerCase() === "all") return "All Staff"
  const target = String(announcement.audienceTarget || "").trim()
  return target ? `${toPascalCaseWords(audience)}: ${target}` : toPascalCaseWords(audience)
}

const AnnouncementsManagement: React.FC = () => {
  const location = useLocation()
  const { state: hrState, refreshAnnouncements, addAnnouncement, updateAnnouncement, deleteAnnouncement } = useHR()
  const { canEdit, canDelete } = usePermission()
  const canMutate = canEdit("hr", "announcements")
  const canRemove = canDelete("hr", "announcements")
  
  // Use announcements from HR context instead of local state
  const announcements = hrState.announcements || []
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" } | null>(null)

  // Search and filter state - moved to top to avoid initialization issues
  const [searchTerm, setSearchTerm] = useState('')
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [priorityFilter, setPriorityFilter] = useState<string[]>([])
  const [audienceFilter, setAudienceFilter] = useState<string[]>([])
  const [sortBy, setSortBy] = useState<string>("date")
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>("desc")

  // CRUD Modal state
  const [announcementCRUDModalOpen, setAnnouncementCRUDModalOpen] = useState(false)
  const [selectedAnnouncementForCRUD, setSelectedAnnouncementForCRUD] = useState<Announcement | null>(null)
  const [crudMode, setCrudMode] = useState<'create' | 'edit' | 'view'>('create')
  const announcementCRUDFormRef = useRef<AnnouncementCRUDFormHandle | null>(null)

  // CRUD handlers
  const handleOpenAnnouncementCRUD = (announcement: Announcement | null = null, mode: 'create' | 'edit' | 'view' = 'create') => {
    if ((mode === "create" || mode === "edit") && !canMutate) return
    setSelectedAnnouncementForCRUD(announcement)
    setCrudMode(mode)
    setAnnouncementCRUDModalOpen(true)
  }

  const handleCloseAnnouncementCRUD = () => {
    setAnnouncementCRUDModalOpen(false)
    setSelectedAnnouncementForCRUD(null)
  }

  const handleSaveAnnouncementCRUD = async (announcementData: any) => {
    if (!canMutate) return
    try {
      if (crudMode === 'create') {
        await addAnnouncement(announcementData)
        setNotification({ message: "Announcement created successfully", type: "success" })
        // Refresh data in background without blocking UI
        refreshAnnouncements().catch(err => console.error("Background refresh error:", err))
      } else if (crudMode === 'edit' && selectedAnnouncementForCRUD) {
        await updateAnnouncement(selectedAnnouncementForCRUD.id, announcementData)
        setNotification({ message: "Announcement updated successfully", type: "success" })
        // Refresh data in background without blocking UI
        refreshAnnouncements().catch(err => console.error("Background refresh error:", err))
      }
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "announcementsManagementModal1",
        crudMode,
        id: selectedAnnouncementForCRUD?.id ?? announcementData?.id,
        itemLabel: announcementData?.title ?? selectedAnnouncementForCRUD?.title,
      })
      handleCloseAnnouncementCRUD()
    } catch (error) {
      console.error('Error saving announcement:', error)
      setNotification({ message: "Error saving announcement", type: "error" })
    }
  }

  const handleDeleteAnnouncement = async (announcement: Announcement) => {
    if (!canRemove || !announcement.id) return
    if (!window.confirm(`Delete announcement "${announcement.title}"? This cannot be undone.`)) return
    setLoading(true)
    try {
      await deleteAnnouncement(announcement.id)
      setNotification({ message: "Announcement deleted successfully", type: "success" })
      await refreshAnnouncements()
    } catch (error) {
      console.error("Error deleting announcement:", error)
      setNotification({ message: "Error deleting announcement", type: "error" })
    } finally {
      setLoading(false)
    }
  }

  // Filter and sort announcements
  const filteredAnnouncements = React.useMemo(() => {
    let filtered = announcements.filter((announcement) => {
      const matchesSearch = 
        searchTerm === "" ||
        announcement.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        announcement.content.toLowerCase().includes(searchTerm.toLowerCase())

      const matchesPriority = 
        priorityFilter.length === 0 || 
        priorityFilter.includes(announcement.priority?.toLowerCase() || "")

      const matchesAudience = 
        audienceFilter.length === 0 || 
        audienceFilter.includes(announcement.audience?.toLowerCase() || "")

      return matchesSearch && matchesPriority && matchesAudience
    })

    // Sort the filtered announcements
    filtered.sort((a, b) => {
      let aValue, bValue
      
      switch (sortBy) {
        case "title":
          aValue = a.title?.toLowerCase() || ""
          bValue = b.title?.toLowerCase() || ""
          break
        case "priority":
          aValue = a.priority?.toLowerCase() || ""
          bValue = b.priority?.toLowerCase() || ""
          break
        case "audience":
          aValue = a.audience?.toLowerCase() || ""
          bValue = b.audience?.toLowerCase() || ""
          break
        case "date":
        default:
          aValue = a.date ? new Date(a.date).getTime() : 0
          bValue = b.date ? new Date(b.date).getTime() : 0
          break
      }

      if (typeof aValue === "string" && typeof bValue === "string") {
        return sortDirection === "asc" 
          ? aValue.localeCompare(bValue)
          : bValue.localeCompare(aValue)
      } else {
        return sortDirection === "asc" 
          ? (aValue as number) - (bValue as number)
          : (bValue as number) - (aValue as number)
      }
    })

    return filtered
  }, [announcements, searchTerm, priorityFilter, audienceFilter, sortBy, sortDirection])

  const handleExportCSV = () => {
    const headers = [
      "Title",
      "Content",
      "Priority",
      "Audience",
      "Audience Target",
      "Date",
      "Time",
      "Expiry Date",
      "Send Email",
    ]
    const csvContent = [
      headers.join(","),
      ...filteredAnnouncements.map((announcement) =>
        [
          `"${announcement.title}"`,
          `"${announcement.content.replace(/"/g, '""')}"`,
          announcement.priority || "",
          announcement.audience || "",
          `"${announcement.audienceTarget || ""}"`,
          announcement.date || "",
          announcement.time || "",
          announcement.expiryDate || "",
          announcement.sendEmail ? "Yes" : "No",
        ].join(","),
      ),
    ].join("\n")

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.setAttribute("href", url)
    link.setAttribute("download", `announcements_${new Date().toISOString().split("T")[0]}.csv`)
    link.style.visibility = "hidden"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  // DataHeader configuration
  const filters = [
    {
      label: "Priority",
      options: [
        { id: "low", name: "Low", color: THEME_COLORS.lightBlue },
        { id: "medium", name: "Medium", color: THEME_COLORS.success },
        { id: "high", name: "High", color: THEME_COLORS.warning },
        { id: "urgent", name: "Urgent", color: THEME_COLORS.error },
      ],
      selectedValues: priorityFilter,
      onSelectionChange: setPriorityFilter,
    },
    {
      label: "Audience",
      options: [
        { id: "all", name: "All", color: THEME_COLORS.lightBlue },
        { id: "department", name: "Department", color: THEME_COLORS.success },
        { id: "location", name: "Location", color: THEME_COLORS.warning },
        { id: "role", name: "Role", color: THEME_COLORS.navy },
      ],
      selectedValues: audienceFilter,
      onSelectionChange: setAudienceFilter,
    },
  ]

  const sortOptions = [
    { value: "date", label: "Date" },
    { value: "title", label: "Title" },
    { value: "priority", label: "Priority" },
    { value: "audience", label: "Audience" },
  ]

  // DataHeader handlers
  const handleSortChange = (value: string, direction: "asc" | "desc") => {
    setSortBy(value)
    setSortDirection(direction)
  }


  return (
    <Box>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <DataHeader
        onCreateNew={() => handleOpenAnnouncementCRUD(null, 'create')}
        onExportCSV={handleExportCSV}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search announcements..."
        showDateControls={false}
        filters={filters}
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded(!filtersExpanded)}
        sortOptions={sortOptions}
        sortValue={sortBy}
        sortDirection={sortDirection}
        onSortChange={handleSortChange}
        createDisabled={!canMutate}
        createDisabledTooltip="You don't have permission to create or edit announcements."
      />

      <Box sx={{ width: "100%", pt: 2 }}>
        {filteredAnnouncements.length === 0 ? (
          <EmptyStateCard
            icon={NotificationsIcon}
            title={announcements.length === 0 ? "No announcements yet" : "No announcements match your filters"}
            description={
              announcements.length === 0
                ? "Create your first announcement to communicate with your team."
                : "Try adjusting your search or filter criteria."
            }
            cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
            contentSx={{ py: 2 }}
          />
        ) : (
          <Grid container spacing={1.5}>
            {filteredAnnouncements.map((announcement) => {
              const meta = [formatAnnouncementDate(announcement), formatAudienceLabel(announcement)]
                .filter(Boolean)
                .join(" • ")
              return (
                <Grid item xs={12} sm={6} md={4} key={announcement.id}>
                  <Box sx={announcementCardSx}>
                    <Box
                      sx={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        gap: 1,
                        mb: 0.5,
                      }}
                    >
                      <Typography
                        variant="subtitle2"
                        sx={{
                          fontWeight: 600,
                          color: themeConfig.brandColors.navy,
                          lineHeight: 1.3,
                          flex: 1,
                          minWidth: 0,
                          cursor: "pointer",
                        }}
                        onClick={() => handleOpenAnnouncementCRUD(announcement, "view")}
                      >
                        {announcement.title}
                      </Typography>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.25, flexShrink: 0 }}>
                        <Chip
                          size="small"
                          label={formatPriority(announcement.priority)}
                          sx={{
                            height: 22,
                            fontSize: "0.7rem",
                            bgcolor: alpha(themeConfig.brandColors.navy, 0.08),
                            color: themeConfig.brandColors.navy,
                            border: `1px solid ${alpha(themeConfig.brandColors.navy, 0.16)}`,
                          }}
                        />
                        <Tooltip title={canMutate ? "Edit" : "No permission to edit"}>
                          <span>
                            <IconButton
                              size="small"
                              color="primary"
                              disabled={!canMutate}
                              aria-label={`Edit ${announcement.title}`}
                              onClick={(e) => {
                                e.stopPropagation()
                                handleOpenAnnouncementCRUD(announcement, "edit")
                              }}
                            >
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                        <Tooltip title={canRemove ? "Delete" : "No permission to delete"}>
                          <span>
                            <IconButton
                              size="small"
                              color="error"
                              disabled={!canRemove}
                              aria-label={`Delete ${announcement.title}`}
                              onClick={(e) => {
                                e.stopPropagation()
                                void handleDeleteAnnouncement(announcement)
                              }}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                      </Box>
                    </Box>
                    {meta ? (
                      <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 0.75 }}>
                        {meta}
                      </Typography>
                    ) : null}
                    {announcement.content ? (
                      <Typography
                        variant="body2"
                        color="text.secondary"
                        sx={{
                          fontSize: "0.8125rem",
                          mb: 0.5,
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {announcement.content}
                      </Typography>
                    ) : null}
                    {announcement.expiryDate ? (
                      <Typography variant="caption" color="text.secondary" sx={{ mt: "auto", pt: 0.5 }}>
                        Expires: {new Date(announcement.expiryDate).toLocaleDateString("en-GB")}
                      </Typography>
                    ) : announcement.author ? (
                      <Typography variant="caption" color="text.secondary" sx={{ mt: "auto", pt: 0.5 }}>
                        By {announcement.author}
                      </Typography>
                    ) : null}
                  </Box>
                </Grid>
              )
            })}
          </Grid>
        )}
      </Box>

      {/* Notification Snackbar */}
      <Snackbar
        open={!!notification}
        autoHideDuration={6000}
        onClose={() => setNotification(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert onClose={() => setNotification(null)} severity={notification?.type} sx={{ width: "100%" }}>
          {notification?.message}
        </Alert>
      </Snackbar>

      {/* CRUD Modal */}
      <CRUDModal
        open={announcementCRUDModalOpen}
        onClose={(reason) => {
          setAnnouncementCRUDModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setSelectedAnnouncementForCRUD(null)
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "announcementsManagementModal1",
          crudMode,
          id: selectedAnnouncementForCRUD?.id,
          itemLabel: selectedAnnouncementForCRUD?.title,
        }}
        title={
          crudMode === "create"
            ? "Create Announcement"
            : crudMode === "edit"
              ? "Edit Announcement"
              : "View Announcement"
        }
        mode={crudMode}
        onEdit={() => setCrudMode("edit")}
        onSave={crudMode !== "view" ? handleSaveAnnouncementCRUD : undefined}
        hideSaveButton={crudMode === "view"}
        maxWidth="md"
        formRef={announcementCRUDFormRef}
        cancelButtonText={undefined}
        disabled={(crudMode === "create" || crudMode === "edit") && !canMutate}
      >
        <AnnouncementCRUDForm
          key={selectedAnnouncementForCRUD?.id ?? "new"}
          ref={announcementCRUDFormRef}
          announcement={selectedAnnouncementForCRUD as any}
          mode={crudMode}
          onSave={handleSaveAnnouncementCRUD}
        />
      </CRUDModal>
    </Box>
  )
}

export default AnnouncementsManagement
