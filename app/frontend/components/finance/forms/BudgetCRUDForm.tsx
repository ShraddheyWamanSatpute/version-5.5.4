"use client"

import React, { useState, useEffect, useImperativeHandle, forwardRef, useCallback, useRef } from 'react'
import {
  Box,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  Typography,
  InputAdornment,
  LinearProgress,
  Chip,
  Tabs,
  Tab,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material'
import FormSection from '../../reusable/FormSection'
import type { Budget } from '../../../../backend/interfaces/Finance'
import EmptyStateCard from '../../reusable/EmptyStateCard'
import AltStatsSection from '../../reusable/AltStatsSection'
import { History as HistoryIcon } from '@mui/icons-material'
import DateSelectField from '../../reusable/DateSelectField'
import { dateStringToDate, dateToDateString } from '../../../pages/finance/financeUi'

interface BudgetCRUDFormProps {
  budget?: Budget | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
}

export interface BudgetCRUDFormRef {
  submit: () => void | Promise<void>
}

const numberNoSpinnersSx = {
  "& input[type=number]": { MozAppearance: "textfield" },
  "& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button": {
    WebkitAppearance: "none",
    margin: 0,
  },
} as const

function parseMoneyInput(value: string): number {
  const trimmed = value.trim()
  if (trimmed === "") return 0
  const n = parseFloat(trimmed)
  return Number.isFinite(n) ? n : 0
}

function moneyFieldValue(amount: number): string {
  return amount === 0 ? "" : String(amount)
}

interface TabPanelProps {
  children?: React.ReactNode
  index: number
  value: number
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props
  return (
    <div role="tabpanel" hidden={value !== index} id={`budget-form-tabpanel-${index}`} {...other}>
      {value === index ? <Box sx={{ pt: 2 }}>{children}</Box> : null}
    </div>
  )
}

function formatStatusLabel(status: string): string {
  return String(status || "")
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
}

function statusChipColor(status: string): "error" | "warning" | "success" | "default" {
  if (status === "over-budget") return "error"
  if (status === "near-limit" || status === "on-track") return "warning"
  if (status === "under-budget") return "success"
  return "default"
}

const BudgetCRUDForm = forwardRef<BudgetCRUDFormRef, BudgetCRUDFormProps>(({
  budget,
  mode,
  onSave
}, ref) => {
  const [tabValue, setTabValue] = useState(0)
  const [formData, setFormData] = useState({
    name: '',
    budgetType: 'custom' as 'total labour' | 'salaried labour' | 'hourly labour' | 'freelance' | 'stock purchasing' | 'stock holding' | 'custom',
    period_type: 'monthly' as 'weekly' | 'bi-weekly' | 'monthly' | 'quarterly' | 'yearly',
    period_start: new Date().toISOString().split('T')[0],
    budgeted: 0,
    actual: 0,
  })
  const [isCalculatingActual, setIsCalculatingActual] = useState(false)

  const calculatePeriodEnd = (startDate: string, periodType: string): string => {
    const start = new Date(startDate)
    const end = new Date(start)

    switch (periodType) {
      case 'weekly':
        end.setDate(end.getDate() + 7)
        break
      case 'bi-weekly':
        end.setDate(end.getDate() + 14)
        break
      case 'monthly':
        end.setMonth(end.getMonth() + 1)
        break
      case 'quarterly':
        end.setMonth(end.getMonth() + 3)
        break
      case 'yearly':
        end.setFullYear(end.getFullYear() + 1)
        break
      default:
        end.setMonth(end.getMonth() + 1)
    }

    return end.toISOString().split('T')[0]
  }

  useEffect(() => {
    if (budget) {
      let validPeriodType: 'weekly' | 'bi-weekly' | 'monthly' | 'quarterly' | 'yearly' = 'monthly'
      if (budget.period_type) {
        validPeriodType = ['weekly', 'bi-weekly', 'monthly', 'quarterly', 'yearly'].includes(budget.period_type as string)
          ? (budget.period_type as 'weekly' | 'bi-weekly' | 'monthly' | 'quarterly' | 'yearly')
          : 'monthly'
      } else if (budget.period) {
        const periodLower = budget.period.toLowerCase()
        if (periodLower.includes('week')) {
          validPeriodType = periodLower.includes('bi') ? 'bi-weekly' : 'weekly'
        } else if (periodLower.includes('month')) {
          validPeriodType = 'monthly'
        } else if (periodLower.includes('quarter')) {
          validPeriodType = 'quarterly'
        } else if (periodLower.includes('year')) {
          validPeriodType = 'yearly'
        }
      }

      const validBudgetType: 'total labour' | 'salaried labour' | 'hourly labour' | 'freelance' | 'stock purchasing' | 'stock holding' | 'custom' =
        budget.budgetType && ['total labour', 'salaried labour', 'hourly labour', 'freelance', 'stock purchasing', 'stock holding', 'custom'].includes(budget.budgetType as string)
          ? (budget.budgetType as 'total labour' | 'salaried labour' | 'hourly labour' | 'freelance' | 'stock purchasing' | 'stock holding' | 'custom')
          : 'custom'

      setFormData({
        name: budget.name || budget.category || 'Unnamed Budget',
        budgetType: validBudgetType,
        period_type: validPeriodType,
        period_start: budget.period_start || new Date().toISOString().split('T')[0],
        budgeted: budget.budgeted || 0,
        actual: budget.actual || 0,
      })
    }
    setTabValue(0)
  }, [budget])

  const calculateActualFromData = useCallback(async (
    budgetType: string,
    _periodStart: string,
    _periodEnd: string
  ): Promise<number> => {
    switch (budgetType) {
      case 'custom':
      default:
        return formData.actual
    }
  }, [formData.actual])

  const prevBudgetTypeRef = useRef<string>(formData.budgetType)
  const prevPeriodRef = useRef<string>(`${formData.period_start}-${formData.period_type}`)

  useEffect(() => {
    const currentPeriod = `${formData.period_start}-${formData.period_type}`
    const budgetTypeChanged = prevBudgetTypeRef.current !== formData.budgetType
    const periodChanged = prevPeriodRef.current !== currentPeriod

    if (formData.budgetType !== 'custom' && formData.period_start && (budgetTypeChanged || periodChanged)) {
      setIsCalculatingActual(true)
      const periodEnd = calculatePeriodEnd(formData.period_start, formData.period_type)
      calculateActualFromData(formData.budgetType, formData.period_start, periodEnd)
        .then((calculatedActual) => {
          setFormData((prev) => ({
            ...prev,
            actual: calculatedActual,
          }))
        })
        .catch((error) => {
          console.error('Error calculating actual spent:', error)
        })
        .finally(() => {
          setIsCalculatingActual(false)
        })
    }

    prevBudgetTypeRef.current = formData.budgetType
    prevPeriodRef.current = currentPeriod
  }, [formData.budgetType, formData.period_type, formData.period_start, calculateActualFromData])

  const handleChange = (field: string, value: unknown) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }))
  }

  const submit = useCallback(() => {
    const budgeted = parseFloat(String(formData.budgeted)) || 0
    const actual = parseFloat(String(formData.actual)) || 0
    const remaining = budgeted - actual
    const percentage = budgeted > 0 ? (actual / budgeted) * 100 : 0
    const period_end = calculatePeriodEnd(formData.period_start, formData.period_type)
    const periodString = `${formData.period_type.charAt(0).toUpperCase() + formData.period_type.slice(1)} (${formData.period_start} to ${period_end})`

    onSave({
      name: formData.name,
      budgetType: formData.budgetType,
      period_type: formData.period_type,
      period_start: formData.period_start,
      period_end,
      period: periodString,
      budgeted,
      actual,
      remaining,
      percentage,
      status: percentage > 100 ? 'over-budget' : percentage >= 80 ? 'near-limit' : 'under-budget',
    })
  }, [formData, onSave])

  useImperativeHandle(ref, () => ({ submit }), [submit])

  const isReadOnly = mode === 'view'
  const budgeted = parseFloat(String(formData.budgeted)) || 0
  const actual = parseFloat(String(formData.actual)) || 0
  const remaining = budgeted - actual
  const percentage = budgeted > 0 ? (actual / budgeted) * 100 : 0
  const progressStatus =
    percentage > 100 ? 'over-budget' : percentage >= 80 ? 'near-limit' : 'under-budget'

  const historyData = budget
    ? [
        {
          date: budget.updated_at || budget.created_at || new Date().toISOString(),
          action: 'Updated',
          budgeted: budget.budgeted,
          actual: budget.actual,
          remaining: budget.remaining,
          percentage: budget.percentage,
          status: budget.status,
        },
        ...(budget.created_at && budget.created_at !== budget.updated_at
          ? [
              {
                date: budget.created_at,
                action: 'Created',
                budgeted: budget.budgeted,
                actual: 0,
                remaining: budget.budgeted,
                percentage: 0,
                status: 'under-budget' as const,
              },
            ]
          : []),
      ]
    : []

  const formatBudgetType = (type: string) =>
    type
      .split(" ")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ")

  return (
    <Box sx={{ width: '100%' }}>
      <Tabs
        value={tabValue}
        onChange={(_, v) => setTabValue(v)}
        sx={{ borderBottom: 1, borderColor: 'divider', '& .MuiTabs-indicator': { height: 3 } }}
      >
        <Tab label="Budget information" sx={{ textTransform: 'none' }} />
        <Tab label="Budget history" sx={{ textTransform: 'none' }} disabled={!budget} />
      </Tabs>

      <TabPanel value={tabValue} index={0}>
        <FormSection variant="plain" title="">
          <Grid container spacing={2}>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Budget name"
                value={formData.name}
                onChange={(e) => handleChange('name', e.target.value)}
                required
                disabled={isReadOnly}
                placeholder="e.g., Q1 2024 Labour Budget"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth required disabled={isReadOnly}>
                <InputLabel>Budget type</InputLabel>
                <Select
                  value={formData.budgetType}
                  onChange={(e) => handleChange('budgetType', e.target.value)}
                  label="Budget type"
                >
                  <MenuItem value="total labour">Total Labour</MenuItem>
                  <MenuItem value="salaried labour">Salaried Labour</MenuItem>
                  <MenuItem value="hourly labour">Hourly Labour</MenuItem>
                  <MenuItem value="freelance">Freelance</MenuItem>
                  <MenuItem value="stock purchasing">Stock Purchasing</MenuItem>
                  <MenuItem value="stock holding">Stock Holding</MenuItem>
                  <MenuItem value="custom">Custom</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth required disabled={isReadOnly}>
                <InputLabel>Period</InputLabel>
                <Select
                  value={formData.period_type}
                  onChange={(e) => handleChange('period_type', e.target.value)}
                  label="Period"
                >
                  <MenuItem value="weekly">Weekly</MenuItem>
                  <MenuItem value="bi-weekly">Bi-Weekly</MenuItem>
                  <MenuItem value="monthly">Monthly</MenuItem>
                  <MenuItem value="quarterly">Quarterly</MenuItem>
                  <MenuItem value="yearly">Yearly</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <DateSelectField
                label="Start date"
                value={dateStringToDate(formData.period_start)}
                onChange={(date) => handleChange('period_start', dateToDateString(date))}
                required
                disabled={isReadOnly}
              />
            </Grid>
            {formData.period_start ? (
              <Grid item xs={12} sm={6}>
                <DateSelectField
                  label="End date"
                  value={dateStringToDate(calculatePeriodEnd(formData.period_start, formData.period_type))}
                  onChange={() => {}}
                  disabled
                  textFieldProps={{ helperText: "Calculated from period type" }}
                />
              </Grid>
            ) : null}
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Budget amount"
                type="number"
                value={moneyFieldValue(formData.budgeted)}
                onChange={(e) => handleChange('budgeted', parseMoneyInput(e.target.value))}
                required
                disabled={isReadOnly}
                InputProps={{
                  startAdornment: <InputAdornment position="start">£</InputAdornment>,
                }}
                inputProps={{ min: 0, step: 0.01 }}
                sx={numberNoSpinnersSx}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Actual spent"
                type="number"
                value={moneyFieldValue(formData.actual)}
                onChange={(e) => handleChange('actual', parseMoneyInput(e.target.value))}
                disabled={isReadOnly || formData.budgetType !== 'custom' || isCalculatingActual}
                InputProps={{
                  startAdornment: <InputAdornment position="start">£</InputAdornment>,
                }}
                inputProps={{ min: 0, step: 0.01 }}
                sx={numberNoSpinnersSx}
                helperText={
                  isCalculatingActual
                    ? 'Calculating from data...'
                    : formData.budgetType !== 'custom'
                      ? 'Calculated automatically for this budget type'
                      : 'Leave blank if none spent yet'
                }
              />
            </Grid>
          </Grid>
        </FormSection>
      </TabPanel>

      <TabPanel value={tabValue} index={1}>
        <FormSection variant="plain" title="">
          {budget ? (
            <Grid container spacing={2} sx={{ mb: 2 }}>
              <Grid item xs={6} sm={3}>
                <Typography variant="caption" color="text.secondary" display="block">
                  Budget type
                </Typography>
                <Typography variant="body2">{formatBudgetType(formData.budgetType)}</Typography>
              </Grid>
              <Grid item xs={6} sm={3}>
                <Typography variant="caption" color="text.secondary" display="block">
                  Created
                </Typography>
                <Typography variant="body2">
                  {budget.created_at ? new Date(budget.created_at).toLocaleDateString('en-GB') : '—'}
                </Typography>
              </Grid>
              <Grid item xs={6} sm={3}>
                <Typography variant="caption" color="text.secondary" display="block">
                  Last updated
                </Typography>
                <Typography variant="body2">
                  {budget.updated_at ? new Date(budget.updated_at).toLocaleDateString('en-GB') : '—'}
                </Typography>
              </Grid>
              <Grid item xs={6} sm={3}>
                <Typography variant="caption" color="text.secondary" display="block">
                  Period
                </Typography>
                <Typography variant="body2">
                  {budget.period_start ? new Date(budget.period_start).toLocaleDateString('en-GB') : '—'}
                  {' – '}
                  {budget.period_end ? new Date(budget.period_end).toLocaleDateString('en-GB') : '—'}
                </Typography>
              </Grid>
            </Grid>
          ) : null}

          <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
              <Typography variant="body2" color="text.secondary">
                Current progress
              </Typography>
              <Chip
                label={formatStatusLabel(progressStatus)}
                size="small"
                color={statusChipColor(progressStatus)}
              />
            </Box>
            <LinearProgress
              variant="determinate"
              value={Math.min(percentage, 100)}
              color={
                percentage > 100 ? 'error' : percentage >= 80 ? 'warning' : 'success'
              }
              sx={{ height: 8, borderRadius: 4, mb: 2 }}
            />
            <AltStatsSection
              sx={{ mb: 0 }}
              columns={4}
              stats={[
                {
                  label: 'Budgeted',
                  value: budgeted.toLocaleString('en-GB'),
                  prefix: '£',
                  color: 'primary',
                },
                {
                  label: 'Actual',
                  value: actual.toLocaleString('en-GB'),
                  prefix: '£',
                  color: percentage > 100 ? 'error' : 'success',
                },
                {
                  label: 'Remaining',
                  value: `${remaining >= 0 ? '+' : '-'}£${Math.abs(remaining).toLocaleString('en-GB')}`,
                  color: remaining < 0 ? 'error' : 'info',
                },
                {
                  label: 'Percent',
                  value: percentage.toFixed(1),
                  suffix: '%',
                  color: percentage > 100 ? 'error' : percentage >= 80 ? 'warning' : 'success',
                },
              ]}
            />
          </Paper>

          {budget ? (
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell align="center">
                      <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>
                        Date
                      </Typography>
                    </TableCell>
                    <TableCell align="center">
                      <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>
                        Action
                      </Typography>
                    </TableCell>
                    <TableCell align="center">
                      <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>
                        Budgeted
                      </Typography>
                    </TableCell>
                    <TableCell align="center">
                      <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>
                        Actual
                      </Typography>
                    </TableCell>
                    <TableCell align="center">
                      <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>
                        Remaining
                      </Typography>
                    </TableCell>
                    <TableCell align="center">
                      <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>
                        % Used
                      </Typography>
                    </TableCell>
                    <TableCell align="center">
                      <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>
                        Status
                      </Typography>
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {historyData.length > 0 ? (
                    historyData.map((entry, index) => (
                      <TableRow key={`${entry.date}-${index}`} hover>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                          {new Date(entry.date).toLocaleString('en-GB')}
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                          {entry.action}
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                          £{entry.budgeted.toLocaleString('en-GB')}
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                          £{entry.actual.toLocaleString('en-GB')}
                        </TableCell>
                        <TableCell
                          align="center"
                          sx={{
                            verticalAlign: 'middle',
                            color: entry.remaining < 0 ? 'error.main' : 'success.main',
                            fontWeight: 500,
                          }}
                        >
                          {entry.remaining >= 0 ? '+' : ''}£{entry.remaining.toLocaleString('en-GB')}
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                          {entry.percentage.toFixed(1)}%
                        </TableCell>
                        <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                          <Chip
                            label={formatStatusLabel(entry.status)}
                            size="small"
                            color={statusChipColor(entry.status)}
                          />
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={7} align="center" sx={{ py: 3 }}>
                        <Typography variant="body2" color="text.secondary">
                          No history entries yet.
                        </Typography>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          ) : (
            <EmptyStateCard
              icon={HistoryIcon}
              title="No budget selected"
              description="Save a budget first to view its history."
              cardSx={{ boxShadow: 'none' }}
            />
          )}
        </FormSection>
      </TabPanel>
    </Box>
  )
})

BudgetCRUDForm.displayName = 'BudgetCRUDForm'

export default BudgetCRUDForm
