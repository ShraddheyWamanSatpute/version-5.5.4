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
  InputAdornment,
} from '@mui/material'
import { useFinance } from '../../../../backend/context/FinanceContext'
import type { BankAccount } from '../../../../backend/interfaces/Finance'
import { blankNumberValue, numberFieldValue } from '../../../pages/finance/financeUi'

interface BankAccountCRUDFormProps {
  bankAccount?: BankAccount | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
}

export interface BankAccountCRUDFormHandle {
  submit: () => void
}

const BankAccountCRUDForm = React.forwardRef<BankAccountCRUDFormHandle, BankAccountCRUDFormProps>(({
  bankAccount,
  mode,
  onSave
}, ref) => {
  const { state: financeState } = useFinance()

  const [formData, setFormData] = useState({
    name: '',
    bank: '',
    accountNumber: '',
    type: 'checking' as 'checking' | 'savings' | 'credit_card' | 'line_of_credit',
    currency: 'GBP',
    balance: 0,
    status: 'active' as 'active' | 'inactive' | 'closed',
  })

  // Update form data when bankAccount prop changes
  useEffect(() => {
    if (bankAccount) {
      // Map 'credit' to 'credit_card' for backwards compatibility
      const accountType = bankAccount.type === 'credit' ? 'credit_card' : bankAccount.type
      
      setFormData({
        name: bankAccount.name || '',
        bank: bankAccount.bank || '',
        accountNumber: bankAccount.accountNumber || '',
        type: accountType || 'checking',
        currency: bankAccount.currency || 'GBP',
        balance: bankAccount.balance || 0,
        status: bankAccount.status || 'active',
      })
    }
  }, [bankAccount])

  const handleChange = (field: string, value: any) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  const handleSubmit = () => {
    const submissionData = {
      ...formData,
      lastSync: bankAccount?.lastSync || new Date().toISOString(),
    }
    onSave(submissionData)
  }

  useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

  const isReadOnly = mode === 'view'

  return (
    <Box sx={{ width: '100%' }}>
      <Grid container spacing={3}>
        {/* Row 1: Name, Bank, Status */}
        <Grid item xs={12} sm={4}>
          <TextField
            fullWidth
            label="Account Name"
            value={formData.name}
            onChange={(e) => handleChange('name', e.target.value)}
            required
            disabled={isReadOnly}
            placeholder="e.g., Main Business Checking"
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField
            fullWidth
            label="Bank Name"
            value={formData.bank}
            onChange={(e) => handleChange('bank', e.target.value)}
            required
            disabled={isReadOnly}
            placeholder="e.g., Chase, Wells Fargo"
          />
        </Grid>
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth disabled={isReadOnly}>
            <InputLabel>Status</InputLabel>
            <Select
              value={formData.status}
              onChange={(e) => handleChange('status', e.target.value)}
              label="Status"
            >
              <MenuItem value="active">Active</MenuItem>
              <MenuItem value="inactive">Inactive</MenuItem>
              <MenuItem value="closed">Closed</MenuItem>
            </Select>
          </FormControl>
        </Grid>

        {/* Row 2: Type, Currency, Initial Balance */}
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth required disabled={isReadOnly}>
            <InputLabel>Account Type</InputLabel>
            <Select
              value={formData.type}
              onChange={(e) => handleChange('type', e.target.value)}
              label="Account Type"
            >
              <MenuItem value="checking">Checking Account</MenuItem>
              <MenuItem value="savings">Savings Account</MenuItem>
              <MenuItem value="credit_card">Credit Card</MenuItem>
              <MenuItem value="line_of_credit">Line of Credit</MenuItem>
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} sm={4}>
          <FormControl fullWidth required disabled={isReadOnly}>
            <InputLabel>Currency</InputLabel>
            <Select
              value={formData.currency}
              onChange={(e) => handleChange('currency', e.target.value)}
              label="Currency"
            >
              <MenuItem value="GBP">GBP - British Pound</MenuItem>
              <MenuItem value="USD">USD - US Dollar</MenuItem>
              <MenuItem value="EUR">EUR - Euro</MenuItem>
              {financeState.currencies?.map((curr) => (
                <MenuItem key={curr.code} value={curr.code}>
                  {curr.code} - {curr.name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} sm={4}>
          <TextField
            fullWidth
            label="Initial Balance"
            type="number"
            value={numberFieldValue(formData.balance)}
            onChange={(e) => handleChange('balance', blankNumberValue(e.target.value))}
            disabled={isReadOnly}
            InputProps={{
              startAdornment: <InputAdornment position="start">{formData.currency}</InputAdornment>,
            }}
          />
        </Grid>
      </Grid>
    </Box>
  )
})

BankAccountCRUDForm.displayName = "BankAccountCRUDForm"

export default BankAccountCRUDForm

