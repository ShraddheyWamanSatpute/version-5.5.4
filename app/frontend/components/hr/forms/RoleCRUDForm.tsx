"use client"
import { useLocation } from "react-router-dom"

import React, { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react"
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
  createFilterOptions,
} from "@mui/material"
import {
  Work as WorkIcon,
  AttachMoney as AttachMoneyIcon,
} from "@mui/icons-material"
import FormSection from "../../reusable/FormSection"
import { useHR } from "../../../../backend/context/HRContext"
import type { Department, Role } from "../../../../backend/interfaces/HRs"
import CRUDModal, {
  isCrudModalHardDismiss,
  removeWorkspaceFormDraft,
  type CRUDModalFormRef,
} from "../../reusable/CRUDModal"
import DepartmentCRUDForm, { type DepartmentCRUDFormHandle } from "./DepartmentCRUDForm"
import { normalizeEmploymentType } from "../../../utils/fieldNormalization"

interface RoleCRUDFormProps {
  role?: Role | null
  mode: "create" | "edit" | "view"
  onSave: (data: unknown) => void
}

export interface RoleCRUDFormHandle {
  submit: () => void
}

type EmploymentType = "full_time" | "part_time" | "contract" | "temporary"

type RoleFormState = {
  name: string
  description: string
  departmentId: string
  department: string
  employmentType: EmploymentType
  payType: "salary" | "hourly"
  salary: number | ""
  hourlyRate: number | ""
  hoursPerWeek: number | ""
  holidaysPerYear: number | ""
}

