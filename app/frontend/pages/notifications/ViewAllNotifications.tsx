import { themeConfig } from "../../../theme/AppTheme";
import React, { useState } from "react"
import {
  Box,
  Paper,
  Button,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Checkbox,
  FormControlLabel,
  Stack,
  Alert,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material"
import {
  Notifications as NotificationsIcon,
  MarkEmailRead as MarkReadIcon,
  Delete as DeleteIcon,
  Clear as ClearIcon,
} from "@mui/icons-material"
import { useNotifications, Notification, NotificationType, NotificationCategory, NotificationPriority } from "../../../backend/context/NotificationsContext"
import { useNavigate } from "react-router-dom"
import DataHeader from "../../components/reusable/DataHeader"
import EmptyStateCard from "../../components/reusable/EmptyStateCard"
import {
  inferNotificationTargetPath,
  getNotificationRouteParts,
  getNotificationActionLabel,
  getSiteLabel,
  getSubsiteLabel,
  titleToLabel,
} from "../../utils/notificationLabels"

const formatDate = (ts: number): string => {
  const n = Number(ts)
  if (!Number.isFinite(n) || n <= 0) return "—"
  try {
    return new Date(n).toLocaleDateString()
  } catch {
    return "—"
  }
}

const formatTime = (ts: number): string => {
  const n = Number(ts)
  if (!Number.isFinite(n) || n <= 0) return "—"
  try {
    return new Date(n).toLocaleTimeString()
  } catch {
    return "—"
  }
}

const ViewAllNotifications: React.FC = () => {
  const {
    state: notificationsState,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    deleteAllNotifications,
    canViewNotifications,
    canEditNotifications,
    canDeleteNotifications,
  } = useNotifications()
  const navigate = useNavigate()
  const canView = canViewNotifications()
  const canEdit = canEditNotifications()
  const canDelete = canDeleteNotifications()

  // State for filtering and sorting
  const [searchTerm, setSearchTerm] = useState("")
  const [filterType, setFilterType] = useState<NotificationType | "all">("all")
  const [filterCategory, setFilterCategory] = useState<NotificationCategory | "all">("all")
  const [filterPriority, setFilterPriority] = useState<NotificationPriority | "all">("all")
  const [filterRead, setFilterRead] = useState<"all" | "read" | "unread">("all")
  const [filterSection, setFilterSection] = useState<string>("all")
  const [filterPage, setFilterPage] = useState<string>("all")
  const [sortBy, setSortBy] = useState<"timestamp" | "priority" | "type">("timestamp")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc")
  const [selectedNotifications, setSelectedNotifications] = useState<string[]>([])
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)

  const sectionFilterOptions = React.useMemo(() => {
    const unique = new Set<string>()
    ;(notificationsState.notifications || []).forEach((n) => {
      const parts = getNotificationRouteParts(n)
      if (parts.section && parts.section !== "—") unique.add(parts.section)
    })
    return Array.from(unique).sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }))
  }, [notificationsState.notifications])

  const pageFilterOptions = React.useMemo(() => {
    const unique = new Set<string>()
    ;(notificationsState.notifications || []).forEach((n) => {
      const parts = getNotificationRouteParts(n)
      if (parts.page && parts.page !== "—") unique.add(parts.page)
    })
    return Array.from(unique).sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }))
  }, [notificationsState.notifications])

  // Filter and sort notifications
  const filteredAndSortedNotifications = React.useMemo(() => {
    let filtered = notificationsState.notifications.filter(notification => {
      // Search filter
      if (searchTerm && !notification.title.toLowerCase().includes(searchTerm.toLowerCase()) &&
          !notification.message.toLowerCase().includes(searchTerm.toLowerCase())) {
        return false
      }

      // Type filter
      if (filterType !== "all" && notification.type !== filterType) {
        return false
      }

      // Category filter
      if (filterCategory !== "all" && notification.category !== filterCategory) {
        return false
      }

      // Priority filter
      if (filterPriority !== "all" && notification.priority !== filterPriority) {
        return false
      }

      // Read status filter
      if (filterRead === "read" && !notification.read) {
        return false
      }
      if (filterRead === "unread" && notification.read) {
        return false
      }

      const routeParts = getNotificationRouteParts(notification)
      if (filterSection !== "all" && routeParts.section !== filterSection) {
        return false
      }
      if (filterPage !== "all" && routeParts.page !== filterPage) {
        return false
      }

      return true
    })

    // Sort notifications
    filtered.sort((a, b) => {
      let comparison = 0
      
      switch (sortBy) {
        case "timestamp":
          comparison = a.timestamp - b.timestamp
          break
        case "priority":
          const priorityOrder = { urgent: 4, high: 3, medium: 2, low: 1 }
          comparison = priorityOrder[a.priority] - priorityOrder[b.priority]
          break
        case "type":
          comparison = a.type.localeCompare(b.type)
          break
      }

      return sortOrder === "desc" ? -comparison : comparison
    })

    return filtered
  }, [
    notificationsState.notifications,
    searchTerm,
    filterType,
    filterCategory,
    filterPriority,
    filterRead,
    filterSection,
    filterPage,
    sortBy,
    sortOrder,
  ])

  // Handle notification click
  const handleNotificationClick = async (notification: Notification) => {
    if (canEdit && !notification.read) {
      await markAsRead(notification.id)
    }

    const targetPath = inferNotificationTargetPath(notification)
    if (targetPath) {
      navigate(targetPath)
    }
  }

  // Handle bulk actions
  const handleBulkMarkAsRead = async () => {
    if (!canEdit || selectedNotifications.length === 0) return

    if (selectedNotifications.length === notificationsState.notifications.length) {
      await markAllAsRead()
    } else {
      await Promise.all(selectedNotifications.map((notificationId) => markAsRead(notificationId)))
    }
    setSelectedNotifications([])
  }

  const handleBulkDelete = async () => {
    setDeleteConfirmOpen(true)
  }

  const confirmBulkDelete = async () => {
    if (!canDelete || selectedNotifications.length === 0) {
      setDeleteConfirmOpen(false)
      return
    }

    if (selectedNotifications.length === notificationsState.notifications.length) {
      await deleteAllNotifications()
    } else {
      await Promise.all(selectedNotifications.map((notificationId) => deleteNotification(notificationId)))
    }
    setSelectedNotifications([])
    setDeleteConfirmOpen(false)
  }

  // Handle select all
  const handleSelectAll = () => {
    if (selectedNotifications.length === filteredAndSortedNotifications.length) {
      setSelectedNotifications([])
    } else {
      setSelectedNotifications(filteredAndSortedNotifications.map(n => n.id))
    }
  }

  // Clear all filters
  const clearAllFilters = () => {
    setSearchTerm("")
    setFilterType("all")
    setFilterCategory("all")
    setFilterPriority("all")
    setFilterRead("all")
    setFilterSection("all")
    setFilterPage("all")
    setSortBy("timestamp")
    setSortOrder("desc")
  }

  if (!canView) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="warning">
          You do not have permission to view notifications in this workspace.
        </Alert>
      </Box>
    )
  }

  return (
    <Box sx={{ p: 3 }}>
      <DataHeader
        showDateControls={false}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search notifications..."
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded((prev) => !prev)}
        filters={[
          {
            label: "Section",
            options: sectionFilterOptions.map((v) => ({ id: v, name: v })),
            selectedValues: filterSection === "all" ? [] : [filterSection],
            onSelectionChange: (values) => setFilterSection(String(values?.[0] || "all") || "all"),
          },
          {
            label: "Page",
            options: pageFilterOptions.map((v) => ({ id: v, name: v })),
            selectedValues: filterPage === "all" ? [] : [filterPage],
            onSelectionChange: (values) => setFilterPage(String(values?.[0] || "all") || "all"),
          },
          {
            label: "Type",
            options: [
              "company",
              "site",
              "subsite",
              "checklist",
              "stock",
              "finance",
              "hr",
              "booking",
              "pos",
              "messenger",
              "user",
              "system",
            ].map((v) => ({ id: v, name: titleToLabel(v) })),
            selectedValues: filterType === "all" ? [] : [titleToLabel(filterType)],
            onSelectionChange: (values) => {
              const label = String(values?.[0] || "")
              const raw = label ? label.toLowerCase().replace(/\s+/g, "_") : ""
              setFilterType(((raw as any) || "all") as any)
            },
          },
          {
            label: "Category",
            options: ["info", "warning", "error", "success", "alert"].map((v) => ({ id: v, name: titleToLabel(v) })),
            selectedValues: filterCategory === "all" ? [] : [titleToLabel(filterCategory)],
            onSelectionChange: (values) => {
              const label = String(values?.[0] || "")
              const raw = label ? label.toLowerCase().replace(/\s+/g, "_") : ""
              setFilterCategory(((raw as any) || "all") as any)
            },
          },
          {
            label: "Priority",
            options: ["low", "medium", "high", "urgent"].map((v) => ({ id: v, name: titleToLabel(v) })),
            selectedValues: filterPriority === "all" ? [] : [titleToLabel(filterPriority)],
            onSelectionChange: (values) => {
              const label = String(values?.[0] || "")
              const raw = label ? label.toLowerCase().replace(/\s+/g, "_") : ""
              setFilterPriority(((raw as any) || "all") as any)
            },
          },
          {
            label: "Read",
            options: ["unread", "read"].map((v) => ({ id: v, name: titleToLabel(v) })),
            selectedValues: filterRead === "all" ? [] : [titleToLabel(filterRead)],
            onSelectionChange: (values) => {
              const label = String(values?.[0] || "")
              const raw = label ? label.toLowerCase().replace(/\s+/g, "_") : ""
              setFilterRead(((raw as any) || "all") as any)
            },
          },
        ]}
        sortOptions={[
          { value: "timestamp", label: "Timestamp" },
          { value: "priority", label: "Priority" },
          { value: "type", label: "Type" },
        ]}
        sortValue={sortBy}
        sortDirection={sortOrder}
        onSortChange={(value, direction) => {
          setSortBy(value as any)
          setSortOrder(direction)
        }}
        additionalButtons={[
          {
            label: "Mark all read",
            icon: <MarkReadIcon />,
            onClick: () => markAllAsRead(),
            variant: "outlined",
            color: "primary",
            disabled: !canEdit || notificationsState.unreadCount === 0,
          },
          {
            label: "Clear filters",
            icon: <ClearIcon />,
            onClick: clearAllFilters,
            variant: "outlined",
            disabled:
              searchTerm.trim().length === 0 &&
              filterType === "all" &&
              filterCategory === "all" &&
              filterPriority === "all" &&
              filterRead === "all" &&
              filterSection === "all" &&
              filterPage === "all" &&
              sortBy === "timestamp" &&
              sortOrder === "desc",
          },
          ...(canDelete
            ? [
                {
                  label: "Delete selected",
                  icon: <DeleteIcon />,
                  onClick: handleBulkDelete,
                  variant: "outlined" as const,
                  color: "error" as const,
                  disabled: selectedNotifications.length === 0,
                  tooltip: selectedNotifications.length === 0 ? "Select notifications to delete." : undefined,
                },
              ]
            : []),
        ]}
      />

      {/* Error Display */}
      {notificationsState.error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {notificationsState.error}
        </Alert>
      )}

      {/* Bulk Actions */}
      {selectedNotifications.length > 0 && (
        <Paper sx={{ p: 2, mb: 2, bgcolor: "primary.50" }}>
          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <Typography variant="body2">
              {selectedNotifications.length} notification{selectedNotifications.length > 1 ? 's' : ''} selected
            </Typography>
            <Box sx={{ display: "flex", gap: 1 }}>
              <Button
                size="small"
                onClick={handleBulkMarkAsRead}
                disabled={!canEdit}
                startIcon={<MarkReadIcon />}
              >
                Mark as Read
              </Button>
              <Button
                size="small"
                color="error"
                onClick={handleBulkDelete}
                disabled={!canDelete}
                startIcon={<DeleteIcon />}
              >
                Delete
              </Button>
              <Button
                size="small"
                onClick={() => setSelectedNotifications([])}
              >
                Clear Selection
              </Button>
            </Box>
          </Box>
        </Paper>
      )}

      {/* Notifications List */}
      {filteredAndSortedNotifications.length === 0 ? (
        <Box sx={{ py: 4 }}>
          <EmptyStateCard
            icon={NotificationsIcon}
            title={notificationsState.notifications.length === 0 ? "No notifications yet" : "No notifications match your filters"}
            description={notificationsState.notifications.length === 0 ? "You’re all caught up." : "Try adjusting your filters or search query."}
            action={
              notificationsState.notifications.length > 0 ? (
                <Button onClick={clearAllFilters} variant="outlined">
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        </Box>
      ) : (
        <Paper>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell padding="checkbox">
                    <Checkbox
                      size="small"
                      checked={selectedNotifications.length > 0 && selectedNotifications.length === filteredAndSortedNotifications.length}
                      indeterminate={selectedNotifications.length > 0 && selectedNotifications.length < filteredAndSortedNotifications.length}
                      disabled={!canEdit && !canDelete}
                      onChange={handleSelectAll}
                    />
                  </TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Section</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Site</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Subsite</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Action</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Page</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>Priority</TableCell>
              <TableCell sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>Date</TableCell>
              <TableCell sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>Time</TableCell>
                  <TableCell />
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredAndSortedNotifications.map((notification) => {
                  const parts = getNotificationRouteParts(notification)
                  const isSelected = selectedNotifications.includes(notification.id)
                  return (
                    <TableRow
                      key={notification.id}
                      hover
                      selected={!notification.read}
                      sx={{ cursor: "pointer" }}
                      onClick={() => handleNotificationClick(notification)}
                    >
                      <TableCell padding="checkbox" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          size="small"
                          checked={isSelected}
                          disabled={!canEdit && !canDelete}
                          onChange={() => {
                            if (isSelected) {
                              setSelectedNotifications((prev) => prev.filter((id) => id !== notification.id))
                            } else {
                              setSelectedNotifications((prev) => [...prev, notification.id])
                            }
                          }}
                        />
                      </TableCell>
                      <TableCell>{parts.section}</TableCell>
                      <TableCell>{getSiteLabel(notification)}</TableCell>
                      <TableCell>{getSubsiteLabel(notification)}</TableCell>
                      <TableCell>{getNotificationActionLabel(notification)}</TableCell>
                      <TableCell>{parts.page}</TableCell>
                      <TableCell>{titleToLabel(notification.priority)}</TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{formatDate(notification.timestamp)}</TableCell>
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{formatTime(notification.timestamp)}</TableCell>
                      <TableCell>
                        <Typography
                          variant="body2"
                          color="text.secondary"
                          sx={{
                            display: "block",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            maxWidth: { xs: 260, sm: 520, md: 720 },
                          }}
                        >
                          {String(notification.message || "").trim() ||
                            String(notification.title || "").trim() ||
                            "—"}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)}>
        <DialogTitle>Confirm Delete</DialogTitle>
        <DialogContent>
          <Typography>
            Are you sure you want to delete {selectedNotifications.length} notification{selectedNotifications.length > 1 ? 's' : ''}?
            This action cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteConfirmOpen(false)}>Cancel</Button>
          <Button onClick={confirmBulkDelete} color="error" variant="contained">
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

export default ViewAllNotifications
