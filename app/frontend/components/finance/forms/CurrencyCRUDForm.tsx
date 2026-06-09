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
  Chip,
  Alert,
  FormControlLabel,
  Checkbox,
} from '@mui/material'
import type { Currency } from '../../../../backend/interfaces/Finance'
import { blankNumberValue, numberFieldValue } from '../../../pages/finance/financeUi'

interface CurrencyCRUDFormProps {
  currency?: Currency | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
}

export interface CurrencyCRUDFormHandle {
  submit: () => void
}

const CurrencyCRUDForm = React.forwardRef<CurrencyCRUDFormHandle, CurrencyCRUDFormProps>(({
  currency,
  mode,
  onSave
}, ref) => {
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    symbol: '',
    rate: 1.0,
    isBase: false,
    status: 'active' as 'active' | 'inactive',
  })

  // Update form data when currency prop changes
  useEffect(() => {
    if (currency) {
      setFormData({
        code: currency.code || '',
        name: currency.name || '',
        symbol: currency.symbol || '',
        rate: currency.rate || 1.0,
        isBase: currency.isBase || false,
        status: currency.status || 'active',
      })
    }
  }, [currency])

  const handleChange = (field: string, value: any) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  const handleSubmit = () => {
    const submissionData = {
      ...formData,
      code: formData.code.toUpperCase(),
      lastUpdated: new Date().toISOString().split("T")[0],
    }
    onSave(submissionData)
  }

  useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

  const isReadOnly = mode === 'view'

  // Common currencies for quick selection
  const commonCurrencies = [
    { code: 'USD', name: 'US Dollar', symbol: '$' },
    { code: 'EUR', name: 'Euro', symbol: '€' },
    { code: 'GBP', name: 'British Pound', symbol: '£' },
    { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
    { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
    { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$' },
    { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF' },
    { code: 'CNY', name: 'Chinese Yuan', symbol: '¥' },
    { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
    { code: 'MXN', name: 'Mexican Peso', symbol: '$' },
  ]

  const handleQuickSelect = (selectedCurrency: typeof commonCurrencies[0]) => {
    setFormData(prev => ({
      ...prev,
      code: selectedCurrency.code,
      name: selectedCurrency.name,
      symbol: selectedCurrency.symbol,
    }))
  }

  return (
    <Box sx={{ width: '100%' }}>
      <Box sx={{ mb: 3 }}>
        <Grid container spacing={3}>
          {mode === 'create' && (
            <Grid item xs={12}>
              <Alert severity="info" sx={{ mb: 2 }}>
                Quick Select: {commonCurrencies.map((curr) => (
                  <Chip
                    key={curr.code}
                    label={`${curr.code} (${curr.symbol})`}
                    onClick={() => handleQuickSelect(curr)}
                    size="small"
                    sx={{ ml: 0.5, mb: 0.5 }}
                    variant={formData.code === curr.code ? 'filled' : 'outlined'}
                    color={formData.code === curr.code ? 'primary' : 'default'}
                  />
                ))}
              </Alert>
            </Grid>
          )}
          <Grid item xs={12} sm={4}>
            <TextField
              fullWidth
              label="Currency Code"
              value={formData.code}
              onChange={(e) => handleChange('code', e.target.value.toUpperCase())}
              required
              disabled={isReadOnly || mode === 'edit'}
              placeholder="e.g., USD, EUR, GBP"
              inputProps={{ maxLength: 3 }}
              helperText={mode === 'edit' ? "Code cannot be changed" : "3-letter ISO code"}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField
              fullWidth
              label="Currency Name"
              value={formData.name}
              onChange={(e) => handleChange('name', e.target.value)}
              required
              disabled={isReadOnly}
              placeholder="e.g., US Dollar"
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField
              fullWidth
              label="Symbol"
              value={formData.symbol}
              onChange={(e) => handleChange('symbol', e.target.value)}
              required
              disabled={isReadOnly}
              placeholder="e.g., $, €, £"
              inputProps={{ maxLength: 3 }}
            />
          </Grid>
        </Grid>
      </Box>

      <Box sx={{ mb: 3 }}>
        <Grid container spacing={3} alignItems="flex-start">
          <Grid item xs={12} sm={5}>
            <TextField
              fullWidth
              label="Exchange Rate"
              type="number"
              value={numberFieldValue(formData.rate)}
              onChange={(e) => handleChange('rate', blankNumberValue(e.target.value, 1))}
              required
              disabled={isReadOnly || formData.isBase}
              inputProps={{ step: 0.0001, min: 0 }}
              helperText={
                formData.isBase 
                  ? "Base currency always has rate of 1.0" 
                  : "Rate relative to base currency"
              }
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
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} sm={3}>
            <FormControlLabel
              sx={{ mt: { sm: 1 } }}
              control={
                <Checkbox
                  checked={formData.isBase}
                  onChange={(e) => {
                    handleChange('isBase', e.target.checked)
                    if (e.target.checked) {
                      handleChange('rate', 1.0)
                    }
                  }}
                  disabled={isReadOnly}
                />
              }
              label="Base Currency"
            />
          </Grid>
          {formData.isBase && (
            <Grid item xs={12}>
              <Alert severity="warning">
                Base currency is used as the reference for all exchange rates. 
                Only one currency can be the base currency at a time.
              </Alert>
            </Grid>
          )}
        </Grid>
      </Box>

      <Box sx={{ mb: 3 }}>
        <Box sx={{ p: 2, bgcolor: 'grey.50', borderRadius: 1, textAlign: 'center' }}>
          <Typography variant="body2" color="text.secondary" gutterBottom>
            Example Conversion:
          </Typography>
          <Box sx={{ display: 'flex', gap: 4, justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap' }}>
            <Typography variant="h5" sx={{ fontWeight: 700 }}>
              1 {formData.isBase ? formData.code || 'BASE' : 'BASE'} = {formData.rate.toFixed(4)} {formData.isBase ? 'BASE' : formData.code || 'XXX'}
            </Typography>
            {!formData.isBase && formData.rate > 0 && (
              <Typography variant="h5" sx={{ fontWeight: 700 }}>
                1 {formData.code || 'XXX'} = {(1 / formData.rate).toFixed(4)} BASE
              </Typography>
            )}
          </Box>
        </Box>
      </Box>

    </Box>
  )
})

CurrencyCRUDForm.displayName = "CurrencyCRUDForm"

export default CurrencyCRUDForm

