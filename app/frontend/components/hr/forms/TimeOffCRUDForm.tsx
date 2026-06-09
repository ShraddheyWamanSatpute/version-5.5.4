"use client"

import React, { useCallback, useEffect, useImperativeHandle, useMemo, useState } from "react"
import {
  Autocomplete,
  Box,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  Typography,
  Chip,
  Paper,
  Alert,
  Avatar,
  Card,
  CardContent,
} from "@mui/material"
import { DatePicker } from '@mui/x-date-pickers/DatePicker'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns'
import { differenceInDays, format } from "date-fns"
import { enGB } from "date-fns/locale"
import { CheckCircle as CheckIcon, Cancel as CancelIcon, AccessTime as PendingIcon } from "@mui/icons-material"
import { useHR } from "../../../../backend/context/HRContext"
import type { Employee, TimeOff } from "../../../../backend/interfaces/HRs"
import { calculateHolidayBalance } from "../../../../../mobile/backend/utils/mobileDataFilters"
import { formatEmploymentTypeLabel } from "../../../utils/fieldNormalization"
import {
  DEFAULT_TIME_OFF_REQUEST_TYPE,
  TIME_OFF_REQUEST_TYPE_OPTIONS,
  formatTimeOffType,
  isHolidayTimeOffType,
} from "../../../../backend/utils/timeOffFormOptions"

interface TimeOffRequest {
  id?: string
  employeeId: string
  type: typeof DEFAULT_TIME_OFF_REQUEST_TYPE | (typeof TIME_OFF_REQUEST_TYPE_OPTIONS)[number]["value"]
  startDate: Date
  endDate: Date
  totalDays: number
  reason?: string
  status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  approvedBy?: string
  approvedDate?: Date
  rejectionReason?: string
  emergencyContact?: string
  medicalCertificate?: boolean
  coveringEmployee?: string
  notes?: string
  createdAt: Date
  updatedAt: Date
}

function resolveHolidayEntitlementDays(employee: Employee, roles: { id?: string; holidaysPerYear?: number }[]): number {
  const fromEmployee = Number(employee.holidaysPerYear)
  if (Number.isFinite(fromEmployee) && fromEmployee > 0) return fromEmployee
  const roleId = String((employee as { roleID?: string }).roleID ?? employee.roleId ?? "").trim()
  if (roleId) {
    const role = roles.find((r) => String(r.id ?? "").trim() === roleId)
    const fromRole = Number(role?.holidaysPerYear)
    if (Number.isFinite(fromRole) && fromRole > 0) return fromRole
  }
  return 25
}

