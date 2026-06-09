"use client"

import React, { useCallback, useEffect, useImperativeHandle, useState } from "react"
import {
  Autocomplete,
  Box,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  TextField,
  Typography,
} from "@mui/material"
import { DatePicker } from "@mui/x-date-pickers/DatePicker"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { enGB } from "date-fns/locale"
import { useHR } from "../../../../backend/context/HRContext"
import type { Benefit, EmployeeBenefit } from "../../../../backend/interfaces/HRs"

export interface BenefitEnrollmentCRUDFormHandle {
  submit: () => void
}

interface BenefitEnrollmentCRUDFormProps {
  enrollment: EmployeeBenefit | null
  benefits: Benefit[]
  mode: "create" | "edit" | "view"
  onSave: (data: Omit<EmployeeBenefit, "id"> | Partial<EmployeeBenefit>) => void | Promise<void>
}

type FormState = {
  employeeId: string
  benefitId: string
  enrollmentDate: Date
  coverageLevel: EmployeeBenefit["coverageLevel"]
  employeeContribution: string
  employerContribution: string
  status: EmployeeBenefit["status"]
  notes: string
}

function isPartialDecimalInput(raw: string): boolean {
  return raw === "" || /^\d*\.?\d*$/.test(raw)
}

function contributionDraftFromStored(n: number | string | undefined | null): string {
  if (n === undefined || n === null || n === "") return ""
  const num = typeof n === "string" ? parseFloat(n) : Number(n)
  if (!Number.isFinite(num) || num === 0) return ""
  return String(num)
}

const emptyForm = (): FormState => ({
  employeeId: "",
  benefitId: "",
  enrollmentDate: new Date(),
  coverageLevel: "employee",
  employeeContribution: "",
  employerContribution: "",
  status: "active",
  notes: "",
})

function enrollmentToForm(e: EmployeeBenefit): FormState {
  return {
    employeeId: e.employeeId || "",
    benefitId: e.benefitId || "",
    enrollmentDate: e.enrollmentDate ? new Date(e.enrollmentDate) : new Date(),
    coverageLevel: e.coverageLevel || "employee",
    employeeContribution: contributionDraftFromStored(e.employeeContribution),
    employerContribution: contributionDraftFromStored(e.employerContribution),
    status: e.status || "active",
    notes: e.notes || "",
  }
}

const BenefitEnrollmentCRUDForm = React.forwardRef<
  BenefitEnrollmentCRUDFormHandle,
  BenefitEnrollmentCRUDFormProps
>(({ enrollment, benefits, mode, onSave }, ref) => {
  const { state: hrState } = useHR()
  const employees = hrState.employees || []

  const [form, setForm] = useState<FormState>(emptyForm)

  useEffect(() => {
    if (enrollment) {
      setForm(enrollmentToForm(enrollment))
    } else {
      setForm(emptyForm())
    }
  }, [enrollment])

  const isReadOnly = mode === "view"

  const patch = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const handleSubmit = useCallback(() => {
    if (isReadOnly) return
    const payload: Omit<EmployeeBenefit, "id"> = {
      employeeId: form.employeeId,
      benefitId: form.benefitId,
      enrollmentDate: form.enrollmentDate.getTime(),
      coverageLevel: form.coverageLevel,
      employeeContribution: parseFloat(form.employeeContribution) || 0,
      employerContribution: parseFloat(form.employerContribution) || 0,
      status: form.status,
      notes: form.notes.trim() || "",
      createdAt: enrollment?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    }
    void Promise.resolve(onSave(payload))
  }, [enrollment?.createdAt, form, isReadOnly, onSave])

  useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

  const selectedEmployee = employees.find((e) => e.id === form.employeeId) ?? null
  const selectedBenefit = benefits.find((b) => b.id === form.benefitId) ?? null

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
      <Box sx={{ width: "100%" }}>
        <Grid container spacing={3}>
          <Grid item xs={12}>
            <Autocomplete
              options={employees}
              getOptionLabel={(emp) =>
                `${emp.firstName || ""} ${emp.lastName || ""}`.trim() +
                (emp.department ? ` — ${emp.department}` : "")
              }
              isOptionEqualToValue={(a, b) => a.id === b.id}
              value={selectedEmployee}
              onChange={(_, v) => patch("employeeId", v?.id ?? "")}
              disabled={isReadOnly}
              renderInput={(params) => (
                <TextField {...params} label="Employee" required placeholder="Search employee" />
              )}
            />
          </Grid>
          <Grid item xs={12}>
            <Autocomplete
              options={benefits}
              getOptionLabel={(b) => b.name || b.id}
              isOptionEqualToValue={(a, b) => a.id === b.id}
              value={selectedBenefit}
              onChange={(_, v) => patch("benefitId", v?.id ?? "")}
              disabled={isReadOnly}
              renderInput={(params) => (
                <TextField {...params} label="Benefit" required placeholder="Search benefit" />
              )}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <DatePicker
              label="Enrollment date"
              format="dd/MM/yyyy"
              value={form.enrollmentDate}
              onChange={(d) => patch("enrollmentDate", d || new Date())}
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
            <FormControl fullWidth disabled={isReadOnly}>
              <InputLabel>Status</InputLabel>
              <Select
                value={form.status}
                label="Status"
                onChange={(e) => patch("status", e.target.value as EmployeeBenefit["status"])}
              >
                <MenuItem value="active">Active</MenuItem>
                <MenuItem value="pending">Pending</MenuItem>
                <MenuItem value="terminated">Terminated</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12}>
            <FormControl fullWidth disabled={isReadOnly}>
              <InputLabel>Coverage level</InputLabel>
              <Select
                value={form.coverageLevel}
                label="Coverage level"
                onChange={(e) => patch("coverageLevel", e.target.value as EmployeeBenefit["coverageLevel"])}
              >
                <MenuItem value="employee">Employee only</MenuItem>
                <MenuItem value="employee_spouse">Employee + spouse</MenuItem>
                <MenuItem value="employee_children">Employee + children</MenuItem>
                <MenuItem value="family">Family</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              label="Employee contribution"
              type="text"
              inputProps={{ inputMode: "decimal" }}
              value={form.employeeContribution}
              onChange={(e) => {
                const raw = e.target.value
                if (isPartialDecimalInput(raw)) patch("employeeContribution", raw)
              }}
              disabled={isReadOnly}
              placeholder="0"
              InputProps={{
                startAdornment: <Typography sx={{ mr: 1 }}>£</Typography>,
              }}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              label="Employer contribution"
              type="text"
              inputProps={{ inputMode: "decimal" }}
              value={form.employerContribution}
              onChange={(e) => {
                const raw = e.target.value
                if (isPartialDecimalInput(raw)) patch("employerContribution", raw)
              }}
              disabled={isReadOnly}
              placeholder="0"
              InputProps={{
                startAdornment: <Typography sx={{ mr: 1 }}>£</Typography>,
              }}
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
              rows={2}
            />
          </Grid>
        </Grid>
      </Box>
    </LocalizationProvider>
  )
})

BenefitEnrollmentCRUDForm.displayName = "BenefitEnrollmentCRUDForm"

export default BenefitEnrollmentCRUDForm
