"use client"

import React, { useCallback, useEffect, useImperativeHandle, useState } from 'react'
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
  Rating,
  Tab,
  Tabs,
  Button,
  IconButton,
} from '@mui/material'
import { DatePicker } from '@mui/x-date-pickers/DatePicker'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns'
import { enGB } from 'date-fns/locale'
import { Add as AddIcon, DeleteOutline as DeleteOutlineIcon } from '@mui/icons-material'
import FormSection from '../../reusable/FormSection'
import { useHR } from '../../../../backend/context/HRContext'
import { formatEmploymentTypeLabel } from '../../../utils/fieldNormalization'

type RatingOption = { id: string; label: string }

const DEFAULT_RATING_OPTIONS: RatingOption[] = [
  { id: "workQuality", label: "Work Quality" },
  { id: "productivity", label: "Productivity" },
  { id: "communication", label: "Communication" },
  { id: "teamwork", label: "Teamwork" },
  { id: "punctuality", label: "Punctuality" },
  { id: "initiative", label: "Initiative" },
  { id: "problemSolving", label: "Problem Solving" },
  { id: "adaptability", label: "Adaptability" },
]

interface PerformanceReview {
  id?: string
  employeeId: string
  reviewerId: string
  reviewPeriodStart: Date
  reviewPeriodEnd: Date
  reviewDate: Date
  overallRating: number
  ratingOptions?: RatingOption[]
  categories: Record<string, number>
  strengths: string[]
  areasForImprovement: string[]
  goals: Array<{
    id: string
    title: string
    description: string
    targetDate: Date
    status: 'not_started' | 'in_progress' | 'completed'
    priority: 'low' | 'medium' | 'high'
  }>
  actionPlan: string
  employeeComments: string
  reviewerComments: string
  status: 'draft' | 'completed' | 'acknowledged'
  nextReviewDate?: Date
}

function emptyPerformanceReview(): PerformanceReview {
  return {
    employeeId: "",
    reviewerId: "",
    reviewPeriodStart: new Date(),
    reviewPeriodEnd: new Date(),
    reviewDate: new Date(),
    overallRating: 3,
    ratingOptions: DEFAULT_RATING_OPTIONS,
    categories: DEFAULT_RATING_OPTIONS.reduce<Record<string, number>>((acc, o) => {
      acc[o.id] = 3
      return acc
    }, {}),
    strengths: [""],
    areasForImprovement: [""],
    goals: [],
    actionPlan: "",
    employeeComments: "",
    reviewerComments: "",
    status: "draft",
  }
}

interface PerformanceCRUDFormProps {
  performanceReview?: PerformanceReview | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: Record<string, unknown>) => void
}

export interface PerformanceCRUDFormHandle {
  submit: () => void
  /** Persists with review status forced to draft (incomplete reviews). */
  submitDraft: () => void
}

interface TabPanelProps {
  children?: React.ReactNode
  index: number
  value: number
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props
  return (
    <div role="tabpanel" hidden={value !== index} id={`perf-review-tabpanel-${index}`} {...other}>
      {value === index ? <Box sx={{ pt: 2 }}>{children}</Box> : null}
    </div>
  )
}

