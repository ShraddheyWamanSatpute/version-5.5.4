"use client"

import React, { useCallback, useEffect, useImperativeHandle, useState } from "react"
import {
  Box,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  Typography,
  FormControlLabel,
  RadioGroup,
  Radio,
  FormControl as FormControlFieldset,
  Autocomplete,
  InputAdornment,
} from "@mui/material"
import {
  Business as BusinessIcon,
  AttachMoney as AttachMoneyIcon,
} from "@mui/icons-material"
import FormSection from "../../reusable/FormSection"
import { useHR } from "../../../../backend/context/HRContext"
import type { Department } from "../../../../backend/interfaces/HRs"
import { normalizeEmploymentType } from "../../../utils/fieldNormalization"

interface DepartmentCRUDFormProps {
  department?: Department | null
  mode: "create" | "edit" | "view"
  onSave: (data: unknown) => void
}

export interface DepartmentCRUDFormHandle {
  submit: () => void
}

type EmploymentType = "full_time" | "part_time" | "contract" | "temporary"

type DepartmentFormState = {
  name: string
  description: string
  managerId: string
  employmentType: EmploymentType
  payType: "salary" | "hourly"
  salary: number | ""
  hourlyRate: number | ""
  hoursPerWeek: number | ""
  holidaysPerYear: number | ""
}

type ExtendedDepartment = Department & {
  hourlyRate?: number
  salaryRange?: { min: number; max: number }
  employmentType?: EmploymentType
  payType?: "salary" | "hourly"
  salary?: number
  hoursPerWeek?: number
  holidaysPerYear?: number
}

function parseBlankableInt(s: string): number | "" | undefined {
  const t = s.trim()
  if (t === "") return ""
  if (/^\d+$/.test(t)) return Number(t)
  return undefined
}

function parseBlankableDecimal(s: string): number | "" | undefined {
  const t = s.trim()
  if (t === "") return ""
  if (/^\d*\.?\d*$/.test(t)) {
    const n = Number(t)
    if (Number.isFinite(n)) return n
  }
  return undefined
}

function numberOrZero(v: number | ""): number {
  return v === "" ? 0 : Number(v)
}

const INITIAL_DEPARTMENT_FORM: DepartmentFormState = {
  name: "",
  description: "",
  managerId: "",
  employmentType: "full_time",
  payType: "salary",
  salary: "",
  hourlyRate: "",
  hoursPerWeek: "",
  holidaysPerYear: 25,
}

