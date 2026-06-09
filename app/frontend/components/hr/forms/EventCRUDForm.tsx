"use client"

import React, { useCallback, useEffect, useImperativeHandle, useState } from "react"
import {
  Box,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  FormControlLabel,
  Checkbox,
} from "@mui/material"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { DatePicker } from "@mui/x-date-pickers/DatePicker"
import { enGB } from "date-fns/locale"
import TimeSelectField from "../../reusable/TimeSelectField"
import type { CompanyEvent } from "../../../../backend/interfaces/HRs"

export interface EventCRUDFormHandle {
  submit: () => void
}

interface EventCRUDFormProps {
  companyEvent?: CompanyEvent | null
  mode: "create" | "edit" | "view"
  onSave: (data: Partial<CompanyEvent> & { startDate: number; endDate: number }) => void
}

type Draft = {
  title: string
  description: string
  type: CompanyEvent["type"]
  status: CompanyEvent["status"]
  startDate: Date
  endDate: Date
  startTime: string
  endTime: string
  location: string
  isVirtual: boolean
  virtualLink: string
  organizer: string
  maxAttendees: string
  isPublic: boolean
  requiresRSVP: boolean
}

function emptyDraft(): Draft {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return {
    title: "",
    description: "",
    type: "meeting",
    status: "draft",
    startDate: new Date(today),
    endDate: new Date(today),
    startTime: "09:00",
    endTime: "10:00",
    location: "",
    isVirtual: false,
    virtualLink: "",
    organizer: "",
    maxAttendees: "",
    isPublic: true,
    requiresRSVP: false,
  }
}

function draftFromEvent(ev: CompanyEvent): Draft {
  const start = ev.startDate ? new Date(ev.startDate) : new Date()
  const end = ev.endDate ? new Date(ev.endDate) : new Date()
  start.setHours(0, 0, 0, 0)
  end.setHours(0, 0, 0, 0)
  return {
    title: ev.title || "",
    description: ev.description || "",
    type: ev.type || "meeting",
    status: ev.status || "draft",
    startDate: start,
    endDate: end,
    startTime: ev.startTime || "09:00",
    endTime: ev.endTime || "10:00",
    location: ev.location || "",
    isVirtual: !!ev.isVirtual,
    virtualLink: ev.virtualLink || "",
    organizer: ev.organizer || "",
    maxAttendees: ev.maxAttendees != null ? String(ev.maxAttendees) : "",
    isPublic: ev.isPublic !== false,
    requiresRSVP: !!ev.requiresRSVP,
  }
}

