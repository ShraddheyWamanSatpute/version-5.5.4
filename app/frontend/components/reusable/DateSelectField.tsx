"use client"

import type { TextFieldProps } from "@mui/material/TextField"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { DatePicker } from "@mui/x-date-pickers/DatePicker"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"

export type DateSelectFieldProps = {
  label: string
  value: Date | null
  onChange: (next: Date | null) => void
  disabled?: boolean
  required?: boolean
  fullWidth?: boolean
  minDate?: Date
  maxDate?: Date
  /** Merged into DatePicker `slotProps.textField` (e.g. error, helperText). */
  textFieldProps?: Partial<TextFieldProps>
}

/**
 * Shared date picker: UK-style display (dd/MM/yyyy), calendar popover.
 */
export default function DateSelectField({
  label,
  value,
  onChange,
  disabled,
  required,
  fullWidth = true,
  minDate,
  maxDate,
  textFieldProps,
}: DateSelectFieldProps) {
  return (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <DatePicker
        label={label}
        format="dd/MM/yyyy"
        value={value}
        onChange={(date) => {
          if (date != null && !Number.isNaN(date.getTime())) {
            onChange(date)
            return
          }
          onChange(null)
        }}
        disabled={disabled}
        minDate={minDate}
        maxDate={maxDate}
        slotProps={{
          textField: {
            fullWidth,
            required,
            InputLabelProps: { shrink: true },
            ...textFieldProps,
          },
        }}
      />
    </LocalizationProvider>
  )
}
