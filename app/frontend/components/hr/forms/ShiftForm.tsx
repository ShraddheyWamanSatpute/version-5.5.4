"use client"

import React, { useCallback, useEffect, useImperativeHandle, useMemo, useState } from 'react'
import {
  Autocomplete,
  Box,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
} from '@mui/material'
import { DatePicker } from '@mui/x-date-pickers/DatePicker'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns'
import { parseISO, format } from 'date-fns'
import { useHRContext } from '../../../../backend/context/HRContext'
import type { Schedule } from '../../../../backend/interfaces/HRs'
import TimeSelectField, { snapTimeToStep } from '../../reusable/TimeSelectField'

type ShiftTypeValue = 'regular' | 'holiday' | 'off' | 'training'

function normalizeShiftType(value: unknown): ShiftTypeValue {
  const raw = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
  if (raw === 'holiday') return 'holiday'
  if (raw === 'off' || raw === 'day_off' || raw === 'dayoff') return 'off'
  if (raw === 'training') return 'training'
  return 'regular'
}

/** Parse schedule time strings (HH:mm or HH:mm:ss) to HH:mm on the 15-min grid. */
function toScheduleTimeHHmm(timeStr: unknown, stepMinutes = 15): string {
  const raw = String(timeStr ?? '').trim()
  if (!raw) return snapTimeToStep(format(new Date(), 'HH:mm'), stepMinutes)
  const match = raw.match(/^(\d{1,2}):(\d{2})/)
  if (match) {
    const h = Math.min(23, Math.max(0, Number.parseInt(match[1], 10)))
    const m = Math.min(59, Math.max(0, Number.parseInt(match[2], 10)))
    return snapTimeToStep(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, stepMinutes)
  }
  return snapTimeToStep(format(new Date(), 'HH:mm'), stepMinutes)
}

function timeHHmmToDate(hhmm: string): Date {
  return parseISO(`2000-01-01T${hhmm}`)
}

interface ShiftFormProps {
  shift?: Schedule | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
  employees?: any[]
}

export interface ShiftFormHandle {
  submit: () => void
}

