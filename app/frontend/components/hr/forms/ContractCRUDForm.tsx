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
  Chip,
  Paper,
  Switch,
  FormControlLabel,
  Avatar,
  Tabs,
  Tab,
} from '@mui/material'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns'
import {
  Assignment as AssignmentIcon,
  AttachMoney as AttachMoneyIcon,
  Schedule as ScheduleIcon,
} from '@mui/icons-material'
import FormSection from '../../reusable/FormSection'
import DateSelectField from '../../reusable/DateSelectField'
import { useHR } from '../../../../backend/context/HRContext'
import {
  buildSignedContractHtml,
  formatContractStatusLabel,
  getContractStatusChipColor,
  normalizeContractStatus,
} from '../../../utils/contractStatus'

type ContractTerms = {
  confidentiality: boolean
  nonCompete: boolean
  nonCompetePeriod?: number
  intellectualProperty: boolean
}

type WorkingHours = {
  hoursPerWeek: number
  flexibleHours: boolean
  remoteWork: boolean
  remoteWorkDays?: number
}

type Compensation = {
  salaryType: 'hourly' | 'annual'
  amount: number
  currency: string
  payFrequency: 'weekly' | 'monthly'
  overtime: {
    eligible: boolean
    rate?: number
  }
}

const DEFAULT_TERMS: ContractTerms = {
  confidentiality: true,
  nonCompete: false,
  intellectualProperty: true,
}

function normalizeContractTerms(terms: unknown): ContractTerms {
  if (terms && typeof terms === 'object' && !Array.isArray(terms)) {
    const t = terms as Record<string, unknown>
    return {
      confidentiality: t.confidentiality !== false,
      nonCompete: Boolean(t.nonCompete),
      intellectualProperty: t.intellectualProperty !== false,
      nonCompetePeriod: typeof t.nonCompetePeriod === 'number' ? t.nonCompetePeriod : undefined,
    }
  }
  return { ...DEFAULT_TERMS }
}

function normalizeWorkingHours(workingHours: unknown, contract: Record<string, unknown>): WorkingHours {
  const src =
    workingHours && typeof workingHours === 'object' && !Array.isArray(workingHours)
      ? (workingHours as Record<string, unknown>)
      : {}
  return {
    hoursPerWeek: Number(src.hoursPerWeek ?? contract.hoursPerWeek ?? 40) || 40,
    flexibleHours: Boolean(src.flexibleHours),
    remoteWork: Boolean(src.remoteWork),
    remoteWorkDays: typeof src.remoteWorkDays === 'number' ? src.remoteWorkDays : 0,
  }
}

function normalizeCompensation(compensation: unknown, contract: Record<string, unknown>): Compensation {
  const src =
    compensation && typeof compensation === 'object' && !Array.isArray(compensation)
      ? (compensation as Record<string, unknown>)
      : {}
  const overtimeSrc =
    src.overtime && typeof src.overtime === 'object' && !Array.isArray(src.overtime)
      ? (src.overtime as Record<string, unknown>)
      : {}
  return {
    salaryType: src.salaryType === 'hourly' ? 'hourly' : 'annual',
    amount: Number(src.amount ?? contract.salary ?? 0) || 0,
    currency: String(src.currency ?? 'GBP'),
    payFrequency: src.payFrequency === 'weekly' ? 'weekly' : 'monthly',
    overtime: {
      eligible: overtimeSrc.eligible !== false,
      rate: typeof overtimeSrc.rate === 'number' ? overtimeSrc.rate : 1.5,
    },
  }
}

const CONTRACT_TYPE_LABELS: Record<string, string> = {
  permanent: 'Permanent Contract',
  fixed_term: 'Fixed Term Contract',
  zero_hours: 'Zero Hours Contract',
  apprentice: 'Apprenticeship Contract',
  contractor: 'Contractor Agreement',
}

