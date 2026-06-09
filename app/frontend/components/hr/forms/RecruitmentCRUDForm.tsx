"use client"

import React, { useCallback, useEffect, useImperativeHandle, useMemo, useState } from 'react'
import {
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
  List,
  ListItem,
  ListItemText,
  Avatar,
  Rating,
  Card,
  CardContent,
  IconButton,
  Autocomplete,
  Divider,
} from '@mui/material'
import { DatePicker } from '@mui/x-date-pickers/DatePicker'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { format } from "date-fns"
import { enGB } from "date-fns/locale"
import {
  Add as AddIcon,
  Delete as DeleteIcon,
} from '@mui/icons-material'
import FormSection from '../../reusable/FormSection'
import { useHR } from '../../../../backend/context/HRContext'

interface JobPosting {
  id?: string
  title: string
  /** Optional internal role label (stored if backend persists extra fields). */
  jobRole?: string
  department: string
  location: string
  type: 'full_time' | 'part_time' | 'contract' | 'temporary' | 'internship'
  level: 'entry' | 'mid' | 'senior' | 'executive'
  description: string
  requirements: string[]
  responsibilities: string[]
  salaryRange: {
    min: number
    max: number
    currency: string
  }
  benefits: string[]
  applicationDeadline?: Date
  startDate?: Date
  status: 'draft' | 'published' | 'closed' | 'filled'
  applicants: Array<{
    id: string
    name: string
    email: string
    phone: string
    resume?: string
    coverLetter?: string
    appliedDate: Date
    status: 'applied' | 'screening' | 'interviewing' | 'offer' | 'hired' | 'rejected'
    interviewScore?: number
    notes?: string
  }>
  createdBy: string
  createdAt: Date
  updatedAt: Date
}

interface RecruitmentCRUDFormProps {
  jobPosting?: JobPosting | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
}

export interface RecruitmentCRUDFormHandle {
  submit: () => void
}

function emptyJobPosting(): JobPosting {
  const now = new Date()
  return {
    title: "",
    jobRole: "",
    department: "",
    location: "",
    type: "full_time",
    level: "mid",
    description: "",
    requirements: [],
    responsibilities: [],
    salaryRange: {
      min: 0,
      max: 0,
      currency: "GBP",
    },
    benefits: [],
    status: "draft",
    applicants: [],
    createdBy: "",
    createdAt: now,
    updatedAt: now,
  }
}