function EmployeeHolidaySummaryPanel({
  employee,
  balance,
  hireDateLabel,
  employmentTypeLabel,
  hoursPerWeek,
  annualEntitlement,
  roleLabel,
  departmentLabel,
  requestedDays,
  requestType,
  requestStatus,
}: {
  employee: Employee
  balance: ReturnType<typeof calculateHolidayBalance>
  hireDateLabel: string
  employmentTypeLabel: string
  hoursPerWeek: number
  annualEntitlement: number
  roleLabel?: string
  departmentLabel?: string
  requestedDays?: number
  requestType?: string
  requestStatus?: string
}) {
  const afterApprovalRemaining =
    isHolidayTimeOffType(requestType) && requestedDays != null && requestedDays > 0
      ? requestStatus === "approved"
        ? balance.remaining
        : Math.max(0, balance.remaining - requestedDays)
      : null

  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 2 }}>
        <Avatar src={employee.photo} sx={{ width: 48, height: 48 }}>
          {employee.firstName?.charAt(0)}
          {employee.lastName?.charAt(0)}
        </Avatar>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 0.75 }}>
            <Typography variant="body1" fontWeight={600}>
              {employee.firstName} {employee.lastName}
            </Typography>
            {(roleLabel || departmentLabel) && (
              <Typography variant="body2" color="text.secondary">
                {[roleLabel, departmentLabel].filter(Boolean).join(" · ")}
              </Typography>
            )}
          </Box>
          <Typography variant="body2" color="text.secondary">
            {employmentTypeLabel}
            {hireDateLabel ? ` · Hired ${hireDateLabel}` : ""}
            {hoursPerWeek ? ` · ${hoursPerWeek} hrs/week` : ""}
          </Typography>
        </Box>
      </Box>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={6} sm={3}>
          <Typography variant="caption" color="text.secondary" display="block">
            Accrued
          </Typography>
          <Typography variant="h6" fontWeight={700}>
            {balance.total}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            days
          </Typography>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Typography variant="caption" color="text.secondary" display="block">
            Used
          </Typography>
          <Typography variant="h6" fontWeight={700} color="info.main">
            {balance.used}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            days
          </Typography>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Typography variant="caption" color="text.secondary" display="block">
            Remaining
          </Typography>
          <Typography
            variant="h6"
            fontWeight={700}
            color={balance.remaining < 5 ? "warning.main" : "success.main"}
          >
            {balance.remaining}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            days
          </Typography>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Typography variant="caption" color="text.secondary" display="block">
            Pending
          </Typography>
          <Typography variant="h6" fontWeight={700} color="error.main">
            {balance.pending}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            days
          </Typography>
        </Grid>
      </Grid>

      <Grid container spacing={1.5}>
        <Grid item xs={12} sm={4}>
          <Typography variant="caption" color="text.secondary" display="block">
            Annual entitlement
          </Typography>
          <Typography variant="body2" fontWeight={600}>
            {annualEntitlement} days / year
          </Typography>
        </Grid>
        {balance.carryOver > 0 ? (
          <Grid item xs={12} sm={4}>
            <Typography variant="caption" color="text.secondary" display="block">
              Carried over
            </Typography>
            <Typography variant="body2" fontWeight={600}>
              {balance.carryOver} days
            </Typography>
          </Grid>
        ) : null}
        {afterApprovalRemaining != null ? (
          <Grid item xs={12} sm={4}>
            <Typography variant="caption" color="text.secondary" display="block">
              {requestStatus === "approved" ? "Remaining balance" : "Remaining if approved"}
            </Typography>
            <Typography
              variant="body2"
              fontWeight={600}
              color={
                afterApprovalRemaining < 0
                  ? "error.main"
                  : afterApprovalRemaining < 5
                    ? "warning.main"
                    : "success.main"
              }
            >
              {afterApprovalRemaining} days
            </Typography>
          </Grid>
        ) : null}
      </Grid>

      {afterApprovalRemaining != null && afterApprovalRemaining < 0 ? (
        <Alert severity="warning" sx={{ mt: 2 }}>
          This request exceeds the employee&apos;s remaining holiday balance.
        </Alert>
      ) : null}
    </Paper>
  )
}

function emptyTimeOffForm(): TimeOffRequest {
  const now = new Date()
  return {
    employeeId: "",
    type: DEFAULT_TIME_OFF_REQUEST_TYPE,
    startDate: now,
    endDate: now,
    totalDays: 1,
    status: "pending",
    medicalCertificate: false,
    createdAt: now,
    updatedAt: now,
  }
}

export interface TimeOffCRUDFormHandle {
  submit: () => void
}

interface TimeOffCRUDFormProps {
  timeOffRequest?: TimeOffRequest | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
  employees?: any[]
  restrictToEmployeeId?: string
  isEmployeeSelfService?: boolean
}