const DepartmentCRUDForm = React.forwardRef<DepartmentCRUDFormHandle, DepartmentCRUDFormProps>(
  ({ department, mode, onSave }, ref) => {
    const { state: hrState } = useHR()

    const [formData, setFormData] = useState<DepartmentFormState>({ ...INITIAL_DEPARTMENT_FORM })

    useEffect(() => {
      if (!department) {
        setFormData({ ...INITIAL_DEPARTMENT_FORM })
        return
      }
      const ext = department as ExtendedDepartment
      const sr = ext.salaryRange
      const annualFromRange =
        sr && sr.min > 0 && sr.min === sr.max ? sr.min : sr && sr.min > 0 ? sr.min : undefined
      const payType: "salary" | "hourly" =
        ext.payType ?? (annualFromRange || (ext as { minSalary?: number }).minSalary ? "salary" : "hourly")
      const minSal = (ext as { minSalary?: number }).minSalary
      setFormData({
        name: department.name || "",
        description: department.description || "",
        managerId: department.managerId || "",
        employmentType: normalizeEmploymentType(ext.employmentType),
        payType,
        salary:
          ext.salary !== undefined && ext.salary > 0
            ? ext.salary
            : annualFromRange !== undefined
              ? annualFromRange
              : minSal && minSal > 0
                ? minSal
                : "",
        hourlyRate:
          ext.hourlyRate !== undefined && ext.hourlyRate > 0
            ? ext.hourlyRate
            : payType === "hourly" && minSal
              ? minSal
              : "",
        hoursPerWeek: ext.hoursPerWeek === undefined || ext.hoursPerWeek === 0 ? "" : ext.hoursPerWeek,
        holidaysPerYear:
          ext.holidaysPerYear === undefined || ext.holidaysPerYear === 0 ? 25 : ext.holidaysPerYear,
      })
    }, [department])

    const handleChange = <K extends keyof DepartmentFormState>(field: K, value: DepartmentFormState[K]) => {
      setFormData((prev) => ({ ...prev, [field]: value }))
    }

    const handleSubmit = useCallback(() => {
      const salaryNum = formData.payType === "salary" ? numberOrZero(formData.salary) : 0
      const hourlyNum = formData.payType === "hourly" ? numberOrZero(formData.hourlyRate) : 0
      const submissionData = {
        name: formData.name.trim(),
        description: formData.description,
        managerId: formData.managerId,
        isActive: department ? department.isActive !== false : true,
        employmentType: formData.employmentType,
        payType: formData.payType,
        salary: salaryNum,
        hourlyRate: hourlyNum,
        hoursPerWeek: numberOrZero(formData.hoursPerWeek),
        holidaysPerYear:
          formData.holidaysPerYear === "" ? 0 : Number(formData.holidaysPerYear) || 0,
        minSalary: formData.payType === "salary" ? salaryNum : 0,
        maxSalary: formData.payType === "salary" ? salaryNum : 0,
        employees: department?.employees || [],
        roles: department?.roles || [],
        createdAt: department?.createdAt || Date.now(),
        updatedAt: Date.now(),
      }
      onSave(submissionData)
    }, [department, formData, onSave])

    useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

    const isReadOnly = mode === "view"

    const manager = hrState.employees?.find((emp) => emp.id === formData.managerId)

    const compensationNumberDisplay = (v: number | "") => (v === "" ? "" : String(v))

    return (
      <Box sx={{ width: "100%" }}>
        <FormSection title="Basic Information" icon={<BusinessIcon />}>
          <Grid container spacing={3}>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Department name"
                value={formData.name}
                onChange={(e) => handleChange("name", e.target.value)}
                required
                disabled={isReadOnly}
                placeholder="e.g., Kitchen, Front of House, Management"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <Autocomplete
                options={hrState.employees || []}
                getOptionKey={(emp) => String(emp?.id ?? `${emp?.firstName}-${emp?.lastName}`)}
                getOptionLabel={(emp) =>
                  `${emp.firstName || ""} ${emp.lastName || ""}`.trim() +
                  (emp.position ? ` (${emp.position})` : "")
                }
                isOptionEqualToValue={(a, b) => a.id === b.id}
                value={manager ?? null}
                onChange={(_, option) => handleChange("managerId", option?.id ?? "")}
                disabled={isReadOnly}
                clearOnEscape
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Manager"
                    placeholder="Search or select manager"
                  />
                )}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Description"
                multiline
                rows={3}
                value={formData.description}
                onChange={(e) => handleChange("description", e.target.value)}
                disabled={isReadOnly}
                placeholder="Describe the department's purpose and responsibilities..."
              />
            </Grid>
          </Grid>
        </FormSection>

        <FormSection title="Default Employment & Pay" icon={<AttachMoneyIcon />}>
          <Grid container spacing={3}>
            <Grid item xs={12} sm={6}>
              <FormControl fullWidth disabled={isReadOnly}>
                <InputLabel>Employment type</InputLabel>
                <Select
                  value={formData.employmentType}
                  onChange={(e) => handleChange("employmentType", e.target.value as EmploymentType)}
                  label="Employment type"
                >
                  <MenuItem value="full_time">Full-time</MenuItem>
                  <MenuItem value="part_time">Part-time</MenuItem>
                  <MenuItem value="contract">Contract</MenuItem>
                  <MenuItem value="temporary">Temporary</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Hours per week"
                type="text"
                inputProps={{ inputMode: "decimal" }}
                value={formData.hoursPerWeek === "" ? "" : String(formData.hoursPerWeek)}
                onChange={(e) => {
                  const t = e.target.value.trim()
                  if (t === "") {
                    handleChange("hoursPerWeek", "")
                    return
                  }
                  if (/^\d*\.?\d*$/.test(t)) {
                    const n = Number(t)
                    if (Number.isFinite(n)) handleChange("hoursPerWeek", n)
                  }
                }}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label="Holidays per year"
                type="text"
                inputProps={{ inputMode: "numeric", pattern: "[0-9]*" }}
                value={formData.holidaysPerYear === "" ? "" : String(formData.holidaysPerYear)}
                onChange={(e) => {
                  const next = parseBlankableInt(e.target.value)
                  if (next !== undefined) handleChange("holidaysPerYear", next)
                }}
                disabled={isReadOnly}
              />
            </Grid>
            <Grid item xs={12}>
              <Box
                sx={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  columnGap: 2,
                  rowGap: 1,
                }}
              >
                <Typography component="span" variant="subtitle2" sx={{ fontWeight: 600, flexShrink: 0 }}>
                  Salary type
                </Typography>
                <FormControlFieldset
                  component="fieldset"
                  disabled={isReadOnly}
                  sx={{ border: 0, m: 0, p: 0, minWidth: 0, flex: "1 1 auto" }}
                >
                  <RadioGroup
                    row
                    value={formData.payType}
                    onChange={(e) => handleChange("payType", e.target.value as "salary" | "hourly")}
                    sx={{ flexWrap: "wrap", gap: 0.5 }}
                  >
                    <FormControlLabel value="hourly" control={<Radio size="small" />} label="Hourly rate" />
                    <FormControlLabel value="salary" control={<Radio size="small" />} label="Salary" />
                  </RadioGroup>
                </FormControlFieldset>
              </Box>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                fullWidth
                label={formData.payType === "hourly" ? "Hourly rate" : "Annual salary"}
                type="text"
                inputProps={{
                  inputMode: formData.payType === "hourly" ? "decimal" : "numeric",
                  ...(formData.payType === "salary" ? { pattern: "[0-9]*" } : {}),
                }}
                value={
                  formData.payType === "hourly"
                    ? compensationNumberDisplay(formData.hourlyRate)
                    : compensationNumberDisplay(formData.salary)
                }
                onChange={(e) => {
                  if (formData.payType === "hourly") {
                    const next = parseBlankableDecimal(e.target.value)
                    if (next !== undefined) handleChange("hourlyRate", next)
                  } else {
                    const next = parseBlankableInt(e.target.value)
                    if (next !== undefined) handleChange("salary", next)
                  }
                }}
                disabled={isReadOnly}
                placeholder={formData.payType === "hourly" ? "e.g. 12.50" : "e.g. 32000"}
                InputProps={{
                  startAdornment: <Typography sx={{ mr: 1 }}>£</Typography>,
                  endAdornment: (
                    <InputAdornment position="end">
                      <Typography variant="caption" color="text.secondary" component="span">
                        {formData.payType === "hourly" ? "/ hour" : "/ year"}
                      </Typography>
                    </InputAdornment>
                  ),
                }}
              />
            </Grid>
          </Grid>
        </FormSection>
      </Box>
    )
  },
)

DepartmentCRUDForm.displayName = "DepartmentCRUDForm"

export default DepartmentCRUDForm
