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
  Typography,
} from "@mui/material"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { enGB } from "date-fns/locale"
import { format, isValid, parse, parseISO } from "date-fns"
import DateSelectField from "../../reusable/DateSelectField"
import type { DiversityInitiative } from "../../../../backend/interfaces/HRs"

export interface DiversityInitiativeCRUDFormHandle {
  submit: () => void
}

interface DiversityInitiativeCRUDFormProps {
  initiative?: DiversityInitiative | null
  mode: "create" | "edit" | "view"
  onSave: (data: Omit<DiversityInitiative, "id" | "createdAt" | "updatedAt">) => void // includes improvementAreas
}

function parseStoredDateString(s: string): Date {
  if (!s?.trim()) return new Date()
  if (s.includes("T")) {
    const d = parseISO(s)
    return isValid(d) ? d : new Date()
  }
  const d = parse(s, "yyyy-MM-dd", new Date())
  if (isValid(d)) return d
  const d2 = new Date(s)
  return isValid(d2) ? d2 : new Date()
}

function isPartialInt(raw: string): boolean {
  return raw === "" || /^\d+$/.test(raw)
}

function intFromDraft(raw: string, max = 1_000_000_000): number {
  const t = raw.trim()
  if (t === "") return 0
  const n = parseInt(t, 10)
  if (Number.isNaN(n)) return 0
  return Math.min(max, Math.max(0, n))
}

function isPartialDecimal(raw: string): boolean {
  return raw === "" || /^\d*\.?\d*$/.test(raw)
}

function decimalFromDraft(raw: string): number {
  const t = raw.trim()
  if (t === "" || t === ".") return 0
  const n = parseFloat(t)
  return Number.isFinite(n) && n >= 0 ? n : 0
}

const DiversityInitiativeCRUDForm = React.forwardRef<
  DiversityInitiativeCRUDFormHandle,
  DiversityInitiativeCRUDFormProps
>(({ initiative, mode, onSave }, ref) => {
  const isReadOnly = mode === "view"

  const [title, setTitle] = useState("")
  const [description, setDescription] = useState("")
  const [category, setCategory] = useState<DiversityInitiative["category"]>("training")
  const [status, setStatus] = useState<DiversityInitiative["status"]>("planning")
  const [startDate, setStartDate] = useState<Date>(() => new Date())
  const [endDate, setEndDate] = useState<Date>(() => new Date())
  const [budgetDraft, setBudgetDraft] = useState("")
  const [participantsDraft, setParticipantsDraft] = useState("")
  const [progressDraft, setProgressDraft] = useState("")
  const [improvementAreas, setImprovementAreas] = useState<string[]>([])

  useEffect(() => {
    if (initiative) {
      setTitle(initiative.title || "")
      setDescription(initiative.description || "")
      setCategory(initiative.category || "training")
      setStatus(initiative.status || "planning")
      setStartDate(parseStoredDateString(initiative.startDate))
      setEndDate(parseStoredDateString(initiative.endDate))
      setBudgetDraft(initiative.budget === 0 ? "" : String(initiative.budget))
      setParticipantsDraft(initiative.participants === 0 ? "" : String(initiative.participants))
      setProgressDraft(initiative.progress === 0 ? "" : String(initiative.progress))
      setImprovementAreas(initiative.improvementAreas ?? [])
    } else {
      setTitle("")
      setDescription("")
      setCategory("training")
      setStatus("planning")
      const t = new Date()
      t.setHours(0, 0, 0, 0)
      setStartDate(new Date(t))
      setEndDate(new Date(t))
      setBudgetDraft("")
      setParticipantsDraft("")
      setProgressDraft("")
      setImprovementAreas([])
    }
  }, [initiative])

  const handleSubmit = useCallback(() => {
    const t = title.trim()
    if (!t) return
    onSave({
      title: t,
      description: description.trim(),
      category,
      status,
      startDate: format(startDate, "yyyy-MM-dd"),
      endDate: format(endDate, "yyyy-MM-dd"),
      budget: decimalFromDraft(budgetDraft),
      participants: intFromDraft(participantsDraft),
      progress: Math.min(100, intFromDraft(progressDraft, 100)),
      improvementAreas,
    })
  }, [
    title,
    description,
    category,
    status,
    startDate,
    endDate,
    budgetDraft,
    participantsDraft,
    progressDraft,
    improvementAreas,
    onSave,
  ])

  useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
      <Box sx={{ width: "100%" }}>
          <Grid container spacing={2}>
            <Grid item xs={12}>
              <TextField
                fullWidth
                required
                label="Initiative title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Description"
                multiline
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Category</InputLabel>
                <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value as DiversityInitiative["category"])}>
                  <MenuItem value="training">Training</MenuItem>
                  <MenuItem value="cultural">Cultural</MenuItem>
                  <MenuItem value="recruitment">Recruitment</MenuItem>
                  <MenuItem value="accessibility">Accessibility</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Status</InputLabel>
                <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value as DiversityInitiative["status"])}>
                  <MenuItem value="planning">Planning</MenuItem>
                  <MenuItem value="active">Active</MenuItem>
                  <MenuItem value="completed">Completed</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <DateSelectField
                label="Start date"
                required
                value={startDate}
                onChange={(d) => setStartDate(d ?? new Date())}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <DateSelectField
                label="End date"
                required
                value={endDate}
                onChange={(d) => setEndDate(d ?? new Date())}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Budget (£)"
                type="text"
                inputProps={{ inputMode: "decimal" }}
                value={budgetDraft}
                onChange={(e) => {
                  const raw = e.target.value
                  if (isPartialDecimal(raw)) setBudgetDraft(raw)
                }}
                disabled={isReadOnly}
                placeholder="0"
                InputProps={{
                  startAdornment: <Typography sx={{ mr: 1 }}>£</Typography>,
                }}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Expected participants"
                type="text"
                inputProps={{ inputMode: "numeric" }}
                value={participantsDraft}
                onChange={(e) => {
                  const raw = e.target.value
                  if (isPartialInt(raw)) setParticipantsDraft(raw)
                }}
                disabled={isReadOnly}
                placeholder="0"
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Progress (%)"
                type="text"
                inputProps={{ inputMode: "numeric" }}
                value={progressDraft}
                onChange={(e) => {
                  const raw = e.target.value
                  if (isPartialInt(raw)) setProgressDraft(raw)
                }}
                disabled={isReadOnly}
                placeholder="0"
              />
            </Grid>
          </Grid>
      </Box>
    </LocalizationProvider>
  )
})

DiversityInitiativeCRUDForm.displayName = "DiversityInitiativeCRUDForm"

export default DiversityInitiativeCRUDForm
