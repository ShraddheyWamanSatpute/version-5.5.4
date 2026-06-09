"use client"

import React, { useState, useEffect } from 'react'
import {
  Box,
  TextField,
  Grid,
  InputAdornment,
} from '@mui/material'
import FormSection from '../../reusable/FormSection'

interface LocationFormProps {
  location?: any | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
  onFormDataChange?: (data: any) => void
}

const LocationForm: React.FC<LocationFormProps> = ({
  location,
  mode,
  onSave,
  onFormDataChange
}) => {
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    capacity: 0,
    active: true,
  })

  useEffect(() => {
    if (location) {
      setFormData({
        name: location.name || '',
        description: location.description || '',
        capacity: location.capacity || 0,
        active: location.active !== false,
      })
    }
  }, [location])

  // Notify parent of form data changes (for modal save buttons)
  useEffect(() => {
    onFormDataChange?.(formData)
  }, [formData, onFormDataChange])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave({
      ...formData,
      capacity: typeof formData.capacity === "number" && Number.isFinite(formData.capacity) ? formData.capacity : 0,
    })
  }

  const isReadOnly = mode === 'view'

  return (
    <Box component="form" onSubmit={handleSubmit} sx={{ width: '100%' }}>
      <FormSection title="">
        <Grid container spacing={2}>
          <Grid item xs={12} sm={6}>
            <TextField
              label="Location Name"
              value={formData.name}
              onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
              required
              disabled={isReadOnly}
              fullWidth
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              label="Capacity"
              type="text"
              value={formData.capacity ? String(formData.capacity) : ""}
              onChange={(e) => {
                const raw = e.target.value
                const next = raw.replace(/[^\d]/g, "")
                setFormData((prev) => ({ ...prev, capacity: next ? parseInt(next, 10) : 0 }))
              }}
              disabled={isReadOnly}
              fullWidth
              inputProps={{
                inputMode: "numeric",
                pattern: "[0-9]*",
              }}
              InputProps={{
                endAdornment: <InputAdornment position="end">m²</InputAdornment>,
              }}
            />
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

export default LocationForm
