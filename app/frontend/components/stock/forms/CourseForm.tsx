"use client"

import React, { useState, useEffect } from 'react'
import {
  Box,
  TextField,
  Grid,
} from '@mui/material'
import FormSection from '../../reusable/FormSection'
import ColorSelect from "../../reusable/ColorSelect"

interface CourseFormProps {
  course?: any | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
  onFormDataChange?: (data: any) => void
}

const CourseForm: React.FC<CourseFormProps> = ({
  course,
  mode,
  onSave,
  onFormDataChange
}) => {
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    displayOrder: 0,
    color: '#1976d2',
    duration: 60,
    price: 0,
    active: true,
    isDefault: false
  })

  useEffect(() => {
    if (course) {
      setFormData({
        name: course.name || '',
        description: course.description || '',
        displayOrder:
          course.displayOrder !== undefined && course.displayOrder !== null
            ? Number(course.displayOrder)
            : 0,
        color: course.color || '#1976d2',
        duration: course.duration || 60,
        price: course.price || 0,
        active: course.active !== false,
        isDefault: course.isDefault || false,
      })
    } else if (mode === 'create') {
      setFormData({
        name: '',
        description: '',
        displayOrder: 0,
        color: '#1976d2',
        duration: 60,
        price: 0,
        active: true,
        isDefault: false,
      })
    }
  }, [course, mode])

  // Notify parent of form data changes (for modal save buttons)
  useEffect(() => {
    onFormDataChange?.(formData)
  }, [formData, onFormDataChange])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    onSave(formData)
  }

  const isReadOnly = mode === 'view'

  return (
    <Box component="form" onSubmit={handleSubmit} sx={{ width: '100%' }}>
      <FormSection title="">
        <Grid container spacing={2}>
          <Grid item xs={12} sm={6}>
            <TextField
              label="Course Name"
              value={formData.name}
              onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
              required
              disabled={isReadOnly}
              fullWidth
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <ColorSelect
              label="Color"
              value={formData.color}
              onChange={(next) => setFormData((prev) => ({ ...prev, color: next }))}
              disabled={isReadOnly}
              fullWidth
              size="medium"
              variant="outlined"
            />
          </Grid>
          <Grid item xs={12}>
            <TextField
              label="Display Order"
              value={formData.displayOrder}
              disabled
              fullWidth
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              label="Duration (minutes)"
              type="number"
              value={formData.duration}
              onChange={(e) => setFormData(prev => ({ ...prev, duration: parseInt(e.target.value) || 60 }))}
              disabled={isReadOnly}
              fullWidth
              inputProps={{ min: 1 }}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              label="Price"
              type="number"
              value={formData.price}
              onChange={(e) => setFormData(prev => ({ ...prev, price: parseFloat(e.target.value) || 0 }))}
              disabled={isReadOnly}
              fullWidth
              inputProps={{ min: 0, step: 0.01 }}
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

export default CourseForm
