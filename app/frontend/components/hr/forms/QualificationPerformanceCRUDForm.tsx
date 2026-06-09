"use client"

import React, { useCallback, useEffect, useImperativeHandle, useState } from "react"
import {
  Autocomplete,
  Box,
  Button,
  FormControl,
  Grid,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Tab,
  Tabs,
  TextField,
  Typography,
  Divider,
} from "@mui/material"
import { Add as AddIcon, DeleteOutline as DeleteOutlineIcon } from "@mui/icons-material"
import { DatePicker } from "@mui/x-date-pickers/DatePicker"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { enGB } from "date-fns/locale"
import FormSection from "../../reusable/FormSection"
import { useHR } from "../../../../backend/context/HRContext"
import type { PerformanceReviewForm } from "../../../../backend/interfaces/HRs"
import { formatEmploymentTypeLabel } from "../../../utils/fieldNormalization"

const defaultQualifications = [
  "Customer Service Excellence",
  "Product Knowledge",
  "Sales Techniques",
  "Team Collaboration",
  "Problem Solving",
  "Communication Skills",
  "Time Management",
  "Adaptability",
  "Leadership Potential",
  "Technical Proficiency",
]

const qualificationLevels = [
  { value: "beginner", label: "Beginner" },
  { value: "intermediate", label: "Intermediate" },
  { value: "advanced", label: "Advanced" },
  { value: "expert", label: "Expert" },
]

interface TabPanelProps {
  children?: React.ReactNode
  index: number
  value: number
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props
  return (
    <div role="tabpanel" hidden={value !== index} id={`qual-perf-tabpanel-${index}`} {...other}>
      {value === index && <Box sx={{ pt: 2 }}>{children}</Box>}
    </div>
  )
}

function emptyQualificationForm(): Partial<PerformanceReviewForm> {
  return {
    employeeId: "",
    employeeName: "",
    reviewerId: "",
    reviewerName: "",
    reviewType: "Annual",
    reviewDate: "",
    dueDate: "",
    status: "Draft",
    qualificationAssessment: defaultQualifications.map((qual) => ({
      qualification: qual,
      currentLevel: "beginner",
      targetLevel: "intermediate",
      evidence: [],
      developmentPlan: "",
    })),
    lengthOfServiceBonus: {
      months: 0,
      bonusPercentage: 0,
      applied: false,
    },
    strengths: [""],
    areasForImprovement: [""],
    goals: [{ description: "", status: "not_started" }],
    comments: "",
  }
}

export interface QualificationPerformanceCRUDFormHandle {
  submit: () => void
  submitDraft: () => void
}

interface QualificationPerformanceCRUDFormProps {
  review?: Partial<PerformanceReviewForm> | null
  mode: "create" | "edit" | "view"
  onSave: (data: Partial<PerformanceReviewForm> & { id?: string }) => void
}

const QualificationPerformanceCRUDForm = React.forwardRef<
  QualificationPerformanceCRUDFormHandle,
  QualificationPerformanceCRUDFormProps
