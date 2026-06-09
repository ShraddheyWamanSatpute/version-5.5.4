"use client"

import React, { useState, useEffect } from 'react'
import {
  Box,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
} from '@mui/material'
import FormSection from '../../reusable/FormSection'
import type { Measure } from '../../../../backend/context/StockContext'

interface MeasureFormProps {
  measure?: Measure | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
  onCancel?: () => void
  onFormDataChange?: (data: any) => void
}

const MeasureForm: React.FC<MeasureFormProps> = ({
  measure,
  mode,
  onSave,
  onFormDataChange,
}) => {
  const [formData, setFormData] = useState({
    name: '',
    abbreviation: '',
    description: '',
    baseUnit: 'gram',
    conversionFactor: 1,
    active: true,
    isDefault: false
  })

  useEffect(() => {
    if (measure) {
      setFormData({
        name: measure.name || '',
        abbreviation: measure.abbreviation || '',
        description: measure.description || '',
        baseUnit: measure.baseUnit || 'gram',
        conversionFactor: measure.conversionFactor || 1,
        active: measure.active !== false,
        isDefault: measure.isDefault || false
      })
    }
  }, [measure])

  // Notify parent of form data changes (for modal save buttons)
  useEffect(() => {
    onFormDataChange?.(formData)
  }, [formData, onFormDataChange])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave({
      ...formData,
      conversionFactor:
        typeof formData.conversionFactor === "number" && Number.isFinite(formData.conversionFactor) ? formData.conversionFactor : 0,
    })
  }

  const isReadOnly = mode === 'view'

  return (
    <Box component="form" onSubmit={handleSubmit} sx={{ width: '100%' }}>
      <FormSection title="">
        <Grid container spacing={2}>
          <Grid item xs={12} sm={4}>
            <TextField
              label="Measure Name"
              value={formData.name}
              onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
              required
              disabled={isReadOnly}
              fullWidth
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <TextField
              label="Quantity"
              type="text"
              value={formData.conversionFactor ? String(formData.conversionFactor) : ""}
              onChange={(e) => {
                const raw = e.target.value
                // allow blank (treated as 0), and numeric input without spinner arrows
                const cleaned = raw.replace(/[^\d.]/g, "")
                const next = cleaned.trim()
                setFormData((prev) => ({ ...prev, conversionFactor: next ? parseFloat(next) || 0 : 0 }))
              }}
              disabled={isReadOnly}
              fullWidth
              inputProps={{
                inputMode: "decimal",
                pattern: "[0-9.]*",
              }}
            />
          </Grid>
          <Grid item xs={12} sm={4}>
            <FormControl fullWidth disabled={isReadOnly}>
              <InputLabel>Base Unit</InputLabel>
              <Select
                value={formData.baseUnit}
                label="Base Unit"
                onChange={(e) => setFormData(prev => ({ ...prev, baseUnit: String(e.target.value) }))}
              >
                <MenuItem value="gram">Gram (g)</MenuItem>
                <MenuItem value="kilogram">Kilogram (kg)</MenuItem>
                <MenuItem value="pound">Pound (lb)</MenuItem>
                <MenuItem value="ounce">Ounce (oz)</MenuItem>

                <MenuItem value="milliliter">Milliliter (ml)</MenuItem>
                <MenuItem value="liter">Liter (l)</MenuItem>
                <MenuItem value="gallon">Gallon</MenuItem>
                <MenuItem value="pint">Pint</MenuItem>

                <MenuItem value="piece">Piece</MenuItem>
                <MenuItem value="dozen">Dozen</MenuItem>
                <MenuItem value="case">Case</MenuItem>
                <MenuItem value="box">Box</MenuItem>
                <MenuItem value="each">Each</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12}>
            <TextField
              label="Description"
              value={formData.description}
              onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
              disabled={isReadOnly}
              fullWidth
              multiline
              rows={2}
            />
          </Grid>
        </Grid>
      </FormSection>
    </Box>
  )
}

export default MeasureForm
