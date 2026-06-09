"use client"

import { useLocation } from "react-router-dom"
import { themeConfig } from "../../../theme/AppTheme";
import { alpha } from "@mui/material/styles";
import React, { useState, useEffect, useMemo, useRef } from "react"
import {
  Box,
  Typography,
  Grid,
  Button,
  IconButton,
  Chip,
  Alert,
  Avatar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Snackbar,
  ListItemAvatar,
  Paper,
} from "@mui/material"
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Event as EventIcon,
  People as PeopleIcon,
  LocationOn as LocationOnIcon,
  Schedule as ScheduleIcon,
  Celebration as CelebrationIcon,
  Business as BusinessIcon,
  Notifications as NotificationsIcon,
  CheckCircle as CheckCircleIcon,
  Cancel as CancelIcon,
  HelpOutline as HelpOutlineIcon,
} from "@mui/icons-material"
import { useHR } from "../../../backend/context/HRContext"
// Company state is now handled through HRContext
import type { CompanyEvent, EventRSVP } from "../../../backend/interfaces/HRs"
// Functions now accessed through HRContext
import DataHeader from "../reusable/DataHeader"
import EmptyStateCard from "../reusable/EmptyStateCard"
import AltStatsSection, { type AltStatItem } from "../reusable/AltStatsSection"
import CRUDModal, {
  isCrudModalHardDismiss,
  removeWorkspaceFormDraft,
  type CRUDModalFormRef,
} from "../reusable/CRUDModal"
import EventCRUDForm, { type EventCRUDFormHandle } from "./forms/EventCRUDForm"

import type { TabPanelProps } from "../../../backend/interfaces/HRs"

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`events-tabpanel-${index}`}
      aria-labelledby={`events-tab-${index}`}
      {...other}
    >
      {value === index && (
        <Box sx={{ px: 2, pb: 2, pt: 0 }}>{children}</Box>
      )}
    </div>
  )
}

const eventRowSx = {
  border: 1,
  borderColor: "divider",
  borderRadius: 1,
  p: 2,
  height: "100%",
  display: "flex",
  flexDirection: "column",
} as const

