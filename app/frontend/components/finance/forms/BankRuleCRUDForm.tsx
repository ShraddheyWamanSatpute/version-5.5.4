"use client"

import React, { useImperativeHandle, useState, useEffect, useMemo } from 'react'
import {
  Box,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  Button,
  IconButton,
  Checkbox,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material'
import {
  Add as AddIcon,
  Delete as DeleteIcon,
} from '@mui/icons-material'
import { useFinance } from '../../../../backend/context/FinanceContext'
import { useCompany } from '../../../../backend/context/CompanyContext'
import type { BankRule } from '../../../../backend/interfaces/Finance'
import { blankNumberValue, numberFieldValue } from '../../../pages/finance/financeUi'

interface BankRuleCRUDFormProps {
  bankRule?: BankRule | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
}

export interface BankRuleCRUDFormHandle {
  submit: () => void
}

interface MatchRule {
  contains: boolean
  exact: boolean
  description: boolean
  reference: boolean
  value: string
}

const BankRuleCRUDForm = React.forwardRef<BankRuleCRUDFormHandle, BankRuleCRUDFormProps>(({
  bankRule,
  mode,
  onSave
}, ref) => {
  const { state: financeState } = useFinance()
  const { state: companyState } = useCompany()

  const [formData, setFormData] = useState({
    name: '',
    entity_id: companyState.companyID || '',
    conditions: {
      amount_equals: undefined as number | undefined,
      amount_range: { min: undefined as number | undefined, max: undefined as number | undefined },
      type: undefined as 'debit' | 'credit' | undefined,
    },
    target_account: '',
    tax_rate_id: '',
    is_active: true,
    priority: 1,
  })

  const [matchRules, setMatchRules] = useState<MatchRule[]>([])

  // New rules are appended after the last existing rule's priority.
  const nextPriority = useMemo(() => {
    const max = (financeState.bankRules || []).reduce((m, r) => Math.max(m, r.priority || 0), 0)
    return max + 1
  }, [financeState.bankRules])

  useEffect(() => {
    if (bankRule) {
      setFormData({
        name: bankRule.name || '',
        entity_id: bankRule.entity_id || companyState.companyID || '',
        conditions: {
          amount_equals: bankRule.conditions?.amount_equals,
          amount_range: {
            min: bankRule.conditions?.amount_range?.min,
            max: bankRule.conditions?.amount_range?.max,
          },
          type: bankRule.conditions?.type,
        },
        target_account: bankRule.target_account || '',
        tax_rate_id: bankRule.tax_rate_id || '',
        is_active: bankRule.is_active ?? true,
        priority: bankRule.priority || 1,
      })

      const rows: MatchRule[] = []
      ;(bankRule.conditions?.description_contains || []).forEach((v) =>
        rows.push({ contains: true, exact: false, description: true, reference: false, value: v }))
      if (bankRule.conditions?.description_matches) {
        rows.push({ contains: false, exact: true, description: true, reference: false, value: bankRule.conditions.description_matches })
      }
      ;(bankRule.conditions?.reference_contains || []).forEach((v) =>
        rows.push({ contains: true, exact: false, description: false, reference: true, value: v }))
      setMatchRules(rows)
    }
  }, [bankRule, companyState.companyID])

  useEffect(() => {
    if (!bankRule && mode === 'create') {
      setFormData((prev) => ({ ...prev, priority: nextPriority }))
    }
  }, [nextPriority, bankRule, mode])

  const handleChange = (field: string, value: any) => {
    if (field.startsWith('conditions.')) {
      const conditionField = field.replace('conditions.', '')
      setFormData(prev => ({
        ...prev,
        conditions: {
          ...prev.conditions,
          [conditionField]: value
        }
      }))
    } else {
      setFormData(prev => ({
        ...prev,
        [field]: value
      }))
    }
  }

  const handleAddMatchRule = () => {
    setMatchRules(prev => [...prev, { contains: true, exact: false, description: true, reference: false, value: '' }])
  }

  const handleRemoveMatchRule = (index: number) => {
    setMatchRules(prev => prev.filter((_, i) => i !== index))
  }

  const handleMatchRuleChange = (index: number, field: keyof MatchRule, value: boolean | string) => {
    setMatchRules(prev => prev.map((row, i) => {
      if (i !== index) return row
      const next = { ...row, [field]: value }
      // Contains / Exact are mutually exclusive.
      if (field === 'contains' && value === true) next.exact = false
      if (field === 'exact' && value === true) next.contains = false
      return next
    }))
  }

  const handleSubmit = () => {
    const cleanedConditions: any = {}

    const descriptionContains = matchRules
      .filter(r => r.value.trim() && r.description && r.contains)
      .map(r => r.value.trim())
    const referenceContains = matchRules
      .filter(r => r.value.trim() && r.reference && (r.contains || r.exact))
      .map(r => r.value.trim())
    const descriptionExact = matchRules.find(r => r.value.trim() && r.description && r.exact)

    if (descriptionContains.length > 0) cleanedConditions.description_contains = descriptionContains
    if (descriptionExact) cleanedConditions.description_matches = descriptionExact.value.trim()
    if (referenceContains.length > 0) cleanedConditions.reference_contains = referenceContains

    if (formData.conditions.amount_equals !== undefined) {
      cleanedConditions.amount_equals = formData.conditions.amount_equals
    }
    if (formData.conditions.amount_range?.min !== undefined || formData.conditions.amount_range?.max !== undefined) {
      cleanedConditions.amount_range = {
        min: formData.conditions.amount_range.min,
        max: formData.conditions.amount_range.max,
      }
    }
    if (formData.conditions.type) {
      cleanedConditions.type = formData.conditions.type
    }

    const submissionData = {
      ...formData,
      conditions: cleanedConditions,
      created_at: bankRule?.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    onSave(submissionData)
  }

  useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

  const isReadOnly = mode === 'view'

  return (
    <Box sx={{ width: '100%' }}>
      <Grid container spacing={3}>
        {/* Row 1: Name, Priority (auto), Status */}
        <Grid item xs={12} sm={5}>
          <TextField
            fullWidth
            label="Rule Name"
            value={formData.name}
            onChange={(e) => handleChange('name', e.target.value)}
            required
            disabled={isReadOnly}
            placeholder="e.g., Match PayPal transactions"
          />
        </Grid>
        <Grid item xs={6} sm={3}>
          <TextField
            fullWidth
            label="Priority"
            value={formData.priority}
            disabled
            helperText="Auto-set after the last rule"
          />
        </Grid>
        <Grid item xs={6} sm={4}>
          <FormControl fullWidth disabled={isReadOnly}>
            <InputLabel>Status</InputLabel>
            <Select
              value={formData.is_active ? 'active' : 'inactive'}
              onChange={(e) => handleChange('is_active', e.target.value === 'active')}
              label="Status"
            >
              <MenuItem value="active">Active</MenuItem>
              <MenuItem value="inactive">Inactive</MenuItem>
            </Select>
          </FormControl>
        </Grid>

        {/* Row 2: Type, Target GL Account, Tax */}
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth disabled={isReadOnly}>
            <InputLabel>Type</InputLabel>
            <Select
              value={formData.conditions.type || ''}
              onChange={(e) => handleChange('conditions.type', e.target.value || undefined)}
              label="Type"
            >
              <MenuItem value="">Any</MenuItem>
              <MenuItem value="debit">Debit</MenuItem>
              <MenuItem value="credit">Credit</MenuItem>
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth required disabled={isReadOnly}>
            <InputLabel>Target GL Account</InputLabel>
            <Select
              value={formData.target_account}
              onChange={(e) => handleChange('target_account', e.target.value)}
              label="Target GL Account"
            >
              {financeState.accounts
                .filter(acc => acc.type === 'expense' || acc.type === 'revenue')
                .map((account) => (
                  <MenuItem key={account.id} value={account.id}>
                    {account.code} - {account.name}
                  </MenuItem>
                ))}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth disabled={isReadOnly}>
            <InputLabel>Tax</InputLabel>
            <Select
              value={formData.tax_rate_id}
              onChange={(e) => handleChange('tax_rate_id', e.target.value || '')}
              label="Tax"
            >
              <MenuItem value="">None</MenuItem>
              {financeState.taxRates.map((taxRate) => (
                <MenuItem key={taxRate.id} value={taxRate.id}>
                  {taxRate.name} ({taxRate.rate}%)
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>

        {/* Row 3: Min Amount, Amount Equals (exact), Max Amount */}
        <Grid item xs={12} sm={4}>
          <TextField
            fullWidth
            label="Min Amount"
            type="number"
            value={numberFieldValue(formData.conditions.amount_range?.min)}
            onChange={(e) => handleChange('conditions.amount_range', {
              ...formData.conditions.amount_range,
              min: e.target.value ? blankNumberValue(e.target.value) : undefined
            })}
            disabled={isReadOnly}
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField
            fullWidth
            label="Amount Equals"
            type="number"
            value={numberFieldValue(formData.conditions.amount_equals)}
            onChange={(e) => handleChange('conditions.amount_equals', e.target.value ? blankNumberValue(e.target.value) : undefined)}
            disabled={isReadOnly}
            placeholder="Exact amount"
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField
            fullWidth
            label="Max Amount"
            type="number"
            value={numberFieldValue(formData.conditions.amount_range?.max)}
            onChange={(e) => handleChange('conditions.amount_range', {
              ...formData.conditions.amount_range,
              max: e.target.value ? blankNumberValue(e.target.value) : undefined
            })}
            disabled={isReadOnly}
          />
        </Grid>

        {/* Matching conditions list */}
        <Grid item xs={12}>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell align="center">Contains</TableCell>
                  <TableCell align="center">Exact</TableCell>
                  <TableCell align="center">Description</TableCell>
                  <TableCell align="center">Reference</TableCell>
                  <TableCell>Value</TableCell>
                  {!isReadOnly && <TableCell align="center" />}
                </TableRow>
              </TableHead>
              <TableBody>
                {matchRules.map((row, index) => (
                  <TableRow key={index}>
                    <TableCell align="center">
                      <Checkbox
                        size="small"
                        checked={row.contains}
                        onChange={(e) => handleMatchRuleChange(index, 'contains', e.target.checked)}
                        disabled={isReadOnly}
                      />
                    </TableCell>
                    <TableCell align="center">
                      <Checkbox
                        size="small"
                        checked={row.exact}
                        onChange={(e) => handleMatchRuleChange(index, 'exact', e.target.checked)}
                        disabled={isReadOnly}
                      />
                    </TableCell>
                    <TableCell align="center">
                      <Checkbox
                        size="small"
                        checked={row.description}
                        onChange={(e) => handleMatchRuleChange(index, 'description', e.target.checked)}
                        disabled={isReadOnly}
                      />
                    </TableCell>
                    <TableCell align="center">
                      <Checkbox
                        size="small"
                        checked={row.reference}
                        onChange={(e) => handleMatchRuleChange(index, 'reference', e.target.checked)}
                        disabled={isReadOnly}
                      />
                    </TableCell>
                    <TableCell>
                      <TextField
                        size="small"
                        fullWidth
                        value={row.value}
                        onChange={(e) => handleMatchRuleChange(index, 'value', e.target.value)}
                        placeholder="Keyword or exact text"
                        disabled={isReadOnly}
                      />
                    </TableCell>
                    {!isReadOnly && (
                      <TableCell align="center">
                        <IconButton size="small" color="error" onClick={() => handleRemoveMatchRule(index)}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          {!isReadOnly && (
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 1.5 }}>
              <Button variant="outlined" size="small" startIcon={<AddIcon />} onClick={handleAddMatchRule}>
                Add Condition
              </Button>
            </Box>
          )}
        </Grid>
      </Grid>
    </Box>
  )
})

BankRuleCRUDForm.displayName = "BankRuleCRUDForm"

export default BankRuleCRUDForm