>(({ review, mode, onSave }, ref) => {
  const { state: hrState } = useHR()
  const [dialogTab, setDialogTab] = useState(0)
  const [formData, setFormData] = useState<Partial<PerformanceReviewForm>>(emptyQualificationForm)

  useEffect(() => {
    if (review && Object.keys(review).length > 0) {
      setFormData({
        ...emptyQualificationForm(),
        ...review,
        qualificationAssessment:
          review.qualificationAssessment && review.qualificationAssessment.length > 0
            ? review.qualificationAssessment
            : emptyQualificationForm().qualificationAssessment,
        strengths: review.strengths?.length ? review.strengths : [""],
        areasForImprovement: review.areasForImprovement?.length ? review.areasForImprovement : [""],
        goals:
          review.goals?.length ?
            review.goals
          : [{ description: "", status: "not_started" }],
      })
    } else {
      setFormData(emptyQualificationForm())
    }
    setDialogTab(0)
  }, [review])

  const isReadOnly = mode === "view"

  const handleSubmit = useCallback(() => {
    const submission = {
      ...formData,
      id: review?.id,
      _saveAsDraft: false,
    }
    onSave(submission as Partial<PerformanceReviewForm> & { id?: string; _saveAsDraft?: boolean })
  }, [formData, onSave, review?.id])

  const handleSubmitDraft = useCallback(() => {
    const submission = {
      ...formData,
      id: review?.id,
      status: "Draft",
      _saveAsDraft: true,
    }
    onSave(submission as Partial<PerformanceReviewForm> & { id?: string; _saveAsDraft?: boolean })
  }, [formData, onSave, review?.id])

  useImperativeHandle(ref, () => ({ submit: handleSubmit, submitDraft: handleSubmitDraft }), [handleSubmit, handleSubmitDraft])

  const employeeOptions = hrState.employees || []

  const employeeOptionLabel = (emp: (typeof employeeOptions)[0]) =>
    `${emp.firstName || ""} ${emp.lastName || ""}`.trim() || String(emp.id || "")

  const selectedEmployee = employeeOptions.find((e) => e.id === formData.employeeId)

  const getDepartmentDisplayName = (departmentValue?: string) => {
    const raw = String(departmentValue ?? "").trim()
    if (!raw) return "Not assigned"
    const departments = hrState.departments || []
    const byId = departments.find((d) => d.id === raw)
    if (byId?.name) return byId.name
    const byName = departments.find((d) => d.name === raw)
    if (byName) return raw
    return raw
  }

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
      <Box sx={{ width: "100%" }}>
        <FormSection variant="plain" title="">
          <Tabs
            value={dialogTab}
            onChange={(_, v) => setDialogTab(v)}
            sx={{ borderBottom: 1, borderColor: "divider", "& .MuiTabs-indicator": { height: 3 } }}
          >
            <Tab label="Review setup" sx={{ textTransform: "none" }} />
            <Tab label="Competencies" sx={{ textTransform: "none" }} />
            <Tab label="Levels" sx={{ textTransform: "none" }} />
            <Tab label="Feedback" sx={{ textTransform: "none" }} />
          </Tabs>

          <TabPanel value={dialogTab} index={0}>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <Autocomplete
                  options={employeeOptions}
                  getOptionLabel={(emp) => employeeOptionLabel(emp)}
                  isOptionEqualToValue={(a, b) => String(a?.id ?? "") === String(b?.id ?? "")}
                  value={employeeOptions.find((e) => e.id === formData.employeeId) ?? null}
                  onChange={(_, employee) => {
                    const lengthOfService = employee?.lengthOfService ?? 0
                    const bonusPercentage = Math.floor(lengthOfService / 12) * 2
                    setFormData((prev) => ({
                      ...prev,
                      employeeId: employee?.id ?? "",
                      employeeName: employee ? `${employee.firstName} ${employee.lastName}` : "",
                      lengthOfServiceBonus: {
                        months: lengthOfService,
                        bonusPercentage,
                        applied: prev.lengthOfServiceBonus?.applied ?? false,
                      },
                    }))
                  }}
                  disabled={isReadOnly}
                  renderInput={(params) => (
                    <TextField {...params} label="Employee" required placeholder="Search employee" />
                  )}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <Autocomplete
                  options={employeeOptions}
                  getOptionLabel={(emp) => employeeOptionLabel(emp)}
                  isOptionEqualToValue={(a, b) => String(a?.id ?? "") === String(b?.id ?? "")}
                  value={employeeOptions.find((e) => e.id === formData.reviewerId) ?? null}
                  onChange={(_, rev) => {
                    setFormData((prev) => ({
                      ...prev,
                      reviewerId: rev?.id ?? "",
                      reviewerName: rev ? `${rev.firstName} ${rev.lastName}` : "",
                    }))
                  }}
                  disabled={isReadOnly}
                  renderInput={(params) => (
                    <TextField {...params} label="Reviewer" required placeholder="Search reviewer" />
                  )}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth disabled={isReadOnly}>
                  <InputLabel>Review Type</InputLabel>
                  <Select
                    value={formData.reviewType || "Annual"}
                    onChange={(e) => setFormData((prev) => ({ ...prev, reviewType: e.target.value }))}
                    label="Review Type"
                  >
                    <MenuItem value="Annual">Annual</MenuItem>
                    <MenuItem value="Probation">Probation</MenuItem>
                    <MenuItem value="Quarterly">Quarterly</MenuItem>
                    <MenuItem value="Mid-Year">Mid-Year</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth disabled={isReadOnly}>
                  <InputLabel>Status</InputLabel>
                  <Select
                    value={formData.status || "Draft"}
                    onChange={(e) => setFormData((prev) => ({ ...prev, status: e.target.value }))}
                    label="Status"
                  >
                    <MenuItem value="Draft">Draft (in progress)</MenuItem>
                    <MenuItem value="Scheduled">Scheduled</MenuItem>
                    <MenuItem value="In Progress">In progress</MenuItem>
                    <MenuItem value="Completed">Completed</MenuItem>
                    <MenuItem value="Overdue">Overdue</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} sm={6}>
                <DatePicker
                  label="Review date"
                  format="dd/MM/yyyy"
                  value={formData.reviewDate ? new Date(formData.reviewDate) : null}
                  onChange={(date) =>
                    setFormData((prev) => ({ ...prev, reviewDate: date?.toISOString() || "" }))
                  }
                  disabled={isReadOnly}
                  slotProps={{ textField: { fullWidth: true, InputLabelProps: { shrink: true } } }}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <DatePicker
                  label="Due date"
                  format="dd/MM/yyyy"
                  value={formData.dueDate ? new Date(formData.dueDate) : null}
                  onChange={(date) =>
                    setFormData((prev) => ({ ...prev, dueDate: date?.toISOString() || "" }))
                  }
                  disabled={isReadOnly}
                  slotProps={{ textField: { fullWidth: true, InputLabelProps: { shrink: true } } }}
                />
              </Grid>
            </Grid>

            {selectedEmployee && (
              <Paper sx={{ mt: 3, p: 2, bgcolor: "grey.50" }}>
                <Typography variant="h6" gutterBottom>
                  Employee Information
                </Typography>
                <Grid container spacing={2}>
                  <Grid item xs={12} sm={6}>
                    <Typography variant="body2">
                      <strong>Name:</strong> {selectedEmployee.firstName} {selectedEmployee.lastName}
                    </Typography>
                    <Typography variant="body2">
                      <strong>Position:</strong> {selectedEmployee.position || "Not specified"}
                    </Typography>
                    <Typography variant="body2">
                      <strong>Department:</strong>{" "}
                      {getDepartmentDisplayName(selectedEmployee.department)}
                    </Typography>
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <Typography variant="body2">
                      <strong>Hire Date:</strong>{" "}
                      {selectedEmployee.hireDate
                        ? new Date(selectedEmployee.hireDate).toLocaleDateString()
                        : "Not specified"}
                    </Typography>
                    <Typography variant="body2">
                      <strong>Employment Type:</strong>{" "}
                      {formatEmploymentTypeLabel(selectedEmployee.employmentType)}
                    </Typography>
                    {formData.lengthOfServiceBonus != null && (
                      <Typography variant="body2">
                        <strong>Length of Service:</strong>{" "}
                        {formData.lengthOfServiceBonus.months ?? 0} months
                        {formData.lengthOfServiceBonus.bonusPercentage
                          ? ` (${formData.lengthOfServiceBonus.bonusPercentage}% bonus)`
                          : ""}
                      </Typography>
                    )}
                  </Grid>
                </Grid>
              </Paper>
            )}
          </TabPanel>

          <TabPanel value={dialogTab} index={1}>
            <Box
              sx={{
                border: 1,
                borderColor: "divider",
                borderRadius: 1,
                overflow: "hidden",
              }}
            >
              {(formData.qualificationAssessment || []).map((qual, index) => (
                <Box
                  key={`${qual.qualification}-${index}`}
                  sx={{
                    display: "flex",
                    gap: 1,
                    alignItems: "center",
                    px: 1.5,
                    py: 1,
                    borderBottom: 1,
                    borderColor: "divider",
                    bgcolor: index % 2 === 0 ? "transparent" : "action.hover",
                    "&:last-of-type": { borderBottom: 0 },
                  }}
                >
                  <TextField
                    fullWidth
                    size="small"
                    variant="standard"
                    placeholder="Competency name"
                    value={qual.qualification}
                    onChange={(e) => {
                      const next = [...(formData.qualificationAssessment || [])]
                      next[index] = { ...qual, qualification: e.target.value }
                      setFormData((prev) => ({ ...prev, qualificationAssessment: next }))
                    }}
                    disabled={isReadOnly}
                  />
                  {!isReadOnly && (
                    <IconButton
                      aria-label="Remove competency"
                      size="small"
                      onClick={() => {
                        const next = [...(formData.qualificationAssessment || [])]
                        next.splice(index, 1)
                        setFormData((prev) => ({
                          ...prev,
                          qualificationAssessment: next.length ? next : [{ ...qual, qualification: "New item" }],
                        }))
                      }}
                    >
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  )}
                </Box>
              ))}
            </Box>
            {!isReadOnly && (
              <Box sx={{ display: "flex", justifyContent: "center", mt: 2 }}>
                <Button
                  size="small"
                  startIcon={<AddIcon />}
                  variant="outlined"
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      qualificationAssessment: [
                        ...(prev.qualificationAssessment || []),
                        {
                          qualification: "New competency",
                          currentLevel: "beginner",
                          targetLevel: "intermediate",
                          evidence: [],
                          developmentPlan: "",
                        },
                      ],
                    }))
                  }
                >
                  Add competency
                </Button>
              </Box>
            )}
          </TabPanel>

          <TabPanel value={dialogTab} index={2}>
            <Grid container spacing={2}>
              {[0, 1].map((col) => {
                const columnItems = (formData.qualificationAssessment || [])
                  .map((qual, index) => ({ qual, index }))
                  .filter(({ index }) => index % 2 === col)
                return (
                  <Grid item xs={12} md={6} key={col}>
                    {columnItems.map(({ qual, index }, rowIdx, rows) => (
                      <Box
                        key={`${qual.qualification}-${index}`}
                        sx={{
                          py: 1.5,
                          px: 0.5,
                          borderBottom: rowIdx < rows.length - 1 ? 1 : 0,
                          borderColor: "divider",
                        }}
                      >
                        <Typography
                          variant="body2"
                          fontWeight={600}
                          sx={{ mb: 1.25, textAlign: "center", width: "100%" }}
                        >
                          {qual.qualification || `Item ${index + 1}`}
                        </Typography>
                        <Grid container spacing={1.5}>
                          <Grid item xs={12} sm={6}>
                            <FormControl fullWidth disabled={isReadOnly} size="small">
                              <InputLabel>Current</InputLabel>
                              <Select
                                value={qual.currentLevel}
                                onChange={(e) => {
                                  const next = [...(formData.qualificationAssessment || [])]
                                  next[index] = {
                                    ...qual,
                                    currentLevel: e.target.value as typeof qual.currentLevel,
                                  }
                                  setFormData((prev) => ({ ...prev, qualificationAssessment: next }))
                                }}
                                label="Current"
                              >
                                {qualificationLevels.map((level) => (
                                  <MenuItem key={level.value} value={level.value}>
                                    {level.label}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </Grid>
                          <Grid item xs={12} sm={6}>
                            <FormControl fullWidth disabled={isReadOnly} size="small">
                              <InputLabel>Target</InputLabel>
                              <Select
                                value={qual.targetLevel}
                                onChange={(e) => {
                                  const next = [...(formData.qualificationAssessment || [])]
                                  next[index] = {
                                    ...qual,
                                    targetLevel: e.target.value as typeof qual.targetLevel,
                                  }
                                  setFormData((prev) => ({ ...prev, qualificationAssessment: next }))
                                }}
                                label="Target"
                              >
                                {qualificationLevels.map((level) => (
                                  <MenuItem key={level.value} value={level.value}>
                                    {level.label}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </Grid>
                          <Grid item xs={12}>
                            <TextField
                              fullWidth
                              multiline
                              minRows={2}
                              maxRows={4}
                              label="Development plan"
                              value={qual.developmentPlan || ""}
                              onChange={(e) => {
                                const next = [...(formData.qualificationAssessment || [])]
                                next[index] = { ...qual, developmentPlan: e.target.value }
                                setFormData((prev) => ({ ...prev, qualificationAssessment: next }))
                              }}
                              disabled={isReadOnly}
                              size="small"
                            />
                          </Grid>
                        </Grid>
                      </Box>
                    ))}
                  </Grid>
                )
              })}
            </Grid>
          </TabPanel>

          <TabPanel value={dialogTab} index={3}>
            <Grid container spacing={2}>
              <Grid item xs={12} md={6}>
                <Typography
                  variant="subtitle2"
                  fontWeight={700}
                  gutterBottom
                  sx={{ textAlign: "center", width: "100%" }}
                >
                  Strengths
                </Typography>
                {formData.strengths?.map((strength, index) => (
                  <TextField
                    key={index}
                    fullWidth
                    multiline
                    rows={2}
                    label={`Strength ${index + 1}`}
                    value={strength}
                    onChange={(e) => {
                      const next = [...(formData.strengths || [])]
                      next[index] = e.target.value
                      setFormData((prev) => ({ ...prev, strengths: next }))
                    }}
                    disabled={isReadOnly}
                    sx={{ mb: 1.5 }}
                    size="small"
                  />
                ))}
                {!isReadOnly && (
                  <Box sx={{ display: "flex", justifyContent: "center", mt: 1 }}>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() =>
                        setFormData((prev) => ({ ...prev, strengths: [...(prev.strengths || []), ""] }))
                      }
                    >
                      Add strength
                    </Button>
                  </Box>
                )}
              </Grid>
              <Grid item xs={12} md={6}>
                <Typography
                  variant="subtitle2"
                  fontWeight={700}
                  gutterBottom
                  sx={{ textAlign: "center", width: "100%" }}
                >
                  Areas for improvement
                </Typography>
                {formData.areasForImprovement?.map((improvement, index) => (
                  <TextField
                    key={index}
                    fullWidth
                    multiline
                    rows={2}
                    label={`Area ${index + 1}`}
                    value={improvement}
                    onChange={(e) => {
                      const next = [...(formData.areasForImprovement || [])]
                      next[index] = e.target.value
                      setFormData((prev) => ({ ...prev, areasForImprovement: next }))
                    }}
                    disabled={isReadOnly}
                    sx={{ mb: 1.5 }}
                    size="small"
                  />
                ))}
                {!isReadOnly && (
                  <Box sx={{ display: "flex", justifyContent: "center", mt: 1 }}>
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() =>
                        setFormData((prev) => ({
                          ...prev,
                          areasForImprovement: [...(prev.areasForImprovement || []), ""],
                        }))
                      }
                    >
                      Add area
                    </Button>
                  </Box>
                )}
              </Grid>
            </Grid>

            <Divider sx={{ my: 2 }} />
            <Typography
              variant="subtitle2"
              fontWeight={700}
              gutterBottom
              sx={{ textAlign: "center", width: "100%" }}
            >
              Goals
            </Typography>
            {formData.goals?.map((goal, index, arr) => (
              <Box
                key={index}
                sx={{
                  py: 1.25,
                  px: 0.5,
                  borderBottom: index < arr.length - 1 ? 1 : 0,
                  borderColor: "divider",
                }}
              >
                <Grid container spacing={1.5} alignItems="center">
                    <Grid item xs={12}>
                      <TextField
                        fullWidth
                        size="small"
                        label="Goal description"
                        value={goal.description}
                        onChange={(e) => {
                          const next = [...(formData.goals || [])]
                          next[index] = { ...goal, description: e.target.value }
                          setFormData((prev) => ({ ...prev, goals: next }))
                        }}
                        disabled={isReadOnly}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <DatePicker
                        label="Target date"
                        format="dd/MM/yyyy"
                        value={goal.dueDate ? new Date(goal.dueDate) : null}
                        onChange={(date) => {
                          const next = [...(formData.goals || [])]
                          next[index] = { ...goal, dueDate: date?.getTime() }
                          setFormData((prev) => ({ ...prev, goals: next }))
                        }}
                        disabled={isReadOnly}
                        slotProps={{
                          textField: {
                            fullWidth: true,
                            size: "small",
                            InputLabelProps: { shrink: true },
                            sx: { "& .MuiInputBase-root": { height: 40 } },
                          },
                        }}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <FormControl fullWidth disabled={isReadOnly} size="small">
                        <InputLabel>Status</InputLabel>
                        <Select
                          value={goal.status}
                          onChange={(e) => {
                            const next = [...(formData.goals || [])]
                            next[index] = {
                              ...goal,
                              status: e.target.value as typeof goal.status,
                            }
                            setFormData((prev) => ({ ...prev, goals: next }))
                          }}
                          label="Status"
                        >
                          <MenuItem value="not_started">Not started</MenuItem>
                          <MenuItem value="in_progress">In progress</MenuItem>
                          <MenuItem value="completed">Completed</MenuItem>
                        </Select>
                      </FormControl>
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <FormControl fullWidth disabled={isReadOnly} size="small">
                        <InputLabel>Reminder</InputLabel>
                        <Select
                          value={goal.reminder?.frequency || ""}
                          onChange={(e) => {
                            const next = [...(formData.goals || [])]
                            next[index] = {
                              ...goal,
                              reminder: {
                                ...(goal.reminder || {}),
                                frequency: e.target.value as "weekly" | "monthly",
                              },
                            }
                            setFormData((prev) => ({ ...prev, goals: next }))
                          }}
                          label="Reminder"
                        >
                          <MenuItem value="">None</MenuItem>
                          <MenuItem value="weekly">Weekly</MenuItem>
                          <MenuItem value="monthly">Monthly</MenuItem>
                        </Select>
                      </FormControl>
                    </Grid>
                  </Grid>
              </Box>
            ))}
            {!isReadOnly && (
              <Box sx={{ display: "flex", justifyContent: "center", mt: 2 }}>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      goals: [...(prev.goals || []), { description: "", status: "not_started" }],
                    }))
                  }
                >
                  Add goal
                </Button>
              </Box>
            )}

            <TextField
              fullWidth
              multiline
              rows={4}
              label="Additional comments"
              value={formData.comments || ""}
              onChange={(e) => setFormData((prev) => ({ ...prev, comments: e.target.value }))}
              disabled={isReadOnly}
              sx={{ mt: 2 }}
              size="small"
            />
          </TabPanel>
        </FormSection>
      </Box>
    </LocalizationProvider>
  )
})

QualificationPerformanceCRUDForm.displayName = "QualificationPerformanceCRUDForm"

export default QualificationPerformanceCRUDForm