function buildDefaultContractTitle(
  employeeId: string,
  contractType: string,
  employees: { id: string; firstName?: string; lastName?: string; name?: string; fullName?: string; employeeName?: string }[] | undefined,
): string {
  const emp = employees?.find((e) => e.id === employeeId)
  const name =
    (emp && `${emp.firstName || ''} ${emp.lastName || ''}`.trim()) ||
    emp?.name ||
    emp?.fullName ||
    emp?.employeeName ||
    'Employee'
  const typeLabel = CONTRACT_TYPE_LABELS[contractType] || contractType
  return `${name} — ${typeLabel}`
}

interface Contract {
  id?: string
  employeeId: string
  contractType: 'permanent' | 'fixed_term' | 'zero_hours' | 'apprentice' | 'contractor'
  /** Persisted display title (not edited in UI; optional default from employee + type). */
  contractTitle?: string
  startDate: Date
  endDate?: Date
  probationPeriod: number // in months
  noticePeriod: number // in weeks
  workingHours: WorkingHours
  compensation: Compensation
  benefits: string[]
  terms: ContractTerms
  status: 'draft' | 'sent' | 'signed'
  signedDate?: Date
  terminationDate?: Date
  terminationReason?: string
  renewalDate?: Date
  notes?: string
  createdBy: string
  createdAt: Date
  updatedAt: Date
}

interface ContractCRUDFormProps {
  contract?: Contract | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
}

export interface ContractCRUDFormHandle {
  submit: () => void
}

