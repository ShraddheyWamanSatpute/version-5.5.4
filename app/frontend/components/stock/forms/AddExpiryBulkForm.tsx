"use client"

import React, { forwardRef, useCallback, useImperativeHandle, useState } from "react"
import {
  Box,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Select,
  Stack,
  TextField,
} from "@mui/material"
import type { CRUDModalFormRef } from "../../reusable/CRUDModal"

export type AddExpiryBulkFormValues = {
  preset: "3d" | "2w" | "1m" | "3m" | "custom"
  customAmount: number
  customUnit: "days" | "weeks" | "months"
}

const defaultValues = (): AddExpiryBulkFormValues => ({
  preset: "3d",
  customAmount: 1,
  customUnit: "days",
})

export interface AddExpiryBulkFormProps {
  onApply: (values: AddExpiryBulkFormValues) => Promise<void>
}

const AddExpiryBulkForm = forwardRef<CRUDModalFormRef, AddExpiryBulkFormProps>(function AddExpiryBulkForm(
  { onApply },
  ref,
) {
  const [values, setValues] = useState<AddExpiryBulkFormValues>(defaultValues)

  const runApply = useCallback(async () => {
    await onApply(values)
  }, [onApply, values])

  const handleFormSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault()
      await runApply()
    },
    [runApply],
  )

  useImperativeHandle(
    ref,
    () => ({
      submit: () => runApply(),
      getWorkspaceDraft: () => values,
      applyWorkspaceDraft: (draft: unknown) => {
        const d = draft as Partial<AddExpiryBulkFormValues> | null
        if (!d || typeof d !== "object") return
        setValues((prev) => ({
          ...prev,
          preset: (d.preset as AddExpiryBulkFormValues["preset"]) ?? prev.preset,
          customAmount: typeof d.customAmount === "number" ? d.customAmount : prev.customAmount,
          customUnit: (d.customUnit as AddExpiryBulkFormValues["customUnit"]) ?? prev.customUnit,
        }))
      },
    }),
    [values, runApply],
  )

  const setPreset = (preset: AddExpiryBulkFormValues["preset"]) => {
    setValues((p) => ({ ...p, preset }))
  }

  return (
    <Box component="form" onSubmit={handleFormSubmit} sx={{ width: "100%" }} noValidate>
      <RadioGroup value={values.preset} onChange={(e) => setPreset(e.target.value as AddExpiryBulkFormValues["preset"])}>
        <FormControlLabel value="3d" control={<Radio size="small" />} label="3 days" />
        <FormControlLabel value="2w" control={<Radio size="small" />} label="2 weeks" />
        <FormControlLabel value="1m" control={<Radio size="small" />} label="1 month" />
        <FormControlLabel value="3m" control={<Radio size="small" />} label="3 months" />
        <FormControlLabel value="custom" control={<Radio size="small" />} label="Custom" />
      </RadioGroup>
      {values.preset === "custom" && (
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ mt: 2 }} alignItems={{ sm: "center" }}>
          <TextField
            size="small"
            type="number"
            label="Amount"
            value={values.customAmount}
            onChange={(e) =>
              setValues((p) => ({ ...p, customAmount: Math.max(0, Number(e.target.value) || 0) }))
            }
            inputProps={{ min: 0, step: 1 }}
            sx={{ width: 120 }}
          />
          <FormControl size="small" sx={{ minWidth: 140 }}>
            <InputLabel id="add-expiry-unit">Unit</InputLabel>
            <Select
              labelId="add-expiry-unit"
              label="Unit"
              value={values.customUnit}
              onChange={(e) =>
                setValues((p) => ({
                  ...p,
                  customUnit: e.target.value as AddExpiryBulkFormValues["customUnit"],
                }))
              }
            >
              <MenuItem value="days">Days</MenuItem>
              <MenuItem value="weeks">Weeks</MenuItem>
              <MenuItem value="months">Months</MenuItem>
            </Select>
          </FormControl>
        </Stack>
      )}
    </Box>
  )
})

export default AddExpiryBulkForm
