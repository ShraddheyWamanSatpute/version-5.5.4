"use client"

import React, { useCallback, useEffect, useImperativeHandle, useState } from 'react'
import {
  Box,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  Typography,
  Paper,
  Avatar,
  Alert,
  Stepper,
  Step,
  StepLabel,
  StepContent,
  Tabs,
  Tab,
  Autocomplete,
} from '@mui/material'
import { DatePicker } from '@mui/x-date-pickers/DatePicker'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { format } from "date-fns"
import { enGB } from "date-fns/locale"
import { useHR } from "../../../../backend/context/HRContext"
import {
  mapToWarningFormRecord,
  mapWarningFormToBackendPayload,
  parseWarningDate,
  type WarningFormRecord,
} from "../../../utils/warningFormMapping"

interface WarningCRUDFormProps {
  warningRecord?: WarningFormRecord | Record<string, unknown> | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void | Promise<void>
  employees?: any[]
}

export interface WarningCRUDFormHandle {
  submit: () => void | Promise<void>
}

function emptyWarningRecord(): WarningFormRecord {
  const now = new Date()
  return {
    employeeId: "",
    issuedBy: "",
    type: "verbal",
    category: "performance",
    severity: "minor",
    title: "",
    description: "",
    incidentDate: now,
    issuedDate: now,
    witnessIds: [],
    actionTaken: "",
    expectedImprovement: "",
    employeeResponse: "",
    employeeAcknowledged: false,
    status: "active",
    escalationLevel: 1,
    previousWarnings: [],
    createdAt: now,
    updatedAt: now,
  }
}

interface DetailTabPanelProps {
  children?: React.ReactNode
  index: number
  value: number
}

function DetailTabPanel(props: DetailTabPanelProps) {
  const { children, value, index, ...other } = props
  return (
    <div role="tabpanel" hidden={value !== index} id={`warning-crud-tabpanel-${index}`} {...other}>
      {value === index && <Box sx={{ pt: 1 }}>{children}</Box>}
    </div>
  )
}