type ExtendedRole = Role & {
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

function emptyRoleFormState(): RoleFormState {
  return {
    name: "",
    description: "",
    departmentId: "",
    department: "",
    employmentType: "full_time",
    payType: "salary",
    salary: "",
    hourlyRate: "",
    hoursPerWeek: "",
    holidaysPerYear: 25,
  }
}

const RoleCRUDForm = React.forwardRef<RoleCRUDFormHandle, RoleCRUDFormProps>(({ role, mode, onSave }, ref) => {
  const location = useLocation()
  const { state: hrState, addDepartment, refreshDepartments } = useHR()
  const departmentCRUDFormRef = useRef<DepartmentCRUDFormHandle | null>(null)
  const [departmentCreateModalOpen, setDepartmentCreateModalOpen] = useState(false)
  const [departmentCreateSeedName, setDepartmentCreateSeedName] = useState("")

  const CREATE_DEPARTMENT_VALUE = "__create_department__"
  const CREATE_DEPARTMENT_TYPED_ID = "__create_department_typed__"

  type DepartmentAutocompleteOption = Department & {
    __create?: boolean
    inputValue?: string
  }

  const filterDepartments = createFilterOptions<DepartmentAutocompleteOption>()
  const isCreateDepartmentOption = (opt: unknown) =>
    Boolean(opt && typeof opt === "object" && (opt as DepartmentAutocompleteOption).__create)

  const [formData, setFormData] = useState<RoleFormState>(emptyRoleFormState)

  const resolveRoleDepartment = useCallback(
    (source: Role) => {
      const rawId = String(source.departmentId || (source as any).departmentID || "").trim()
      const rawName = String(source.department || "").trim()
      const departments = hrState.departments || []

      if (rawId) {
        const byId = departments.find((d) => String(d.id) === rawId)
        return { departmentId: rawId, department: byId?.name || rawName }
      }
      if (rawName) {
        const byName = departments.find(
          (d) =>
            String(d.name || "").trim().toLowerCase() === rawName.toLowerCase() ||
            String(d.id) === rawName,
        )
        return { departmentId: byName?.id || "", department: byName?.name || rawName }
      }
      return { departmentId: "", department: "" }
    },
    [hrState.departments],
  )

  useEffect(() => {
    if (!role) {
      setFormData(emptyRoleFormState())
      return
    }
    const ext = role as ExtendedRole
    const sr = ext.salaryRange
    const annualFromRange =
      sr && sr.min > 0 && sr.min === sr.max ? sr.min : sr && sr.min > 0 ? sr.min : undefined
    const payType: "salary" | "hourly" =
      ext.payType ?? (annualFromRange || ext.minSalary ? "salary" : "hourly")
    const { departmentId, department } = resolveRoleDepartment(role)
    setFormData({
      name: role.label || role.name || "",
      description: role.description || "",
      departmentId,
      department,
      employmentType: normalizeEmploymentType(ext.employmentType),
      payType,
      salary:
        ext.salary !== undefined && ext.salary > 0
          ? ext.salary
          : annualFromRange !== undefined
            ? annualFromRange
            : ext.minSalary && ext.minSalary > 0
              ? ext.minSalary
              : "",
      hourlyRate:
        ext.hourlyRate !== undefined && ext.hourlyRate > 0
          ? ext.hourlyRate
          : payType === "hourly" && ext.minSalary
            ? ext.minSalary
            : "",
      hoursPerWeek: ext.hoursPerWeek === undefined || ext.hoursPerWeek === 0 ? "" : ext.hoursPerWeek,
      holidaysPerYear:
        ext.holidaysPerYear === undefined || ext.holidaysPerYear === 0 ? 25 : ext.holidaysPerYear,
    })
  }, [role, resolveRoleDepartment])

  const handleChange = <K extends keyof RoleFormState>(field: K, value: RoleFormState[K]) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const handleSubmit = useCallback(() => {
    const salaryNum = formData.payType === "salary" ? numberOrZero(formData.salary) : 0
    const hourlyNum = formData.payType === "hourly" ? numberOrZero(formData.hourlyRate) : 0
    const submissionData = {
      name: formData.name.trim(),
      label: formData.name.trim() || "Role",
      description: formData.description,
      departmentId: formData.departmentId,
      department: formData.department,
      permissions: [],
      isActive: role ? role.isActive !== false : true,
      employmentType: formData.employmentType,
      payType: formData.payType,
      salary: salaryNum,
      hourlyRate: hourlyNum,
      hoursPerWeek: numberOrZero(formData.hoursPerWeek),
      holidaysPerYear:
        formData.holidaysPerYear === "" ? 0 : Number(formData.holidaysPerYear) || 0,
      minSalary: formData.payType === "salary" ? salaryNum : 0,
      maxSalary: formData.payType === "salary" ? salaryNum : 0,
      createdAt: role?.createdAt || Date.now(),
      updatedAt: Date.now(),
    }
    onSave(submissionData as unknown)
  }, [formData, onSave, role])

  useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

  const isReadOnly = mode === "view"

  const departmentDisplayName =
    formData.department ||
    hrState.departments?.find((d) => d.id === formData.departmentId)?.name ||
    ""

  const departmentAutocompleteOptions = useMemo(() => {
    const active = (hrState.departments || []).filter((d) => d.isActive !== false)
    const seen = new Set<string>()
    return active.filter((d) => {
      const key = String(d.id ?? "").trim()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [hrState.departments])

  const openDepartmentCreate = (seedName = "") => {
    setDepartmentCreateSeedName(seedName.trim())
    setDepartmentCreateModalOpen(true)
  }

  const closeDepartmentCreate = () => {
    setDepartmentCreateModalOpen(false)
    setDepartmentCreateSeedName("")
  }

  const handleDepartmentSelect = (value: string) => {
    if (value === CREATE_DEPARTMENT_VALUE) {
      openDepartmentCreate("")
      return
    }

    const selectedDept = hrState.departments?.find((d) => d.id === value)
    handleChange("departmentId", value)
    handleChange("department", selectedDept?.name || "")
  }

  const selectDepartmentByName = (name: string) => {
    const trimmed = name.trim()
    if (!trimmed) {
      handleChange("departmentId", "")
      handleChange("department", "")
      return
    }
    const match = hrState.departments?.find(
      (d) => String(d.name || "").trim().toLowerCase() === trimmed.toLowerCase(),
    )
    if (match?.id) {
      handleDepartmentSelect(match.id)
      return
    }
    openDepartmentCreate(trimmed)
  }

  const handleCreateDepartment = async (departmentData: unknown) => {
    const maybe = departmentData as Partial<Department> | null | undefined
    const name = typeof maybe?.name === "string" ? maybe.name.trim() : ""
    if (!name) return

    const created = await addDepartment(maybe as Omit<Department, "id">)
    await refreshDepartments(true)

    if (created?.id) {
      handleChange("departmentId", created.id)
      handleChange("department", created.name || "")
    } else {
      const match = name ? hrState.departments?.find((d) => d.name === name) : undefined
      if (match?.id) {
        handleChange("departmentId", match.id)
        handleChange("department", match.name || "")
      }
    }

    closeDepartmentCreate()
    try {
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "roleCRUDFormModal1",
        crudMode: "create",
      })
    } catch {
      // ignore
    }
  }

  const compensationNumberDisplay = (v: number | "") => (v === "" ? "" : String(v))

  return (
    <Box sx={{ width: "100%" }}>
      <FormSection title="Basic Information" icon={<WorkIcon />}>
        <Grid container spacing={3}>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              label="Role name"
              value={formData.name}
              onChange={(e) => handleChange("name", e.target.value)}
              required
              disabled={isReadOnly}
              placeholder="e.g., Chef, Server, Manager"
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            {isReadOnly ? (
              <TextField
                fullWidth
                label="Department"
                value={departmentDisplayName || "Not assigned"}
                disabled
              />
            ) : (
            <Autocomplete
              freeSolo
              selectOnFocus
              clearOnBlur
              handleHomeEndKeys
              options={departmentAutocompleteOptions}
              getOptionLabel={(option) => {
                if (typeof option === "string") return option
                if (isCreateDepartmentOption(option)) {
                  return String(option.name || option.inputValue || "")
                }
                return option.name || option.label || ""
              }}
              getOptionKey={(option) => {
                if (typeof option === "string") return option
                return String(option?.id ?? option?.name ?? "")
              }}
              isOptionEqualToValue={(a, b) => {
                if (typeof a === "string" || typeof b === "string") return a === b
                return String(a?.id || "") === String(b?.id || "")
              }}
              filterOptions={(options, params) => {
                const filtered = filterDepartments(options, params)
                const input = String(params.inputValue || "").trim()
                if (!isReadOnly && input) {
                  const exists = options.some(
                    (o) => String(o.name || "").trim().toLowerCase() === input.toLowerCase(),
                  )
                  if (!exists) {
                    filtered.push({
                      id: CREATE_DEPARTMENT_TYPED_ID,
                      name: `Create "${input}"`,
                      inputValue: input,
                      __create: true,
                      isActive: true,
                      createdAt: 0,
                    } as DepartmentAutocompleteOption)
                  }
                }
                if (!isReadOnly) {
                  filtered.push({
                    id: CREATE_DEPARTMENT_VALUE,
                    name: "+ Create department...",
                    description: "",
                    isActive: true,
                    createdAt: 0,
                  } as DepartmentAutocompleteOption)
                }
                return filtered
              }}
              value={
                formData.departmentId
                  ? hrState.departments?.find((d) => d.id === formData.departmentId) ?? null
                  : null
              }
              onChange={(_, option) => {
                if (option === null) {
                  handleChange("departmentId", "")
                  handleChange("department", "")
                  return
                }
                if (typeof option === "string") {
                  selectDepartmentByName(option)
                  return
                }
                if (isCreateDepartmentOption(option)) {
                  openDepartmentCreate(String(option.inputValue || "").trim())
                  return
                }
                if (option.id === CREATE_DEPARTMENT_VALUE) {
                  openDepartmentCreate("")
                  return
                }
                if (option.id) {
                  handleDepartmentSelect(option.id)
                }
              }}
              disabled={isReadOnly}
              clearOnEscape
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Department"
                  placeholder="Search, select, or type a new department"
                />
              )}
            />
            )}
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
              placeholder="Describe the role's responsibilities and requirements..."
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
            <FormControlFieldset component="fieldset" disabled={isReadOnly} sx={{ width: "100%" }}>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Salary type
              </Typography>
              <RadioGroup
                row
                value={formData.payType}
                onChange={(e) => handleChange("payType", e.target.value as "salary" | "hourly")}
              >
                <FormControlLabel value="hourly" control={<Radio />} label="Hourly rate" />
                <FormControlLabel value="salary" control={<Radio />} label="Salary" />
              </RadioGroup>
            </FormControlFieldset>
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              label="Hourly rate"
              type="text"
              inputProps={{ inputMode: "decimal" }}
              value={compensationNumberDisplay(formData.hourlyRate)}
              onChange={(e) => {
                const next = parseBlankableDecimal(e.target.value)
                if (next !== undefined) handleChange("hourlyRate", next)
              }}
              disabled={isReadOnly || formData.payType !== "hourly"}
              InputProps={{
                startAdornment: <Typography sx={{ mr: 1 }}>£</Typography>,
              }}
            />
          </Grid>
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              label="Annual salary"
              type="text"
              inputProps={{ inputMode: "numeric", pattern: "[0-9]*" }}
              value={compensationNumberDisplay(formData.salary)}
              onChange={(e) => {
                const next = parseBlankableInt(e.target.value)
                if (next !== undefined) handleChange("salary", next)
              }}
              disabled={isReadOnly || formData.payType !== "salary"}
              InputProps={{
                startAdornment: <Typography sx={{ mr: 1 }}>£</Typography>,
              }}
            />
          </Grid>
        </Grid>
      </FormSection>

      <CRUDModal
        open={departmentCreateModalOpen}
        onClose={(reason) => {
          closeDepartmentCreate()
          if (isCrudModalHardDismiss(reason)) {
            closeDepartmentCreate()
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "roleCRUDFormModal1",
          crudMode: "create",
        }}
        title="Create department"
        mode="create"
        onSave={() => void departmentCRUDFormRef.current?.submit()}
        maxWidth="md"
        formRef={departmentCRUDFormRef as React.RefObject<CRUDModalFormRef | null>}
        cancelButtonText={undefined}
        disableEnforceFocus
      >
        <DepartmentCRUDForm
          key={departmentCreateSeedName || "department-create-blank"}
          ref={departmentCRUDFormRef}
          department={
            departmentCreateSeedName
              ? ({ name: departmentCreateSeedName, isActive: true } as Department)
              : null
          }
          mode="create"
          onSave={handleCreateDepartment}
        />
      </CRUDModal>
    </Box>
  )
})

export default RoleCRUDForm
