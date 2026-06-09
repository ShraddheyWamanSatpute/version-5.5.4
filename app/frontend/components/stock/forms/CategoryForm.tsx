"use client"

import React, { useState, useEffect } from 'react'
import {
  Box,
  TextField,
  Grid,
  Autocomplete,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Button,
} from '@mui/material'
import { createFilterOptions } from "@mui/material/Autocomplete"
import { useStock } from '../../../../backend/context/StockContext'
import ColorSelect from "../../reusable/ColorSelect"

interface CategoryFormProps {
  category?: any | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void
  onFormDataChange?: (data: any) => void
  onRequestCreateSalesDivision?: (seedName: string) => void
  onRequestCreateParentCategory?: (seedName: string) => void
  formPatchKey?: number
  formPatch?: Partial<{
    name: string
    description: string
    kind: 'SaleDivision' | 'Category' | 'Subcategory'
    parentCategory: string
    salesDivision: string
    color: string
  }>
  lockKind?: boolean
}

const CategoryForm: React.FC<CategoryFormProps> = ({
  category,
  mode,
  onSave,
  onFormDataChange,
  onRequestCreateSalesDivision,
  onRequestCreateParentCategory,
  formPatchKey,
  formPatch,
  lockKind = false,
}) => {
  const { state: stockState, createCategory } = useStock()
  const { categories, salesDivisions } = stockState

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    kind: 'Category' as 'SaleDivision' | 'Category' | 'Subcategory',
    parentCategory: '',
    salesDivision: '',
    color: '#1976d2',
  })

  useEffect(() => {
    if (category) {
      setFormData({
        name: category.name || '',
        description: category.description || '',
        kind: category.kind || 'Category',
        parentCategory: category.parentCategory || '',
        salesDivision: category.salesDivision || '',
        color: category.color || '#1976d2',
      })
    }
  }, [category])

  // Notify parent of form data changes
  useEffect(() => {
    if (onFormDataChange) {
      onFormDataChange(formData)
    }
  }, [formData, onFormDataChange])

  useEffect(() => {
    if (formPatchKey == null) return
    if (!formPatch) return
    setFormData((prev) => ({ ...prev, ...formPatch }))
  }, [formPatchKey]) // intentionally only reacts to key bumps

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    await Promise.resolve(onSave(formData))
  }

  const isReadOnly = mode === 'view'

  const [createSalesDivisionOpen, setCreateSalesDivisionOpen] = useState(false)
  const [newSalesDivisionName, setNewSalesDivisionName] = useState("")
  const [newSalesDivisionDescription, setNewSalesDivisionDescription] = useState("")
  const [newSalesDivisionColor, setNewSalesDivisionColor] = useState("#1976d2")
  const [creatingSalesDivision, setCreatingSalesDivision] = useState(false)

  const [createParentCategoryOpen, setCreateParentCategoryOpen] = useState(false)
  const [newParentCategoryName, setNewParentCategoryName] = useState("")
  const [newParentCategoryDescription, setNewParentCategoryDescription] = useState("")
  const [newParentCategorySalesDivisionId, setNewParentCategorySalesDivisionId] = useState("")
  const [newParentCategoryColor, setNewParentCategoryColor] = useState("#1976d2")
  const [creatingParentCategory, setCreatingParentCategory] = useState(false)

  const resetSalesDivisionDialog = () => {
    setNewSalesDivisionName("")
    setNewSalesDivisionDescription("")
    setNewSalesDivisionColor("#1976d2")
  }

  const resetParentCategoryDialog = () => {
    setNewParentCategoryName("")
    setNewParentCategoryDescription("")
    setNewParentCategorySalesDivisionId("")
    setNewParentCategoryColor("#1976d2")
  }

  const handleCreateSalesDivision = async () => {
    if (!createCategory) return
    const name = newSalesDivisionName.trim()
    if (!name) return

    setCreatingSalesDivision(true)
    try {
      const id = await createCategory({
        name,
        description: newSalesDivisionDescription.trim(),
        kind: "SaleDivision",
        color: newSalesDivisionColor,
      })
      if (id) {
        setFormData((prev) => ({ ...prev, salesDivision: id }))
        if (createParentCategoryOpen) {
          setNewParentCategorySalesDivisionId(id)
        }
      }
      setCreateSalesDivisionOpen(false)
      resetSalesDivisionDialog()
    } finally {
      setCreatingSalesDivision(false)
    }
  }

  const handleCreateParentCategory = async () => {
    if (!createCategory) return
    const name = newParentCategoryName.trim()
    const salesDivisionId = newParentCategorySalesDivisionId.trim()
    if (!name || !salesDivisionId) return

    setCreatingParentCategory(true)
    try {
      const id = await createCategory({
        name,
        description: newParentCategoryDescription.trim(),
        kind: "Category",
        salesDivision: salesDivisionId,
        color: newParentCategoryColor,
      })
      if (id) {
        setFormData((prev) => ({ ...prev, parentCategory: id }))
      }
      setCreateParentCategoryOpen(false)
      resetParentCategoryDialog()
    } finally {
      setCreatingParentCategory(false)
    }
  }

  const renderOptionStableKey = (props: any, option: any, state?: any) => {
    const idx = state?.index ?? (props as any)?.["data-option-index"]
    const key = `${String(option?.id || option?.name || "")}__${idx ?? ""}`
    return (
      <li {...props} key={key}>
        {String(option?.name || "")}
      </li>
    )
  }

  const filter = createFilterOptions<any>()
  const isCreateOption = (opt: any) => Boolean(opt && (opt as any).__create)

  return (
    <Box component="form" onSubmit={handleSubmit} sx={{ width: '100%' }}>
      <Grid container spacing={2}>
        <Grid item xs={12} sm={6}>
          <TextField
            label="Category Name"
            value={formData.name}
            onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
            required
            disabled={isReadOnly}
            fullWidth
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <FormControl fullWidth disabled={isReadOnly || lockKind}>
            <InputLabel>Category Type</InputLabel>
            <Select
              value={formData.kind}
              onChange={(e) => setFormData(prev => ({ ...prev, kind: e.target.value as 'SaleDivision' | 'Category' | 'Subcategory' }))}
              label="Category Type"
            >
              <MenuItem value="SaleDivision">Sales Division</MenuItem>
              <MenuItem value="Category">Category</MenuItem>
              <MenuItem value="Subcategory">Subcategory</MenuItem>
            </Select>
          </FormControl>
        </Grid>

        {/* Sales Division - no parent required */}
        {formData.kind === 'SaleDivision' && (
          <Grid item xs={12}>
            <TextField
              label="Sales Division Info"
              value="Sales Divisions are top-level categories and don't require a parent"
              disabled
              fullWidth
              variant="outlined"
              sx={{ 
                '& .MuiInputBase-input': { 
                  color: 'text.secondary',
                  fontStyle: 'italic'
                }
              }}
            />
          </Grid>
        )}

        {/* Category - requires Sales Division as parent */}
        {formData.kind === 'Category' && (
          <Grid item xs={12} sm={6}>
            <Autocomplete
              value={salesDivisions?.find(sd => sd.id === formData.salesDivision) || null}
              onChange={(_, value) => {
                if (isCreateOption(value)) {
                  const seed = String(value?.inputValue || "").trim()
                  if (onRequestCreateSalesDivision) {
                    onRequestCreateSalesDivision(seed)
                  } else {
                    setNewSalesDivisionName(seed)
                    setCreateSalesDivisionOpen(true)
                  }
                  return
                }
                setFormData(prev => ({ ...prev, salesDivision: value?.id || '' }))
              }}
              options={salesDivisions || []}
              getOptionLabel={(option) => option.name || ''}
              renderOption={renderOptionStableKey}
              filterOptions={(options, params) => {
                const filtered = filter(options, params)
                const input = String(params.inputValue || "").trim()
                if (!isReadOnly && input) {
                  const exists = options.some((o: any) => String(o?.name || "").toLowerCase() === input.toLowerCase())
                  if (!exists) {
                    filtered.push({
                      id: "__create_sales_division__",
                      name: `Create "${input}"`,
                      inputValue: input,
                      __create: true,
                    })
                  }
                }
                return filtered
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Parent Sales Division"
                  disabled={isReadOnly}
                  fullWidth
                  required
                />
              )}
              disabled={isReadOnly}
            />
          </Grid>
        )}

        {/* Subcategory - requires Category as parent */}
        {formData.kind === 'Subcategory' && (
          <Grid item xs={12} sm={6}>
            <Autocomplete
              value={categories?.find(c => c.id === formData.parentCategory) || null}
              onChange={(_, value) => {
                if (isCreateOption(value)) {
                  const seed = String(value?.inputValue || "").trim()
                  if (onRequestCreateParentCategory) {
                    onRequestCreateParentCategory(seed)
                  } else {
                    setNewParentCategoryName(seed)
                    setNewParentCategorySalesDivisionId(formData.salesDivision || "")
                    setCreateParentCategoryOpen(true)
                  }
                  return
                }
                setFormData(prev => ({ ...prev, parentCategory: value?.id || '' }))
              }}
              options={categories?.filter(c => c.id !== category?.id) || []}
              getOptionLabel={(option) => option.name || ''}
              renderOption={renderOptionStableKey}
              filterOptions={(options, params) => {
                const filtered = filter(options, params)
                const input = String(params.inputValue || "").trim()
                if (!isReadOnly && input) {
                  const exists = options.some((o: any) => String(o?.name || "").toLowerCase() === input.toLowerCase())
                  if (!exists) {
                    filtered.push({
                      id: "__create_parent_category__",
                      name: `Create "${input}"`,
                      inputValue: input,
                      __create: true,
                    })
                  }
                }
                return filtered
              }}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Parent Category"
                  disabled={isReadOnly}
                  fullWidth
                  required
                />
              )}
              disabled={isReadOnly}
            />
          </Grid>
        )}

        <Grid
          item
          xs={12}
          sm={6}
          sx={{ display: formData.kind === "SaleDivision" ? { xs: "block" } : "block" }}
        >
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

        {/* Keep row width consistent when Sales Division has no "parent" field */}
        {formData.kind === "SaleDivision" ? <Grid item xs={12} sm={6} sx={{ display: { xs: "none", sm: "block" } }} /> : null}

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

      {/* Create Sales Division dialog */}
      <Dialog
        open={createSalesDivisionOpen}
        onClose={() => {
          if (creatingSalesDivision) return
          setCreateSalesDivisionOpen(false)
          resetSalesDivisionDialog()
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Create new sales division</DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            <Grid item xs={12}>
              <TextField
                label="Name"
                value={newSalesDivisionName}
                onChange={(e) => setNewSalesDivisionName(e.target.value)}
                fullWidth
                required
                autoFocus
              />
            </Grid>
            <Grid item xs={12}>
              <TextField label="Category Type" value="Sales Division" disabled fullWidth />
            </Grid>
            <Grid item xs={12}>
              <TextField
                label="Description"
                value={newSalesDivisionDescription}
                onChange={(e) => setNewSalesDivisionDescription(e.target.value)}
                fullWidth
                multiline
                minRows={2}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <ColorSelect label="Color" value={newSalesDivisionColor} onChange={setNewSalesDivisionColor} />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              if (creatingSalesDivision) return
              setCreateSalesDivisionOpen(false)
              resetSalesDivisionDialog()
            }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleCreateSalesDivision}
            disabled={creatingSalesDivision || newSalesDivisionName.trim().length === 0}
          >
            Create
          </Button>
        </DialogActions>
      </Dialog>

      {/* Create Parent Category dialog */}
      <Dialog
        open={createParentCategoryOpen}
        onClose={() => {
          if (creatingParentCategory) return
          setCreateParentCategoryOpen(false)
          resetParentCategoryDialog()
        }}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>Create new parent category</DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            <Grid item xs={12}>
              <TextField
                label="Name"
                value={newParentCategoryName}
                onChange={(e) => setNewParentCategoryName(e.target.value)}
                fullWidth
                required
                autoFocus
              />
            </Grid>
            <Grid item xs={12}>
              <TextField label="Category Type" value="Category" disabled fullWidth />
            </Grid>
            <Grid item xs={12}>
              <Autocomplete
                value={salesDivisions?.find((sd: any) => sd.id === newParentCategorySalesDivisionId) || null}
                onChange={(_, value) => {
                  if (isCreateOption(value)) {
                    const seed = String(value?.inputValue || "").trim()
                    if (seed) {
                      setNewSalesDivisionName(seed)
                      setCreateSalesDivisionOpen(true)
                    }
                    return
                  }
                  setNewParentCategorySalesDivisionId(value?.id || "")
                }}
                options={salesDivisions || []}
                getOptionLabel={(option) => option.name || ""}
                renderOption={renderOptionStableKey}
                filterOptions={(options, params) => {
                  const filtered = filter(options, params)
                  const input = String(params.inputValue || "").trim()
                  if (input) {
                    const exists = options.some(
                      (o: any) => String(o?.name || "").toLowerCase() === input.toLowerCase(),
                    )
                    if (!exists) {
                      filtered.push({
                        id: "__create_sales_division__",
                        name: `Create "${input}"`,
                        inputValue: input,
                        __create: true,
                      })
                    }
                  }
                  return filtered
                }}
                renderInput={(params) => <TextField {...params} label="Sales Division" required fullWidth />}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                label="Description"
                value={newParentCategoryDescription}
                onChange={(e) => setNewParentCategoryDescription(e.target.value)}
                fullWidth
                multiline
                minRows={2}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <ColorSelect label="Color" value={newParentCategoryColor} onChange={setNewParentCategoryColor} />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              if (creatingParentCategory) return
              setCreateParentCategoryOpen(false)
              resetParentCategoryDialog()
            }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleCreateParentCategory}
            disabled={
              creatingParentCategory ||
              newParentCategoryName.trim().length === 0 ||
              newParentCategorySalesDivisionId.trim().length === 0
            }
          >
            Create
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}

export default CategoryForm