const WarningCRUDForm = React.forwardRef<WarningCRUDFormHandle, WarningCRUDFormProps>(({
  warningRecord,
  mode,
  onSave,
  employees: employeesProp
}, ref) => {
  const { state: hrState } = useHR()
  
  // Use employees from props if provided, otherwise from hrState
  const employees = employeesProp || hrState.employees || []

  const [formData, setFormData] = useState<WarningFormRecord>(() => emptyWarningRecord())

  const [detailTab, setDetailTab] = useState(0)

  // Update form data when warningRecord prop changes
  useEffect(() => {
    if (warningRecord) {
      const mapped = mapToWarningFormRecord(warningRecord)
      setFormData(mapped ?? emptyWarningRecord())
    } else {
      setFormData(emptyWarningRecord())
    }
  }, [warningRecord])

  useEffect(() => {
    setDetailTab(0)
  }, [warningRecord?.id, mode])

  const isReadOnly = mode === 'view'

  const submit = useCallback(async () => {
    if (isReadOnly) return

    const payload = mapWarningFormToBackendPayload(formData, {
      existingCreatedAt:
        warningRecord && typeof warningRecord === "object"
          ? (warningRecord as WarningFormRecord).createdAt
          : undefined,
    })

    await onSave(payload)
  }, [formData, isReadOnly, onSave, warningRecord])

  useImperativeHandle(ref, () => ({ submit }), [submit])

  const handleChange = (field: string, value: any) => {
    setFormData(prev => ({
      ...prev,
      [field]: value,
      updatedAt: new Date()
    }))
  }

  // Get selected employee for info strip
  const selectedEmployee = employees?.find(emp => emp.id === formData.employeeId)

  // Warning escalation steps
  const escalationSteps = [
    'Verbal Warning',
    'Written Warning',
    'Final Warning',
    'Disciplinary Action'
  ]

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
      <Box sx={{ width: "100%" }}>
        <Tabs
          value={detailTab}
          onChange={(_, v) => setDetailTab(v)}
          variant="scrollable"
          scrollButtons="auto"
          aria-label="Warning form sections"
          sx={{ borderBottom: 1, borderColor: "divider", mb: 2 }}
        >
          <Tab label="Warning info" id="warning-tab-0" aria-controls="warning-crud-tabpanel-0" />
          <Tab label="Incident details" id="warning-tab-1" aria-controls="warning-crud-tabpanel-1" />
          <Tab label="Employee response" id="warning-tab-2" aria-controls="warning-crud-tabpanel-2" />
          <Tab label="Escalation history" id="warning-tab-3" aria-controls="warning-crud-tabpanel-3" />
        </Tabs>

        <DetailTabPanel value={detailTab} index={0}>
          <Grid container spacing={3}>
            <Grid item xs={12} sm={6}>
              <Autocomplete
                options={employees || []}
                getOptionLabel={(emp) =>
                  `${emp.firstName || ""} ${emp.lastName || ""}`.trim() +
                  (emp.department ? ` — ${emp.department}` : "")
                }
                isOptionEqualToValue={(a, b) => a.id === b.id}
                value={employees?.find((e) => e.id === formData.employeeId) ?? null}
                onChange={(_, v) => handleChange("employeeId", v?.id ?? "")}
                disabled={isReadOnly}
                renderInput={(params) => (
                  <TextField {...params} label="Employee" required placeholder="Search employee" />
                )}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <Autocomplete
                options={employees || []}
                getOptionLabel={(emp) =>
                  `${emp.firstName || ""} ${emp.lastName || ""}`.trim() +
                  (emp.position ? ` — ${emp.position}` : "")
                }
                isOptionEqualToValue={(a, b) => a.id === b.id}
                value={employees?.find((e) => e.id === formData.issuedBy) ?? null}
                onChange={(_, v) => handleChange("issuedBy", v?.id ?? "")}
                disabled={isReadOnly}
                renderInput={(params) => (
                  <TextField {...params} label="Issued by" required placeholder="Search staff member" />
                )}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Warning title"
                value={formData.title}
                onChange={(e) => handleChange("title", e.target.value)}
                required
                disabled={isReadOnly}
                placeholder="Brief title describing the warning"
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Warning type</InputLabel>
                <Select
                  value={formData.type}
                  onChange={(e) => handleChange("type", e.target.value)}
                  label="Warning type"
                >
                  <MenuItem value="verbal">Verbal warning</MenuItem>
                  <MenuItem value="written">Written warning</MenuItem>
                  <MenuItem value="final">Final warning</MenuItem>
                  <MenuItem value="disciplinary_action">Disciplinary action</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={3}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Category</InputLabel>
                <Select
                  value={formData.category}
                  onChange={(e) => handleChange("category", e.target.value)}
                  label="Category"
                >
                  <MenuItem value="attendance">Attendance</MenuItem>
                  <MenuItem value="performance">Performance</MenuItem>
                  <MenuItem value="conduct">Conduct</MenuItem>
                  <MenuItem value="safety">Safety</MenuItem>
                  <MenuItem value="policy_violation">Policy violation</MenuItem>
                  <MenuItem value="other">Other</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={3}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Severity</InputLabel>
                <Select
                  value={formData.severity}
                  onChange={(e) => handleChange("severity", e.target.value)}
                  label="Severity"
                >
                  <MenuItem value="minor">Minor</MenuItem>
                  <MenuItem value="moderate">Moderate</MenuItem>
                  <MenuItem value="serious">Serious</MenuItem>
                  <MenuItem value="severe">Severe</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={3}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Status</InputLabel>
                <Select
                  value={formData.status}
                  onChange={(e) => handleChange("status", e.target.value)}
                  label="Status"
                >
                  <MenuItem value="active">Active</MenuItem>
                  <MenuItem value="resolved">Resolved</MenuItem>
                  <MenuItem value="escalated">Escalated</MenuItem>
                  <MenuItem value="dismissed">Dismissed</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <DatePicker
                label="Incident date"
                format="dd/MM/yyyy"
                value={parseWarningDate(formData.incidentDate) ?? null}
                onChange={(date) => handleChange("incidentDate", date || new Date())}
                disabled={isReadOnly}
                slotProps={{
                  textField: {
                    fullWidth: true,
                    required: true,
                  },
                }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <DatePicker
                label="Warning issued date"
                format="dd/MM/yyyy"
                value={parseWarningDate(formData.issuedDate) ?? null}
                onChange={(date) => handleChange("issuedDate", date || new Date())}
                disabled={isReadOnly}
                slotProps={{
                  textField: {
                    fullWidth: true,
                    required: true,
                  },
                }}
              />
            </Grid>
          </Grid>

          {selectedEmployee && (
            <Paper sx={{ mt: 3, p: 2, bgcolor: "grey.50" }}>
              <Typography variant="subtitle1" gutterBottom fontWeight={600}>
                Employee information
              </Typography>
              <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                <Avatar src={selectedEmployee.photo} sx={{ width: 48, height: 48 }}>
                  {selectedEmployee.firstName?.charAt(0)}
                  {selectedEmployee.lastName?.charAt(0)}
                </Avatar>
                <Box>
                  <Typography variant="body1">
                    <strong>
                      {selectedEmployee.firstName} {selectedEmployee.lastName}
                    </strong>
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {selectedEmployee.position} - {selectedEmployee.department}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Employee ID: {selectedEmployee.id} | Hire date:{" "}
                    {parseWarningDate(selectedEmployee.hireDate)
                      ? format(parseWarningDate(selectedEmployee.hireDate)!, "dd/MM/yyyy")
                      : "N/A"}
                  </Typography>
                </Box>
              </Box>
            </Paper>
          )}

        </DetailTabPanel>

        <DetailTabPanel value={detailTab} index={1}>
          <Grid container spacing={3}>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Detailed description"
                multiline
                rows={6}
                value={formData.description}
                onChange={(e) => handleChange("description", e.target.value)}
                required
                disabled={isReadOnly}
                placeholder="Provide a detailed description of the incident, including dates, times, and specific behaviors..."
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Action taken"
                multiline
                rows={3}
                value={formData.actionTaken}
                onChange={(e) => handleChange("actionTaken", e.target.value)}
                disabled={isReadOnly}
                placeholder="Describe the immediate action taken..."
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Expected improvement"
                multiline
                rows={3}
                value={formData.expectedImprovement}
                onChange={(e) => handleChange("expectedImprovement", e.target.value)}
                disabled={isReadOnly}
                placeholder="Clearly outline what improvements are expected..."
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <DatePicker
                label="Follow-up date"
                format="dd/MM/yyyy"
                value={parseWarningDate(formData.followUpDate) ?? null}
                onChange={(date) => handleChange("followUpDate", date ?? undefined)}
                disabled={isReadOnly}
                slotProps={{
                  textField: {
                    fullWidth: true,
                  },
                }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <Autocomplete
                multiple
                options={(employees || []).filter((emp) => emp.id !== formData.employeeId)}
                getOptionLabel={(emp) =>
                  `${emp.firstName || ""} ${emp.lastName || ""}`.trim() +
                  (emp.department ? ` — ${emp.department}` : "")
                }
                isOptionEqualToValue={(a, b) => a.id === b.id}
                value={(employees || []).filter((e) => (formData.witnessIds || []).includes(e.id))}
                onChange={(_, newValue) => handleChange("witnessIds", newValue.map((v) => v.id))}
                disabled={isReadOnly}
                renderInput={(params) => (
                  <TextField {...params} label="Witnesses" placeholder="Search and select witnesses" />
                )}
              />
            </Grid>
            {formData.followUpDate && (
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Follow-up notes"
                  multiline
                  rows={2}
                  value={formData.followUpNotes || ""}
                  onChange={(e) => handleChange("followUpNotes", e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Notes from follow-up meeting..."
                />
              </Grid>
            )}
          </Grid>
        </DetailTabPanel>

        <DetailTabPanel value={detailTab} index={2}>
          <Grid container spacing={3}>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Employee response"
                multiline
                rows={4}
                value={formData.employeeResponse || ""}
                onChange={(e) => handleChange("employeeResponse", e.target.value)}
                disabled={isReadOnly}
                placeholder="Employee's response to the warning..."
              />
            </Grid>
            <Grid item xs={12}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Acknowledgment status</InputLabel>
                <Select
                  value={formData.employeeAcknowledged ? "acknowledged" : "pending"}
                  onChange={(e) => {
                    const acknowledged = e.target.value === "acknowledged"
                    handleChange("employeeAcknowledged", acknowledged)
                    if (acknowledged) {
                      handleChange("acknowledgedDate", new Date())
                    }
                  }}
                  label="Acknowledgment status"
                >
                  <MenuItem value="pending">Pending acknowledgment</MenuItem>
                  <MenuItem value="acknowledged">Acknowledged</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            {formData.employeeAcknowledged && parseWarningDate(formData.acknowledgedDate) && (
              <Grid item xs={12}>
                <Alert severity="success">
                  Acknowledged on{" "}
                  {format(parseWarningDate(formData.acknowledgedDate)!, "dd/MM/yyyy")}
                </Alert>
              </Grid>
            )}
          </Grid>
        </DetailTabPanel>

        <DetailTabPanel value={detailTab} index={3}>
          <Box
            sx={{
              width: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            }}
          >
            <Typography
              variant="subtitle2"
              sx={{
                mb: 2,
                fontWeight: 600,
                color: "text.primary",
                textAlign: "center",
                width: "100%",
              }}
            >
              Escalation level {formData.escalationLevel} of {escalationSteps.length}
            </Typography>
            <Box sx={{ width: "100%", maxWidth: 520, mx: "auto" }}>
              <Stepper
                activeStep={formData.escalationLevel - 1}
                orientation="vertical"
                sx={{ width: "100%" }}
              >
                {escalationSteps.map((step, index) => (
                  <Step key={step} completed={index < formData.escalationLevel}>
                    <StepLabel>
                      <Typography
                        variant="body2"
                        color={index < formData.escalationLevel ? "primary" : "text.secondary"}
                      >
                        {step}
                      </Typography>
                    </StepLabel>
                    {index < formData.escalationLevel && (
                      <StepContent>
                        <Typography variant="body2" color="text.secondary">
                          {index === formData.escalationLevel - 1
                            ? "Current warning level"
                            : "Previously completed"}
                        </Typography>
                      </StepContent>
                    )}
                  </Step>
                ))}
              </Stepper>
            </Box>

            {formData.previousWarnings && formData.previousWarnings.length > 0 && (
              <Alert severity="warning" sx={{ mt: 2, width: "100%", maxWidth: 520, mx: "auto" }}>
                This employee has {formData.previousWarnings.length} previous warning(s) on record.
              </Alert>
            )}
          </Box>
        </DetailTabPanel>
      </Box>
    </LocalizationProvider>
  )
})

export default WarningCRUDForm
