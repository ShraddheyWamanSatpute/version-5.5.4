"use client"

import type React from "react"
import { useMemo, useState } from "react"
import { useHR } from "../../../backend/context/HRContext"
import { useCompany } from "../../../backend/context/CompanyContext"
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Chip,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Snackbar,
  TextField,
} from "@mui/material"
import { Send as SendIcon } from "@mui/icons-material"
import EmployeeInviteDialog from "./EmployeeInviteDialog"

const InviteEmployee: React.FC = () => {
  const { generateJoinCode, state: hrState } = useHR()
  const { state: companyState } = useCompany()
  const [employeeId, setEmployeeId] = useState("")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canInvite = useMemo(
    () => Boolean(hrState.companyID && (hrState.selectedSiteID || (hrState.sites && hrState.sites.length > 0))),
    [hrState.companyID, hrState.selectedSiteID, hrState.sites],
  )

  const selectedEmployee = (hrState.employees || []).find((e) => e.id === employeeId) || null

  return (
    <Card>
      <CardHeader title="Invite Employee" />
      <CardContent>
        {!canInvite && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            Select a company and site before inviting employees.
          </Alert>
        )}
        <Grid container spacing={2}>
          <Grid item xs={12} md={8}>
            <FormControl fullWidth>
              <InputLabel>Employee</InputLabel>
              <Select label="Employee" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
                <MenuItem value="">
                  <em>Select employee</em>
                </MenuItem>
                {(hrState.employees || []).map((emp) => (
                  <MenuItem key={emp.id} value={emp.id}>
                    {emp.firstName} {emp.lastName}
                    {emp.email ? ` — ${emp.email}` : ""}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={4}>
            <Button
              variant="contained"
              fullWidth
              sx={{ height: "56px" }}
              startIcon={<SendIcon />}
              disabled={!canInvite || !employeeId}
              onClick={() => {
                if (!selectedEmployee) {
                  setError("Select an employee")
                  return
                }
                setDialogOpen(true)
              }}
            >
              Invite employee
            </Button>
          </Grid>
          {selectedEmployee && !(selectedEmployee.userId || (selectedEmployee as any)?.userID) ? (
            <Grid item xs={12}>
              <Chip size="small" label="No linked user account" color="warning" variant="outlined" />
            </Grid>
          ) : null}
        </Grid>
        <Snackbar open={!!error} autoHideDuration={4000} onClose={() => setError(null)} message={error || ""} />
      </CardContent>

      <EmployeeInviteDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        employee={selectedEmployee}
        companyId={companyState.companyID || hrState.companyID || ""}
        companyName={companyState.companyName || hrState.companyName || ""}
        siteId={companyState.selectedSiteID || "default"}
        subsiteId={companyState.selectedSubsiteID || "default"}
        generateJoinCode={generateJoinCode}
      />
    </Card>
  )
}

export default InviteEmployee
