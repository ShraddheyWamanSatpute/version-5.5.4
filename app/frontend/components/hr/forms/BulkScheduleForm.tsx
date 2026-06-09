"use client"

import React, { useState, useCallback, useMemo, useImperativeHandle, forwardRef } from 'react'
import {
  Box,
  Typography,
  List,
  ListItem,
  ListItemText,
  ListItemButton,
  Checkbox,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  TextField,
  Grid,
  Chip,
  Divider,
  Alert,
  InputAdornment,
} from '@mui/material'
import SearchIcon from '@mui/icons-material/Search'
import { useHRContext } from '../../../../backend/context/HRContext'
import TimeSelectField, { snapTimeToStep } from '../../reusable/TimeSelectField'

interface BulkScheduleFormProps {
  onSubmit: (data: BulkScheduleData) => Promise<void>
  loading?: boolean
}

export interface BulkScheduleFormHandle {
  submit: () => Promise<void>
}

type ScheduleStatus = "draft" | "scheduled" | "confirmed" | "completed" | "cancelled"

interface BulkScheduleData {
  selectedEmployees: string[]
  selectedDays: number[]
  startTime: string
  endTime: string
  breakStartTime?: string
  breakDuration?: number
  department?: string
  role?: string
  notes?: string
  shiftType: "regular" | "holiday" | "off" | "training"
  status: ScheduleStatus
  groupBy: "none" | "department" | "role"
}