const EventCRUDForm = React.forwardRef<EventCRUDFormHandle, EventCRUDFormProps>(
  ({ companyEvent, mode, onSave }, ref) => {
    const [draft, setDraft] = useState<Draft>(emptyDraft)
    const isReadOnly = mode === "view"

    useEffect(() => {
      if (companyEvent) {
        setDraft(draftFromEvent(companyEvent))
      } else {
        setDraft(emptyDraft())
      }
    }, [companyEvent])

    const handleField = <K extends keyof Draft>(field: K, value: Draft[K]) => {
      setDraft((prev) => ({ ...prev, [field]: value }))
    }

    const handleSubmit = useCallback(() => {
      const title = draft.title.trim()
      if (!title) return

      const startDate = draft.startDate.getTime()
      const endDate = draft.endDate.getTime()
      const maxRaw = draft.maxAttendees.trim()
      const maxAttendees = maxRaw === "" ? undefined : Math.max(0, Number(maxRaw) || 0)

      onSave({
        title,
        description: draft.description,
        type: draft.type,
        status: draft.status,
        startDate,
        endDate,
        startTime: draft.startTime,
        endTime: draft.endTime,
        location: draft.isVirtual ? "" : draft.location,
        isVirtual: draft.isVirtual,
        virtualLink: draft.isVirtual ? (draft.virtualLink.trim() || undefined) : undefined,
        organizer: draft.organizer.trim(),
        maxAttendees,
        isPublic: draft.isPublic,
        requiresRSVP: draft.requiresRSVP,
      })
    }, [draft, onSave])

    useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

    return (
      <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
        <Box sx={{ width: "100%" }}>
          <Grid container spacing={2}>
            <Grid item xs={12}>
              <TextField
                fullWidth
                required
                label="Event title"
                value={draft.title}
                onChange={(e) => handleField("title", e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Description"
                multiline
                rows={3}
                value={draft.description}
                onChange={(e) => handleField("description", e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Event type</InputLabel>
                <Select
                  label="Event type"
                  value={draft.type}
                  onChange={(e) => handleField("type", e.target.value as CompanyEvent["type"])}
                >
                  <MenuItem value="meeting">Meeting</MenuItem>
                  <MenuItem value="training">Training</MenuItem>
                  <MenuItem value="social">Social</MenuItem>
                  <MenuItem value="company_wide">Company wide</MenuItem>
                  <MenuItem value="department">Department</MenuItem>
                  <MenuItem value="celebration">Celebration</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Status</InputLabel>
                <Select
                  label="Status"
                  value={draft.status}
                  onChange={(e) => handleField("status", e.target.value as CompanyEvent["status"])}
                >
                  <MenuItem value="draft">Draft</MenuItem>
                  <MenuItem value="published">Published</MenuItem>
                  <MenuItem value="cancelled">Cancelled</MenuItem>
                  <MenuItem value="completed">Completed</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <DatePicker
                label="Start date"
                format="dd/MM/yyyy"
                value={draft.startDate}
                onChange={(d) => handleField("startDate", d ?? new Date())}
                disabled={isReadOnly}
                slotProps={{
                  textField: {
                    fullWidth: true,
                    required: true,
                    InputLabelProps: { shrink: true },
                  },
                }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <DatePicker
                label="End date"
                format="dd/MM/yyyy"
                value={draft.endDate}
                onChange={(d) => handleField("endDate", d ?? new Date())}
                disabled={isReadOnly}
                slotProps={{
                  textField: {
                    fullWidth: true,
                    required: true,
                    InputLabelProps: { shrink: true },
                  },
                }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TimeSelectField
                label="Start time"
                required
                minuteStep={15}
                value={draft.startTime}
                disabled={isReadOnly}
                onChange={(next) => {
                  if (!next) return
                  handleField("startTime", next)
                }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TimeSelectField
                label="End time"
                required
                minuteStep={15}
                value={draft.endTime}
                disabled={isReadOnly}
                onChange={(next) => {
                  if (!next) return
                  handleField("endTime", next)
                }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Location"
                value={draft.location}
                onChange={(e) => handleField("location", e.target.value)}
                disabled={isReadOnly || draft.isVirtual}
                placeholder="Conference room or address"
              />
            </Grid>
            <Grid item xs={12} sm={6} sx={{ display: "flex", alignItems: "center" }}>
              <FormControlLabel
                sx={{ m: 0 }}
                control={
                  <Checkbox
                    checked={draft.isVirtual}
                    onChange={(e) => handleField("isVirtual", e.target.checked)}
                    disabled={isReadOnly}
                  />
                }
                label="Virtual event"
              />
            </Grid>
            {draft.isVirtual ? (
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Virtual meeting link"
                  value={draft.virtualLink}
                  onChange={(e) => handleField("virtualLink", e.target.value)}
                  disabled={isReadOnly}
                  placeholder="https://"
                />
              </Grid>
            ) : null}
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Organizer"
                value={draft.organizer}
                onChange={(e) => handleField("organizer", e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Max attendees (optional)"
                type="text"
                inputProps={{ inputMode: "numeric" }}
                value={draft.maxAttendees}
                onChange={(e) => handleField("maxAttendees", e.target.value.replace(/[^\d]/g, ""))}
                disabled={isReadOnly}
                placeholder="Unlimited if empty"
              />
            </Grid>
            <Grid item xs={12} sm={6} sx={{ display: "flex", alignItems: "center" }}>
              <FormControlLabel
                sx={{ m: 0 }}
                control={
                  <Checkbox
                    checked={draft.requiresRSVP}
                    onChange={(e) => handleField("requiresRSVP", e.target.checked)}
                    disabled={isReadOnly}
                  />
                }
                label="Requires RSVP"
              />
            </Grid>
            <Grid item xs={12} sm={6} sx={{ display: "flex", alignItems: "center" }}>
              <FormControlLabel
                sx={{ m: 0 }}
                control={
                  <Checkbox
                    checked={draft.isPublic}
                    onChange={(e) => handleField("isPublic", e.target.checked)}
                    disabled={isReadOnly}
                  />
                }
                label="Public event (visible to all employees)"
              />
            </Grid>
          </Grid>
        </Box>
      </LocalizationProvider>
    )
  },
)

EventCRUDForm.displayName = "EventCRUDForm"

export default EventCRUDForm