const EventsManagement: React.FC = () => {
  const location = useLocation()
  const {
    state: hrState,
    refreshEvents,
    createEvent,
    updateEvent,
    deleteEvent,
    fetchEventRSVPs,
    createEventRSVP,
    updateEventRSVP,
  } = useHR()
  // Company state is now handled through HRContext

  const [tabValue, setTabValue] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" } | null>(null)

  // Events data - use local state with HR context integration
  const [events, setEvents] = useState<CompanyEvent[]>(hrState.events || [])
  const [rsvps, setRSVPs] = useState<EventRSVP[]>([])
  const [filteredEvents, setFilteredEvents] = useState<CompanyEvent[]>([])

  const [eventCrudModalOpen, setEventCrudModalOpen] = useState(false)
  const [eventCrudMode, setEventCrudMode] = useState<"create" | "edit" | "view">("create")
  const [selectedEvent, setSelectedEvent] = useState<CompanyEvent | null>(null)
  const eventCRUDFormRef = useRef<EventCRUDFormHandle | null>(null)

  // Filters
  const [searchTerm, setSearchTerm] = useState("")
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [statusFilter, setStatusFilter] = useState<string[]>([])
  const [typeFilter, setTypeFilter] = useState<string[]>([])
  const [dateFilter, setDateFilter] = useState<string[]>([])
  const [sortBy, setSortBy] = useState<string>("startDate")
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>("asc")

  // DataHeader configuration
  const filters = [
    {
      label: "Status",
      options: [
        { id: "draft", name: "Draft", color: "#9e9e9e" },
        { id: "published", name: "Published", color: "#4caf50" },
        { id: "completed", name: "Completed", color: "#ff9800" },
        { id: "cancelled", name: "Cancelled", color: "#f44336" },
      ],
      selectedValues: statusFilter,
      onSelectionChange: setStatusFilter,
    },
    {
      label: "Type",
      options: [
        { id: "meeting", name: "Meeting", color: "#2196f3" },
        { id: "training", name: "Training", color: themeConfig.colors.primary.light },
        { id: "social", name: "Social", color: "#4caf50" },
        { id: "company_wide", name: "Company Wide", color: "#ff9800" },
        { id: "department", name: "Department", color: "#795548" },
        { id: "celebration", name: "Celebration", color: "#9c27b0" },
      ],
      selectedValues: typeFilter,
      onSelectionChange: setTypeFilter,
    },
    {
      label: "Date Range",
      options: [
        { id: "upcoming", name: "Upcoming", color: "#4caf50" },
        { id: "this_week", name: "This Week", color: "#2196f3" },
        { id: "this_month", name: "This Month", color: "#ff9800" },
        { id: "past", name: "Past", color: "#9e9e9e" },
      ],
      selectedValues: dateFilter,
      onSelectionChange: setDateFilter,
    },
  ]

  const sortOptions = [
    { value: "title", label: "Title" },
    { value: "startDate", label: "Start Date" },
    { value: "endDate", label: "End Date" },
    { value: "type", label: "Type" },
    { value: "status", label: "Status" },
  ]

  // DataHeader handlers
  const handleSortChange = (value: string, direction: "asc" | "desc") => {
    setSortBy(value)
    setSortDirection(direction)
  }

  const handleCreateNew = () => {
    setSelectedEvent(null)
    setEventCrudMode("create")
    setEventCrudModalOpen(true)
  }

  const upcomingEvents = useMemo(
    () =>
      [...events]
        .filter((e) => e.startDate > Date.now())
        .sort((a, b) => a.startDate - b.startDate),
    [events],
  )

  const attendanceRate = useMemo(() => {
    if (rsvps.length === 0) return 0
    return Math.round((rsvps.filter((r) => r.status === "attending").length / rsvps.length) * 100)
  }, [rsvps])

  const eventStatItems = useMemo(
    (): AltStatItem[] => [
      { value: events.length, label: "Total events", color: "primary", icon: <EventIcon /> },
      { value: upcomingEvents.length, label: "Upcoming", color: "success", icon: <ScheduleIcon /> },
      { value: rsvps.length, label: "RSVPs", color: "info", icon: <PeopleIcon /> },
      { value: attendanceRate, label: "Attending rate", suffix: "%", color: "warning", icon: <CheckCircleIcon /> },
    ],
    [events.length, upcomingEvents.length, rsvps.length, attendanceRate],
  )

  const getEventRsvpCount = (eventId: string) => rsvps.filter((rsvp) => rsvp.eventId === eventId).length


  const handleExportCSV = () => {
    const headers = [
      "Title",
      "Description",
      "Type",
      "Status",
      "Start Date",
      "End Date",
      "Location",
      "Max Attendees",
      "Current RSVPs",
      "Created Date",
    ]
    const csvContent = [
      headers.join(","),
      ...filteredEvents.map((event) =>
        [
          `"${event.title}"`,
          `"${event.description.replace(/"/g, '""')}"`,
          event.type || "",
          event.status || "",
          event.startDate ? new Date(event.startDate).toISOString().split('T')[0] : "",
          event.endDate ? new Date(event.endDate).toISOString().split('T')[0] : "",
          `"${event.location || ""}"`,
          event.maxAttendees?.toString() || "",
          getEventRsvpCount(event.id).toString(),
          event.createdAt ? new Date(event.createdAt).toISOString().split('T')[0] : "",
        ].join(","),
      ),
    ].join("\n")

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" })
    const link = document.createElement("a")
    const url = URL.createObjectURL(blob)
    link.setAttribute("href", url)
    link.setAttribute("download", `company_events_${new Date().toISOString().split("T")[0]}.csv`)
    link.style.visibility = "hidden"
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  useEffect(() => {
    loadEventsData()
  }, []) // Company state handled internally

  useEffect(() => {
    setEvents(hrState.events || [])
  }, [hrState.events])

  useEffect(() => {
    const loadRsvps = async () => {
      if (!events.length) {
        setRSVPs([])
        return
      }

      try {
        const allRsvps = await Promise.all(events.map((event) => fetchEventRSVPs(event.id)))
        const deduped = allRsvps
          .flat()
          .filter((rsvp, index, array) => array.findIndex((candidate) => candidate.id === rsvp.id) === index)
        setRSVPs(deduped)
      } catch (err: any) {
        console.error("Error loading event RSVPs:", err)
        setError(err.message || "Failed to load event RSVPs")
      }
    }

    loadRsvps()
  }, [events, fetchEventRSVPs])

  useEffect(() => {
    applyFilters()
  }, [events, searchTerm, statusFilter, typeFilter, dateFilter, sortBy, sortDirection])

  const loadEventsData = async () => {
    setLoading(true)
    try {
      await refreshEvents()
      setError(null)
    } catch (err: any) {
      console.error("Error loading events data:", err)
      setError(err.message || "Failed to load events data")
    } finally {
      setLoading(false)
    }
  }

  const applyFilters = () => {
    let filtered = [...events]

    // Search filter
    if (searchTerm) {
      filtered = filtered.filter((event) =>
        event.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        event.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        event.location?.toLowerCase().includes(searchTerm.toLowerCase())
      )
    }

    // Status filter
    if (statusFilter.length > 0) {
      filtered = filtered.filter((event) => statusFilter.includes(event.status))
    }

    // Type filter
    if (typeFilter.length > 0) {
      filtered = filtered.filter((event) => typeFilter.includes(event.type))
    }

    // Date filter
    if (dateFilter.length > 0) {
      const now = Date.now()
      const oneWeek = 7 * 24 * 60 * 60 * 1000
      const oneMonth = 30 * 24 * 60 * 60 * 1000

      filtered = filtered.filter((event) => {
        return dateFilter.some((filter) => {
          switch (filter) {
            case "upcoming":
              return event.startDate > now
            case "past":
              return event.endDate < now
            case "this_week":
              return event.startDate >= now && event.startDate <= now + oneWeek
            case "this_month":
              return event.startDate >= now && event.startDate <= now + oneMonth
            default:
              return true
          }
        })
      })
    }

    // Sort filtered events
    filtered.sort((a, b) => {
      let aValue: any = a[sortBy as keyof CompanyEvent]
      let bValue: any = b[sortBy as keyof CompanyEvent]
      
      if (sortBy === "startDate" || sortBy === "endDate") {
        aValue = new Date(aValue).getTime()
        bValue = new Date(bValue).getTime()
      }
      
      if (aValue < bValue) {
        return sortDirection === "asc" ? -1 : 1
      }
      if (aValue > bValue) {
        return sortDirection === "asc" ? 1 : -1
      }
      return 0
    })

    setFilteredEvents(filtered)
  }


  const handleOpenEventCRUD = (event: CompanyEvent | null, mode: "create" | "edit" | "view") => {
    setSelectedEvent(event)
    setEventCrudMode(mode)
    setEventCrudModalOpen(true)
  }

  const handleEditEvent = (event: CompanyEvent) => {
    handleOpenEventCRUD(event, "edit")
  }

  const handleDeleteEvent = async (eventId: string) => {
    setLoading(true)
    try {
      await deleteEvent(eventId)
      setNotification({ message: "Event deleted successfully", type: "success" })
      await loadEventsData()
      setError(null)
    } catch (err: any) {
      console.error("Error deleting event:", err)
      setError(err.message || "Failed to delete event")
    } finally {
      setLoading(false)
    }
  }

  const handleSaveEvent = async (eventData: Partial<CompanyEvent>) => {
    setLoading(true)
    try {
      if (selectedEvent) {
        await updateEvent(selectedEvent.id, eventData)
        setNotification({ message: "Event updated successfully", type: "success" })
      } else {
        await createEvent({
          ...eventData,
          attendees: [],
          tags: [],
        })
        setNotification({ message: "Event created successfully", type: "success" })
      }

      await loadEventsData()
      setEventCrudModalOpen(false)
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "eventsManagementModal1",
        crudMode: eventCrudMode,
        id: selectedEvent?.id,
        itemLabel: selectedEvent?.title,
      })
      setError(null)
    } catch (err: any) {
      console.error("Error saving event:", err)
      setError(err.message || "Failed to save event")
    } finally {
      setLoading(false)
    }
  }

  const handleRSVP = async (eventId: string, status: "attending" | "not_attending" | "maybe") => {
    setLoading(true)
    try {
      const currentEmployee = hrState.employees[0]
      if (!currentEmployee) {
        setError("No employee found")
        return
      }

      const existingRSVP = rsvps.find((rsvp) => rsvp.eventId === eventId && rsvp.employeeId === currentEmployee.id)

      if (existingRSVP) {
        await updateEventRSVP(existingRSVP.id, {
          ...existingRSVP,
          status,
          responseDate: Date.now(),
        })
      } else {
        await createEventRSVP({
          eventId,
          employeeId: currentEmployee.id,
          employeeName: `${currentEmployee.firstName} ${currentEmployee.lastName}`.trim() || "Employee",
          status,
          responseDate: Date.now(),
        })
      }

      setNotification({ message: "RSVP updated successfully", type: "success" })
      await loadEventsData()
      setError(null)
    } catch (err: any) {
      console.error("Error updating RSVP:", err)
      setError(err.message || "Failed to update RSVP")
    } finally {
      setLoading(false)
    }
  }

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString()
  }

  const formatDateTime = (timestamp: number, time: string) => {
    const date = new Date(timestamp).toLocaleDateString()
    return `${date} at ${time}`
  }

  const getEventTypeIcon = (type: string) => {
    switch (type) {
      case "meeting":
        return <BusinessIcon />
      case "training":
        return <ScheduleIcon />
      case "social":
        return <PeopleIcon />
      case "celebration":
        return <CelebrationIcon />
      default:
        return <EventIcon />
    }
  }

  const getEventTypeColor = (type: string) => {
    switch (type) {
      case "meeting":
        return "primary"
      case "training":
        return "info"
      case "social":
        return "success"
      case "celebration":
        return "secondary"
      case "company_wide":
        return "warning"
      default:
        return "default"
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case "published":
        return "success"
      case "draft":
        return "warning"
      case "cancelled":
        return "error"
      case "completed":
        return "info"
      default:
        return "default"
    }
  }

  const getRSVPIcon = (status: string) => {
    switch (status) {
      case "attending":
        return <CheckCircleIcon color="success" />
      case "not_attending":
        return <CancelIcon color="error" />
      case "maybe":
        return <HelpOutlineIcon color="warning" />
      default:
        return <HelpOutlineIcon />
    }
  }

  const capitalize = (value: string) => value.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase())

  return (
    <Box sx={{ p: 0 }}>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <AltStatsSection stats={eventStatItems} columns={4} spacing={2} sx={{ mb: 2, px: 2 }} />

      <DataHeader
        showDateControls={false}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search events by title, description, or location…"
        filters={filters}
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded(!filtersExpanded)}
        sortOptions={sortOptions}
        sortValue={sortBy}
        sortDirection={sortDirection}
        onSortChange={handleSortChange}
        onCreateNew={handleCreateNew}
        createButtonLabel="Create event"
        onExportCSV={handleExportCSV}
        onRefresh={() => void loadEventsData()}
        additionalControls={
          <Box sx={{ 
            display: 'flex', 
            alignItems: 'center', 
            gap: 0.5,
            flexWrap: 'nowrap',
            minWidth: 0
          }}>
            <Button
              variant={tabValue === 0 ? "contained" : "outlined"}
              size="small"
              onClick={() => setTabValue(0)}
              sx={
                tabValue === 0
                  ? { 
                      bgcolor: "white", 
                      color: themeConfig.brandColors.navy, 
                      "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                      whiteSpace: "nowrap"
                    }
                  : { 
                      color: "white", 
                      borderColor: alpha(themeConfig.brandColors.offWhite, 0.5), 
                      "&:hover": { borderColor: "white", bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                      whiteSpace: "nowrap"
                    }
              }
            >
              All events ({events.length})
            </Button>
            <Button
              variant={tabValue === 1 ? "contained" : "outlined"}
              size="small"
              onClick={() => setTabValue(1)}
              sx={
                tabValue === 1
                  ? { 
                      bgcolor: "white", 
                      color: themeConfig.brandColors.navy, 
                      "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                      whiteSpace: "nowrap"
                    }
                  : { 
                      color: "white", 
                      borderColor: alpha(themeConfig.brandColors.offWhite, 0.5), 
                      "&:hover": { borderColor: "white", bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                      whiteSpace: "nowrap"
                    }
              }
            >
              Calendar ({upcomingEvents.length})
            </Button>
            <Button
              variant={tabValue === 2 ? "contained" : "outlined"}
              size="small"
              onClick={() => setTabValue(2)}
              sx={
                tabValue === 2
                  ? { 
                      bgcolor: "white", 
                      color: themeConfig.brandColors.navy, 
                      "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                      whiteSpace: "nowrap"
                    }
                  : { 
                      color: "white", 
                      borderColor: alpha(themeConfig.brandColors.offWhite, 0.5), 
                      "&:hover": { borderColor: "white", bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                      whiteSpace: "nowrap"
                    }
              }
            >
              RSVPs ({rsvps.length})
            </Button>
          </Box>
        }
      />

      {/* All Events Tab */}
      <TabPanel value={tabValue} index={0}>

        {/* Events List */}
        <Grid container spacing={2}>
          {filteredEvents.map((event) => (
            <Grid item xs={12} md={6} key={event.id}>
              <Box sx={{ ...eventRowSx, cursor: "pointer" }} onClick={() => handleOpenEventCRUD(event, "view")}>
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", mb: 2 }}>
                  <Box sx={{ display: "flex", alignItems: "center" }}>
                    <Avatar sx={{ bgcolor: "primary.light", mr: 2 }}>{getEventTypeIcon(event.type)}</Avatar>
                    <Box>
                      <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                        {event.title}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {formatDateTime(event.startDate, event.startTime)}
                      </Typography>
                    </Box>
                  </Box>
                  <Box sx={{ display: "flex", gap: 1, flexShrink: 0 }}>
                    <Chip
                      label={capitalize(event.type)}
                      size="small"
                      color={getEventTypeColor(event.type) as any}
                      variant="outlined"
                    />
                    <Chip label={capitalize(event.status)} size="small" color={getStatusColor(event.status) as any} />
                  </Box>
                </Box>

                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                  {event.description}
                </Typography>

                <Box sx={{ display: "flex", alignItems: "center", mb: 1 }}>
                  <LocationOnIcon fontSize="small" sx={{ mr: 1, color: "text.secondary" }} />
                  <Typography variant="body2" color="text.secondary">
                    {event.isVirtual ? "Virtual event" : event.location}
                  </Typography>
                </Box>

                <Box sx={{ display: "flex", alignItems: "center", mb: event.requiresRSVP ? 1.5 : 0 }}>
                  <PeopleIcon fontSize="small" sx={{ mr: 1, color: "text.secondary" }} />
                  <Typography variant="body2" color="text.secondary">
                    {getEventRsvpCount(event.id)} RSVP{getEventRsvpCount(event.id) === 1 ? "" : "s"}
                    {event.maxAttendees ? ` / ${event.maxAttendees} max` : ""}
                  </Typography>
                </Box>

                {event.requiresRSVP && (
                  <Box sx={{ mb: 2 }}>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 0.5 }}>
                      RSVP
                    </Typography>
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                      <Button
                        size="small"
                        variant="outlined"
                        color="success"
                        onClick={() => handleRSVP(event.id, "attending")}
                      >
                        Attending
                      </Button>
                      <Button size="small" variant="outlined" color="warning" onClick={() => handleRSVP(event.id, "maybe")}>
                        Maybe
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        color="error"
                        onClick={() => handleRSVP(event.id, "not_attending")}
                      >
                        Not attending
                      </Button>
                    </Box>
                  </Box>
                )}

                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: 1,
                    mt: "auto",
                    pt: 2,
                    borderTop: 1,
                    borderColor: "divider",
                  }}
                >
                  <Button size="small" startIcon={<EditIcon />} onClick={(e) => { e.stopPropagation(); handleEditEvent(event) }}>
                    Edit
                  </Button>
                  <Button size="small" color="error" startIcon={<DeleteIcon />} onClick={(e) => { e.stopPropagation(); handleDeleteEvent(event.id) }}>
                    Delete
                  </Button>
                </Box>
              </Box>
            </Grid>
          ))}

          {filteredEvents.length === 0 && (
            <Grid item xs={12}>
              <EmptyStateCard
                icon={EventIcon}
                title={events.length === 0 ? "No events yet" : "No events match filters"}
                description={
                  events.length === 0
                    ? "Create a company event for training, socials, or announcements."
                    : "Try adjusting search or filters."
                }
                action={
                  <Button variant="contained" startIcon={<AddIcon />} onClick={handleCreateNew}>
                    Create event
                  </Button>
                }
                cardSx={{ maxWidth: 520, mx: "auto", boxShadow: "none" }}
              />
            </Grid>
          )}
        </Grid>
      </TabPanel>

      {/* Calendar View Tab */}
      <TabPanel value={tabValue} index={1}>
        <Grid container spacing={2}>
          {upcomingEvents.map((event) => (
            <Grid item xs={12} md={6} key={event.id}>
              <Box sx={eventRowSx}>
                <Box sx={{ display: "flex", alignItems: "center", mb: 1.5 }}>
                  <Avatar sx={{ bgcolor: "primary.light", mr: 2 }}>{getEventTypeIcon(event.type)}</Avatar>
                  <Box>
                    <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                      {event.title}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {formatDateTime(event.startDate, event.startTime)} — ends {event.endTime}
                    </Typography>
                  </Box>
                </Box>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
                  {event.description}
                </Typography>
                <Box sx={{ display: "flex", alignItems: "center" }}>
                  <LocationOnIcon fontSize="small" sx={{ mr: 1, color: "text.secondary" }} />
                  <Typography variant="body2" color="text.secondary">
                    {event.isVirtual ? "Virtual event" : event.location}
                  </Typography>
                </Box>
              </Box>
            </Grid>
          ))}
          {upcomingEvents.length === 0 && (
            <Grid item xs={12}>
              <EmptyStateCard
                icon={ScheduleIcon}
                title="No upcoming events"
                description="Scheduled future events appear here."
                cardSx={{ maxWidth: 480, mx: "auto", boxShadow: "none" }}
              />
            </Grid>
          )}
        </Grid>
      </TabPanel>

      {/* RSVPs Tab */}
      <TabPanel value={tabValue} index={2}>
        {rsvps.length > 0 ? (
          <TableContainer component={Paper} elevation={1} sx={{ borderRadius: 1 }}>
            <Table>
                <TableHead sx={{ bgcolor: "action.hover" }}>
                  <TableRow>
                    <TableCell align="center" sx={{ fontWeight: "bold" }}>
                      Event
                    </TableCell>
                    <TableCell align="center" sx={{ fontWeight: "bold" }}>
                      Employee
                    </TableCell>
                    <TableCell align="center" sx={{ fontWeight: "bold" }}>
                      Status
                    </TableCell>
                    <TableCell align="center" sx={{ fontWeight: "bold" }}>
                      Response date
                    </TableCell>
                    <TableCell align="center" sx={{ fontWeight: "bold" }}>
                      Notes
                    </TableCell>
                    <TableCell align="center" sx={{ fontWeight: "bold" }}>
                      Actions
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rsvps.map((rsvp) => {
                    const event = events.find((e) => e.id === rsvp.eventId)
                    return (
                      <TableRow key={rsvp.id} hover sx={{ "& > td": { py: 1 } }}>
                        <TableCell align="center">{event?.title || "Unknown event"}</TableCell>
                        <TableCell align="center">
                          <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 1 }}>
                            <ListItemAvatar sx={{ minWidth: 40 }}>{getRSVPIcon(rsvp.status)}</ListItemAvatar>
                            {rsvp.employeeName}
                          </Box>
                        </TableCell>
                        <TableCell align="center">
                          <Chip
                            label={capitalize(rsvp.status)}
                            size="small"
                            color={
                              rsvp.status === "attending" ? "success" : rsvp.status === "maybe" ? "warning" : "error"
                            }
                          />
                        </TableCell>
                        <TableCell align="center">{formatDate(rsvp.responseDate)}</TableCell>
                        <TableCell align="center">{rsvp.notes || "—"}</TableCell>
                        <TableCell align="center">
                          <IconButton size="small">
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </TableContainer>
        ) : (
          <Box sx={{ py: 3 }}>
            <EmptyStateCard
              icon={NotificationsIcon}
              title="No RSVPs yet"
              description="Responses appear here when employees RSVP to published events."
              cardSx={{ maxWidth: 480, mx: "auto", boxShadow: "none" }}
            />
          </Box>
        )}
      </TabPanel>

      <CRUDModal
        open={eventCrudModalOpen}
        onClose={(reason) => {
          setEventCrudModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setSelectedEvent(null)
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "eventsManagementModal1",
          crudMode: eventCrudMode,
          id: selectedEvent?.id,
          itemLabel: selectedEvent?.title,
        }}
        title={
          eventCrudMode === "create"
            ? "Create event"
            : eventCrudMode === "edit"
              ? "Edit event"
              : "View event"
        }
        icon={<EventIcon sx={{ color: "inherit" }} />}
        mode={eventCrudMode}
        onEdit={() => setEventCrudMode("edit")}
        onSave={eventCrudMode !== "view" ? () => void eventCRUDFormRef.current?.submit() : undefined}
        hideSaveButton={eventCrudMode === "view"}
        maxWidth="md"
        formRef={eventCRUDFormRef as React.RefObject<CRUDModalFormRef | null>}
        saveButtonText="Save event"
        loading={loading}
      >
        <EventCRUDForm
          key={selectedEvent?.id ?? "new"}
          ref={eventCRUDFormRef}
          companyEvent={selectedEvent}
          mode={eventCrudMode}
          onSave={handleSaveEvent}
        />
      </CRUDModal>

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
    </Box>
  )
}

export default EventsManagement