const BulkScheduleForm = forwardRef<BulkScheduleFormHandle, BulkScheduleFormProps>(function BulkScheduleForm(
  { onSubmit, loading = false },
  ref,
) {
  const { state: hrState } = useHRContext()
  const [submitError, setSubmitError] = useState<string | null>(null)
  
  // Form state
  const [selectedEmployees, setSelectedEmployees] = useState<string[]>([])
  const [selectedDays, setSelectedDays] = useState<number[]>([1, 2, 3, 4, 5]) // Mon-Fri by default
  const [employeeSearch, setEmployeeSearch] = useState("")
  const [groupBy, setGroupBy] = useState<"none" | "department" | "role">("none")
  const [startTimeInput, setStartTimeInput] = useState(() => snapTimeToStep("09:00", 15))
  const [endTimeInput, setEndTimeInput] = useState(() => snapTimeToStep("17:00", 15))
  const [breakStartTimeInput, setBreakStartTimeInput] = useState("")
  const [formData, setFormData] = useState({
    breakDuration: "" as number | "",
    department: "",
    role: "",
    notes: "",
    shiftType: "regular" as const,
    status: "draft" as ScheduleStatus,
  })

  // Derived data
  const departments = hrState.departments || []
  const roles = hrState.roles || []
  const employees = hrState.employees || []

  const departmentName = useCallback((emp: (typeof employees)[0]) => {
    if (typeof emp.department === "object" && emp.department != null) {
      return String((emp.department as any).name || (emp.department as any).label || "").trim()
    }
    return String(emp.department || "").trim()
  }, [])

  const roleLabelFor = useCallback(
    (emp: (typeof employees)[0]) => {
      const r = roles.find((x) => x.id === emp.roleId)
      return String(r?.label || r?.name || "").trim()
    },
    [roles],
  )

  // Filter employees based on groupBy selection + search
  const filteredEmployees = useMemo(() => {
    let filtered = employees.filter(emp => emp.status === "active" || (emp as any).isActive === true)
    
    if (groupBy === "department" && formData.department) {
      filtered = filtered.filter(emp => departmentName(emp) === formData.department || String(emp.department) === formData.department)
    }
    
    if (groupBy === "role" && formData.role) {
      filtered = filtered.filter(emp => emp.roleId === formData.role)
    }

    const q = employeeSearch.trim().toLowerCase()
    if (q) {
      filtered = filtered.filter((emp) => {
        const name = `${emp.firstName || ""} ${emp.lastName || ""}`.toLowerCase()
        const email = String(emp.email || "").toLowerCase()
        const dept = departmentName(emp).toLowerCase()
        const roleStr = roleLabelFor(emp).toLowerCase()
        return name.includes(q) || email.includes(q) || dept.includes(q) || roleStr.includes(q)
      })
    }
    
    return filtered
  }, [employees, groupBy, formData.department, formData.role, employeeSearch, departmentName, roleLabelFor])

  // Day names for display
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

  // Handle employee selection
  const handleEmployeeToggle = useCallback((employeeId: string) => {
    setSelectedEmployees(prev => 
      prev.includes(employeeId) 
        ? prev.filter(id => id !== employeeId)
        : [...prev, employeeId]
    )
  }, [])

  const handleToggleSelectAllFiltered = useCallback(() => {
    const ids = filteredEmployees.map((e) => e.id)
    if (ids.length === 0) return
    setSelectedEmployees((prev) => {
      const allSelected = ids.every((id) => prev.includes(id))
      if (allSelected) {
        return prev.filter((id) => !ids.includes(id))
      }
      return [...new Set([...prev, ...ids])]
    })
  }, [filteredEmployees])

  const allFilteredSelected =
    filteredEmployees.length > 0 &&
    filteredEmployees.every((e) => selectedEmployees.includes(e.id))
  const someFilteredSelected =
    filteredEmployees.some((e) => selectedEmployees.includes(e.id)) && !allFilteredSelected

  // Handle day selection
  const handleDayToggle = useCallback((dayIndex: number) => {
    setSelectedDays(prev => 
      prev.includes(dayIndex) 
        ? prev.filter(day => day !== dayIndex)
        : [...prev, dayIndex]
    )
  }, [])

  // Handle form data changes
  const handleFormDataChange = useCallback((field: string, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }))
  }, [])

  // Handle form submission
  const handleSubmit = useCallback(async () => {
    setSubmitError(null)
    if (selectedEmployees.length === 0) {
      setSubmitError("Select at least one employee.")
      return
    }
    if (selectedDays.length === 0) {
      setSubmitError("Select at least one day of the week.")
      return
    }

    const bulkData: BulkScheduleData = {
      selectedEmployees,
      selectedDays,
      startTime: startTimeInput,
      endTime: endTimeInput,
      breakStartTime: breakStartTimeInput || undefined,
      breakDuration: typeof formData.breakDuration === "number" ? formData.breakDuration : 0,
      department: formData.department,
      role: formData.role,
      notes: formData.notes,
      shiftType: formData.shiftType,
      status: formData.status,
      groupBy,
    }

    try {
      await onSubmit(bulkData)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to create schedules."
      setSubmitError(message)
    }
  }, [selectedEmployees, selectedDays, formData, groupBy, onSubmit, startTimeInput, endTimeInput, breakStartTimeInput])

  useImperativeHandle(ref, () => ({ submit: () => handleSubmit() }), [handleSubmit])

  return (
    <Box sx={{ p: 2, pb: 1 }}>
      {submitError && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setSubmitError(null)}>
          {submitError}
        </Alert>
      )}
      {/* Group By Selection */}
      <Box sx={{ mb: 3 }}>
        <FormControl fullWidth sx={{ mb: 2 }}>
          <InputLabel>Group By</InputLabel>
          <Select
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as any)}
            label="Group By"
          >
            <MenuItem value="none">All Employees</MenuItem>
            <MenuItem value="department">Department</MenuItem>
            <MenuItem value="role">Role</MenuItem>
          </Select>
        </FormControl>

        {groupBy === "department" && (
          <FormControl fullWidth sx={{ mb: 2 }}>
            <InputLabel>Department</InputLabel>
            <Select
              value={formData.department}
              onChange={(e) => handleFormDataChange("department", e.target.value)}
              label="Department"
            >
              <MenuItem value="">All Departments</MenuItem>
              {departments.map((dept) => (
                <MenuItem key={dept.id} value={dept.name}>
                  {dept.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}

        {groupBy === "role" && (
          <FormControl fullWidth sx={{ mb: 2 }}>
            <InputLabel>Role</InputLabel>
            <Select
              value={formData.role}
              onChange={(e) => handleFormDataChange("role", e.target.value)}
              label="Role"
            >
              <MenuItem value="">All Roles</MenuItem>
              {roles.map((role) => (
                <MenuItem key={role.id} value={role.id}>
                  {role.label || role.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}
      </Box>

      <Divider sx={{ my: 2 }} />

      {/* Employee Selection */}
      <Box sx={{ mb: 3 }}>
        <Typography variant="h6" gutterBottom>
          Select Employees ({selectedEmployees.length} selected)
        </Typography>
        <TextField
          fullWidth
          size="small"
          placeholder="Search by name, department, role, or email"
          value={employeeSearch}
          onChange={(e) => setEmployeeSearch(e.target.value)}
          sx={{ mb: 1.5 }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon fontSize="small" color="action" />
              </InputAdornment>
            ),
          }}
        />
        <Divider />
        <List sx={{ maxHeight: 240, overflow: "auto", py: 0 }}>
          {filteredEmployees.length > 0 && (
            <ListItem
              disablePadding
              divider
              sx={{
                bgcolor: "action.hover",
                position: "sticky",
                top: 0,
                zIndex: 1,
              }}
            >
              <ListItemButton onClick={handleToggleSelectAllFiltered} dense>
                <Checkbox
                  checked={allFilteredSelected}
                  indeterminate={someFilteredSelected}
                  tabIndex={-1}
                  disableRipple
                  inputProps={{ "aria-label": "Select all employees in this list" }}
                />
                <ListItemText
                  primary="Select all"
                  secondary={`${filteredEmployees.length} in this list`}
                />
              </ListItemButton>
            </ListItem>
          )}
          {filteredEmployees.map((employee, index) => (
            <ListItem
              key={employee.id}
              disablePadding
              divider={index < filteredEmployees.length - 1}
            >
              <ListItemButton
                onClick={() => handleEmployeeToggle(employee.id)}
                dense
              >
                <Checkbox
                  checked={selectedEmployees.includes(employee.id)}
                  tabIndex={-1}
                  disableRipple
                />
                <ListItemText
                  primary={`${employee.firstName} ${employee.lastName}`}
                  secondary={`${departmentName(employee) || "No Department"} • ${employee.roleId ? roleLabelFor(employee) || "No Role" : "No Role"}`}
                />
              </ListItemButton>
            </ListItem>
          ))}
        </List>
        {filteredEmployees.length === 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            No employees match your search or filters.
          </Typography>
        )}
      </Box>

      <Divider sx={{ my: 2 }} />

      {/* Day Selection */}
      <Box sx={{ mb: 3 }}>
        <Typography variant="h6" gutterBottom>
          Select Days
        </Typography>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
          {dayNames.map((day, index) => (
            <Chip
              key={index}
              label={day}
              clickable
              color={selectedDays.includes(index) ? "primary" : "default"}
              onClick={() => handleDayToggle(index)}
            />
          ))}
        </Box>
      </Box>

      <Divider sx={{ my: 2 }} />

      {/* Schedule Details */}
      <Box sx={{ mb: 3 }}>
        <Typography variant="h6" gutterBottom>
          Schedule Details
        </Typography>
        <Grid container spacing={2}>
          <Grid item xs={12} sm={6}>
            <TimeSelectField
              label="Start Time"
              required
              value={startTimeInput}
              disabled={loading}
              minuteStep={15}
              onChange={(next) => {
                if (!next) return
                setStartTimeInput(next)
              }}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TimeSelectField
              label="End Time"
              required
              value={endTimeInput}
              disabled={loading}
              minuteStep={15}
              onChange={(next) => {
                if (!next) return
                setEndTimeInput(next)
              }}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TimeSelectField
              label="Break Start"
              clearable
              value={breakStartTimeInput}
              disabled={loading}
              minuteStep={15}
              onChange={(next) => setBreakStartTimeInput(next ?? "")}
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
                  handleFormDataChange("breakDuration", "")
                  return
                }
                if (/^\d+$/.test(t)) handleFormDataChange("breakDuration", Number(t))
              }}
              disabled={loading}
            />
          </Grid>
          <Grid item xs={6}>
            <FormControl fullWidth>
              <InputLabel>Shift Type</InputLabel>
              <Select
                value={formData.shiftType}
                onChange={(e) => handleFormDataChange("shiftType", e.target.value)}
                label="Shift Type"
              >
                <MenuItem value="regular">Regular</MenuItem>
                <MenuItem value="holiday">Holiday</MenuItem>
                <MenuItem value="training">Training</MenuItem>
                <MenuItem value="off">Off</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={6}>
            <FormControl fullWidth>
              <InputLabel>Status</InputLabel>
              <Select
                value={formData.status}
                onChange={(e) => handleFormDataChange("status", e.target.value as ScheduleStatus)}
                label="Status"
              >
                <MenuItem value="draft">Draft</MenuItem>
                <MenuItem value="scheduled">Scheduled</MenuItem>
                <MenuItem value="confirmed">Confirmed</MenuItem>
                <MenuItem value="completed">Completed</MenuItem>
                <MenuItem value="cancelled">Cancelled</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12}>
            <TextField
              fullWidth
              label="Notes"
              multiline
              rows={2}
              value={formData.notes}
              onChange={(e) => handleFormDataChange("notes", e.target.value)}
            />
          </Grid>
        </Grid>
      </Box>
    </Box>
  )
})

export default BulkScheduleForm
