import React from "react"
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { DatePicker } from "@mui/x-date-pickers/DatePicker"

type CustomDateRangeDialogProps = {
  open: boolean
  startDate: Date
  endDate: Date
  onClose: () => void
  onApply: () => void
  onStartDateChange: (value: Date) => void
  onEndDateChange: (value: Date) => void
}

export default function CustomDateRangeDialog({
  open,
  startDate,
  endDate,
  onClose,
  onApply,
  onStartDateChange,
  onEndDateChange,
}: CustomDateRangeDialogProps) {
  return (
    <Dialog open={open} onClose={onClose}>
      <DialogTitle>Select Custom Date Range</DialogTitle>
      <DialogContent>
        <LocalizationProvider dateAdapter={AdapterDateFns}>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2, mt: 2, minWidth: 300 }}>
            <DatePicker
              label="Start Date"
              value={startDate}
              onChange={(newValue) => {
                if (newValue) onStartDateChange(newValue)
              }}
              slotProps={{ textField: { fullWidth: true } }}
            />
            <DatePicker
              label="End Date"
              value={endDate}
              onChange={(newValue) => {
                if (newValue) onEndDateChange(newValue)
              }}
              slotProps={{ textField: { fullWidth: true } }}
            />
          </Box>
        </LocalizationProvider>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button onClick={onApply} variant="contained" color="primary">
          Apply
        </Button>
      </DialogActions>
    </Dialog>
  )
}