function asStringListField(value: unknown): string[] {
  if (Array.isArray(value)) {
    const rows = value.map((x) => String(x).trim())
    return rows.some((r) => r.length > 0) ? rows : [""]
  }
  const s = String(value ?? "").trim()
  if (!s) return [""]
  const lines = s
    .split(/\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  return lines.length > 0 ? lines : [""]
}

const PerformanceCRUDForm = React.forwardRef<PerformanceCRUDFormHandle, PerformanceCRUDFormProps>(({
  performanceReview,
  mode,
  onSave
}, ref) => {
  const { state: hrState } = useHR()
  const [activeTab, setActiveTab] = useState(0)

  const [formData, setFormData] = useState<PerformanceReview>(() => emptyPerformanceReview())

  // Update form data when performanceReview prop changes
  useEffect(() => {
    if (performanceReview) {
      const incomingOptions =
        Array.isArray((performanceReview as { ratingOptions?: unknown }).ratingOptions) &&
        (performanceReview as { ratingOptions?: unknown[] }).ratingOptions!.length > 0
          ? ((performanceReview as { ratingOptions: RatingOption[] }).ratingOptions as RatingOption[])
          : DEFAULT_RATING_OPTIONS
      const incomingCategories: Record<string, number> =
        performanceReview.categories && typeof performanceReview.categories === "object"
          ? (performanceReview.categories as Record<string, number>)
          : {}
      const normalizedCategories = incomingOptions.reduce<Record<string, number>>((acc, opt) => {
        const v = Number(incomingCategories[opt.id])
        acc[opt.id] = Number.isFinite(v) && v > 0 ? v : 3
        return acc
      }, {})
      setFormData({
        ...performanceReview,
        reviewPeriodStart: new Date(performanceReview.reviewPeriodStart),
        reviewPeriodEnd: new Date(performanceReview.reviewPeriodEnd),
        reviewDate: new Date(performanceReview.reviewDate),
        nextReviewDate: performanceReview.nextReviewDate ? new Date(performanceReview.nextReviewDate) : undefined,
        ratingOptions: incomingOptions,
        categories: normalizedCategories,
        strengths: asStringListField(performanceReview.strengths),
        areasForImprovement: asStringListField(performanceReview.areasForImprovement),
        goals: performanceReview.goals.map(goal => ({
          ...goal,
          targetDate: new Date(goal.targetDate),
        })),
      })
      setActiveTab(0)
    } else {
      setFormData(emptyPerformanceReview())
      setActiveTab(0)
    }
  }, [performanceReview])

  // Calculate overall rating based on category ratings
  useEffect(() => {
    const opts = formData.ratingOptions || DEFAULT_RATING_OPTIONS
    const values = opts.map((o) => Number(formData.categories?.[o.id] ?? 0)).filter((n) => Number.isFinite(n) && n > 0)
    if (values.length === 0) return
    const totalRating = values.reduce((sum, rating) => sum + rating, 0)
    const averageRating = totalRating / values.length
    setFormData(prev => ({
      ...prev,
      overallRating: Math.round(averageRating * 10) / 10, // Round to 1 decimal place
    }))
  }, [formData.categories, formData.ratingOptions])

  const handleChange = (field: string, value: unknown) => {
    if (field.startsWith('categories.')) {
      const categoryField = field.split('.')[1]
      setFormData(prev => ({
        ...prev,
        categories: {
          ...prev.categories,
          [categoryField]: value,
        }
      }))
    } else {
      setFormData(prev => ({
        ...prev,
        [field]: value
      }))
    }
  }

  const addGoal = () => {
    const newGoal = {
      id: Date.now().toString(),
      title: '',
      description: '',
      targetDate: new Date(),
      status: 'not_started' as const,
      priority: 'medium' as const,
    }
    setFormData(prev => ({
      ...prev,
      goals: [...prev.goals, newGoal],
    }))
  }

  const updateGoal = (id: string, updates: Partial<typeof formData.goals[0]>) => {
    setFormData(prev => ({
      ...prev,
      goals: prev.goals.map(goal => 
        goal.id === id ? { ...goal, ...updates } : goal
      ),
    }))
  }

  const removeGoal = (id: string) => {
    setFormData(prev => ({
      ...prev,
      goals: prev.goals.filter(goal => goal.id !== id),
    }))
  }

  const buildSubmission = useCallback(
    (statusOverride?: typeof formData.status) => {
      const status = statusOverride ?? formData.status
      return {
        ...formData,
        status,
        id: performanceReview?.id,
        reviewPeriodStart: formData.reviewPeriodStart.getTime(),
        reviewPeriodEnd: formData.reviewPeriodEnd.getTime(),
        reviewDate: formData.reviewDate.getTime(),
        nextReviewDate: formData.nextReviewDate?.getTime(),
        goals: formData.goals.map((goal) => ({
          ...goal,
          targetDate: goal.targetDate.getTime(),
        })),
      }
    },
    [formData, performanceReview?.id],
  )

  const handleSubmit = useCallback(() => {
    onSave(buildSubmission())
  }, [buildSubmission, onSave])

  const handleSubmitDraft = useCallback(() => {
    onSave({ ...buildSubmission("draft"), _saveAsDraft: true })
  }, [buildSubmission, onSave])

  useImperativeHandle(ref, () => ({ submit: handleSubmit, submitDraft: handleSubmitDraft }), [handleSubmit, handleSubmitDraft])

  const isReadOnly = mode === 'view'

  // Get selected employee and reviewer details
  const selectedEmployee = hrState.employees?.find(emp => emp.id === formData.employeeId)

  const getRatingColor = (rating: number) => {
    if (rating >= 4.5) return 'success'
    if (rating >= 3.5) return 'info'
    if (rating >= 2.5) return 'warning'
    return 'error'
  }

  const getRatingLabel = (rating: number) => {
    if (rating >= 4.5) return 'Excellent'
    if (rating >= 3.5) return 'Good'
    if (rating >= 2.5) return 'Satisfactory'
    if (rating >= 1.5) return 'Needs Improvement'
    return 'Poor'
  }

  const overallChipColor: "default" | "success" | "info" | "warning" | "error" = (() => {
    const c = getRatingColor(formData.overallRating)
    return c === "success" || c === "info" || c === "warning" || c === "error" ? c : "default"
  })()

  const employeeOptions = hrState.employees || []
  const employeeOptionLabel = (emp: (typeof employeeOptions)[0]) =>
    `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || String(emp.id || '')

  const getDepartmentDisplayName = (departmentValue?: string) => {
    const raw = String(departmentValue ?? '').trim()
    if (!raw) return 'Not assigned'
    const departments = hrState.departments || []
    const byId = departments.find((d) => d.id === raw)
    if (byId?.name) return byId.name
    const byName = departments.find((d) => d.name === raw)
    if (byName) return raw
    return raw
  }

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
      <Box sx={{ width: '100%' }}>
        <Tabs
          value={activeTab}
          onChange={(_, v) => setActiveTab(v)}
          sx={{ borderBottom: 1, borderColor: 'divider', '& .MuiTabs-indicator': { height: 3 } }}
        >
          <Tab label="Review info" sx={{ textTransform: 'none' }} />
          <Tab label="Rating list" sx={{ textTransform: 'none' }} />
          <Tab label="Ratings" sx={{ textTransform: 'none' }} />
          <Tab label="Feedback" sx={{ textTransform: 'none' }} />
          <Tab label="Objectives & comments" sx={{ textTransform: 'none' }} />
        </Tabs>

        <TabPanel value={activeTab} index={0}>
        <FormSection variant="plain" title="">
          <Grid container spacing={3}>
            <Grid item xs={12} sm={6}>
              <Autocomplete
                options={employeeOptions}
                getOptionLabel={(emp) => employeeOptionLabel(emp)}
                isOptionEqualToValue={(a, b) => String(a?.id ?? '') === String(b?.id ?? '')}
                value={employeeOptions.find((e) => e.id === formData.employeeId) ?? null}
                onChange={(_, option) => handleChange('employeeId', option?.id ?? '')}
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
                isOptionEqualToValue={(a, b) => String(a?.id ?? '') === String(b?.id ?? '')}
                value={employeeOptions.find((e) => e.id === formData.reviewerId) ?? null}
                onChange={(_, option) => handleChange('reviewerId', option?.id ?? '')}
                disabled={isReadOnly}
                renderInput={(params) => (
                  <TextField {...params} label="Reviewer" required placeholder="Search reviewer" />
                )}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <DatePicker
                label="Review period start"
                format="dd/MM/yyyy"
                value={formData.reviewPeriodStart}
                onChange={(date) => handleChange('reviewPeriodStart', date || new Date())}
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
            <Grid item xs={12} sm={4}>
              <DatePicker
                label="Review period end"
                format="dd/MM/yyyy"
                value={formData.reviewPeriodEnd}
                onChange={(date) => handleChange('reviewPeriodEnd', date || new Date())}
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
            <Grid item xs={12} sm={4}>
              <DatePicker
                label="Review date"
                format="dd/MM/yyyy"
                value={formData.reviewDate}
                onChange={(date) => handleChange('reviewDate', date || new Date())}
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
                  value={formData.status}
                  onChange={(e) => handleChange('status', e.target.value)}
                  label="Status"
                >
                  <MenuItem value="draft">Draft</MenuItem>
                  <MenuItem value="completed">Completed</MenuItem>
                  <MenuItem value="acknowledged">Acknowledged by Employee</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <DatePicker
                label="Next review date"
                format="dd/MM/yyyy"
                value={formData.nextReviewDate || null}
                onChange={(date) => handleChange('nextReviewDate', date)}
                disabled={isReadOnly}
                slotProps={{
                  textField: {
                    fullWidth: true,
                    InputLabelProps: { shrink: true },
                  },
                }}
              />
            </Grid>
          </Grid>

          {selectedEmployee && (
            <Paper sx={{ mt: 3, p: 2, bgcolor: 'grey.50' }}>
              <Typography variant="h6" gutterBottom>
                Employee Information
              </Typography>
              <Grid container spacing={2}>
                <Grid item xs={12} sm={6}>
                  <Typography variant="body2">
                    <strong>Name:</strong> {selectedEmployee.firstName} {selectedEmployee.lastName}
                  </Typography>
                  <Typography variant="body2">
                    <strong>Position:</strong> {selectedEmployee.position || 'Not specified'}
                  </Typography>
                  <Typography variant="body2">
                    <strong>Department:</strong> {getDepartmentDisplayName(selectedEmployee.department)}
                  </Typography>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <Typography variant="body2">
                    <strong>Hire Date:</strong> {selectedEmployee.hireDate ? new Date(selectedEmployee.hireDate).toLocaleDateString() : 'Not specified'}
                  </Typography>
                  <Typography variant="body2">
                    <strong>Employment Type:</strong>{' '}
                    {formatEmploymentTypeLabel(selectedEmployee.employmentType)}
                  </Typography>
                </Grid>
              </Grid>
            </Paper>
          )}
        </FormSection>
        </TabPanel>

        <TabPanel value={activeTab} index={1}>
        <FormSection variant="plain" title="">
          <Box
            sx={{
              border: 1,
              borderColor: "divider",
              borderRadius: 1,
              overflow: "hidden",
            }}
          >
            {(formData.ratingOptions || DEFAULT_RATING_OPTIONS).map((opt, index) => (
              <Box
                key={opt.id}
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
                  placeholder="Rating category"
                  value={opt.label}
                  onChange={(e) => {
                    const next = [...(formData.ratingOptions || DEFAULT_RATING_OPTIONS)]
                    next[index] = { ...opt, label: e.target.value }
                    setFormData((prev) => ({ ...prev, ratingOptions: next }))
                  }}
                  disabled={isReadOnly}
                />
                {!isReadOnly && (
                  <IconButton
                    aria-label="Remove rating option"
                    size="small"
                    onClick={() => {
                      const nextOpts = [...(formData.ratingOptions || DEFAULT_RATING_OPTIONS)]
                      const removed = nextOpts.splice(index, 1)[0]
                      const nextCats = { ...(formData.categories || {}) }
                      if (removed?.id) delete nextCats[removed.id]
                      setFormData((prev) => ({
                        ...prev,
                        ratingOptions: nextOpts.length ? nextOpts : [{ id: `custom_${Date.now()}`, label: "New rating" }],
                        categories: nextOpts.length ? nextCats : { [`custom_${Date.now()}`]: 3 },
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
                onClick={() => {
                  const id = `custom_${Date.now()}`
                  setFormData((prev) => ({
                    ...prev,
                    ratingOptions: [...(prev.ratingOptions || DEFAULT_RATING_OPTIONS), { id, label: "New rating" }],
                    categories: { ...(prev.categories || {}), [id]: 3 },
                  }))
                }}
              >
                Add rating
              </Button>
            </Box>
          )}
        </FormSection>
        </TabPanel>

        <TabPanel value={activeTab} index={2}>
        <FormSection variant="plain" title="">
          <Box sx={{ textAlign: 'center', mb: 3 }}>
            <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>
              Overall
            </Typography>
            <Rating
              value={formData.overallRating}
              readOnly
              precision={0.1}
              max={5}
              size="large"
              sx={{ justifyContent: 'center' }}
            />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {formData.overallRating.toFixed(1)} / 5 · {getRatingLabel(formData.overallRating)}
            </Typography>
            <Chip label={getRatingLabel(formData.overallRating)} color={overallChipColor} sx={{ mt: 1 }} size="small" />
          </Box>

          <Grid container spacing={2}>
            {(formData.ratingOptions || DEFAULT_RATING_OPTIONS).map((opt) => (
              <Grid item xs={12} sm={6} md={4} key={opt.id}>
                <Box
                  sx={{
                    py: 2,
                    px: 1.5,
                    textAlign: 'center',
                    border: 1,
                    borderColor: 'divider',
                    borderRadius: 1,
                  }}
                >
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
                    {opt.label}
                  </Typography>
                  <Rating
                    value={Number(formData.categories?.[opt.id] ?? 0)}
                    onChange={(_event, newValue) => {
                      if (newValue !== null) {
                        handleChange(`categories.${opt.id}`, newValue)
                      }
                    }}
                    disabled={isReadOnly}
                    precision={0.5}
                    size="large"
                    sx={{ justifyContent: 'center' }}
                  />
                </Box>
              </Grid>
            ))}
          </Grid>
        </FormSection>
        </TabPanel>

        <TabPanel value={activeTab} index={3}>
        <FormSection variant="plain" title="">
          <Grid container spacing={3}>
            <Grid item xs={12} md={6}>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom sx={{ textAlign: "center", width: "100%" }}>
                Strengths
              </Typography>
              {formData.strengths.map((strength, index) => (
                <TextField
                  key={`s-${index}`}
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
                  sx={{ mb: 2 }}
                  size="small"
                />
              ))}
              {!isReadOnly && (
                <Box sx={{ display: 'flex', justifyContent: 'center', mt: 1.5 }}>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<AddIcon />}
                    onClick={() => setFormData((prev) => ({ ...prev, strengths: [...prev.strengths, ''] }))}
                  >
                    Add strength
                  </Button>
                </Box>
              )}
            </Grid>
            <Grid item xs={12} md={6}>
              <Typography variant="subtitle2" fontWeight={700} gutterBottom sx={{ textAlign: "center", width: "100%" }}>
                Areas for improvement
              </Typography>
              {formData.areasForImprovement.map((area, index) => (
                <TextField
                  key={`a-${index}`}
                  fullWidth
                  multiline
                  rows={2}
                  label={`Area ${index + 1}`}
                  value={area}
                  onChange={(e) => {
                    const next = [...(formData.areasForImprovement || [])]
                    next[index] = e.target.value
                    setFormData((prev) => ({ ...prev, areasForImprovement: next }))
                  }}
                  disabled={isReadOnly}
                  sx={{ mb: 2 }}
                  size="small"
                />
              ))}
              {!isReadOnly && (
                <Box sx={{ display: 'flex', justifyContent: 'center', mt: 1.5 }}>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<AddIcon />}
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        areasForImprovement: [...prev.areasForImprovement, ''],
                      }))
                    }
                  >
                    Add area
                  </Button>
                </Box>
              )}
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Action plan"
                multiline
                rows={4}
                value={formData.actionPlan}
                onChange={(e) => handleChange('actionPlan', e.target.value)}
                disabled={isReadOnly}
                placeholder="What specific actions will be taken to support the employee's development?"
              />
            </Grid>
          </Grid>
        </FormSection>
        </TabPanel>

        <TabPanel value={activeTab} index={4}>
        <FormSection variant="plain" title="">
          {formData.goals.map((goal) => (
            <Paper key={goal.id} sx={{ p: 2, mb: 2, bgcolor: 'grey.50' }}>
              <Grid container spacing={2} alignItems="center">
                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Goal Title"
                    value={goal.title}
                    onChange={(e) => updateGoal(goal.id, { title: e.target.value })}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={12} sm={3}>
                  <FormControl fullWidth size="small" disabled={isReadOnly}>
                    <InputLabel>Priority</InputLabel>
                    <Select
                      value={goal.priority}
                      onChange={(e) =>
                        updateGoal(goal.id, { priority: e.target.value as "low" | "medium" | "high" })
                      }
                      label="Priority"
                    >
                      <MenuItem value="low">Low</MenuItem>
                      <MenuItem value="medium">Medium</MenuItem>
                      <MenuItem value="high">High</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} sm={3}>
                  <FormControl fullWidth size="small" disabled={isReadOnly}>
                    <InputLabel>Status</InputLabel>
                    <Select
                      value={goal.status}
                      onChange={(e) =>
                        updateGoal(goal.id, {
                          status: e.target.value as "not_started" | "in_progress" | "completed",
                        })
                      }
                      label="Status"
                    >
                      <MenuItem value="not_started">Not Started</MenuItem>
                      <MenuItem value="in_progress">In Progress</MenuItem>
                      <MenuItem value="completed">Completed</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Description"
                    multiline
                    rows={2}
                    value={goal.description}
                    onChange={(e) => updateGoal(goal.id, { description: e.target.value })}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <DatePicker
                    label="Target date"
                    format="dd/MM/yyyy"
                    value={goal.targetDate}
                    onChange={(date) => updateGoal(goal.id, { targetDate: date || new Date() })}
                    disabled={isReadOnly}
                    slotProps={{
                      textField: {
                        fullWidth: true,
                        size: 'small',
                        InputLabelProps: { shrink: true },
                      },
                    }}
                  />
                </Grid>
                {!isReadOnly && (
                  <Grid item xs={12} sm={6} sx={{ display: 'flex', alignItems: 'center' }}>
                    <Button color="error" variant="outlined" size="small" onClick={() => removeGoal(goal.id)}>
                      Remove goal
                    </Button>
                  </Grid>
                )}
              </Grid>
            </Paper>
          ))}
          
          {formData.goals.length === 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 2 }}>
              No goals set for this review period.
              {!isReadOnly && ' Use Add goal below.'}
            </Typography>
          )}
          {!isReadOnly && (
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
              <Button variant="contained" size="small" startIcon={<AddIcon />} onClick={addGoal}>
                Add goal
              </Button>
            </Box>
          )}
        </FormSection>

        <FormSection variant="plain" title="">
          <Grid container spacing={3}>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Reviewer Comments"
                multiline
                rows={4}
                value={formData.reviewerComments}
                onChange={(e) => handleChange('reviewerComments', e.target.value)}
                disabled={isReadOnly}
                placeholder="Additional comments from the reviewer..."
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Employee Comments"
                multiline
                rows={4}
                value={formData.employeeComments}
                onChange={(e) => handleChange('employeeComments', e.target.value)}
                disabled={isReadOnly}
                placeholder="Employee's response and comments on the review..."
              />
            </Grid>
          </Grid>
        </FormSection>
        </TabPanel>

      </Box>
    </LocalizationProvider>
  )
})

export default PerformanceCRUDForm
