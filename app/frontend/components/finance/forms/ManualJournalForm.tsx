"use client"

import React, { useImperativeHandle, useState, useEffect } from 'react'
import {
  Box,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  Typography,
  Button,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Alert,
} from '@mui/material'
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  Info as InfoIcon,
} from '@mui/icons-material'
import AltStatsSection, { type AltStatItem } from '../../reusable/AltStatsSection'
import { useFinance } from '../../../../backend/context/FinanceContext'
import { useCompany } from '../../../../backend/context/CompanyContext'
import { useSettings } from '../../../../backend/context/SettingsContext'
import type { Journal, JournalLine } from '../../../../backend/interfaces/Finance'
import DateSelectField from '../../reusable/DateSelectField'
import { blankNumberValue, dateStringToDate, dateToDateString, numberFieldValue } from '../../../pages/finance/financeUi'

interface ManualJournalFormProps {
  journal?: Journal | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
}

export interface ManualJournalFormHandle {
  submit: () => void
}

const ManualJournalForm = React.forwardRef<ManualJournalFormHandle, ManualJournalFormProps>(({
  journal,
  mode,
  onSave
}, ref) => {
  const { state: financeState } = useFinance()
  const { state: companyState } = useCompany()
  const { state: settingsState } = useSettings()

  const [formData, setFormData] = useState({
    entity_id: companyState.companyID || '',
    journal_number: '',
    source: 'manual' as 'manual' | 'system' | 'opening_balance' | 'reversal' | 'adjustment',
    date: new Date().toISOString().split('T')[0],
    description: '',
    reference: '',
    status: 'draft' as 'draft' | 'pending_approval' | 'approved' | 'posted' | 'reversed' | 'cancelled',
    journal_lines: [] as Omit<JournalLine, 'id' | 'journal_id' | 'created_at'>[],
    created_by: settingsState.auth?.uid || '',
  })

  useEffect(() => {
    if (journal) {
      setFormData({
        entity_id: journal.entity_id || companyState.companyID || '',
        journal_number: journal.journal_number || '',
        source: journal.source || 'manual',
        date: journal.date || new Date().toISOString().split('T')[0],
        description: journal.description || '',
        reference: journal.reference || '',
        status: journal.status || 'draft',
        journal_lines: journal.journal_lines.map(line => ({
          account_id: line.account_id,
          debit: line.debit || 0,
          credit: line.credit || 0,
          description: line.description,
          tax_rate_id: line.tax_rate_id,
          dimension_ids: line.dimension_ids,
        })),
        created_by: journal.created_by || settingsState.auth?.uid || '',
      })
    }
  }, [journal, companyState.companyID, settingsState.auth?.uid])

  const handleChange = (field: string, value: any) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  const handleAddLine = () => {
    setFormData(prev => ({
      ...prev,
      journal_lines: [
        ...prev.journal_lines,
        {
          account_id: '',
          debit: 0,
          credit: 0,
          description: '',
          tax_rate_id: undefined,
          dimension_ids: undefined,
        }
      ]
    }))
  }

  const handleRemoveLine = (index: number) => {
    setFormData(prev => ({
      ...prev,
      journal_lines: prev.journal_lines.filter((_, i) => i !== index)
    }))
  }

  const handleLineChange = (index: number, field: string, value: any) => {
    setFormData(prev => ({
      ...prev,
      journal_lines: prev.journal_lines.map((line, i) => 
        i === index ? { ...line, [field]: value } : line
      )
    }))
  }

  const calculateTotals = () => {
    const totalDebit = formData.journal_lines.reduce((sum, line) => sum + (line.debit || 0), 0)
    const totalCredit = formData.journal_lines.reduce((sum, line) => sum + (line.credit || 0), 0)
    return { totalDebit, totalCredit, isBalanced: Math.abs(totalDebit - totalCredit) < 0.01 }
  }

  const handleSubmit = () => {
    const { totalDebit, totalCredit, isBalanced } = calculateTotals()
    
    if (!isBalanced) {
      throw new Error(`Journal entries must balance. Debits: ${totalDebit.toFixed(2)}, Credits: ${totalCredit.toFixed(2)}`)
    }

    if (formData.journal_lines.length < 2) {
      throw new Error('Journal must have at least 2 lines')
    }

    const submissionData = {
      ...formData,
      total_debit: totalDebit,
      total_credit: totalCredit,
      journal_lines: formData.journal_lines.map(line => ({
        ...line,
        debit: line.debit || 0,
        credit: line.credit || 0,
      })),
      created_at: journal?.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    onSave(submissionData)
  }

  useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

  const isReadOnly = mode === 'view' || formData.status === 'posted'
  const { totalDebit, totalCredit, isBalanced } = calculateTotals()
  const difference = Math.abs(totalDebit - totalCredit)

  return (
    <Box sx={{ width: '100%' }}>
      <Grid container spacing={3}>
        {/* Row 1: Number, Date */}
        <Grid item xs={12} sm={6}>
          <TextField
            fullWidth
            label="Journal Number"
            value={formData.journal_number}
            onChange={(e) => handleChange('journal_number', e.target.value)}
            disabled={isReadOnly || mode === 'edit'}
            placeholder="Auto-generated if left empty"
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <DateSelectField
            label="Journal Date"
            value={dateStringToDate(formData.date)}
            onChange={(date) => handleChange('date', dateToDateString(date))}
            required
            disabled={isReadOnly}
          />
        </Grid>

        {/* Row 2: Reference, Source */}
        <Grid item xs={12} sm={6}>
          <TextField
            fullWidth
            label="Reference"
            value={formData.reference}
            onChange={(e) => handleChange('reference', e.target.value)}
            disabled={isReadOnly}
            placeholder="Optional reference number"
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <FormControl fullWidth disabled={isReadOnly}>
            <InputLabel>Source</InputLabel>
            <Select
              value={formData.source}
              onChange={(e) => handleChange('source', e.target.value)}
              label="Source"
            >
              <MenuItem value="manual">Manual</MenuItem>
              <MenuItem value="system">System Generated</MenuItem>
              <MenuItem value="opening_balance">Opening Balance</MenuItem>
              <MenuItem value="reversal">Reversal</MenuItem>
              <MenuItem value="adjustment">Adjustment</MenuItem>
            </Select>
          </FormControl>
        </Grid>

        {/* Row 3: Description */}
        <Grid item xs={12}>
          <TextField
            fullWidth
            label="Description"
            value={formData.description}
            onChange={(e) => handleChange('description', e.target.value)}
            required
            disabled={isReadOnly}
            placeholder="e.g., Month-end adjustment"
          />
        </Grid>

        {mode === 'edit' && (
          <Grid item xs={12} sm={6}>
            <FormControl fullWidth disabled={isReadOnly}>
              <InputLabel>Status</InputLabel>
              <Select
                value={formData.status}
                onChange={(e) => handleChange('status', e.target.value)}
                label="Status"
              >
                <MenuItem value="draft">Draft</MenuItem>
                <MenuItem value="pending_approval">Pending Approval</MenuItem>
                <MenuItem value="approved">Approved</MenuItem>
                <MenuItem value="posted">Posted</MenuItem>
                <MenuItem value="reversed">Reversed</MenuItem>
                <MenuItem value="cancelled">Cancelled</MenuItem>
              </Select>
            </FormControl>
          </Grid>
        )}
      </Grid>

      {/* Journal Lines */}
      <Box sx={{ mt: 3 }}>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell align="center">Account</TableCell>
                <TableCell align="center">Debit</TableCell>
                <TableCell align="center">Credit</TableCell>
                <TableCell align="center">Description</TableCell>
                <TableCell align="center">Tax Rate</TableCell>
                {!isReadOnly && <TableCell align="center" />}
              </TableRow>
            </TableHead>
            <TableBody>
              {formData.journal_lines.map((line, index) => (
                <TableRow key={index}>
                  <TableCell align="center">
                    {isReadOnly ? (
                      financeState.accounts.find(a => a.id === line.account_id)?.name || line.account_id
                    ) : (
                      <FormControl fullWidth size="small">
                        <InputLabel>Account</InputLabel>
                        <Select
                          value={line.account_id}
                          onChange={(e) => handleLineChange(index, 'account_id', e.target.value)}
                          label="Account"
                        >
                          {financeState.accounts.map((account) => (
                            <MenuItem key={account.id} value={account.id}>
                              {account.code} - {account.name}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    )}
                  </TableCell>
                  <TableCell align="center">
                    {isReadOnly ? (
                      <Typography align="center">£{line.debit.toFixed(2)}</Typography>
                    ) : (
                      <TextField
                        type="number"
                        size="small"
                        fullWidth
                        value={numberFieldValue(line.debit)}
                        onChange={(e) => {
                          const debit = blankNumberValue(e.target.value)
                          handleLineChange(index, 'debit', debit)
                          if (debit > 0) {
                            handleLineChange(index, 'credit', 0)
                          }
                        }}
                        inputProps={{ min: 0, step: 0.01, style: { textAlign: 'center' } }}
                      />
                    )}
                  </TableCell>
                  <TableCell align="center">
                    {isReadOnly ? (
                      <Typography align="center">£{line.credit.toFixed(2)}</Typography>
                    ) : (
                      <TextField
                        type="number"
                        size="small"
                        fullWidth
                        value={numberFieldValue(line.credit)}
                        onChange={(e) => {
                          const credit = blankNumberValue(e.target.value)
                          handleLineChange(index, 'credit', credit)
                          if (credit > 0) {
                            handleLineChange(index, 'debit', 0)
                          }
                        }}
                        inputProps={{ min: 0, step: 0.01, style: { textAlign: 'center' } }}
                      />
                    )}
                  </TableCell>
                  <TableCell align="center">
                    {isReadOnly ? (
                      line.description || '-'
                    ) : (
                      <TextField
                        size="small"
                        value={line.description || ''}
                        onChange={(e) => handleLineChange(index, 'description', e.target.value)}
                        placeholder="Line description"
                        fullWidth
                      />
                    )}
                  </TableCell>
                  <TableCell align="center">
                    {isReadOnly ? (
                      financeState.taxRates.find(t => t.id === line.tax_rate_id)?.name || '-'
                    ) : (
                      <FormControl fullWidth size="small">
                        <InputLabel>Tax</InputLabel>
                        <Select
                          value={line.tax_rate_id || ''}
                          onChange={(e) => handleLineChange(index, 'tax_rate_id', e.target.value || undefined)}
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
                    )}
                  </TableCell>
                  {!isReadOnly && (
                    <TableCell align="center">
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => handleRemoveLine(index)}
                      >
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
            <Button variant="outlined" size="small" startIcon={<AddIcon />} onClick={handleAddLine}>
              Add Line
            </Button>
          </Box>
        )}
      </Box>

      {/* Totals */}
      <AltStatsSection
        sx={{ mt: 3, mb: 0 }}
        columns={3}
        stats={[
          { label: 'Total Debit', value: totalDebit.toFixed(2), prefix: '£', color: 'success' },
          { label: 'Total Credit', value: totalCredit.toFixed(2), prefix: '£', color: 'info' },
          { label: 'Difference', value: difference.toFixed(2), prefix: '£', color: isBalanced ? 'success' : 'error' },
        ] as AltStatItem[]}
      />

      {formData.journal_lines.length > 0 && (
        <Box sx={{ mt: 1 }}>
          {isBalanced ? (
            <Alert severity="success" icon={<InfoIcon />}>
              Journal is balanced
            </Alert>
          ) : (
            <Alert severity="error" icon={<InfoIcon />}>
              Journal is not balanced. Difference: £{difference.toFixed(2)}
            </Alert>
          )}
        </Box>
      )}
    </Box>
  )
})

ManualJournalForm.displayName = "ManualJournalForm"

export default ManualJournalForm