const ContractCRUDForm = React.forwardRef<ContractCRUDFormHandle, ContractCRUDFormProps>(({
  contract,
  mode,
  onSave
}, ref) => {
  const { state: hrState } = useHR()
  const [contractPreviewTab, setContractPreviewTab] = useState(0)

  const [formData, setFormData] = useState<Contract>({
    employeeId: '',
    contractType: 'permanent',
    contractTitle: '',
    startDate: new Date(),
    probationPeriod: 6,
    noticePeriod: 4,
    workingHours: {
      hoursPerWeek: 40,
      flexibleHours: false,
      remoteWork: false,
    },
    compensation: {
      salaryType: 'annual',
      amount: 0,
      currency: 'GBP',
      payFrequency: 'monthly',
      overtime: {
        eligible: true,
      }
    },
    benefits: [],
    terms: { ...DEFAULT_TERMS },
    status: 'draft',
    terminationReason: '',
    createdBy: '',
    createdAt: new Date(),
    updatedAt: new Date(),
  })

  // Update form data when contract prop changes
  useEffect(() => {
    if (contract) {
      const raw = contract as unknown as Record<string, unknown>
      // Handle both form interface and backend interface
      const formDataUpdate: Contract = {
        // Basic fields
        id: contract.id,
        employeeId: contract.employeeId || '',
        contractType: contract.contractType || (contract as any).type || 'permanent',
        contractTitle:
          (contract as any).contractTitle?.trim?.() ||
          (contract as any).title?.trim?.() ||
          '',
        
        // Dates - handle both Date objects and timestamps
        startDate: contract.startDate 
          ? (contract.startDate instanceof Date ? contract.startDate : new Date(contract.startDate))
          : new Date(),
        endDate: contract.endDate 
          ? (contract.endDate instanceof Date ? contract.endDate : new Date(contract.endDate))
          : undefined,
        signedDate: contract.signedDate 
          ? (contract.signedDate instanceof Date ? contract.signedDate : new Date(contract.signedDate))
          : undefined,
        terminationDate: contract.terminationDate 
          ? (contract.terminationDate instanceof Date ? contract.terminationDate : new Date(contract.terminationDate))
          : undefined,
        renewalDate: contract.renewalDate 
          ? (contract.renewalDate instanceof Date ? contract.renewalDate : new Date(contract.renewalDate))
          : undefined,
        
        // Probation and notice
        probationPeriod: contract.probationPeriod || (contract as any).probationPeriod || 6,
        noticePeriod: contract.noticePeriod || 4,
        
        workingHours: normalizeWorkingHours(contract.workingHours, raw),
        compensation: normalizeCompensation(contract.compensation, raw),
        benefits: Array.isArray(contract.benefits) ? contract.benefits : [],
        terms: normalizeContractTerms(contract.terms),
        
        // Status
        status: normalizeContractStatus(
          contract.status || (contract as any).status,
          typeof contract.signedDate === 'number'
            ? contract.signedDate
            : contract.signedDate instanceof Date
              ? contract.signedDate.getTime()
              : (contract as any).signedDate,
        ) as Contract['status'],
        
        // Other fields
        notes: contract.notes || (contract as any).notes || '',
        terminationReason: (contract as any).terminationReason || '',
        createdBy: contract.createdBy || (contract as any).createdBy || '',
        createdAt: contract.createdAt 
          ? (contract.createdAt instanceof Date ? contract.createdAt : new Date(contract.createdAt))
          : new Date(),
        updatedAt: contract.updatedAt 
          ? (contract.updatedAt instanceof Date ? contract.updatedAt : new Date(contract.updatedAt))
          : new Date(),
      }
      
      setFormData(formDataUpdate)
    } else {
      // Reset to default when no contract
      setFormData({
        employeeId: '',
        contractType: 'permanent',
        contractTitle: '',
        startDate: new Date(),
        endDate: undefined,
        probationPeriod: 6,
        noticePeriod: 4,
        workingHours: {
          hoursPerWeek: 40,
          flexibleHours: false,
          remoteWork: false,
        },
        compensation: {
          salaryType: 'annual',
          amount: 0,
          currency: 'GBP',
          payFrequency: 'monthly',
          overtime: {
            eligible: true,
          }
        },
        benefits: [],
        terms: { ...DEFAULT_TERMS },
        status: 'draft',
        terminationReason: '',
        createdBy: '',
        createdAt: new Date(),
        updatedAt: new Date(),
      })
    }
  }, [contract])

  useEffect(() => {
    if (mode === 'view') setContractPreviewTab(0)
  }, [contract?.id, mode])

  const handleChange = (field: string, value: any) => {
    if (field.startsWith('workingHours.')) {
      const workingHoursField = field.split('.')[1]
      setFormData(prev => ({
        ...prev,
        workingHours: {
          ...prev.workingHours,
          [workingHoursField]: value
        },
        updatedAt: new Date()
      }))
    } else if (field.startsWith('compensation.')) {
      const compensationField = field.split('.')[1]
      if (field.startsWith('compensation.overtime.')) {
        const overtimeField = field.split('.')[2]
        setFormData(prev => ({
          ...prev,
          compensation: {
            ...prev.compensation,
            overtime: {
              ...prev.compensation.overtime,
              [overtimeField]: value
            }
          },
          updatedAt: new Date()
        }))
      } else {
        setFormData(prev => ({
          ...prev,
          compensation: {
            ...prev.compensation,
            [compensationField]: value
          },
          updatedAt: new Date()
        }))
      }
    } else if (field.startsWith('terms.')) {
      const termsField = field.split('.')[1]
      setFormData(prev => ({
        ...prev,
        terms: {
          ...prev.terms,
          [termsField]: value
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

  const handleSubmit = useCallback(() => {
    // Ensure employeeId is included and not empty
    if (!formData.employeeId) {
      console.error("ContractCRUDForm - employeeId is required but not set")
      alert("Please select an employee")
      return
    }
    
    const contractTitle =
      (formData.contractTitle && String(formData.contractTitle).trim()) ||
      buildDefaultContractTitle(formData.employeeId, formData.contractType, hrState.employees)

    const submissionData = {
      ...formData,
      contractTitle,
      // Explicitly ensure employeeId is included
      employeeId: formData.employeeId,
      startDate: formData.startDate.getTime(),
      endDate: formData.endDate?.getTime(),
      signedDate: formData.signedDate?.getTime(),
      terminationDate: formData.terminationDate?.getTime(),
      renewalDate: formData.renewalDate?.getTime(),
      createdAt: formData.createdAt.getTime(),
      updatedAt: new Date().getTime(),
    }
    
    onSave(submissionData)
  }, [formData, hrState.employees, onSave])

  useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

  const isReadOnly = mode === 'view'

  // Get selected employee details
  const selectedEmployee = hrState.employees?.find(emp => emp.id === formData.employeeId)

  const getEmployeeFullName = (employee?: any) => {
    if (!employee) return ''
    return `${employee.firstName || ''} ${employee.lastName || ''}`.trim()
      || employee.name
      || employee.fullName
      || employee.employeeName
      || ''
  }

  const getEmployeeDepartmentName = (employee?: any) => {
    if (!employee) return ''
    const departmentValue = employee.departmentId || employee.departmentID || employee.department || ''
    const department = hrState.departments?.find(
      (item) => item.id === departmentValue || item.name === departmentValue,
    )
    return department?.name || employee.department || departmentValue || ''
  }

  const getContractTypeLabel = (type: string) => CONTRACT_TYPE_LABELS[type] || type

  const contractRecord = contract as (Contract & {
    bodyHtml?: string
    originalBodyHtml?: string
    signedBodyHtml?: string
    signedDate?: number | Date
  }) | null

  const renderContractHtmlPreview = (html: string) => {
    if (!html?.trim()) {
      return (
        <Typography variant="body2" color="text.secondary">
          No contract content available.
        </Typography>
      )
    }
    return (
      <Box
        sx={{
          border: 1,
          borderColor: 'divider',
          borderRadius: 1,
          p: 2,
          maxHeight: '70vh',
          overflow: 'auto',
          bgcolor: 'background.paper',
          '& img': { maxWidth: '100%', height: 'auto' },
          '& table': { width: '100%', borderCollapse: 'collapse' },
        }}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    )
  }

  if (mode === 'view') {
    const raw = contractRecord as Record<string, unknown> | null
    const signedDateRaw = raw?.signedDate
    const signedDateMs =
      typeof signedDateRaw === 'number'
        ? signedDateRaw
        : signedDateRaw instanceof Date
          ? signedDateRaw.getTime()
          : undefined
    const normalizedStatus = normalizeContractStatus(
      String(raw?.status || formData.status),
      signedDateMs,
    )
    const isSigned = normalizedStatus === 'signed'
    const bodyHtml = String(raw?.bodyHtml || '')
    const originalHtml = String(raw?.originalBodyHtml || bodyHtml)
    const signedHtml =
      String(raw?.signedBodyHtml || '') ||
      (isSigned ? buildSignedContractHtml(bodyHtml || originalHtml, signedDateMs) : '')

    return (
      <Box sx={{ width: '100%' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
          <Chip
            size="small"
            label={formatContractStatusLabel(String(raw?.status), signedDateMs)}
            color={getContractStatusChipColor(String(raw?.status), signedDateMs)}
          />
          {signedDateMs ? (
            <Typography variant="caption" color="text.secondary">
              Signed {new Date(signedDateMs).toLocaleString('en-GB')}
            </Typography>
          ) : null}
        </Box>
        {isSigned ? (
          <>
            <Tabs
              value={contractPreviewTab}
              onChange={(_, value) => setContractPreviewTab(value)}
              sx={{ mb: 2, borderBottom: 1, borderColor: 'divider' }}
            >
              <Tab label="Original contract" />
              <Tab label="Signed contract" />
            </Tabs>
            {contractPreviewTab === 0
              ? renderContractHtmlPreview(originalHtml)
              : renderContractHtmlPreview(signedHtml)}
          </>
        ) : (
          renderContractHtmlPreview(bodyHtml || originalHtml)
        )}
      </Box>
    )
  }

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <Box sx={{ width: '100%' }}>
        <FormSection 
          title="Contract Information" 
          icon={<AssignmentIcon />}
        >
          <Grid container spacing={3}>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth required disabled={isReadOnly}>
                <InputLabel>Employee</InputLabel>
                <Select
                  value={formData.employeeId}
                  onChange={(e) => handleChange('employeeId', e.target.value)}
                  label="Employee"
                >
                  <MenuItem value="">
                    <em>Select an employee</em>
                  </MenuItem>
                  {hrState.employees?.map((employee) => (
                    <MenuItem key={employee.id} value={employee.id}>
                      {getEmployeeFullName(employee) || 'Unnamed Employee'} - {getEmployeeDepartmentName(employee) || 'No department'}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth required disabled={isReadOnly}>
                <InputLabel>Contract Type</InputLabel>
                <Select
                  value={formData.contractType}
                  onChange={(e) => handleChange('contractType', e.target.value)}
                  label="Contract Type"
                >
                  <MenuItem value="permanent">Permanent Contract</MenuItem>
                  <MenuItem value="fixed_term">Fixed Term Contract</MenuItem>
                  <MenuItem value="zero_hours">Zero Hours Contract</MenuItem>
                  <MenuItem value="apprentice">Apprenticeship Contract</MenuItem>
                  <MenuItem value="contractor">Contractor Agreement</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={4}>
              <DateSelectField
                label="Start Date"
                value={formData.startDate}
                onChange={(date) => handleChange('startDate', date ?? new Date())}
                disabled={isReadOnly}
                required
              />
            </Grid>
            {formData.contractType === 'fixed_term' && (
              <Grid item xs={12} sm={4}>
                <DateSelectField
                  label="End Date"
                  value={formData.endDate ?? null}
                  onChange={(date) => handleChange('endDate', date ?? undefined)}
                  disabled={isReadOnly}
                  required={formData.contractType === 'fixed_term'}
                />
              </Grid>
            )}
            <Grid item xs={12} sm={4}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Status</InputLabel>
                <Select
                  value={formData.status}
                  onChange={(e) => handleChange('status', e.target.value)}
                  label="Status"
                >
                  <MenuItem value="draft">Draft</MenuItem>
                  <MenuItem value="sent">Sent</MenuItem>
                  <MenuItem value="signed">Signed</MenuItem>
                </Select>
              </FormControl>
            </Grid>
          </Grid>

          {selectedEmployee && (
            <Paper sx={{ mt: 3, p: 2, bgcolor: 'grey.50' }}>
              <Typography variant="h6" gutterBottom>
                Employee Information
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <Avatar
                  src={selectedEmployee.photo}
                  sx={{ width: 48, height: 48 }}
                >
                  {selectedEmployee.firstName?.charAt(0)}{selectedEmployee.lastName?.charAt(0)}
                </Avatar>
                <Box>
                  <Typography variant="body1">
                    <strong>{getEmployeeFullName(selectedEmployee) || 'Unnamed Employee'}</strong>
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {selectedEmployee.position || selectedEmployee.jobTitle || 'Employee'} - {getEmployeeDepartmentName(selectedEmployee) || 'No department'}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {selectedEmployee.email}
                  </Typography>
                </Box>
              </Box>
            </Paper>
          )}
        </FormSection>

        <FormSection 
          title="Working Arrangements" 
          icon={<ScheduleIcon />}
        >
          <Grid container spacing={3}>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Hours Per Week"
                type="number"
                value={formData.workingHours.hoursPerWeek}
                onChange={(e) => handleChange('workingHours.hoursPerWeek', Number(e.target.value))}
                disabled={isReadOnly}
                InputProps={{
                  inputProps: { min: 0, max: 168, step: 0.5 }
                }}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <FormControlLabel
                control={
                  <Switch
                    checked={formData.workingHours.flexibleHours}
                    onChange={(e) => handleChange('workingHours.flexibleHours', e.target.checked)}
                    disabled={isReadOnly}
                  />
                }
                label="Flexible Hours"
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <FormControlLabel
                control={
                  <Switch
                    checked={formData.workingHours.remoteWork}
                    onChange={(e) => handleChange('workingHours.remoteWork', e.target.checked)}
                    disabled={isReadOnly}
                  />
                }
                label="Remote Work Allowed"
              />
            </Grid>
            {formData.workingHours.remoteWork && (
              <Grid item xs={12} sm={4}>
                <TextField
                  fullWidth
                  label="Remote Work Days Per Week"
                  type="number"
                  value={formData.workingHours.remoteWorkDays || 0}
                  onChange={(e) => handleChange('workingHours.remoteWorkDays', Number(e.target.value))}
                  disabled={isReadOnly}
                  InputProps={{
                    inputProps: { min: 0, max: 7 }
                  }}
                />
              </Grid>
            )}
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Probation Period (months)"
                type="number"
                value={formData.probationPeriod}
                onChange={(e) => handleChange('probationPeriod', Number(e.target.value))}
                disabled={isReadOnly}
                InputProps={{
                  inputProps: { min: 0, max: 24 }
                }}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField
                fullWidth
                label="Notice Period (weeks)"
                type="number"
                value={formData.noticePeriod}
                onChange={(e) => handleChange('noticePeriod', Number(e.target.value))}
                disabled={isReadOnly}
                InputProps={{
                  inputProps: { min: 1, max: 52 }
                }}
              />
            </Grid>
          </Grid>
        </FormSection>

        <FormSection 
          title="Compensation" 
          icon={<AttachMoneyIcon />}
        >
          <Grid container spacing={3}>
            <Grid item xs={12} sm={3}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Salary Type</InputLabel>
                <Select
                  value={formData.compensation.salaryType}
                  onChange={(e) => handleChange('compensation.salaryType', e.target.value)}
                  label="Salary Type"
                >
                  <MenuItem value="hourly">Hourly Rate</MenuItem>
                  <MenuItem value="annual">Annual Salary</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={3}>
              <TextField
                fullWidth
                label={formData.compensation.salaryType === 'hourly' ? 'Hourly Rate' : 'Annual Salary'}
                type="number"
                value={formData.compensation.amount}
                onChange={(e) => handleChange('compensation.amount', Number(e.target.value))}
                disabled={isReadOnly}
                InputProps={{
                  startAdornment: <Typography sx={{ mr: 1 }}>£</Typography>,
                  inputProps: { min: 0, step: 0.01 }
                }}
              />
            </Grid>
            <Grid item xs={12} sm={3}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Currency</InputLabel>
                <Select
                  value={formData.compensation.currency}
                  onChange={(e) => handleChange('compensation.currency', e.target.value)}
                  label="Currency"
                >
                  <MenuItem value="GBP">GBP (£)</MenuItem>
                  <MenuItem value="USD">USD ($)</MenuItem>
                  <MenuItem value="EUR">EUR (€)</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={3}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Pay Frequency</InputLabel>
                <Select
                  value={formData.compensation.payFrequency}
                  onChange={(e) => handleChange('compensation.payFrequency', e.target.value)}
                  label="Pay Frequency"
                >
                  <MenuItem value="weekly">Weekly</MenuItem>
                  <MenuItem value="monthly">Monthly</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControlLabel
                control={
                  <Switch
                    checked={formData.compensation.overtime.eligible}
                    onChange={(e) => handleChange('compensation.overtime.eligible', e.target.checked)}
                    disabled={isReadOnly}
                  />
                }
                label="Eligible for Overtime"
              />
            </Grid>
            {formData.compensation.overtime.eligible && (
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Overtime Rate Multiplier"
                  type="number"
                  value={formData.compensation.overtime.rate || 1.5}
                  onChange={(e) => handleChange('compensation.overtime.rate', Number(e.target.value))}
                  disabled={isReadOnly}
                  InputProps={{
                    inputProps: { min: 1, max: 3, step: 0.1 }
                  }}
                  helperText="e.g., 1.5 for time and a half"
                />
              </Grid>
            )}
          </Grid>
        </FormSection>

        <FormSection 
          title="Terms & Conditions" 
        >
          <Grid container spacing={3}>
            <Grid item xs={12} sm={4}>
              <FormControlLabel
                control={
                  <Switch
                    checked={formData.terms.confidentiality}
                    onChange={(e) => handleChange('terms.confidentiality', e.target.checked)}
                    disabled={isReadOnly}
                  />
                }
                label="Confidentiality Agreement"
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <FormControlLabel
                control={
                  <Switch
                    checked={formData.terms.nonCompete}
                    onChange={(e) => handleChange('terms.nonCompete', e.target.checked)}
                    disabled={isReadOnly}
                  />
                }
                label="Non-Compete Clause"
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <FormControlLabel
                control={
                  <Switch
                    checked={formData.terms.intellectualProperty}
                    onChange={(e) => handleChange('terms.intellectualProperty', e.target.checked)}
                    disabled={isReadOnly}
                  />
                }
                label="Intellectual Property Rights"
              />
            </Grid>
            {formData.terms.nonCompete && (
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Non-Compete Period (months)"
                  type="number"
                  value={formData.terms.nonCompetePeriod || 6}
                  onChange={(e) => handleChange('terms.nonCompetePeriod', Number(e.target.value))}
                  disabled={isReadOnly}
                  InputProps={{
                    inputProps: { min: 1, max: 24 }
                  }}
                />
              </Grid>
            )}
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Additional Notes"
                multiline
                rows={4}
                value={formData.notes || ''}
                onChange={(e) => handleChange('notes', e.target.value)}
                disabled={isReadOnly}
                placeholder="Any additional contract terms or notes..."
              />
            </Grid>
          </Grid>
        </FormSection>

        {false && formData.status === 'terminated' && (
          <FormSection 
            title="Termination Details" 
          >
            <Grid container spacing={3}>
              <Grid item xs={12} sm={6}>
                <DateSelectField
                  label="Termination Date"
                  value={formData.terminationDate ?? null}
                  onChange={(date) => handleChange('terminationDate', date ?? undefined)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Termination Reason"
                  multiline
                  rows={3}
                  value={formData.terminationReason || ''}
                  onChange={(e) => handleChange('terminationReason', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Reason for contract termination..."
                />
              </Grid>
            </Grid>
          </FormSection>
        )}

        <Paper sx={{ mt: 3, p: 2, bgcolor: 'info.50' }}>
          <Typography variant="h6" gutterBottom>
            Contract Summary
          </Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} sm={6}>
              <Typography variant="body2">
                <strong>Contract Type:</strong> {getContractTypeLabel(formData.contractType)}
              </Typography>
              <Typography variant="body2">
                <strong>Duration:</strong> {formData.contractType === 'permanent' ? 'Permanent' : 
                  formData.endDate ? `Until ${formData.endDate.toLocaleDateString()}` : 'Ongoing'}
              </Typography>
              <Typography variant="body2">
                <strong>Working Hours:</strong> {formData.workingHours.hoursPerWeek} hours/week
                {formData.workingHours.flexibleHours && ' (Flexible)'}
                {formData.workingHours.remoteWork && ` (${formData.workingHours.remoteWorkDays || 0} remote days)`}
              </Typography>
            </Grid>
            <Grid item xs={12} sm={6}>
              <Typography variant="body2">
                <strong>Compensation:</strong> £{formData.compensation.amount.toLocaleString()} 
                {formData.compensation.salaryType === 'hourly' ? '/hour' : '/year'} 
                ({formData.compensation.payFrequency})
              </Typography>
              <Typography variant="body2">
                <strong>Probation:</strong> {formData.probationPeriod} months
              </Typography>
              <Typography variant="body2">
                <strong>Notice Period:</strong> {formData.noticePeriod} weeks
              </Typography>
            </Grid>
          </Grid>
          <Box sx={{ mt: 2 }}>
            <Chip
              label={formatContractStatusLabel(formData.status)}
              color={getContractStatusChipColor(formData.status)}
              size="small"
            />
          </Box>
        </Paper>

        {!isReadOnly && (
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2, mt: 2 }}>
            <button
              type="button"
              onClick={handleSubmit}
              style={{
                padding: '12px 24px',
                backgroundColor: '#1976d2',
                color: 'white',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer',
                fontSize: '14px',
                fontWeight: 500,
              }}
            >
              {mode === 'edit' ? 'Update Contract' : 'Create Contract'}
            </button>
          </Box>
        )}
      </Box>
    </LocalizationProvider>
  )
})

export default ContractCRUDForm