const RecruitmentCRUDForm = React.forwardRef<RecruitmentCRUDFormHandle, RecruitmentCRUDFormProps>(({
  jobPosting,
  mode,
  onSave
}, ref) => {
  const { state: hrState } = useHR()

  const [formData, setFormData] = useState<JobPosting>(() => emptyJobPosting())

  const [newRequirement, setNewRequirement] = useState('')
  const [newResponsibility, setNewResponsibility] = useState('')
  const [newBenefit, setNewBenefit] = useState('')

  const resolveDepartmentLabel = useCallback(
    (jp: JobPosting & { departmentId?: string; departmentID?: string }) => {
      const direct = String(jp.department || "").trim()
      if (direct) {
        const byId = hrState.departments?.find((d) => d.id === direct)
        if (byId?.name) return byId.name
        const byName = hrState.departments?.find((d) => d.name === direct)
        if (byName?.name) return byName.name
        return direct
      }
      const deptId = String(jp.departmentId || jp.departmentID || "").trim()
      if (!deptId) return ""
      const match = hrState.departments?.find((d) => d.id === deptId)
      return match?.name || deptId
    },
    [hrState.departments],
  )

  // Update form data when jobPosting prop changes
  useEffect(() => {
    if (jobPosting) {
      const jp = jobPosting as JobPosting & {
        role?: string
        employmentType?: JobPosting["type"]
        departmentId?: string
        departmentID?: string
        postedDate?: number
        closingDate?: number
        applicationDeadline?: number | Date
        startDate?: number | Date
      }
      const deadlineRaw = jp.applicationDeadline ?? jp.closingDate
      const startRaw = jp.startDate
      setFormData({
        ...jobPosting,
        jobRole: jp.jobRole ?? jp.role ?? "",
        department: resolveDepartmentLabel(jp),
        type: jp.type ?? jp.employmentType ?? "full_time",
        applicationDeadline: deadlineRaw ? new Date(deadlineRaw) : undefined,
        startDate: startRaw ? new Date(startRaw) : undefined,
        applicants: (jobPosting.applicants || []).map((applicant) => ({
          ...applicant,
          appliedDate: new Date(applicant.appliedDate),
        })),
        createdAt: new Date(jobPosting.createdAt),
        updatedAt: jobPosting.updatedAt ? new Date(jobPosting.updatedAt) : new Date(),
      })
    } else {
      setFormData(emptyJobPosting())
      setNewRequirement("")
      setNewResponsibility("")
      setNewBenefit("")
    }
  }, [jobPosting, resolveDepartmentLabel])

  const handleChange = (field: string, value: any) => {
    if (field.startsWith('salaryRange.')) {
      const salaryField = field.split('.')[1]
      setFormData(prev => ({
        ...prev,
        salaryRange: {
          ...prev.salaryRange,
          [salaryField]: value
        },
        updatedAt: new Date()
      }))
    } else {
      setFormData(prev => ({
        ...prev,
        [field]: value,
        updatedAt: new Date()
      }))
    }
  }

  const addRequirement = () => {
    if (newRequirement.trim()) {
      setFormData(prev => ({
        ...prev,
        requirements: [...prev.requirements, newRequirement.trim()]
      }))
      setNewRequirement('')
    }
  }

  const removeRequirement = (index: number) => {
    setFormData(prev => ({
      ...prev,
      requirements: prev.requirements.filter((_, i) => i !== index)
    }))
  }

  const addResponsibility = () => {
    if (newResponsibility.trim()) {
      setFormData(prev => ({
        ...prev,
        responsibilities: [...prev.responsibilities, newResponsibility.trim()]
      }))
      setNewResponsibility('')
    }
  }

  const removeResponsibility = (index: number) => {
    setFormData(prev => ({
      ...prev,
      responsibilities: prev.responsibilities.filter((_, i) => i !== index)
    }))
  }

  const addBenefit = () => {
    if (newBenefit.trim()) {
      setFormData(prev => ({
        ...prev,
        benefits: [...prev.benefits, newBenefit.trim()]
      }))
      setNewBenefit('')
    }
  }

  const removeBenefit = (index: number) => {
    setFormData(prev => ({
      ...prev,
      benefits: prev.benefits.filter((_, i) => i !== index)
    }))
  }

  const handleSubmit = useCallback(() => {
    const submissionData = {
      ...formData,
      salaryRange: {
        ...formData.salaryRange,
        currency: formData.salaryRange.currency || "GBP",
      },
      applicationDeadline: formData.applicationDeadline?.getTime(),
      startDate: formData.startDate?.getTime(),
      applicants: formData.applicants.map(applicant => ({
        ...applicant,
        appliedDate: applicant.appliedDate.getTime()
      })),
      createdAt: formData.createdAt.getTime(),
      updatedAt: new Date().getTime(),
    }
    onSave(submissionData)
  }, [formData, onSave])

  useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

  const isReadOnly = mode === 'view'

  const roleOptions = useMemo(() => {
    const s = new Set<string>()
    for (const r of hrState.roles || []) {
      if (r.isActive === false) continue
      const n = (r.label || r.name || "").trim()
      if (n) s.add(n)
    }
    const current = (formData.jobRole || "").trim()
    if (current) s.add(current)
    return Array.from(s).sort((a, b) => a.localeCompare(b))
  }, [hrState.roles, formData.jobRole])

  const getDepartmentNameForRole = useCallback(
    (departmentId: string) => {
      const d = hrState.departments?.find((x) => x.id === departmentId)
      return (d?.name || d?.label || "").trim()
    },
    [hrState.departments],
  )

  const findRoleByDisplayName = useCallback(
    (displayName: string) => {
      const t = displayName.trim()
      if (!t) return undefined
      return hrState.roles?.find(
        (r) => r.isActive !== false && (r.label || r.name || "").trim() === t,
      )
    },
    [hrState.roles],
  )

  /** When a department is chosen, role suggestions are limited to roles in that department (plus current value). */
  const filteredRoleOptions = useMemo(() => {
    const dept = (formData.department || "").trim()
    if (!dept) return roleOptions
    const inDept = new Set<string>()
    for (const r of hrState.roles || []) {
      if (r.isActive === false) continue
      const roleName = (r.label || r.name || "").trim()
      if (!roleName) continue
      const roleDept = getDepartmentNameForRole(r.departmentId) || (r.department || "").trim()
      if (roleDept === dept) inDept.add(roleName)
    }
    const current = (formData.jobRole || "").trim()
    const filtered = roleOptions.filter((name) => inDept.has(name) || name === current)
    return filtered.length > 0 ? filtered : roleOptions
  }, [roleOptions, formData.department, formData.jobRole, hrState.roles, getDepartmentNameForRole])

  const departmentOptions = useMemo(() => {
    const names = (hrState.departments || [])
      .filter((d) => d.isActive !== false)
      .map((d) => d.name)
      .filter(Boolean) as string[]
    const s = new Set(names)
    const current = (formData.department || "").trim()
    if (current) s.add(current)
    return Array.from(s).sort((a, b) => a.localeCompare(b))
  }, [hrState.departments, formData.department])

  // Calculate application statistics
  const totalApplicants = formData.applicants.length
  const screeningApplicants = formData.applicants.filter(a => a.status === 'screening').length
  const interviewingApplicants = formData.applicants.filter(a => a.status === 'interviewing').length
  const offerApplicants = formData.applicants.filter(a => a.status === 'offer').length

  const getApplicantStatusColor = (status: string) => {
    switch (status) {
      case 'hired': return 'success'
      case 'offer': return 'info'
      case 'interviewing': return 'primary'
      case 'screening': return 'warning'
      case 'rejected': return 'error'
      default: return 'default'
    }
  }

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
      <Box sx={{ width: '100%' }}>
        <FormSection title="" elevation={0}>
          <Box sx={{ p: { xs: 2, sm: 3 } }}>
            <Grid container spacing={3}>
            <Grid item xs={12} md={4}>
              <TextField
                fullWidth
                label="Job title"
                value={formData.title}
                onChange={(e) => handleChange("title", e.target.value)}
                required
                disabled={isReadOnly}
                placeholder="e.g., Senior Chef, Restaurant Manager"
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Employment type</InputLabel>
                <Select
                  value={formData.type}
                  onChange={(e) => handleChange("type", e.target.value)}
                  label="Employment type"
                >
                  <MenuItem value="full_time">Full time</MenuItem>
                  <MenuItem value="part_time">Part time</MenuItem>
                  <MenuItem value="contract">Contract</MenuItem>
                  <MenuItem value="temporary">Temporary</MenuItem>
                  <MenuItem value="internship">Internship</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Status</InputLabel>
                <Select
                  value={formData.status}
                  onChange={(e) => handleChange("status", e.target.value)}
                  label="Status"
                >
                  <MenuItem value="draft">Draft</MenuItem>
                  <MenuItem value="published">Published</MenuItem>
                  <MenuItem value="closed">Closed</MenuItem>
                  <MenuItem value="filled">Filled</MenuItem>
                </Select>
              </FormControl>
            </Grid>

            {/* Row 2: role, department, experience level */}
            <Grid item xs={12} md={4}>
              <Autocomplete
                freeSolo
                options={filteredRoleOptions}
                value={formData.jobRole ?? ""}
                inputValue={formData.jobRole ?? ""}
                onChange={(_, newValue) => {
                  const nextRole = typeof newValue === "string" ? newValue : ""
                  const matched = findRoleByDisplayName(nextRole)
                  const deptFromRole = matched
                    ? getDepartmentNameForRole(matched.departmentId) || (matched.department || "").trim()
                    : ""
                  setFormData((prev) => ({
                    ...prev,
                    jobRole: nextRole,
                    ...(deptFromRole ? { department: deptFromRole } : {}),
                    updatedAt: new Date(),
                  }))
                }}
                onInputChange={(_, inputValue) => handleChange("jobRole", inputValue)}
                disabled={isReadOnly}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Role"
                    placeholder="Search roles or type a custom title"
                  />
                )}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <Autocomplete
                options={departmentOptions}
                value={formData.department ? formData.department : null}
                onChange={(_, newValue) => {
                  const nextDept = typeof newValue === "string" ? newValue : ""
                  setFormData((prev) => {
                    const roleLabel = (prev.jobRole || "").trim()
                    const matched = findRoleByDisplayName(roleLabel)
                    const roleDept = matched
                      ? getDepartmentNameForRole(matched.departmentId) || (matched.department || "").trim()
                      : ""
                    const clearRole =
                      Boolean(matched) &&
                      Boolean(nextDept.trim()) &&
                      Boolean(roleDept) &&
                      roleDept !== nextDept.trim()
                    return {
                      ...prev,
                      department: nextDept,
                      jobRole: clearRole ? "" : prev.jobRole,
                      updatedAt: new Date(),
                    }
                  })
                }}
                disabled={isReadOnly}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Department"
                    placeholder="Search or select department"
                  />
                )}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Experience level</InputLabel>
                <Select
                  value={formData.level}
                  onChange={(e) => handleChange("level", e.target.value)}
                  label="Experience level"
                >
                  <MenuItem value="entry">Entry level</MenuItem>
                  <MenuItem value="mid">Mid level</MenuItem>
                  <MenuItem value="senior">Senior level</MenuItem>
                  <MenuItem value="executive">Executive</MenuItem>
                </Select>
              </FormControl>
            </Grid>

            {/* Row 3: locations, deadline */}
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Location(s)"
                value={formData.location}
                onChange={(e) => handleChange("location", e.target.value)}
                disabled={isReadOnly}
                placeholder="e.g., London, Remote, Hybrid"
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <DatePicker
                label="Application deadline"
                format="dd/MM/yyyy"
                value={formData.applicationDeadline || null}
                onChange={(date) => handleChange("applicationDeadline", date)}
                disabled={isReadOnly}
                slotProps={{
                  textField: {
                    fullWidth: true,
                  },
                }}
              />
            </Grid>

            {/* Row 4: description */}
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Description"
                multiline
                rows={6}
                value={formData.description}
                onChange={(e) => handleChange("description", e.target.value)}
                disabled={isReadOnly}
                placeholder="Detailed description of the role, company culture, and what makes this opportunity unique..."
              />
            </Grid>

            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Minimum salary"
                type="number"
                value={formData.salaryRange.min}
                onChange={(e) => handleChange('salaryRange.min', Number(e.target.value))}
                disabled={isReadOnly}
                InputProps={{
                  startAdornment: <Typography sx={{ mr: 1 }}>£</Typography>,
                  inputProps: { min: 0 }
                }}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Maximum salary"
                type="number"
                value={formData.salaryRange.max}
                onChange={(e) => handleChange('salaryRange.max', Number(e.target.value))}
                disabled={isReadOnly}
                InputProps={{
                  startAdornment: <Typography sx={{ mr: 1 }}>£</Typography>,
                  inputProps: { min: 0 }
                }}
              />
            </Grid>

            <Grid item xs={12}>
            <Box sx={{ display: "flex", gap: 1, mb: 2, alignItems: "center" }}>
              <TextField
                fullWidth
                label="Add benefit"
                placeholder="e.g. Health insurance, flexible hours — Enter to add"
                value={newBenefit}
                onChange={(e) => setNewBenefit(e.target.value)}
                disabled={isReadOnly}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    addBenefit()
                  }
                }}
                sx={{ flex: 1 }}
              />
              {!isReadOnly && (
                <IconButton
                  onClick={addBenefit}
                  color="primary"
                  aria-label="Add benefit"
                  sx={{ flexShrink: 0 }}
                >
                  <AddIcon />
                </IconButton>
              )}
            </Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              {formData.benefits.map((benefit, index) => (
                <Chip
                  key={index}
                  label={benefit}
                  onDelete={!isReadOnly ? () => removeBenefit(index) : undefined}
                  color="primary"
                  variant="outlined"
                />
              ))}
            </Box>
            </Grid>

            <Grid item xs={12} sm={6}>
              <Box sx={{ display: "flex", gap: 1, mb: 2, alignItems: "center" }}>
                <TextField
                  fullWidth
                  label="Add requirement"
                  placeholder="Enter to add"
                  value={newRequirement}
                  onChange={(e) => setNewRequirement(e.target.value)}
                  disabled={isReadOnly}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      addRequirement()
                    }
                  }}
                  sx={{ flex: 1 }}
                />
                {!isReadOnly && (
                  <IconButton
                    onClick={addRequirement}
                    color="primary"
                    aria-label="Add requirement"
                    sx={{ flexShrink: 0 }}
                  >
                    <AddIcon />
                  </IconButton>
                )}
              </Box>
              <List dense>
                {formData.requirements.map((requirement, index) => (
                  <ListItem
                    key={index}
                    secondaryAction={
                      !isReadOnly && (
                        <IconButton
                          edge="end"
                          size="small"
                          onClick={() => removeRequirement(index)}
                        >
                          <DeleteIcon />
                        </IconButton>
                      )
                    }
                  >
                    <ListItemText primary={requirement} />
                  </ListItem>
                ))}
              </List>
            </Grid>

            <Grid item xs={12} sm={6}>
              <Box sx={{ display: "flex", gap: 1, mb: 2, alignItems: "center" }}>
                <TextField
                  fullWidth
                  label="Add responsibility"
                  placeholder="Enter to add"
                  value={newResponsibility}
                  onChange={(e) => setNewResponsibility(e.target.value)}
                  disabled={isReadOnly}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault()
                      addResponsibility()
                    }
                  }}
                  sx={{ flex: 1 }}
                />
                {!isReadOnly && (
                  <IconButton
                    onClick={addResponsibility}
                    color="primary"
                    aria-label="Add responsibility"
                    sx={{ flexShrink: 0 }}
                  >
                    <AddIcon />
                  </IconButton>
                )}
              </Box>
              <List dense>
                {formData.responsibilities.map((responsibility, index) => (
                  <ListItem
                    key={index}
                    secondaryAction={
                      !isReadOnly && (
                        <IconButton
                          edge="end"
                          size="small"
                          onClick={() => removeResponsibility(index)}
                        >
                          <DeleteIcon />
                        </IconButton>
                      )
                    }
                  >
                    <ListItemText primary={responsibility} />
                  </ListItem>
                ))}
              </List>
            </Grid>

            {mode !== 'create' && formData.applicants.length > 0 && (
              <>
                <Grid item xs={12}>
                  <Divider sx={{ my: 1 }} />
                </Grid>
                <Grid item xs={12}>
                  <Grid container spacing={3} sx={{ mb: 2 }}>
                    <Grid item xs={12} sm={3}>
                      <Card>
                        <CardContent sx={{ textAlign: 'center' }}>
                          <Typography variant="h4" color="primary">
                            {totalApplicants}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            Total Applications
                          </Typography>
                        </CardContent>
                      </Card>
                    </Grid>
                    <Grid item xs={12} sm={3}>
                      <Card>
                        <CardContent sx={{ textAlign: 'center' }}>
                          <Typography variant="h4" color="warning.main">
                            {screeningApplicants}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            In Screening
                          </Typography>
                        </CardContent>
                      </Card>
                    </Grid>
                    <Grid item xs={12} sm={3}>
                      <Card>
                        <CardContent sx={{ textAlign: 'center' }}>
                          <Typography variant="h4" color="info.main">
                            {interviewingApplicants}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            Interviewing
                          </Typography>
                        </CardContent>
                      </Card>
                    </Grid>
                    <Grid item xs={12} sm={3}>
                      <Card>
                        <CardContent sx={{ textAlign: 'center' }}>
                          <Typography variant="h4" color="success.main">
                            {offerApplicants}
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            Offers Extended
                          </Typography>
                        </CardContent>
                      </Card>
                    </Grid>
                  </Grid>
                </Grid>
                <Grid item xs={12}>
                  <Paper variant="outlined" sx={{ p: 2 }}>
                    <List dense disablePadding>
                      {formData.applicants.slice(0, 10).map((applicant) => (
                        <ListItem key={applicant.id} divider>
                          <Avatar sx={{ mr: 2 }}>
                            {applicant.name.charAt(0)}
                          </Avatar>
                          <ListItemText
                            primary={applicant.name}
                            secondary={
                              <Box>
                                <Typography variant="body2" color="text.secondary">
                                  {applicant.email} | Applied:{" "}
                                  {format(new Date(applicant.appliedDate), "dd/MM/yyyy")}
                                </Typography>
                                {applicant.interviewScore && (
                                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}>
                                    <Typography variant="body2">Interview Score:</Typography>
                                    <Rating value={applicant.interviewScore} readOnly size="small" />
                                  </Box>
                                )}
                              </Box>
                            }
                          />
                          <Chip
                            label={applicant.status.replace('_', ' ').toUpperCase()}
                            color={getApplicantStatusColor(applicant.status) as any}
                            size="small"
                          />
                        </ListItem>
                      ))}
                    </List>
                  </Paper>
                </Grid>
              </>
            )}
            </Grid>
          </Box>
        </FormSection>
      </Box>
    </LocalizationProvider>
  )
})

export default RecruitmentCRUDForm