const TimeOffCRUDForm = React.forwardRef<TimeOffCRUDFormHandle, TimeOffCRUDFormProps>(
  ({ timeOffRequest, mode, onSave, employees: employeesProp, restrictToEmployeeId, isEmployeeSelfService = false }, ref) => {
    const { state: hrState } = useHR()
    const departments = hrState.departments || []
    const roles = hrState.roles || []

    // Use employees from props if provided, otherwise from hrState
    let employees = employeesProp || hrState.employees || []
    if (restrictToEmployeeId) {
      employees = employees.filter((emp: any) => String(emp?.id ?? "") === String(restrictToEmployeeId))
    }

    const employeeOptions = useMemo(() => (Array.isArray(employees) ? employees : []), [employees])

    const [formData, setFormData] = useState<TimeOffRequest>(() => emptyTimeOffForm())

    // Update form data when timeOffRequest prop changes
    useEffect(() => {
      if (timeOffRequest) {
        setFormData({
          ...timeOffRequest,
          startDate: new Date(timeOffRequest.startDate),
          endDate: new Date(timeOffRequest.endDate),
          approvedDate: timeOffRequest.approvedDate ? new Date(timeOffRequest.approvedDate) : undefined,
          createdAt: new Date(timeOffRequest.createdAt),
          updatedAt: new Date(timeOffRequest.updatedAt),
        })
      } else {
        setFormData(emptyTimeOffForm())
      }
    }, [timeOffRequest])

    // Auto-calculate total days when dates change
    useEffect(() => {
      if (formData.startDate && formData.endDate) {
        const days = differenceInDays(formData.endDate, formData.startDate) + 1
        setFormData((prev) => ({
          ...prev,
          totalDays: Math.max(1, days),
        }))
      }
    }, [formData.startDate, formData.endDate])

    const handleChange = (field: string, value: any) => {
      setFormData((prev) => ({
        ...prev,
        [field]: value,
        updatedAt: new Date(),
      }))
    }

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

    const resolveEmployeeRoleDisplayName = useCallback(
      (employee: any): string => {
        if (!employee) return ""
        const emb = (employee as any)?.role
        if (emb && typeof emb === "object") {
          return String(emb.label || emb.name || "").trim()
        }
        const roleId = String((employee as any)?.roleID ?? employee?.roleId ?? "").trim()
        if (roleId) {
          const byId = roles.find((r: any) => String(r?.id ?? "").trim() === roleId)
          if (byId) return String(byId.label || byId.name || "").trim()
          const byName = roles.find(
            (r: any) => String(r?.name ?? "").trim() === roleId || String(r?.label ?? "").trim() === roleId,
          )
          if (byName) return String(byName.label || byName.name || "").trim()
        }
        if (typeof emb === "string") {
          const s = emb.trim()
          if (s) return s
        }
        return String((employee as any)?.position ?? "").trim()
      },
      [roles],
    )

    const getEmployeeOptionLabel = useCallback(
      (employee: any) => {
        if (!employee) return ""
        const name = `${employee?.firstName ?? ""} ${employee?.lastName ?? ""}`.trim() || "Unnamed"
        const role = resolveEmployeeRoleDisplayName(employee)
        const dept = resolveEmployeeDepartmentDisplayName(employee)
        const tail = [role, dept].filter(Boolean).join(" · ")
        return tail ? `${name} — ${tail}` : name
      },
      [resolveEmployeeDepartmentDisplayName, resolveEmployeeRoleDisplayName],
    )

    const selectedEmployeeForField = useMemo(() => {
      const id = String(formData.employeeId ?? "").trim()
      if (!id) return null
      return employeeOptions.find((e: any) => String(e?.id ?? "").trim() === id) ?? null
    }, [employeeOptions, formData.employeeId])

    const isReadOnly = mode === 'view'
    const canApprove = mode === 'edit' && formData.status === 'pending' && !isEmployeeSelfService

    // Get selected employee details
    const selectedEmployee = employeeOptions.find((emp: any) => String(emp?.id ?? "").trim() === String(formData.employeeId ?? "").trim())
    const approverEmployee = employeeOptions.find((emp: any) => String(emp?.id ?? "").trim() === String(formData.approvedBy ?? "").trim())
    const coveringEmployee = employeeOptions.find((emp: any) => String(emp?.id ?? "").trim() === String(formData.coveringEmployee ?? "").trim())

    const timeOffsForBalance = useMemo(() => {
      const empId = String(formData.employeeId ?? "").trim()
      if (!empId) return []
      const all = (hrState.timeOffs || []) as TimeOff[]
      const others = all.filter(
        (t) => String(t.employeeId ?? "").trim() === empId && t.id !== timeOffRequest?.id,
      )
      if (mode !== "view" && isHolidayTimeOffType(formData.type) && formData.totalDays > 0) {
        return [
          ...others,
          {
            id: timeOffRequest?.id || "__draft__",
            employeeId: empId,
            type: formData.type as TimeOff["type"],
            status: formData.status as TimeOff["status"],
            totalDays: formData.totalDays,
            startDate: formData.startDate.getTime(),
            endDate: formData.endDate.getTime(),
          } as TimeOff,
        ]
      }
      return all.filter((t) => String(t.employeeId ?? "").trim() === empId)
    }, [
      hrState.timeOffs,
      formData.employeeId,
      formData.type,
      formData.status,
      formData.totalDays,
      formData.startDate,
      formData.endDate,
      timeOffRequest?.id,
      mode,
    ])

    const employeeHolidaySummary = useMemo(() => {
      if (!selectedEmployee) return null
      const annualEntitlement = resolveHolidayEntitlementDays(selectedEmployee as Employee, roles)
      const employeeForBalance = {
        ...selectedEmployee,
        holidaysPerYear: annualEntitlement,
      } as Employee
      const attendances =
        hrState.attendances?.filter((att) => String(att.employeeId ?? "") === String(selectedEmployee.id)) ||
        []
      const balance = calculateHolidayBalance(employeeForBalance, timeOffsForBalance, attendances)
      const hireRaw = selectedEmployee.hireDate || (selectedEmployee as { startDate?: number }).startDate
      const hireDateLabel = hireRaw
        ? format(new Date(typeof hireRaw === "number" ? hireRaw : hireRaw), "dd MMM yyyy")
        : ""
      const employmentTypeLabel = formatEmploymentTypeLabel(
        selectedEmployee.employmentType || (selectedEmployee as { employmentType?: string }).employmentType,
      )
      const hoursPerWeek = Number(selectedEmployee.hoursPerWeek) || 40
      return {
        balance,
        hireDateLabel,
        employmentTypeLabel,
        hoursPerWeek,
        annualEntitlement,
      }
    }, [selectedEmployee, roles, timeOffsForBalance, hrState.attendances])

    // Convert to RTDB-friendly payload and call onSave
    const submit = useCallback(() => {
      if (isReadOnly) return
      if (!formData.employeeId) {
        alert('Please select an employee')
        return
      }

      const submissionData = {
        ...formData,
        employeeId: formData.employeeId,
        startDate: formData.startDate instanceof Date ? formData.startDate.getTime() : new Date(formData.startDate).getTime(),
        endDate: formData.endDate instanceof Date ? formData.endDate.getTime() : new Date(formData.endDate).getTime(),
        approvedDate: formData.approvedDate
          ? (formData.approvedDate instanceof Date ? formData.approvedDate.getTime() : new Date(formData.approvedDate).getTime())
          : undefined,
        createdAt: formData.createdAt instanceof Date ? formData.createdAt.getTime() : new Date(formData.createdAt).getTime(),
        updatedAt: Date.now(),
      }

      onSave(submissionData)
    }, [formData, isReadOnly, onSave])

    useImperativeHandle(ref, () => ({ submit }), [submit])

    // Legacy window hook (still used by some flows)
    useEffect(() => {
      if (mode !== 'view') {
        ;(window as any).__timeOffFormSubmit = submit
      }
      return () => {
        delete (window as any).__timeOffFormSubmit
      }
    }, [mode, submit])

    const getStatusColor = (status: string) => {
      switch (status) {
        case 'approved':
          return 'success'
        case 'rejected':
          return 'error'
        case 'cancelled':
          return 'default'
        default:
          return 'warning'
      }
    }

    const getStatusIcon = (status: string) => {
      switch (status) {
        case 'approved':
          return <CheckIcon fontSize="small" />
        case 'rejected':
          return <CancelIcon fontSize="small" />
        default:
          return <PendingIcon fontSize="small" />
      }
    }

    // View Mode Layout
    if (isReadOnly) {
      return (
        <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
          <Box sx={{ width: '100%' }}>
            <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Typography variant="h5">
                {selectedEmployee ? `${selectedEmployee.firstName} ${selectedEmployee.lastName}` : `Employee ${formData.employeeId}`} -{' '}
                {formatTimeOffType(formData.type)}
              </Typography>
              <Chip
                icon={getStatusIcon(formData.status)}
                label={formData.status.charAt(0).toUpperCase() + formData.status.slice(1)}
                color={getStatusColor(formData.status) as any}
              />
            </Box>

            <Card variant="outlined">
              <CardContent>
                <Grid container spacing={2}>
                  <Grid item xs={6}>
                    <Typography variant="body2" color="text.secondary">
                      Start date
                    </Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="body2">{format(new Date(formData.startDate), "dd/MM/yyyy")}</Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="body2" color="text.secondary">
                      End date
                    </Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="body2">{format(new Date(formData.endDate), "dd/MM/yyyy")}</Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="body2" color="text.secondary">
                      Total days
                    </Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="body2">{formData.totalDays} days</Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="body2" color="text.secondary">
                      Requested
                    </Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="body2">{format(new Date(formData.createdAt), "dd/MM/yyyy")}</Typography>
                  </Grid>
                  {approverEmployee && formData.approvedDate && (
                    <>
                      <Grid item xs={6}>
                        <Typography variant="body2" color="text.secondary">
                          Approved by
                        </Typography>
                      </Grid>
                      <Grid item xs={6}>
                        <Typography variant="body2">
                          {approverEmployee.firstName} {approverEmployee.lastName}
                        </Typography>
                      </Grid>
                    </>
                  )}
                  <Grid item xs={6}>
                    <Typography variant="body2" color="text.secondary">
                      Reason
                    </Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="body2">{formData.reason || "—"}</Typography>
                  </Grid>
                  {formData.notes ? (
                    <>
                      <Grid item xs={12}>
                        <Typography variant="body2" color="text.secondary">
                          Notes
                        </Typography>
                        <Typography variant="body2" sx={{ mt: 0.5 }}>
                          {formData.notes}
                        </Typography>
                      </Grid>
                    </>
                  ) : null}
                </Grid>
              </CardContent>
            </Card>

            {selectedEmployee && employeeHolidaySummary ? (
              <Box sx={{ mt: 3 }}>
                <EmployeeHolidaySummaryPanel
                  employee={selectedEmployee as Employee}
                  balance={employeeHolidaySummary.balance}
                  hireDateLabel={employeeHolidaySummary.hireDateLabel}
                  employmentTypeLabel={employeeHolidaySummary.employmentTypeLabel}
                  hoursPerWeek={employeeHolidaySummary.hoursPerWeek}
                  annualEntitlement={employeeHolidaySummary.annualEntitlement}
                  roleLabel={resolveEmployeeRoleDisplayName(selectedEmployee)}
                  departmentLabel={resolveEmployeeDepartmentDisplayName(selectedEmployee)}
                />
              </Box>
            ) : null}
          </Box>
        </LocalizationProvider>
      )
    }

    // Edit/Create Mode Layout — single group, no section headers
    return (
      <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
        <Box sx={{ width: "100%" }}>
          <Grid container spacing={2}>
            <Grid item xs={12}>
              <Autocomplete
                fullWidth
                options={employeeOptions}
                value={selectedEmployeeForField}
                onChange={(_, employee) =>
                  handleChange("employeeId", employee != null && employee.id != null ? String(employee.id) : "")
                }
                getOptionLabel={(option) => (option ? getEmployeeOptionLabel(option) : "")}
                isOptionEqualToValue={(a, b) => String(a?.id ?? "") === String(b?.id ?? "")}
                disabled={isEmployeeSelfService || isReadOnly}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Employee"
                    required
                    placeholder="Search or select employee"
                  />
                )}
              />
            </Grid>

            <Grid item xs={12} sm={6}>
              <FormControl fullWidth required disabled={isReadOnly}>
                <InputLabel>Request type</InputLabel>
                <Select value={formData.type} onChange={(e) => handleChange("type", e.target.value)} label="Request type">
                  {TIME_OFF_REQUEST_TYPE_OPTIONS.map((opt) => (
                    <MenuItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>

            <Grid item xs={12} sm={6}>
              <FormControl fullWidth disabled={!canApprove}>
                <InputLabel>Status</InputLabel>
                <Select value={formData.status} onChange={(e) => handleChange("status", e.target.value)} label="Status">
                  <MenuItem value="pending">Pending approval</MenuItem>
                  <MenuItem value="approved">Approved</MenuItem>
                  <MenuItem value="rejected">Rejected</MenuItem>
                  <MenuItem value="cancelled">Cancelled</MenuItem>
                </Select>
              </FormControl>
            </Grid>

            <Grid item xs={12} sm={4}>
              <DatePicker
                label="Start date"
                format="dd/MM/yyyy"
                value={formData.startDate}
                onChange={(date) => handleChange("startDate", date || new Date())}
                disabled={isReadOnly}
                slotProps={{ textField: { fullWidth: true, required: true } }}
              />
            </Grid>

            <Grid item xs={12} sm={4}>
              <DatePicker
                label="End date"
                format="dd/MM/yyyy"
                value={formData.endDate}
                onChange={(date) => handleChange("endDate", date || new Date())}
                disabled={isReadOnly}
                slotProps={{ textField: { fullWidth: true, required: true } }}
              />
            </Grid>

            <Grid item xs={12} sm={4}>
              <TextField fullWidth label="Total days" value={formData.totalDays} disabled />
            </Grid>

            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Reason for time off"
                multiline
                rows={3}
                value={formData.reason || ""}
                onChange={(e) => handleChange("reason", e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>

            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Additional notes"
                multiline
                rows={3}
                value={formData.notes || ""}
                onChange={(e) => handleChange("notes", e.target.value)}
                disabled={isReadOnly}
              />
            </Grid>

            {selectedEmployee && employeeHolidaySummary ? (
              <Grid item xs={12}>
                <EmployeeHolidaySummaryPanel
                  employee={selectedEmployee as Employee}
                  balance={employeeHolidaySummary.balance}
                  hireDateLabel={employeeHolidaySummary.hireDateLabel}
                  employmentTypeLabel={employeeHolidaySummary.employmentTypeLabel}
                  hoursPerWeek={employeeHolidaySummary.hoursPerWeek}
                  annualEntitlement={employeeHolidaySummary.annualEntitlement}
                  roleLabel={resolveEmployeeRoleDisplayName(selectedEmployee)}
                  departmentLabel={resolveEmployeeDepartmentDisplayName(selectedEmployee)}
                  requestedDays={formData.totalDays}
                  requestType={formData.type}
                  requestStatus={formData.status}
                />
              </Grid>
            ) : null}
          </Grid>

          {coveringEmployee && (
            <Alert sx={{ mt: 2 }} severity="info">
              Covering employee: {coveringEmployee.firstName} {coveringEmployee.lastName}
            </Alert>
          )}
        </Box>
      </LocalizationProvider>
    )
  },
)

export default TimeOffCRUDForm