const ShiftForm = React.forwardRef<ShiftFormHandle, ShiftFormProps>(({
  shift,
  mode,
  onSave,
  employees: employeesProp
}, ref) => {
  const { state: hrState } = useHRContext()

  // Use employees from props if provided, otherwise from hrState
  const employees = employeesProp || hrState.employees || []
  const departments = hrState.departments || []

  const resolveEmployeeDepartmentDisplayName = useCallback(
    (employee: any): string => {
      if (!employee) return ""
      const deptIdRaw =
        employee?.departmentId ||
        (employee as any)?.departmentID ||
        (employee as any)?.department?.id ||
        ""
      const idStr = String(deptIdRaw || "").trim()
      if (idStr) {
        const byId = departments.find((d: any) => String(d?.id ?? "").trim() === idStr)
        if (byId) return String(byId.name || byId.label || "").trim()
      }
      const rawField = (employee as any)?.department
      if (rawField && typeof rawField === "object") {
        return String(rawField.name || rawField.label || "").trim()
      }
      const asStr = typeof rawField === "string" ? String(rawField).trim() : ""
      if (asStr) {
        const byEmbeddedId = departments.find((d: any) => String(d?.id ?? "").trim() === asStr)
        if (byEmbeddedId) return String(byEmbeddedId.name || byEmbeddedId.label || "").trim()
        const byName = departments.find((d: any) => String(d?.name ?? d?.label ?? "").trim() === asStr)
        if (byName) return String(byName.name || byName.label || "").trim()
        return asStr
      }
      return ""
    },
    [departments],
  )
  
  // Local state for time inputs (allows partial input)
  const [breakStartTimeInput, setBreakStartTimeInput] = useState<string>("")
  const [startTimeInput, setStartTimeInput] = useState<string>("")
  const [endTimeInput, setEndTimeInput] = useState<string>("")
  const [employeeError, setEmployeeError] = useState<string>("")

  const [formData, setFormData] = useState<{
    employeeId: string
    employeeName: string
    date: Date
    startTime: Date
    endTime: Date
    breakDuration: number | ""
    breakStartTime: Date | null
    department: string
    role: string
    notes: string
    status: 'draft' | 'scheduled' | 'confirmed' | 'completed' | 'cancelled'
    shiftType: ShiftTypeValue
    payType: 'hourly' | 'salary'
    payRate: number
  }>({
    employeeId: '',
    employeeName: '',
    date: new Date(),
    startTime: new Date(),
    endTime: new Date(),
    breakDuration: "",
    breakStartTime: null,
    department: '',
    role: '',
    notes: '',
    status: 'draft',
    shiftType: 'regular',
    payType: 'hourly',
    payRate: 0,
  })

  // Update form data when shift prop changes
  useEffect(() => {
    setEmployeeError("")
    if (shift) {
      // Handle date - can be string (yyyy-MM-dd) or Date object
      let dateValue: Date
      if (typeof shift.date === 'string') {
        dateValue = parseISO(shift.date)
      } else if (shift.date && typeof shift.date === 'object' && 'getTime' in shift.date) {
        dateValue = shift.date as Date
      } else {
        dateValue = new Date()
      }

      const startStr = toScheduleTimeHHmm(shift.startTime)
      const endStr = toScheduleTimeHHmm(shift.endTime)
      const breakStartStr = shift.breakStartTime ? toScheduleTimeHHmm(shift.breakStartTime) : ""

      setFormData({
        employeeId: shift.employeeId || '',
        employeeName: shift.employeeName || '',
        date: dateValue,
        startTime: timeHHmmToDate(startStr),
        endTime: timeHHmmToDate(endStr),
        breakDuration: (() => {
          const n = shift.breakDuration != null ? Number(shift.breakDuration) : 0
          return Number.isFinite(n) && n > 0 ? n : ""
        })(),
        breakStartTime: breakStartStr ? timeHHmmToDate(breakStartStr) : null,
        department: shift.department || '',
        role: shift.role || '',
        notes: shift.notes || '',
        status: (shift.status as 'draft' | 'scheduled' | 'confirmed' | 'completed' | 'cancelled') || 'draft',
        shiftType: normalizeShiftType(shift.shiftType),
        payType: (shift.payType as "hourly") || 'hourly',
        payRate: shift.payRate || 0,
      })
      setBreakStartTimeInput(breakStartStr)
      setStartTimeInput(startStr)
      setEndTimeInput(endStr)
    } else {
      // Reset form when shift is null (creating new)
      const nowStr = snapTimeToStep(format(new Date(), "HH:mm"), 15)
      const snappedNow = parseISO(`2000-01-01T${nowStr}`)
      setFormData({
        employeeId: '',
        employeeName: '',
        date: new Date(),
        startTime: snappedNow,
        endTime: snappedNow,
        breakDuration: "",
        breakStartTime: null,
        department: '',
        role: '',
        notes: '',
        status: 'draft',
        shiftType: 'regular',
        payType: 'hourly',
        payRate: 0,
      })
      setStartTimeInput(nowStr)
      setEndTimeInput(nowStr)
      setBreakStartTimeInput("")
    }
  }, [shift])

  const employeeOptions = useMemo(() => (Array.isArray(employees) ? employees : []), [employees])

  const selectedEmployee = useMemo(() => {
    const id = String(formData.employeeId ?? "").trim()
    if (!id) return null
    return employeeOptions.find((e) => String(e?.id ?? "").trim() === id) ?? null
  }, [employeeOptions, formData.employeeId])

  const getEmployeeOptionLabel = useCallback(
    (employee: (typeof employeeOptions)[number]) => {
      const name = `${employee?.firstName ?? ""} ${employee?.lastName ?? ""}`.trim() || "Unnamed"
      const dept = resolveEmployeeDepartmentDisplayName(employee) || "No Department"
      return `${name} — ${dept}`
    },
    [resolveEmployeeDepartmentDisplayName],
  )

  // Auto-fill employee data when employee is selected
  const handleEmployeeChange = (employeeId: string) => {
    if (String(employeeId ?? "").trim()) {
      setEmployeeError("")
    }
    const employee = employeeOptions.find((emp) => String(emp?.id ?? "").trim() === String(employeeId ?? "").trim())
    if (employee) {
      const rid = employee.roleId ? String(employee.roleId).trim() : ""
      const roleRow = rid ? hrState.roles?.find((r: any) => String(r?.id ?? "").trim() === rid) : undefined
      setFormData((prev) => ({
        ...prev,
        employeeId,
        employeeName: `${employee.firstName} ${employee.lastName}`,
        department: resolveEmployeeDepartmentDisplayName(employee) || String(employee.department || ""),
        role: roleRow ? String(roleRow.label || roleRow.name || "") : "",
        payRate: employee.hourlyRate || 0,
      }))
    } else {
      setFormData(prev => ({
        ...prev,
        employeeId,
        employeeName: '',
        department: '',
        role: '',
        payRate: 0,
      }))
    }
  }

  const handleChange = (field: string, value: any) => {
    setFormData(prev => ({
      ...prev,
      [field]: value,
    }))
  }

  const isReadOnly = mode === 'view'

  const submit = useCallback((): void => {
    if (isReadOnly) return
    if (!String(formData.employeeId ?? "").trim()) {
      setEmployeeError("Employee is required")
      return
    }
    setEmployeeError("")
    const now = Date.now()
    const shiftData = {
      employeeId: formData.employeeId,
      employeeName: formData.employeeName,
      date: typeof formData.date === 'string' ? formData.date : format(formData.date, 'yyyy-MM-dd'),
      startTime: typeof formData.startTime === 'string' ? formData.startTime : format(formData.startTime, 'HH:mm'),
      endTime: typeof formData.endTime === 'string' ? formData.endTime : format(formData.endTime, 'HH:mm'),
      breakDuration: typeof formData.breakDuration === "number" ? formData.breakDuration : 0,
      breakStartTime: formData.breakStartTime ? (typeof formData.breakStartTime === 'string' ? formData.breakStartTime : format(formData.breakStartTime, 'HH:mm')) : undefined,
      department: formData.department,
      role: formData.role,
      notes: formData.notes,
      status: formData.status,
      shiftType: formData.shiftType,
      payType: formData.payType === 'salary' ? 'hourly' : formData.payType,
      payRate: formData.payRate,
      createdAt: now,
      updatedAt: now,
    }
    onSave(shiftData)
  }, [formData, isReadOnly, onSave])

  useImperativeHandle(ref, () => ({ submit }), [submit])

  // Back-compat for older CRUDModal flows
  useEffect(() => {
    if (mode !== 'view') {
      ;(window as any).shiftFormSubmit = submit
    }
    return () => {
      delete (window as any).shiftFormSubmit
    }
  }, [mode, submit])

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <form onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}>
        <Box sx={{ width: "100%" }}>
          <Grid container spacing={2}>
            {/* Row 1: employee, date, status */}
            <Grid item xs={12} md={4}>
              <Autocomplete
                fullWidth
                options={employeeOptions}
                value={selectedEmployee}
                onChange={(_, employee) =>
                  handleEmployeeChange(employee != null && employee.id != null ? String(employee.id) : "")
                }
                getOptionLabel={(option) => (option ? getEmployeeOptionLabel(option) : "")}
                isOptionEqualToValue={(a, b) => String(a?.id ?? "") === String(b?.id ?? "")}
                disabled={isReadOnly}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Employee"
                    required
                    error={Boolean(employeeError)}
                    helperText={employeeError}
                    placeholder="Search or select employee"
                  />
                )}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <DatePicker
                label="Date"
                value={formData.date}
                onChange={(date) => handleChange("date", date || new Date())}
                disabled={isReadOnly}
                slotProps={{
                  textField: {
                    fullWidth: true,
                    required: true,
                  },
                }}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl fullWidth>
                <InputLabel id="shift-form-status-label">Status</InputLabel>
                <Select
                  labelId="shift-form-status-label"
                  id="shift-form-status"
                  value={formData.status}
                  onChange={(e) => handleChange("status", e.target.value)}
                  label="Status"
                  disabled={isReadOnly}
                >
                  <MenuItem value="draft">Draft</MenuItem>
                  <MenuItem value="scheduled">Scheduled</MenuItem>
                  <MenuItem value="confirmed">Confirmed</MenuItem>
                  <MenuItem value="completed">Completed</MenuItem>
                  <MenuItem value="cancelled">Cancelled</MenuItem>
                </Select>
              </FormControl>
            </Grid>

            {/* Row 2: role, department, shift type */}
            <Grid item xs={12} md={4}>
              <TextField
                fullWidth
                label="Role"
                value={formData.role}
                disabled
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <TextField
                fullWidth
                label="Department"
                value={formData.department}
                disabled
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl fullWidth>
                <InputLabel id="shift-form-shift-type-label">Shift Type</InputLabel>
                <Select
                  labelId="shift-form-shift-type-label"
                  id="shift-form-shift-type"
                  value={normalizeShiftType(formData.shiftType)}
                  onChange={(e) => handleChange("shiftType", e.target.value as ShiftTypeValue)}
                  label="Shift Type"
                  disabled={isReadOnly}
                >
                  <MenuItem value="regular">Regular</MenuItem>
                  <MenuItem value="holiday">Holiday</MenuItem>
                  <MenuItem value="off">Day Off</MenuItem>
                  <MenuItem value="training">Training</MenuItem>
                </Select>
              </FormControl>
            </Grid>

            {/* Row 3: start, end */}
            <Grid item xs={12} sm={6}>
              <TimeSelectField
                label="Start Time"
                required
                value={startTimeInput}
                disabled={isReadOnly}
                minuteStep={15}
                onChange={(next) => {
                  if (!next) return
                  setStartTimeInput(next)
                  handleChange("startTime", timeHHmmToDate(next))
                }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TimeSelectField
                label="End Time"
                required
                value={endTimeInput}
                disabled={isReadOnly}
                minuteStep={15}
                onChange={(next) => {
                  if (!next) return
                  setEndTimeInput(next)
                  handleChange("endTime", timeHHmmToDate(next))
                }}
              />
            </Grid>

            {/* Row 4: break start, duration */}
            <Grid item xs={12} sm={6}>
              <TimeSelectField
                label="Break Start"
                clearable
                value={breakStartTimeInput}
                disabled={isReadOnly}
                minuteStep={15}
                onChange={(next) => {
                  setBreakStartTimeInput(next ?? "")
                  if (!next) {
                    handleChange("breakStartTime", null)
                    return
                  }
                  handleChange("breakStartTime", timeHHmmToDate(next))
                }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Break Duration (min)"
                type="text"
                inputProps={{ inputMode: "numeric", pattern: "[0-9]*" }}
                value={formData.breakDuration === "" ? "" : String(formData.breakDuration)}
                onChange={(e) => {
                  const t = e.target.value.trim()
                  if (t === "") {
                    handleChange("breakDuration", "")
                    return
                  }
                  if (/^\d+$/.test(t)) handleChange("breakDuration", Number(t))
                }}
                disabled={isReadOnly}
              />
            </Grid>

            {/* Row 5: notes */}
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Notes"
                value={formData.notes}
                onChange={(e) => handleChange("notes", e.target.value)}
                multiline
                rows={3}
                disabled={isReadOnly}
                placeholder="Add any notes about this shift..."
              />
            </Grid>
          </Grid>
        </Box>
      </form>
    </LocalizationProvider>
    )
})

export default ShiftForm
