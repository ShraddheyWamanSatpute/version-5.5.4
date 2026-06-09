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
  Autocomplete,
} from "@mui/material"
import { DatePicker } from "@mui/x-date-pickers/DatePicker"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { enGB } from "date-fns/locale"
import { useHR } from "../../../../backend/context/HRContext"
import type { Training } from "../../../../backend/interfaces/HRs"

export interface TrainingCRUDFormHandle {
  submit: () => void
}

interface TrainingCRUDFormProps {
  training?: Training | null
  mode: "create" | "edit" | "view"
  onSave: (data: Omit<Training, "id"> | Partial<Training>) => void
}

type FormState = {
  employeeId: string
  title: string
  description: string
  type: Training["type"]
  status: Training["status"]
  startDate: Date
  endDate: Date | null
  provider: string
  location: string
  cost: string
  notes: string
}

const emptyForm = (): FormState => ({
  employeeId: "",
  title: "",
  description: "",
  type: "compliance",
  status: "scheduled",
  startDate: new Date(),
  endDate: null,
  provider: "",
  location: "",
  cost: "",
  notes: "",
})

function trainingToForm(t: Training): FormState {
  return {
    employeeId: t.employeeId || "",
    title: t.title || "",
    description: t.description || "",
    type: t.type || "other",
    status: t.status || "scheduled",
    startDate: t.startDate ? new Date(t.startDate) : new Date(),
    endDate: t.endDate ? new Date(t.endDate) : null,
    provider: t.provider || "",
    location: t.location || "",
    cost: t.cost !== undefined && t.cost !== null ? String(t.cost) : "",
    notes: t.notes || "",
  }
}

const TrainingCRUDForm = React.forwardRef<TrainingCRUDFormHandle, TrainingCRUDFormProps>(
  ({ training, mode, onSave }, ref) => {
    const { state: hrState } = useHR()
    const [form, setForm] = useState<FormState>(emptyForm)

    useEffect(() => {
      if (training) {
        setForm(trainingToForm(training))
      } else {
        setForm(emptyForm())
      }
    }, [training])

    const isReadOnly = mode === "view"

    const patch = <K extends keyof FormState>(key: K, value: FormState[K]) => {
      setForm((prev) => ({ ...prev, [key]: value }))
    }

    const handleSubmit = useCallback(() => {
      const costNum = form.cost.trim() === "" ? undefined : Number(form.cost)
      const payload: Omit<Training, "id"> | Partial<Training> = {
        employeeId: form.employeeId,
        title: form.title.trim(),
        description: form.description.trim() || undefined,
        type: form.type,
        status: form.status,
        startDate: form.startDate.getTime(),
        endDate: form.endDate ? form.endDate.getTime() : undefined,
        provider: form.provider.trim() || undefined,
        location: form.location.trim() || undefined,
        cost: Number.isFinite(costNum as number) ? (costNum as number) : undefined,
        notes: form.notes.trim() || undefined,
        updatedAt: Date.now(),
      }
      if (training?.createdAt) {
        ;(payload as Partial<Training>).createdAt = training.createdAt
      } else {
        ;(payload as Omit<Training, "id">).createdAt = Date.now()
      }
      onSave(payload)
    }, [form, onSave, training?.createdAt])

    useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

    return (
      <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
        <Box sx={{ width: "100%" }}>
            <Grid container spacing={3}>
              <Grid item xs={12} sm={6}>
                <Autocomplete
                  options={hrState.employees || []}
                  getOptionLabel={(emp) =>
                    `${emp.firstName || ""} ${emp.lastName || ""}`.trim() +
                    (emp.department ? ` — ${emp.department}` : "")
                  }
                  isOptionEqualToValue={(a, b) => a.id === b.id}
                  value={hrState.employees?.find((e) => e.id === form.employeeId) ?? null}
                  onChange={(_, v) => patch("employeeId", v?.id ?? "")}
                  disabled={isReadOnly}
                  renderInput={(params) => (
                    <TextField {...params} label="Employee" required placeholder="Search employee" />
                  )}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  required
                  label="Title"
                  value={form.title}
                  onChange={(e) => patch("title", e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. Food safety refresher"
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <FormControl fullWidth disabled={isReadOnly}>
                  <InputLabel>Type</InputLabel>
                  <Select
                    value={form.type}
                    onChange={(e) => patch("type", e.target.value as Training["type"])}
                    label="Type"
                  >
                    <MenuItem value="onboarding">Onboarding</MenuItem>
                    <MenuItem value="compliance">Compliance</MenuItem>
                    <MenuItem value="skills">Skills</MenuItem>
                    <MenuItem value="leadership">Leadership</MenuItem>
                    <MenuItem value="other">Other</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} sm={4}>
                <FormControl fullWidth disabled={isReadOnly}>
                  <InputLabel>Status</InputLabel>
                  <Select
                    value={form.status}
                    onChange={(e) => patch("status", e.target.value as Training["status"])}
                    label="Status"
                  >
                    <MenuItem value="scheduled">Scheduled</MenuItem>
                    <MenuItem value="in_progress">In progress</MenuItem>
                    <MenuItem value="completed">Completed</MenuItem>
                    <MenuItem value="cancelled">Cancelled</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Cost"
                  value={form.cost}
                  onChange={(e) => patch("cost", e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Optional"
                  type="text"
                  inputProps={{ inputMode: "decimal" }}
                  InputProps={{
                    startAdornment: <Typography sx={{ mr: 1 }}>£</Typography>,
                  }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <DatePicker
                  label="Start date"
                  format="dd/MM/yyyy"
                  value={form.startDate}
                  onChange={(d) => patch("startDate", d || new Date())}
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
                  label="End date (optional)"
                  format="dd/MM/yyyy"
                  value={form.endDate}
                  onChange={(d) => patch("endDate", d)}
                  disabled={isReadOnly}
                  slotProps={{
                    textField: {
                      fullWidth: true,
                      InputLabelProps: { shrink: true },
                    },
                  }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Provider"
                  value={form.provider}
                  onChange={(e) => patch("provider", e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Trainer or organisation"
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Location"
                  value={form.location}
                  onChange={(e) => patch("location", e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Room, site, or online"
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Description"
                  value={form.description}
                  onChange={(e) => patch("description", e.target.value)}
                  disabled={isReadOnly}
                  multiline
                  minRows={3}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Notes"
                  value={form.notes}
                  onChange={(e) => patch("notes", e.target.value)}
                  disabled={isReadOnly}
                  multiline
                  minRows={2}
                  placeholder="Internal notes"
                />
              </Grid>
            </Grid>
        </Box>
      </LocalizationProvider>
    )
  },
)

TrainingCRUDForm.displayName = "TrainingCRUDForm"

export default TrainingCRUDForm
