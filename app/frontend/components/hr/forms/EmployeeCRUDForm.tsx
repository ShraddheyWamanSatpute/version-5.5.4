"use client"

import React, { useCallback, useEffect, useImperativeHandle, useMemo, useState } from "react"
import {
  Autocomplete,
  Box,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  FormControlLabel,
  Typography,
  Avatar,
  Button,
  IconButton,
  Tabs,
  Tab,
  RadioGroup,
  Radio,
  Checkbox,
  Alert,
  Paper,
  Stack,
  List,
  ListItem,
  Divider,
  Chip,
} from '@mui/material'
import { DatePicker } from '@mui/x-date-pickers/DatePicker'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns'
import { isValid } from 'date-fns'
import { enGB } from 'date-fns/locale'
import {
  PhotoCamera as PhotoCameraIcon,
  Delete as DeleteIcon,
  Person as PersonIcon,
  Work as WorkIcon,
  AttachMoney as AttachMoneyIcon,
  Add as AddIcon,
  AccountBalance as AccountBalanceIcon,
  School as SchoolIcon,
  Description as DescriptionIcon,
  Link as LinkIcon,
  AttachFile as AttachFileIcon,
  CloudUpload as CloudUploadIcon,
  Delete as DeleteDocumentIcon,
  GetApp as DownloadIcon,
  Business as BusinessIcon,
} from '@mui/icons-material'
import FormSection from '../../reusable/FormSection'
import { useHR } from '../../../../backend/context/HRContext'
import { useCompany } from '../../../../backend/context/CompanyContext'
import { useSettings } from '../../../../backend/context/SettingsContext'
import type { Contract, ContractTemplate, Employee, EmployeeSiteAssignment } from '../../../../backend/interfaces/HRs'
import { normalizeEmploymentType } from '../../../utils/fieldNormalization'
import {
  mergeContractTemplateBody,
  resolveCompanyDisplayName,
} from '../../../utils/contractTemplateMerge'

interface EmployeeCRUDFormProps {
  employee?: Employee | null
  mode: 'create' | 'edit' | 'view'
  onSave: (data: any) => void | Promise<void>
}

export interface EmployeeCRUDFormHandle {
  submit: () => void | Promise<void>
}

interface TabPanelProps {
  children?: React.ReactNode
  index: number
  value: number
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props
  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`employee-tabpanel-${index}`}
      aria-labelledby={`employee-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ pt: 2 }}>{children}</Box>}
    </div>
  )
}

function employeeDocumentLabel(docUrl: string, fallbackIndex: number): string {
  try {
    const pathname = new URL(docUrl).pathname
    const segment = pathname.split("/").filter(Boolean).pop()
    if (segment) {
      return decodeURIComponent(segment.replace(/\+/g, " "))
    }
  } catch {
    /* ignore */
  }
  return `Document ${fallbackIndex + 1}`
}

function contractStatusChipColor(status: string): "default" | "success" | "warning" | "error" {
  const s = status.toLowerCase()
  if (/(signed|active|accepted|approved)/i.test(s)) return "success"
  if (/(expired|terminated|rejected|void)/i.test(s)) return "error"
  if (/(pending|sent|awaiting)/i.test(s)) return "warning"
  return "default"
}

function createEmptyEmployeeFormData() {
  return {
    firstName: "",
    lastName: "",
    middleName: "",
    email: "",
    phone: "",
    gender: "",
    dateOfBirth: null as Date | null,
    nationalInsuranceNumber: "",
    hireDate: new Date(),
    status: "active" as "active" | "inactive" | "on_leave" | "terminated",
    roleId: "",
    departmentId: "",
    employmentType: "full_time" as "full_time" | "part_time" | "contract" | "temporary",
    payType: "salary" as "salary" | "hourly",
    salary: "" as number | "",
    hourlyRate: "" as number | string,
    hoursPerWeek: 40 as number | "",
    holidaysPerYear: 25 as number | "",
    photo: "",
    address: {
      street: "",
      city: "",
      state: "",
      zipCode: "",
      country: "UK",
    },
    emergencyContact: {
      name: "",
      relationship: "",
      phone: "",
      email: "",
    },
    bankDetails: {
      accountName: "",
      accountNumber: "",
      routingNumber: "",
      bankName: "",
    },
    taxCode: "1257L",
    taxCodeBasis: "cumulative" as "cumulative" | "week1month1",
    niCategory: "A" as "A" | "B" | "C" | "F" | "H" | "I" | "J" | "L" | "M" | "S" | "V" | "Z",
    isDirector: false,
    directorNICalculationMethod: "annual" as "annual" | "alternative",
    starterDeclaration: undefined as "A" | "B" | "C" | undefined,
    studentLoanPlan: "none" as "none" | "plan1" | "plan2" | "plan4",
    hasPostgraduateLoan: false,
    autoEnrolmentStatus: "not_eligible" as "eligible" | "enrolled" | "opted_out" | "not_eligible" | "postponed",
    pensionSchemeReference: "",
    pensionContributionPercentage: 5,
    paymentFrequency: "monthly" as "weekly" | "fortnightly" | "four_weekly" | "monthly",
    troncParticipant: false,
    troncType: "points" as "points" | "flat_rate" | "percentage",
    troncPoints: "" as number | "",
    troncFlatRate: "" as number | "",
    troncPercentage: "" as number | "",
    doNotIncludeOnRota: false,
  }
}

const EmployeeCRUDForm = React.forwardRef<EmployeeCRUDFormHandle, EmployeeCRUDFormProps>(
  ({ employee, mode, onSave }, ref) => {
  const {
    state: hrState,
    createContract,
    fetchContractTemplates,
    initializeDefaultContractTemplates,
    refreshContracts,
  } = useHR()
  const { state: companyState } = useCompany()
  const { state: settingsState } = useSettings()
  const [tabValue, setTabValue] = useState(0)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null)
  const [contractTemplates, setContractTemplates] = useState<ContractTemplate[]>([])
  const [selectedTemplateId, setSelectedTemplateId] = useState("")
  const [contractStartDate, setContractStartDate] = useState<Date>(() => new Date())
  const [loadingContractTemplates, setLoadingContractTemplates] = useState(false)
  const [generatingContract, setGeneratingContract] = useState(false)
  const [contractFeedback, setContractFeedback] = useState<{
    severity: "success" | "error" | "info"
    message: string
  } | null>(null)

  /** Decimal text → number | ''; plain zero (0, 0.0) shows as blank; keep 0.5 etc. `undefined` = ignore input. */
  const parseBlankableDecimal = (raw: string): number | '' | undefined => {
    const t = raw.trim()
    if (t === '') return ''
    if (t === '.' || !/^\d*\.?\d*$/.test(t)) return undefined
    const n = Number(t)
    if (!Number.isFinite(n)) return undefined
    const frac = t.includes('.') ? t.slice(t.indexOf('.') + 1) : ''
    const hasSigDec = /[1-9]/.test(frac)
    if (n === 0 && !hasSigDec) return ''
    return n
  }

  /** Whole number text (salary); zero as blank. */
  const parseBlankableInt = (raw: string): number | '' | undefined => {
    const t = raw.trim()
    if (t === '') return ''
    if (!/^\d*$/.test(t)) return undefined
    const n = Number(t)
    if (!Number.isFinite(n)) return undefined
    if (n === 0) return ''
    return n
  }

  const parseBlankablePercentage = (raw: string): number | '' | undefined => {
    const v = parseBlankableDecimal(raw)
    if (v === undefined || v === '' || typeof v !== 'number') return v
    return Math.min(100, Math.max(0, v))
  }

  const compensationNumberDisplay = (v: number | '') =>
    v === '' || v === 0 ? '' : String(v)

  const hourlyRateDisplay = (v: number | string | '') =>
    v === '' || v === 0 ? '' : String(v)

  const parseHourlyRateInput = (raw: string): string | undefined => {
    const next = raw.replace(",", ".")
    if (next === '') return ''
    if (/^\d*(?:\.\d{0,2})?$/.test(next)) return next
    return undefined
  }

  const normalizeHourlyRateValue = (value: number | string | ''): number | '' => {
    if (value === '') return ''
    const n = Number(value)
    if (!Number.isFinite(n) || n === 0) return ''
    return Math.round(n * 100) / 100
  }

  const formatHourlyRateForEdit = (value: number | string | ''): string | '' => {
    const n = normalizeHourlyRateValue(value)
    return n === '' ? '' : n.toFixed(2)
  }

  const [formData, setFormData] = useState(createEmptyEmployeeFormData)

  // Emergency contacts array for multiple contacts
  const [emergencyContacts, setEmergencyContacts] = useState<Array<{
    id: string
    name: string
    relationship: string
    phone: string
    email: string
  }>>([])

  // Multi-site assignments
  const [siteAssignments, setSiteAssignments] = useState<EmployeeSiteAssignment[]>([])

  const getSiteId = (site: any) => String(site?.siteID || site?.id || '')

  const getSubsiteId = (subsite: any) => String(subsite?.subsiteID || subsite?.id || '')

  const getSubsitesForAssignment = useCallback((siteId?: string) => {
    const selectedSiteId = String(siteId || '').trim()
    if (!selectedSiteId) return []

    const site = (companyState.sites || []).find((item: any) => getSiteId(item) === selectedSiteId)
    const siteSubsites = site?.subsites
      ? Array.isArray(site.subsites)
        ? site.subsites
        : Object.values(site.subsites)
      : []

    if (siteSubsites.length > 0) return siteSubsites

    return (companyState.subsites || []).filter((subsite: any) => {
      const parentSiteId = String(subsite?.location || subsite?.siteId || subsite?.siteID || '').trim()
      return parentSiteId === selectedSiteId
    })
  }, [companyState.sites, companyState.subsites])

  const normalizedSiteAssignments = useMemo(() => (
    siteAssignments
      .map((assignment) => {
        const normalized: EmployeeSiteAssignment = {
          id: String(assignment.id || `site-${Date.now()}`),
          siteId: String(assignment.siteId || '').trim(),
          subsiteId: assignment.subsiteId ? String(assignment.subsiteId).trim() : undefined,
          startDate: Number.isFinite(Number(assignment.startDate)) && Number(assignment.startDate) > 0 ? Number(assignment.startDate) : undefined,
        }

        Object.keys(normalized).forEach((key) => {
          if ((normalized as any)[key] === undefined) delete (normalized as any)[key]
        })

        return normalized
      })
      .filter((assignment) => assignment.siteId)
  ), [siteAssignments])

  const resolveDepartmentId = useCallback((departmentValue?: string) => {
    if (!departmentValue) return ''
    const department = hrState.departments?.find(
      (item) => item.id === departmentValue || item.name === departmentValue,
    )
    return department?.id || departmentValue
  }, [hrState.departments])

  // Sync department when role is set (for existing employees or when role changes)
  useEffect(() => {
    if (formData.roleId && hrState.roles && hrState.roles.length > 0) {
      const selectedRole = hrState.roles.find(r => r.id === formData.roleId)
      if (selectedRole) {
        // Check both departmentId (primary) and department (fallback) fields
        const roleDeptId = resolveDepartmentId(
          selectedRole.departmentId || (selectedRole as any).departmentID || (selectedRole as any).department,
        )
        if (roleDeptId) {
          // Only update if department is not set or doesn't match the role's department
          if (!formData.departmentId || formData.departmentId !== roleDeptId) {
            console.log("🔍 EmployeeCRUDForm - useEffect syncing department from role:", {
              roleId: formData.roleId,
              roleName: selectedRole.label || selectedRole.name,
              departmentId: roleDeptId,
              currentDepartmentId: formData.departmentId
            })
            setFormData(prev => ({
              ...prev,
              departmentId: roleDeptId
            }))
          }
        }
      }
    }
  }, [formData.departmentId, formData.roleId, hrState.roles, resolveDepartmentId])

  const departmentAutocompleteOptions = useMemo(() => hrState.departments ?? [], [hrState.departments])

  const roleAutocompleteOptions = useMemo(() => {
    const roles = hrState.roles ?? []
    const rid = String(formData.roleId ?? "").trim()
    const deptId = String(formData.departmentId ?? "").trim()
    let list =
      !deptId
        ? roles
        : roles.filter((role) => {
            const roleDeptId = resolveDepartmentId(
              role.departmentId || (role as any).departmentID || (role as any).department,
            )
            return roleDeptId === deptId
          })
    if (rid && !list.some((r) => String(r.id) === rid)) {
      const found = roles.find((r) => String(r.id) === rid)
      if (found) list = [found, ...list]
    }
    const seen = new Set<string>()
    return list.filter((role) => {
      const key = String(role.id ?? "").trim()
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [hrState.roles, formData.departmentId, formData.roleId, resolveDepartmentId])

  const selectedDepartmentAutocomplete = useMemo(() => {
    const id = String(formData.departmentId ?? "").trim()
    if (!id) return null
    return departmentAutocompleteOptions.find((d) => String(d.id) === id) ?? null
  }, [departmentAutocompleteOptions, formData.departmentId])

  const selectedRoleAutocomplete = useMemo(() => {
    const id = String(formData.roleId ?? "").trim()
    if (!id) return null
    return (hrState.roles ?? []).find((r) => String(r.id) === id) ?? null
  }, [hrState.roles, formData.roleId])

  // Update form data when employee prop changes
  useEffect(() => {
    if (employee) {
      const roleId = employee.roleId || ''
      const departmentId = resolveDepartmentId(
        employee.departmentId || (employee as any).departmentID || employee.department || '',
      )
      
      // If role is set but department is not, try to get department from role
      let finalDepartmentId = departmentId
      if (roleId && !departmentId) {
        const role = hrState.roles?.find(r => r.id === roleId)
        if (role) {
          finalDepartmentId = resolveDepartmentId(
            role.departmentId || (role as any).departmentID || (role as any).department,
          )
        }
      }
      
      setFormData({
        firstName: employee.firstName || '',
        lastName: employee.lastName || '',
        middleName: employee.middleName || '',
        email: employee.email || '',
        phone: employee.phone || '',
        gender: employee.gender || '',
        dateOfBirth: employee.dateOfBirth ? new Date(employee.dateOfBirth) : null,
        nationalInsuranceNumber: employee.nationalInsuranceNumber || '',
        hireDate: employee.hireDate ? new Date(employee.hireDate) : new Date(),
        status: employee.status || 'active',
        roleId: roleId,
        departmentId: finalDepartmentId,
        employmentType: normalizeEmploymentType(employee.employmentType),
        payType: employee.payType || 'salary',
        salary: (employee.salary ?? 0) === 0 ? '' : (employee.salary as any),
        hourlyRate: formatHourlyRateForEdit((employee.hourlyRate ?? 0) as any),
        hoursPerWeek: (employee.hoursPerWeek ?? 40) === 0 ? '' : (employee.hoursPerWeek as any) || 40,
        holidaysPerYear: (employee.holidaysPerYear ?? 25) === 0 ? '' : (employee.holidaysPerYear as any) || 25,
        photo: employee.photo || '',
        address: employee.address || {
          street: '',
          city: '',
          state: '',
          zipCode: '',
          country: 'UK'
        },
        emergencyContact: employee.emergencyContact ? {
          name: employee.emergencyContact.name || '',
          relationship: employee.emergencyContact.relationship || '',
          phone: employee.emergencyContact.phone || '',
          email: (employee.emergencyContact as any).email || ''
        } : {
          name: '',
          relationship: '',
          phone: '',
          email: ''
        },
        bankDetails: employee.bankDetails || {
          accountName: '',
          accountNumber: '',
          routingNumber: '',
          bankName: ''
        },
        // HMRC Fields
        taxCode: employee.taxCode || '1257L',
        taxCodeBasis: employee.taxCodeBasis || 'cumulative',
        niCategory: employee.niCategory || 'A',
        isDirector: employee.isDirector || false,
        directorNICalculationMethod: employee.directorNICalculationMethod || 'annual',
        starterDeclaration: employee.starterDeclaration,
        studentLoanPlan: employee.studentLoanPlan || 'none',
        hasPostgraduateLoan: employee.hasPostgraduateLoan || false,
        autoEnrolmentStatus: employee.autoEnrolmentStatus || 'not_eligible',
        pensionSchemeReference: employee.pensionSchemeReference || '',
        pensionContributionPercentage: employee.pensionContributionPercentage || 5,
        paymentFrequency: employee.paymentFrequency || 'monthly',
        troncParticipant: employee.troncParticipant || false,
        troncType: (employee as any).troncType || 'points',
        troncPoints: (employee.troncPoints ?? 0) === 0 ? '' : (employee.troncPoints as any),
        troncFlatRate: ((employee as any).troncFlatRate ?? 0) === 0 ? '' : ((employee as any).troncFlatRate as any),
        troncPercentage: ((employee as any).troncPercentage ?? 0) === 0 ? '' : ((employee as any).troncPercentage as any),
        doNotIncludeOnRota: employee.doNotIncludeOnRota || false,
      })
      setPhotoPreview(employee.photo || null)

      // Keep the multi-contact UI in sync with stored data.
      // Source of truth (historical): employee.emergencyContact (single).
      // Optional newer shape: employee.emergencyContacts (array).
      const existingContactsRaw = (employee as any).emergencyContacts
      const existingContacts: Array<any> = Array.isArray(existingContactsRaw)
        ? existingContactsRaw
        : employee.emergencyContact
          ? [employee.emergencyContact]
          : []

      setEmergencyContacts(
        existingContacts.map((c, idx) => ({
          id: String(c?.id ?? idx),
          name: String(c?.name ?? ''),
          relationship: String(c?.relationship ?? ''),
          phone: String(c?.phone ?? ''),
          email: String(c?.email ?? ''),
        })),
      )

      const existingAssignments = Array.isArray((employee as any).siteAssignments)
        ? (employee as any).siteAssignments
        : []
      setSiteAssignments(
        existingAssignments.map((a: any, idx: number) => ({
          id: String(a?.id ?? `site-${idx}-${Date.now()}`),
          siteId: String(a?.siteId ?? ''),
          subsiteId: a?.subsiteId ? String(a.subsiteId) : undefined,
          roleId: String(a?.roleId ?? ''),
          departmentId: String(a?.departmentId ?? ''),
          employmentType: a?.employmentType || 'full_time',
          payType: a?.payType || 'salary',
          salary: Number(a?.salary ?? 0) || undefined,
          hourlyRate: Number(a?.hourlyRate ?? 0) || undefined,
          hoursPerWeek: Number(a?.hoursPerWeek ?? 40) || undefined,
          holidaysPerYear: Number(a?.holidaysPerYear ?? 25) || undefined,
          status: a?.status || 'active',
          startDate: a?.startDate ? Number(a.startDate) : undefined,
          endDate: a?.endDate ? Number(a.endDate) : undefined,
        })),
      )
    } else {
      setFormData(createEmptyEmployeeFormData())
      setPhotoPreview(null)
      setTabValue(0)
      setEmergencyContacts([])
      setSiteAssignments([])
    }
  }, [employee, hrState.roles, resolveDepartmentId])

  const handleChange = (field: string, value: any) => {
    if (field.includes('.')) {
      const [parent, child] = field.split('.')
      setFormData(prev => ({
        ...prev,
        [parent]: {
          ...(prev[parent as keyof typeof prev] as any || {}),
          [child]: value
        }
      }))
    } else {
      setFormData(prev => ({
        ...prev,
        [field]: value
      }))
    }
  }

  /**
   * MUI DatePicker can emit `null` while the user is typing an incomplete/invalid date.
   * If we store that `null` into state, the field keeps clearing and "won't let you type".
   * So we only commit when the date is valid.
   */
  const handleSafeDateChange = (field: 'dateOfBirth' | 'hireDate', date: Date | null) => {
    setFormData(prev => {
      const prevValue = prev[field]

      // For DOB, allow explicit clears (e.g. clear button), but ignore repeated nulls while typing from empty.
      if (date === null) {
        if (field === 'dateOfBirth') {
          return prevValue === null ? prev : { ...prev, dateOfBirth: null }
        }
        // Hire date is required; ignore nulls (common during typing).
        return prev
      }

      if (!isValid(date)) return prev
      return { ...prev, [field]: date }
    })
  }

  const handleTabChange = (_: React.SyntheticEvent, newValue: number) => {
    setTabValue(newValue)
  }

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      const reader = new FileReader()
      reader.onload = () => {
        const result = reader.result as string
        setPhotoPreview(result)
        handleChange('photo', result)
      }
      reader.readAsDataURL(file)
    }
  }

  const handleRemovePhoto = () => {
    setPhotoPreview(null)
    handleChange('photo', '')
  }

  const addEmergencyContact = () => {
    const newContact = {
      id: Date.now().toString(),
      name: '',
      relationship: '',
      phone: '',
      email: ''
    }
    setEmergencyContacts(prev => [...prev, newContact])
  }

  const updateEmergencyContact = (id: string, updates: Partial<typeof emergencyContacts[0]>) => {
    setEmergencyContacts(prev => prev.map(contact => 
      contact.id === id ? { ...contact, ...updates } : contact
    ))
  }

  const removeEmergencyContact = (id: string) => {
    setEmergencyContacts(prev => prev.filter(contact => contact.id !== id))
  }

  // Multi-site assignment helpers
  const addSiteAssignment = () => {
    const newAssignment: EmployeeSiteAssignment = {
      id: `site-${Date.now()}`,
      siteId: '',
      startDate: Date.now(),
    }
    setSiteAssignments(prev => [...prev, newAssignment])
  }

  const updateSiteAssignment = (id: string, updates: Partial<EmployeeSiteAssignment>) => {
    setSiteAssignments(prev => prev.map(a => a.id === id ? { ...a, ...updates } : a))
  }

  const removeSiteAssignment = (id: string) => {
    setSiteAssignments(prev => prev.filter(a => a.id !== id))
  }

  const isReadOnly = mode === 'view'

  const resolveEmployeeRoleName = useCallback(
    (emp: Employee) => {
      const roleId = emp.roleId || formData.roleId
      if (!roleId) return emp.position || ""
      const role = hrState.roles?.find((r) => r.id === roleId)
      return (role?.label || role?.name || emp.position || "").trim()
    },
    [formData.roleId, hrState.roles],
  )

  const selectedContractTemplate = useMemo(
    () => contractTemplates.find((t) => t.id === selectedTemplateId),
    [contractTemplates, selectedTemplateId],
  )

  const contractPreviewHtml = useMemo(() => {
    if (!employee?.id || !selectedContractTemplate?.bodyHtml) return ""
    const start = contractStartDate
    if (!isValid(start)) return ""
    return mergeContractTemplateBody(selectedContractTemplate.bodyHtml, employee, {
      companyName: resolveCompanyDisplayName(companyState),
      contractStart: start,
      contractEnd: null,
      departments: hrState.departments || [],
      roleName: resolveEmployeeRoleName(employee),
    })
  }, [
    employee,
    selectedContractTemplate,
    contractStartDate,
    companyState,
    hrState.departments,
    resolveEmployeeRoleName,
  ])

  useEffect(() => {
    if (tabValue !== 5 || !employee?.id) return
    let cancelled = false
    const loadTemplates = async () => {
      setLoadingContractTemplates(true)
      setContractFeedback(null)
      try {
        let templates = (hrState.contractTemplates || []).filter((t) => t.active !== false)
        if (templates.length === 0) {
          await initializeDefaultContractTemplates()
          templates = (await fetchContractTemplates()).filter((t) => t.active !== false)
        }
        if (cancelled) return
        setContractTemplates(templates)
        setSelectedTemplateId((prev) => {
          if (prev && templates.some((t) => t.id === prev)) return prev
          return templates[0]?.id || ""
        })
      } catch (error) {
        console.error("Failed to load contract templates:", error)
        if (!cancelled) {
          setContractFeedback({
            severity: "error",
            message: "Could not load contract templates. Try again or create templates in HR Contracts.",
          })
        }
      } finally {
        if (!cancelled) setLoadingContractTemplates(false)
      }
    }
    void loadTemplates()
    return () => {
      cancelled = true
    }
  }, [
    tabValue,
    employee?.id,
    hrState.contractTemplates,
    fetchContractTemplates,
    initializeDefaultContractTemplates,
  ])

  const handleGenerateContract = useCallback(async () => {
    if (!employee?.id || isReadOnly) return
    const tpl = contractTemplates.find((t) => t.id === selectedTemplateId)
    if (!tpl?.bodyHtml) {
      setContractFeedback({ severity: "error", message: "Select a contract template." })
      return
    }
    const start = contractStartDate
    if (!isValid(start)) {
      setContractFeedback({ severity: "error", message: "Choose a valid contract start date." })
      return
    }
    const existing = hrState.contracts?.find((c) => c.employeeId === employee.id)
    if (existing) {
      setContractFeedback({
        severity: "info",
        message: "This employee already has a contract. Remove or update it from HR Contracts if you need a new one.",
      })
      return
    }

    setGeneratingContract(true)
    setContractFeedback(null)
    try {
      const now = Date.now()
      const roleName = resolveEmployeeRoleName(employee)
      const bodyHtml = mergeContractTemplateBody(tpl.bodyHtml, employee, {
        companyName: resolveCompanyDisplayName(companyState),
        contractStart: start,
        contractEnd: null,
        departments: hrState.departments || [],
        roleName,
      })
      const createdBy =
        (settingsState.user as { uid?: string; userID?: string } | null | undefined)?.uid ||
        (settingsState.user as { uid?: string; userID?: string } | null | undefined)?.userID ||
        "system"

      const contractDataRaw: Record<string, unknown> = {
        employeeId: employee.id,
        type: tpl.defaultType || "permanent",
        startDate: start.getTime(),
        probationPeriod: tpl.defaultProbationMonths,
        salary: employee.salary || 0,
        benefits: tpl.defaultBenefits || [],
        terms: tpl.terms || [],
        workingHours: employee.hoursPerWeek ? `${employee.hoursPerWeek} hours/week` : undefined,
        holidayEntitlement: employee.holidaysPerYear ? `${employee.holidaysPerYear} days/year` : undefined,
        status: "draft",
        createdBy,
        createdAt: now,
        updatedAt: now,
        templateId: tpl.id,
        roleId: employee.roleId,
        roleName: roleName || undefined,
        contractTitle: `${tpl.name} - ${employee.firstName} ${employee.lastName}`.trim(),
        bodyHtml,
      }

      const contractData = Object.fromEntries(
        Object.entries(contractDataRaw).filter(([, value]) => value !== undefined),
      ) as Omit<Contract, "id">

      const created = await createContract(contractData)
      if (!created) {
        setContractFeedback({ severity: "error", message: "Failed to create contract. Please try again." })
        return
      }
      await refreshContracts()
      setContractFeedback({ severity: "success", message: "Contract generated and linked to this employee." })
    } catch (error) {
      console.error("Failed to generate contract:", error)
      setContractFeedback({ severity: "error", message: "Failed to generate contract. Please try again." })
    } finally {
      setGeneratingContract(false)
    }
  }, [
    employee,
    isReadOnly,
    contractTemplates,
    selectedTemplateId,
    contractStartDate,
    hrState.contracts,
    hrState.departments,
    companyState,
    settingsState.user,
    resolveEmployeeRoleName,
    createContract,
    refreshContracts,
  ])

  const submit = useCallback(async () => {
    if (isReadOnly) return

    // Basic guardrails to avoid saving empty / invalid payloads
    const requiredMissing =
      !formData.firstName?.trim() ||
      !formData.lastName?.trim() ||
      !formData.email?.trim() ||
      !formData.departmentId?.trim()

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    const invalidEmail = formData.email?.trim() ? !emailRegex.test(formData.email.trim()) : true

    if (requiredMissing || invalidEmail) {
      console.warn('EmployeeCRUDForm: cannot submit - missing required fields or invalid email', {
        firstName: !!formData.firstName?.trim(),
        lastName: !!formData.lastName?.trim(),
        email: formData.email,
        departmentId: formData.departmentId,
      })
      return
    }

    const now = Date.now()
    const hireDateMs =
      formData.hireDate instanceof Date ? formData.hireDate.getTime() : Number(formData.hireDate)
    const dobMs =
      formData.dateOfBirth instanceof Date
        ? formData.dateOfBirth.getTime()
        : formData.dateOfBirth
          ? Number(formData.dateOfBirth)
          : undefined

    const payload: any = {
      // Basic Information
      firstName: formData.firstName.trim(),
      lastName: formData.lastName.trim(),
      middleName: formData.middleName?.trim() || '',
      email: formData.email.trim(),
      phone: formData.phone?.trim() || '',
      gender: formData.gender || '',
      nationalInsuranceNumber: formData.nationalInsuranceNumber?.trim() || '',
      photo: formData.photo || '',
      
      // Employment Information
      hireDate: Number.isFinite(hireDateMs) ? hireDateMs : now,
      status: formData.status || 'active',
      roleId: formData.roleId || undefined,
      departmentId: formData.departmentId || '',
      employmentType: formData.employmentType || 'full_time',
      
      // Compensation
      payType: formData.payType || 'salary',
      salary:
        formData.salary === '' || formData.salary === 0
          ? undefined
          : formData.salary !== undefined
            ? Number(formData.salary)
            : undefined,
      hourlyRate:
        normalizeHourlyRateValue(formData.hourlyRate) === ''
          ? undefined
          : normalizeHourlyRateValue(formData.hourlyRate),
      hoursPerWeek:
        formData.hoursPerWeek === ""
          ? 0
          : Number.isFinite(Number(formData.hoursPerWeek))
            ? Number(formData.hoursPerWeek)
            : 0,
      holidaysPerYear:
        formData.holidaysPerYear === ""
          ? 0
          : Number.isFinite(Number(formData.holidaysPerYear))
            ? Number(formData.holidaysPerYear)
            : 0,
      paymentFrequency: formData.paymentFrequency || 'monthly',
      
      // Address
      address: formData.address || {
        street: '',
        city: '',
        state: '',
        zipCode: '',
        country: 'UK'
      },
      
      // Bank Details
      bankDetails: formData.bankDetails || {
        accountName: '',
        accountNumber: '',
        routingNumber: '',
        bankName: ''
      },
      
      // Tax & NI Fields
      taxCode: formData.taxCode || '1257L',
      taxCodeBasis: formData.taxCodeBasis || 'cumulative',
      niCategory: formData.niCategory || 'A',
      isDirector: formData.isDirector || false,
      directorNICalculationMethod: formData.directorNICalculationMethod || 'annual',
      starterDeclaration: formData.starterDeclaration || undefined,
      
      // Student Loans
      studentLoanPlan: formData.studentLoanPlan || 'none',
      hasPostgraduateLoan: formData.hasPostgraduateLoan || false,
      
      // Pension
      autoEnrolmentStatus: formData.autoEnrolmentStatus || 'not_eligible',
      pensionSchemeReference: formData.pensionSchemeReference || '',
      pensionContributionPercentage: formData.pensionContributionPercentage || 5,
      
      // Tronc (Hospitality)
      troncParticipant: formData.troncParticipant || false,
      troncType: formData.troncType || 'points',
      troncPoints:
        formData.troncPoints === '' || formData.troncPoints === 0
          ? undefined
          : formData.troncPoints !== undefined
            ? Number(formData.troncPoints)
            : undefined,
      troncFlatRate:
        formData.troncFlatRate === '' || formData.troncFlatRate === 0
          ? undefined
          : formData.troncFlatRate !== undefined
            ? Number(formData.troncFlatRate)
            : undefined,
      troncPercentage:
        formData.troncPercentage === '' || formData.troncPercentage === 0
          ? undefined
          : formData.troncPercentage !== undefined
            ? Number(formData.troncPercentage)
            : undefined,
      
      // Scheduling
      doNotIncludeOnRota: formData.doNotIncludeOnRota || false,

      // Multi-site assignments
      siteAssignments:
        normalizedSiteAssignments.length > 0
          ? normalizedSiteAssignments
          : mode === 'edit'
            ? null
            : undefined,

      // Timestamps
      createdAt: mode === 'create' ? now : (employee?.createdAt ?? now),
    }

    // Normalize emergency contacts:
    // - UI edits happen in `emergencyContacts` (array)
    // - Core model historically uses `emergencyContact` (single)
    const normalizedEmergencyContacts = emergencyContacts
      .map(({ id: _id, ...rest }) => rest)
      .map((c) => ({
        name: String(c.name ?? '').trim(),
        relationship: String(c.relationship ?? '').trim(),
        phone: String(c.phone ?? '').trim(),
        email: String((c as any).email ?? '').trim(),
      }))
      .filter((c) => c.name || c.relationship || c.phone || c.email)

    delete payload.emergencyContact
    delete payload.emergencyContacts
    if (normalizedEmergencyContacts.length === 0) {
      // Setting to null clears existing data in RTDB (important for edits).
      payload.emergencyContact = null
    } else {
      payload.emergencyContact = normalizedEmergencyContacts[0]
      // Keep the full list for future multi-contact support (safe extra field in RTDB).
      payload.emergencyContacts = normalizedEmergencyContacts
    }

    // Avoid RTDB update() rejecting undefined values
    // Normalize DOB:
    // - blank => null (clears existing field in RTDB)
    // - valid => number (ms)
    // - invalid/unknown => omit
    delete payload.dateOfBirth
    if (formData.dateOfBirth === "" || formData.dateOfBirth === null) {
      payload.dateOfBirth = null
    } else if (dobMs !== undefined && Number.isFinite(dobMs)) {
      payload.dateOfBirth = dobMs
    }

    // Preserve documents if they exist (from employee or from form)
    if ((employee as any)?.documents) {
      payload.documents = (employee as any).documents
    }
    
    // Strip any remaining undefined keys (Firebase RTDB rejects undefined in update()).
    // But preserve null values and ensure address/bankDetails are always objects
    Object.keys(payload).forEach((k) => {
      if (payload[k] === undefined) {
        delete payload[k]
      } else if (k === 'address' || k === 'bankDetails') {
        // Ensure address and bankDetails are always objects (even if empty)
        if (!payload[k] || typeof payload[k] !== 'object' || Array.isArray(payload[k])) {
          payload[k] = k === 'address' 
            ? { street: '', city: '', state: '', zipCode: '', country: 'UK' }
            : { accountName: '', accountNumber: '', routingNumber: '', bankName: '' }
        }
      }
    })
    
    if (mode === 'edit') {
      payload.updatedAt = now
    }

    await onSave(payload)
  }, [employee?.createdAt, formData, isReadOnly, mode, normalizedSiteAssignments, onSave])

  useImperativeHandle(ref, () => ({ submit }), [submit])

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
      <Box sx={{ width: '100%' }}>
        <Box>
          <Tabs
            value={tabValue}
            onChange={handleTabChange}
            sx={{
              borderBottom: 1,
              borderColor: 'divider',
              '& .MuiTab-root': {
                textTransform: 'none',
                fontWeight: 500,
                minWidth: 120,
              }
            }}
          >
            <Tab icon={<PersonIcon />} label="Personal Info" />
            <Tab icon={<WorkIcon />} label="Employment" />
            <Tab icon={<AttachMoneyIcon />} label="Compensation" />
            <Tab icon={<AccountBalanceIcon />} label="Tax & NI" />
            <Tab icon={<SchoolIcon />} label="Pensions & Loans" />
            <Tab
              icon={<DescriptionIcon />}
              label="Contract"
              disabled={!employee?.id}
            />
            <Tab
              icon={<AttachFileIcon />}
              label="Documents"
              disabled={!employee?.id}
            />
            <Tab
              icon={<BusinessIcon />}
              label="Multi-Site"
            />
          </Tabs>

          {/* Personal Information Tab */}
          <TabPanel value={tabValue} index={0}>
            <FormSection variant="plain" title="Basic Information">
              <Grid container spacing={3}>
                <Grid item xs={12} sm={3}>
                  <Box sx={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                    <Box sx={{ position: "relative", mb: 2 }}>
                      <Avatar
                        src={photoPreview || undefined}
                        sx={{ width: 120, height: 120 }}
                      >
                        {formData.firstName.charAt(0)}
                        {formData.lastName.charAt(0)}
                      </Avatar>
                      {!isReadOnly && (
                        <>
                          <input
                            accept="image/*"
                            hidden
                            id="photo-upload"
                            type="file"
                            onChange={handlePhotoChange}
                          />
                          <IconButton
                            component="label"
                            htmlFor="photo-upload"
                            size="small"
                            aria-label="Upload photo"
                            sx={{
                              position: "absolute",
                              bottom: 4,
                              left: 4,
                              bgcolor: "background.paper",
                              boxShadow: 1,
                              border: 1,
                              borderColor: "divider",
                              "&:hover": { bgcolor: "action.hover" },
                              zIndex: 2,
                            }}
                          >
                            <PhotoCameraIcon fontSize="small" />
                          </IconButton>
                          {photoPreview ? (
                            <IconButton
                              size="small"
                              aria-label="Remove photo"
                              onClick={handleRemovePhoto}
                              sx={{
                                position: "absolute",
                                top: 4,
                                right: 4,
                                bgcolor: "background.paper",
                                boxShadow: 1,
                                border: 1,
                                borderColor: "divider",
                                color: "error.main",
                                "&:hover": { bgcolor: "action.hover" },
                                zIndex: 2,
                              }}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          ) : null}
                        </>
                      )}
                      {employee?.userId && (
                        <Box
                          sx={{
                            position: "absolute",
                            bottom: 0,
                            right: 0,
                            bgcolor: "success.main",
                            borderRadius: "50%",
                            p: 0.5,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            border: 2,
                            borderColor: "background.paper",
                            zIndex: 1,
                          }}
                          title="Account linked"
                        >
                          <LinkIcon sx={{ fontSize: 16, color: "white" }} />
                        </Box>
                      )}
                    </Box>
                  </Box>
                </Grid>
                <Grid item xs={12} sm={9}>
                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        fullWidth
                        label="First Name"
                        value={formData.firstName}
                        onChange={(e) => handleChange('firstName', e.target.value)}
                        required
                        disabled={isReadOnly}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        fullWidth
                        label="Middle Name"
                        value={formData.middleName}
                        onChange={(e) => handleChange('middleName', e.target.value)}
                        disabled={isReadOnly}
                      />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField
                        fullWidth
                        label="Last Name"
                        value={formData.lastName}
                        onChange={(e) => handleChange('lastName', e.target.value)}
                        required
                        disabled={isReadOnly}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <FormControl fullWidth required disabled={isReadOnly}>
                        <InputLabel>Gender</InputLabel>
                        <Select
                          value={formData.gender}
                          onChange={(e) => handleChange('gender', e.target.value)}
                          label="Gender"
                        >
                          <MenuItem value="male">Male</MenuItem>
                          <MenuItem value="female">Female</MenuItem>
                          <MenuItem value="other">Other</MenuItem>
                          <MenuItem value="prefer_not_to_say">Prefer not to say</MenuItem>
                        </Select>
                      </FormControl>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <DatePicker
                        label="Date of Birth"
                        value={formData.dateOfBirth}
                        onChange={(date) => handleSafeDateChange('dateOfBirth', date)}
                        disabled={isReadOnly}
                        maxDate={new Date(new Date().setDate(new Date().getDate() - 1))}
                        slotProps={{
                          textField: {
                            fullWidth: true,
                            error: formData.dateOfBirth && formData.dateOfBirth >= new Date(new Date().setHours(0, 0, 0, 0)),
                            helperText:
                              formData.dateOfBirth && formData.dateOfBirth >= new Date(new Date().setHours(0, 0, 0, 0))
                                ? "Date of birth cannot be today or in the future"
                                : undefined,
                          },
                        }}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        fullWidth
                        label="Email"
                        type="email"
                        value={formData.email}
                        onChange={(e) => handleChange('email', e.target.value)}
                        required
                        disabled={isReadOnly}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        fullWidth
                        label="Phone"
                        value={formData.phone}
                        onChange={(e) => handleChange('phone', e.target.value)}
                        required
                        disabled={isReadOnly}
                      />
                    </Grid>
                  </Grid>
                </Grid>
              </Grid>
            </FormSection>

            <FormSection variant="plain" title="Address Information">
              <Grid container spacing={2}>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Street Address"
                    value={formData.address.street}
                    onChange={(e) => handleChange('address.street', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="City"
                    value={formData.address.city}
                    onChange={(e) => handleChange('address.city', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Postcode"
                    value={formData.address.zipCode}
                    onChange={(e) => handleChange('address.zipCode', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <TextField
                    fullWidth
                    label="Country"
                    value={formData.address.country}
                    onChange={(e) => handleChange('address.country', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Grid>
              </Grid>
            </FormSection>

            <FormSection variant="plain" title="Emergency Contacts">
              {emergencyContacts.map((contact, idx) => (
                <Box key={contact.id} sx={{ pt: idx === 0 ? 0 : 2, mt: idx === 0 ? 0 : 2, borderTop: idx === 0 ? 0 : 1, borderColor: "divider" }}>
                  <Grid container spacing={2} alignItems="center">
                    <Grid item xs={12} sm={3}>
                      <TextField
                        fullWidth
                        label="Name"
                        value={contact.name}
                        onChange={(e) => updateEmergencyContact(contact.id, { name: e.target.value })}
                        disabled={isReadOnly}
                      />
                    </Grid>
                    <Grid item xs={12} sm={2.5}>
                      <TextField
                        fullWidth
                        label="Relationship"
                        value={contact.relationship}
                        onChange={(e) => updateEmergencyContact(contact.id, { relationship: e.target.value })}
                        disabled={isReadOnly}
                      />
                    </Grid>
                    <Grid item xs={12} sm={2.5}>
                      <TextField
                        fullWidth
                        label="Phone"
                        value={contact.phone}
                        onChange={(e) => updateEmergencyContact(contact.id, { phone: e.target.value })}
                        disabled={isReadOnly}
                      />
                    </Grid>
                    <Grid item xs={12} sm={3}>
                      <TextField
                        fullWidth
                        label="Email"
                        type="email"
                        value={contact.email}
                        onChange={(e) => updateEmergencyContact(contact.id, { email: e.target.value })}
                        disabled={isReadOnly}
                      />
                    </Grid>
                    {!isReadOnly && (
                      <Grid item xs={12} sm={1}>
                        <IconButton
                          size="small"
                          color="error"
                          onClick={() => removeEmergencyContact(contact.id)}
                        >
                          <DeleteIcon />
                        </IconButton>
                      </Grid>
                    )}
                  </Grid>
                </Box>
              ))}

              {!isReadOnly && (
                <Box sx={{ display: "flex", justifyContent: "center", mt: 2 }}>
                  <Button variant="outlined" size="small" startIcon={<AddIcon />} onClick={addEmergencyContact}>
                    Add contact
                  </Button>
                </Box>
              )}
            </FormSection>
          </TabPanel>

          {/* Employment Tab */}
          <TabPanel value={tabValue} index={1}>
            <Box sx={{ width: "100%" }}>
              <Grid container spacing={2}>
                {/* Row 1: role, department, status */}
                <Grid item xs={12} sm={4}>
                  <Autocomplete
                    fullWidth
                    options={roleAutocompleteOptions}
                    value={selectedRoleAutocomplete}
                    onChange={(_, role) => {
                      if (!role || !role.id) {
                        setFormData((prev) => ({ ...prev, roleId: "" }))
                        return
                      }
                      const roleId = String(role.id)
                      const roleDeptId = resolveDepartmentId(
                        role.departmentId || (role as any).departmentID || (role as any).department,
                      )
                      if (roleDeptId) {
                        setFormData((prev) => ({
                          ...prev,
                          roleId,
                          departmentId: roleDeptId,
                        }))
                      } else {
                        setFormData((prev) => ({ ...prev, roleId }))
                      }
                    }}
                    getOptionLabel={(option) => (option ? String(option.label || option.name || "") : "")}
                    getOptionKey={(option) => String(option?.id ?? option?.label ?? option?.name ?? "")}
                    isOptionEqualToValue={(a, b) => String(a?.id ?? "") === String(b?.id ?? "")}
                    disabled={isReadOnly}
                    renderInput={(params) => (
                      <TextField {...params} label="Role" placeholder="Search or select role" />
                    )}
                  />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <Autocomplete
                    fullWidth
                    options={departmentAutocompleteOptions}
                    value={selectedDepartmentAutocomplete}
                    onChange={(_, dept) => {
                      const newDepartmentId = dept?.id != null ? String(dept.id) : ""
                      setFormData((prev) => {
                        const updated = { ...prev, departmentId: newDepartmentId }
                        if (prev.roleId && newDepartmentId) {
                          const currentRole = hrState.roles?.find((r) => String(r.id) === String(prev.roleId))
                          if (currentRole) {
                            const roleDeptId = resolveDepartmentId(
                              currentRole.departmentId ||
                                (currentRole as any).departmentID ||
                                (currentRole as any).department,
                            )
                            if (!roleDeptId || roleDeptId !== newDepartmentId) {
                              updated.roleId = ""
                            }
                          } else {
                            updated.roleId = ""
                          }
                        }
                        return updated
                      })
                    }}
                    getOptionLabel={(option) => (option ? String(option.name || "") : "")}
                    getOptionKey={(option) => String(option?.id ?? option?.name ?? "")}
                    isOptionEqualToValue={(a, b) => String(a?.id ?? "") === String(b?.id ?? "")}
                    disabled={isReadOnly}
                    renderInput={(params) => (
                      <TextField {...params} label="Department" required placeholder="Search or select department" />
                    )}
                  />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <FormControl fullWidth required disabled={isReadOnly}>
                    <InputLabel>Status</InputLabel>
                    <Select
                      value={formData.status}
                      onChange={(e) => handleChange("status", e.target.value)}
                      label="Status"
                    >
                      <MenuItem value="active">Active</MenuItem>
                      <MenuItem value="on_leave">On Leave</MenuItem>
                      <MenuItem value="inactive">Inactive</MenuItem>
                      <MenuItem value="terminated">Terminated</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>

                {/* Row 2: employment type, hire date, do not include on rota */}
                <Grid item xs={12} sm={4}>
                  <FormControl fullWidth required disabled={isReadOnly}>
                    <InputLabel>Employment type</InputLabel>
                    <Select
                      value={formData.employmentType}
                      onChange={(e) => handleChange("employmentType", e.target.value)}
                      label="Employment type"
                    >
                      <MenuItem value="full_time">Full-time</MenuItem>
                      <MenuItem value="part_time">Part-time</MenuItem>
                      <MenuItem value="contract">Contract</MenuItem>
                      <MenuItem value="temporary">Temporary</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} sm={4}>
                  <DatePicker
                    label="Date hired"
                    value={formData.hireDate}
                    onChange={(date) => handleSafeDateChange("hireDate", date)}
                    disabled={isReadOnly}
                    slotProps={{
                      textField: {
                        fullWidth: true,
                        required: true,
                        helperText: undefined,
                      },
                    }}
                  />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <Box sx={{ display: "flex", alignItems: "center", height: 1, minHeight: 56 }}>
                    <FormControlLabel
                      control={
                        <Checkbox
                          checked={formData.doNotIncludeOnRota}
                          onChange={(e) => handleChange("doNotIncludeOnRota", e.target.checked)}
                          disabled={isReadOnly}
                        />
                      }
                      label="Do not include on rota"
                    />
                  </Box>
                </Grid>

                {/* Row 3: hours and holidays (text input: no spinners; blank saves as 0) */}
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
                      const t = e.target.value.trim()
                      if (t === "") {
                        handleChange("holidaysPerYear", "")
                        return
                      }
                      if (/^\d+$/.test(t)) handleChange("holidaysPerYear", Number(t))
                    }}
                    disabled={isReadOnly}
                  />
                </Grid>
              </Grid>
            </Box>
          </TabPanel>

          {/* Compensation Tab */}
          <TabPanel value={tabValue} index={2}>
            <Box sx={{ width: "100%" }}>
              <Grid container spacing={2}>
                <Grid item xs={12}>
                  <Box
                    sx={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: 2,
                      rowGap: 1.5,
                    }}
                  >
                    <Typography
                      component="span"
                      variant="body2"
                      sx={{ fontWeight: 600, color: "text.primary", flexShrink: 0 }}
                    >
                      Pay type
                    </Typography>
                    <FormControl component="fieldset" disabled={isReadOnly} sx={{ minWidth: 0 }}>
                      <RadioGroup
                        row
                        value={formData.payType}
                        onChange={(e) => handleChange("payType", e.target.value)}
                        sx={{ flexWrap: "wrap", gap: 0.5 }}
                      >
                        <FormControlLabel value="hourly" control={<Radio />} label="Hourly rate" />
                        <FormControlLabel value="salary" control={<Radio />} label="Salary" />
                      </RadioGroup>
                    </FormControl>
                    <FormControlLabel
                      control={
                        <Checkbox
                          checked={formData.troncParticipant}
                          onChange={(e) => handleChange("troncParticipant", e.target.checked)}
                          disabled={isReadOnly}
                        />
                      }
                      label="Participates in tronc scheme"
                      sx={{ ml: { xs: 0, sm: 1 } }}
                    />
                  </Box>
                </Grid>

                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Hourly rate"
                    type="text"
                    inputProps={{ inputMode: "decimal" }}
                    value={hourlyRateDisplay(formData.hourlyRate)}
                    onChange={(e) => {
                      const next = parseHourlyRateInput(e.target.value)
                      if (next !== undefined) handleChange("hourlyRate", next)
                    }}
                    onBlur={() => handleChange("hourlyRate", formatHourlyRateForEdit(formData.hourlyRate))}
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

                {formData.troncParticipant && (
                  <Grid item xs={12}>
                    <Box
                      sx={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: 2,
                        rowGap: 1.5,
                      }}
                    >
                      <Typography
                        component="span"
                        variant="body2"
                        sx={{ fontWeight: 600, color: "text.primary", flexShrink: 0 }}
                      >
                        Tronc type
                      </Typography>
                      <FormControl component="fieldset" disabled={isReadOnly} sx={{ minWidth: 0, flex: "1 1 240px" }}>
                        <RadioGroup
                          row
                          value={formData.troncType}
                          onChange={(e) => handleChange("troncType", e.target.value)}
                          sx={{ flexWrap: "wrap", gap: 0.5, alignItems: "center" }}
                        >
                          <FormControlLabel value="points" control={<Radio />} label="Points" />
                          <FormControlLabel value="flat_rate" control={<Radio />} label="Flat rate per hour" />
                          <FormControlLabel
                            value="percentage"
                            control={<Radio />}
                            label="Percentage of sales service charge"
                          />
                        </RadioGroup>
                      </FormControl>
                      <Box sx={{ flex: "1 1 220px", minWidth: { xs: "100%", sm: 200 }, maxWidth: { md: 420 } }}>
                        {formData.troncType === "points" && (
                          <TextField
                            fullWidth
                            label="Tronc points"
                            type="text"
                            inputProps={{ inputMode: "decimal" }}
                            value={compensationNumberDisplay(formData.troncPoints)}
                            onChange={(e) => {
                              const next = parseBlankableDecimal(e.target.value)
                              if (next !== undefined) handleChange("troncPoints", next)
                            }}
                            disabled={isReadOnly}
                          />
                        )}
                        {formData.troncType === "flat_rate" && (
                          <TextField
                            fullWidth
                            label="Flat rate per hour"
                            type="text"
                            inputProps={{ inputMode: "decimal" }}
                            value={compensationNumberDisplay(formData.troncFlatRate)}
                            onChange={(e) => {
                              const next = parseBlankableDecimal(e.target.value)
                              if (next !== undefined) handleChange("troncFlatRate", next)
                            }}
                            disabled={isReadOnly}
                            InputProps={{
                              startAdornment: <Typography sx={{ mr: 1 }}>£</Typography>,
                            }}
                          />
                        )}
                        {formData.troncType === "percentage" && (
                          <TextField
                            fullWidth
                            label="Percentage of sales service charge"
                            type="text"
                            inputProps={{ inputMode: "decimal" }}
                            value={compensationNumberDisplay(formData.troncPercentage)}
                            onChange={(e) => {
                              const next = parseBlankablePercentage(e.target.value)
                              if (next !== undefined) handleChange("troncPercentage", next)
                            }}
                            disabled={isReadOnly}
                            InputProps={{
                              endAdornment: <Typography>%</Typography>,
                            }}
                          />
                        )}
                      </Box>
                    </Box>
                  </Grid>
                )}
              </Grid>
            </Box>

            <Box sx={{ mt: 2 }}>
            <FormSection variant="plain" title="Bank Details">
              <Grid container spacing={2}>
                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Account Name"
                    value={formData.bankDetails.accountName}
                    onChange={(e) => handleChange('bankDetails.accountName', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Account Number"
                    value={formData.bankDetails.accountNumber}
                    onChange={(e) => handleChange('bankDetails.accountNumber', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Sort Code"
                    value={formData.bankDetails.routingNumber}
                    onChange={(e) => handleChange('bankDetails.routingNumber', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Bank Name"
                    value={formData.bankDetails.bankName}
                    onChange={(e) => handleChange('bankDetails.bankName', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Grid>
              </Grid>
            </FormSection>
            </Box>
          </TabPanel>

          {/* Tax & NI Tab */}
          <TabPanel value={tabValue} index={3}>
            <Box sx={{ width: "100%" }}>
              <Grid container spacing={2}>
                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="National Insurance number"
                    value={formData.nationalInsuranceNumber}
                    onChange={(e) => handleChange("nationalInsuranceNumber", e.target.value)}
                    disabled={isReadOnly}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    label="Tax code"
                    value={formData.taxCode}
                    onChange={(e) => handleChange("taxCode", e.target.value.toUpperCase())}
                    disabled={isReadOnly}
                    required
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth disabled={isReadOnly}>
                    <InputLabel>Tax code basis</InputLabel>
                    <Select
                      value={formData.taxCodeBasis}
                      onChange={(e) => handleChange("taxCodeBasis", e.target.value)}
                      label="Tax code basis"
                    >
                      <MenuItem value="cumulative">Cumulative (standard)</MenuItem>
                      <MenuItem value="week1month1">Week 1 / month 1 (emergency tax)</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth disabled={isReadOnly} required>
                    <InputLabel>NI category</InputLabel>
                    <Select
                      value={formData.niCategory}
                      onChange={(e) => handleChange("niCategory", e.target.value)}
                      label="NI category"
                    >
                      <MenuItem value="A">Category A (standard)</MenuItem>
                      <MenuItem value="B">Category B (married women — reduced rate)</MenuItem>
                      <MenuItem value="C">Category C (over state pension age)</MenuItem>
                      <MenuItem value="H">Category H (apprentice under 25)</MenuItem>
                      <MenuItem value="M">Category M (under 21)</MenuItem>
                      <MenuItem value="Z">Category Z (under 21 — deferred)</MenuItem>
                      <MenuItem value="F">Category F (female over 60)</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth disabled={isReadOnly}>
                    <InputLabel>Payment frequency</InputLabel>
                    <Select
                      value={formData.paymentFrequency}
                      onChange={(e) => handleChange("paymentFrequency", e.target.value)}
                      label="Payment frequency"
                    >
                      <MenuItem value="weekly">Weekly</MenuItem>
                      <MenuItem value="fortnightly">Fortnightly</MenuItem>
                      <MenuItem value="four_weekly">Four weekly</MenuItem>
                      <MenuItem value="monthly">Monthly</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={formData.isDirector}
                        onChange={(e) => handleChange("isDirector", e.target.checked)}
                        disabled={isReadOnly}
                      />
                    }
                    label="Company director (NI calculated annually)"
                  />
                </Grid>
                {formData.isDirector && (
                  <Grid item xs={12} sm={6}>
                    <FormControl fullWidth disabled={isReadOnly}>
                      <InputLabel>Director NI method</InputLabel>
                      <Select
                        value={formData.directorNICalculationMethod}
                        onChange={(e) => handleChange("directorNICalculationMethod", e.target.value)}
                        label="Director NI method"
                      >
                        <MenuItem value="annual">Annual (standard)</MenuItem>
                        <MenuItem value="alternative">Alternative</MenuItem>
                      </Select>
                    </FormControl>
                  </Grid>
                )}
                <Grid item xs={12}>
                  <FormControl fullWidth disabled={isReadOnly}>
                    <InputLabel>Starter declaration</InputLabel>
                    <Select
                      value={formData.starterDeclaration || ""}
                      onChange={(e) => handleChange("starterDeclaration", e.target.value || undefined)}
                      label="Starter declaration"
                    >
                      <MenuItem value="">
                        <em>None (has P45)</em>
                      </MenuItem>
                      <MenuItem value="A">A — first job since last 6 April</MenuItem>
                      <MenuItem value="B">B — only job now</MenuItem>
                      <MenuItem value="C">C — another job or pension</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
              </Grid>
            </Box>
          </TabPanel>

          {/* Pensions & Student Loans Tab */}
          <TabPanel value={tabValue} index={4}>
            <Box sx={{ width: "100%" }}>
              <Grid container spacing={2}>
                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth disabled={isReadOnly}>
                    <InputLabel>Auto-enrolment status</InputLabel>
                    <Select
                      value={formData.autoEnrolmentStatus}
                      onChange={(e) => handleChange("autoEnrolmentStatus", e.target.value)}
                      label="Auto-enrolment status"
                    >
                      <MenuItem value="not_eligible">Not eligible</MenuItem>
                      <MenuItem value="eligible">Eligible (not yet enrolled)</MenuItem>
                      <MenuItem value="enrolled">Enrolled</MenuItem>
                      <MenuItem value="opted_out">Opted out</MenuItem>
                      <MenuItem value="postponed">Postponed</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                {formData.autoEnrolmentStatus === "enrolled" && (
                  <>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        fullWidth
                        label="Pension scheme reference"
                        value={formData.pensionSchemeReference}
                        onChange={(e) => handleChange("pensionSchemeReference", e.target.value)}
                        disabled={isReadOnly}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        fullWidth
                        label="Employee contribution %"
                        type="number"
                        value={formData.pensionContributionPercentage}
                        onChange={(e) => handleChange("pensionContributionPercentage", Number(e.target.value))}
                        disabled={isReadOnly}
                        InputProps={{
                          inputProps: { min: 5, max: 100, step: 0.5 },
                          endAdornment: <Typography>%</Typography>,
                        }}
                      />
                    </Grid>
                  </>
                )}
                <Grid item xs={12} sm={6}>
                  <FormControl fullWidth disabled={isReadOnly}>
                    <InputLabel>Student loan plan</InputLabel>
                    <Select
                      value={formData.studentLoanPlan}
                      onChange={(e) => handleChange("studentLoanPlan", e.target.value)}
                      label="Student loan plan"
                    >
                      <MenuItem value="none">No student loan</MenuItem>
                      <MenuItem value="plan1">Plan 1 (before Sep 2012)</MenuItem>
                      <MenuItem value="plan2">Plan 2 (Sep 2012 onwards)</MenuItem>
                      <MenuItem value="plan4">Plan 4 (Scotland)</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} sm={6}>
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={formData.hasPostgraduateLoan}
                        onChange={(e) => handleChange("hasPostgraduateLoan", e.target.checked)}
                        disabled={isReadOnly}
                      />
                    }
                    label="Postgraduate loan"
                  />
                </Grid>
              </Grid>
            </Box>
          </TabPanel>

          {/* Contract Tab */}
          <TabPanel value={tabValue} index={5}>
            {employee?.id ? (
              (() => {
                const employeeContract = hrState.contracts?.find(
                  (contract) => contract.employeeId === employee.id,
                )

                const renderContractDetails = () => {
                  if (!employeeContract) return null
                  const statusLabel = String(employeeContract.status || "draft")
                  const startStr = employeeContract.startDate
                    ? new Date(employeeContract.startDate).toLocaleDateString()
                    : null
                  const endStr = employeeContract.endDate
                    ? new Date(employeeContract.endDate).toLocaleDateString()
                    : null

                  return (
                    <FormSection
                      variant="plain"
                      title="Employment Contract"
                      subtitle="Review status and key dates. Scroll the body for long agreements."
                      icon={<DescriptionIcon fontSize="small" />}
                    >
                      <Stack spacing={2}>
                        <Paper variant="outlined" sx={{ p: 2 }}>
                          <Stack spacing={1.5}>
                            <Typography variant="h6" sx={{ fontWeight: 700, fontSize: "1.1rem", lineHeight: 1.3 }}>
                              {employeeContract.contractTitle || "Employment contract"}
                            </Typography>
                            <Stack direction="row" flexWrap="wrap" gap={1} alignItems="center">
                              <Chip
                                size="small"
                                label={statusLabel}
                                color={contractStatusChipColor(statusLabel)}
                                variant={contractStatusChipColor(statusLabel) === "default" ? "outlined" : "filled"}
                              />
                              {startStr ? (
                                <Chip size="small" variant="outlined" label={`Start ${startStr}`} />
                              ) : null}
                              {endStr ? <Chip size="small" variant="outlined" label={`End ${endStr}`} /> : null}
                            </Stack>
                          </Stack>
                        </Paper>

                        {employeeContract.bodyHtml ? (
                          <Paper
                            variant="outlined"
                            sx={{
                              p: 2,
                              bgcolor: "background.default",
                              maxHeight: { xs: 360, sm: 480 },
                              overflow: "auto",
                              "& h1, & h2, & h3, & h4, & h5, & h6": { mt: 2, mb: 1, "&:first-of-type": { mt: 0 } },
                              "& p": { mb: 1 },
                              "& ul, & ol": { pl: 3, mb: 1 },
                            }}
                            dangerouslySetInnerHTML={{ __html: employeeContract.bodyHtml }}
                          />
                        ) : (
                          <Alert severity="warning" variant="outlined">
                            Contract body is not available for this record.
                          </Alert>
                        )}

                        {employeeContract.terms && employeeContract.terms.length > 0 ? (
                          <Paper variant="outlined" sx={{ p: 2 }}>
                            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                              Terms and conditions
                            </Typography>
                            <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                              {employeeContract.terms.map((term: string, index: number) => (
                                <Box component="li" key={index} sx={{ mb: 0.75 }}>
                                  <Typography variant="body2">{term}</Typography>
                                </Box>
                              ))}
                            </Box>
                          </Paper>
                        ) : null}

                        {employeeContract.benefits && employeeContract.benefits.length > 0 ? (
                          <Paper variant="outlined" sx={{ p: 2 }}>
                            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                              Benefits
                            </Typography>
                            <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                              {employeeContract.benefits.map((benefit: string, index: number) => (
                                <Box component="li" key={index} sx={{ mb: 0.75 }}>
                                  <Typography variant="body2">{benefit}</Typography>
                                </Box>
                              ))}
                            </Box>
                          </Paper>
                        ) : null}
                      </Stack>
                    </FormSection>
                  )
                }

                return (
                  <Box sx={{ width: "100%" }}>
                    <Stack spacing={2.5}>
                      {contractFeedback ? (
                        <Alert
                          severity={contractFeedback.severity}
                          onClose={() => setContractFeedback(null)}
                        >
                          {contractFeedback.message}
                        </Alert>
                      ) : null}

                      {!employeeContract && !isReadOnly ? (
                        <FormSection
                          variant="plain"
                          title="Generate employment contract"
                          subtitle="Choose a template, preview merged employee details, then generate the contract for this employee."
                          icon={<DescriptionIcon fontSize="small" />}
                        >
                          <Stack spacing={2}>
                            {loadingContractTemplates ? (
                              <Alert severity="info">Loading contract templates…</Alert>
                            ) : contractTemplates.length === 0 ? (
                              <Alert severity="warning">
                                No contract templates found. Create templates under HR → Contracts first.
                              </Alert>
                            ) : (
                              <>
                                <Grid container spacing={2}>
                                  <Grid item xs={12} md={6}>
                                    <FormControl fullWidth disabled={generatingContract}>
                                      <InputLabel>Contract template</InputLabel>
                                      <Select
                                        value={selectedTemplateId}
                                        label="Contract template"
                                        onChange={(e) => setSelectedTemplateId(String(e.target.value))}
                                      >
                                        {contractTemplates.map((tpl) => (
                                          <MenuItem key={tpl.id} value={tpl.id}>
                                            {tpl.name}
                                          </MenuItem>
                                        ))}
                                      </Select>
                                    </FormControl>
                                  </Grid>
                                  <Grid item xs={12} md={6}>
                                    <DatePicker
                                      label="Contract start date"
                                      format="dd/MM/yyyy"
                                      value={contractStartDate}
                                      onChange={(date) => {
                                        if (date && isValid(date)) setContractStartDate(date)
                                      }}
                                      disabled={generatingContract}
                                      slotProps={{
                                        textField: {
                                          fullWidth: true,
                                          InputLabelProps: { shrink: true },
                                        },
                                      }}
                                    />
                                  </Grid>
                                </Grid>

                                {contractPreviewHtml ? (
                                  <Paper
                                    variant="outlined"
                                    sx={{
                                      p: 2,
                                      bgcolor: "background.default",
                                      maxHeight: 320,
                                      overflow: "auto",
                                      "& h1, & h2, & h3, & h4, & h5, & h6": { mt: 2, mb: 1, "&:first-of-type": { mt: 0 } },
                                      "& p": { mb: 1 },
                                      "& ul, & ol": { pl: 3, mb: 1 },
                                    }}
                                    dangerouslySetInnerHTML={{ __html: contractPreviewHtml }}
                                  />
                                ) : (
                                  <Alert severity="info" variant="outlined">
                                    Select a template and start date to preview the contract.
                                  </Alert>
                                )}

                                <Box>
                                  <Button
                                    variant="contained"
                                    onClick={() => void handleGenerateContract()}
                                    disabled={
                                      !selectedTemplateId ||
                                      generatingContract ||
                                      loadingContractTemplates ||
                                      !contractPreviewHtml
                                    }
                                  >
                                    {generatingContract ? "Generating…" : "Generate contract"}
                                  </Button>
                                </Box>
                              </>
                            )}
                          </Stack>
                        </FormSection>
                      ) : null}

                      {!employeeContract && isReadOnly ? (
                        <Alert severity="info">No contract has been generated for this employee yet.</Alert>
                      ) : null}

                      {renderContractDetails()}
                    </Stack>
                  </Box>
                )
              })()
            ) : (
              <Alert severity="info">Save the employee first to manage contracts.</Alert>
            )}
          </TabPanel>

          {/* Documents Tab */}
          <TabPanel value={tabValue} index={6}>
            {employee?.id ? (
              <Box sx={{ width: "100%" }}>
                <FormSection
                  variant="plain"
                    title="Employee Documents"
                  subtitle="Right to work, ID checks, contracts, and other employment files."
                  icon={<DescriptionIcon fontSize="small" />}
                >
                  <Stack spacing={2.5}>
                    <Paper
                      variant="outlined"
                      sx={{
                        p: { xs: 2, sm: 3 },
                        borderStyle: "dashed",
                        borderWidth: 2,
                        bgcolor: "action.hover",
                      }}
                    >
                      <Stack alignItems="center" spacing={1.5}>
                        <input
                          accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                          style={{ display: "none" }}
                          id="document-upload"
                          type="file"
                          multiple
                          onChange={async (e) => {
                            const files = e.target.files
                            if (!files || files.length === 0) return

                            if (!isReadOnly && employee?.id) {
                              try {
                                const { uploadFile } = await import("../../../../backend/services/Storage")
                                const documentUrls: string[] = []

                                for (const file of Array.from(files)) {
                                  const validTypes = [
                                    "application/pdf",
                                    "application/msword",
                                    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                                    "image/jpeg",
                                    "image/jpg",
                                    "image/png",
                                  ]
                                  if (!validTypes.includes(file.type)) {
                                    alert(`Invalid file type: ${file.name}. Please upload PDF, DOC, DOCX, JPG, or PNG files.`)
                                    continue
                                  }

                                  if (file.size > 10 * 1024 * 1024) {
                                    alert(`File too large: ${file.name}. Maximum size is 10MB.`)
                                    continue
                                  }

                                  const folder = `employee-documents/${employee.id}`
                                  const url = await uploadFile(file, folder)
                                  documentUrls.push(url)
                                }

                                if (documentUrls.length > 0) {
                                  const currentDocuments = (employee as any).documents || []
                                  const updatedDocuments = [...currentDocuments, ...documentUrls]
                                  if (onSave) {
                                    await onSave({ documents: updatedDocuments })
                                  }
                                }
                              } catch (error) {
                                console.error("Error uploading documents:", error)
                                alert("Failed to upload documents. Please try again.")
                              }
                            }

                            e.target.value = ""
                          }}
                        />
                        <label htmlFor="document-upload" style={{ width: "100%", maxWidth: 360 }}>
                          <Button
                            variant="contained"
                            component="span"
                            startIcon={<CloudUploadIcon />}
                            disabled={isReadOnly}
                            fullWidth
                            sx={{ py: 1.25 }}
                          >
                            {isReadOnly ? "Upload disabled (view only)" : "Upload files"}
                          </Button>
                        </label>
                        <Typography variant="caption" color="text.secondary" textAlign="center" sx={{ px: 1 }}>
                          PDF, Word, JPG, or PNG — up to 10MB per file. You can select multiple files.
                        </Typography>
                      </Stack>
                    </Paper>

                    <Alert severity="warning" variant="outlined">
                      <Typography variant="subtitle2" component="div" sx={{ fontWeight: 700 }}>
                        Right to work
                      </Typography>
                      Upload passports, visas, share codes, birth certificates, or other evidence required for your
                      organisation&apos;s checks. Keep filenames clear where possible.
                    </Alert>

                    <Box>
                      <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                        Uploaded files
                      </Typography>
                      {((employee as any)?.documents || []).length === 0 ? (
                        <Alert severity="info">No documents uploaded yet.</Alert>
                      ) : (
                        <List
                          disablePadding
                          sx={{
                            border: 1,
                            borderColor: "divider",
                            borderRadius: 1,
                            overflow: "hidden",
                            bgcolor: "background.paper",
                          }}
                        >
                          {((employee as any).documents || []).map((docUrl: string, index: number) => (
                            <React.Fragment key={`${index}-${docUrl.slice(-24)}`}>
                              {index > 0 ? <Divider component="li" /> : null}
                              <ListItem sx={{ display: "block", py: 1.75, px: 2 }}>
                                <Stack
                                  direction={{ xs: "column", sm: "row" }}
                                  spacing={1.5}
                                  alignItems={{ xs: "stretch", sm: "center" }}
                                  justifyContent="space-between"
                                >
                                  <Stack direction="row" spacing={1.25} alignItems="flex-start" sx={{ minWidth: 0, flex: 1 }}>
                                    <AttachFileIcon color="action" fontSize="small" sx={{ mt: 0.35, flexShrink: 0 }} />
                                    <Box sx={{ minWidth: 0 }}>
                                      <Typography variant="body2" sx={{ fontWeight: 600, wordBreak: "break-word" }}>
                                        {employeeDocumentLabel(docUrl, index)}
                                      </Typography>
                                      <Typography
                                        variant="caption"
                                        color="text.secondary"
                                        component="p"
                                        sx={{ m: 0, mt: 0.25, wordBreak: "break-all" }}
                                        title={docUrl}
                                      >
                                        {docUrl.length > 96 ? `${docUrl.slice(0, 44)}…${docUrl.slice(-40)}` : docUrl}
                                      </Typography>
                                    </Box>
                                  </Stack>
                                  <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ flexShrink: 0 }}>
                                    <Button
                                      size="small"
                                      variant="outlined"
                                      startIcon={<DownloadIcon />}
                                      href={docUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      download
                                    >
                                      Open
                                    </Button>
                                    {!isReadOnly ? (
                                      <Button
                                        size="small"
                                        color="error"
                                        variant="outlined"
                                        startIcon={<DeleteDocumentIcon />}
                                        onClick={async () => {
                                          if (window.confirm("Remove this document from the employee record?")) {
                                            const currentDocuments = ((employee as any).documents || []).filter(
                                              (_: string, i: number) => i !== index,
                                            )
                                            if (onSave) {
                                              await onSave({ documents: currentDocuments })
                                            }
                                          }
                                        }}
                                      >
                                        Remove
                                      </Button>
                                    ) : null}
                                  </Stack>
                                </Stack>
                              </ListItem>
                            </React.Fragment>
                          ))}
                        </List>
                      )}
                    </Box>
                  </Stack>
                </FormSection>
              </Box>
            ) : (
              <Alert severity="info">Save the employee first to upload and manage documents.</Alert>
            )}
          </TabPanel>

          {/* Multi-Site Tab */}
          <TabPanel value={tabValue} index={7}>
            <FormSection variant="plain" title="Site Assignments">
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {siteAssignments.length === 0 ? (
                  <Alert severity="info">
                    No site assignments yet. Add one to record per-location employment data.
                  </Alert>
                ) : (
                  siteAssignments.map((assignment, idx) => (
                    <Paper key={assignment.id} variant="outlined" sx={{ p: 2 }}>
                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                            Assignment #{idx + 1}
                          </Typography>
                          {!isReadOnly && (
                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => removeSiteAssignment(assignment.id)}
                              aria-label="Remove site assignment"
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          )}
                        </Box>

                        <Grid container spacing={2}>
                          <Grid item xs={12} sm={4}>
                            <FormControl fullWidth size="small">
                              <InputLabel id={`site-label-${assignment.id}`}>Site</InputLabel>
                              <Select
                                labelId={`site-label-${assignment.id}`}
                                value={assignment.siteId || ''}
                                label="Site"
                                disabled={isReadOnly}
                                onChange={(e) => updateSiteAssignment(assignment.id, {
                                  siteId: String(e.target.value),
                                  subsiteId: undefined,
                                })}
                              >
                                {(companyState.sites || []).map((site: any) => (
                                  <MenuItem key={getSiteId(site)} value={getSiteId(site)}>
                                    {site.name || site.siteName}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </Grid>

                          <Grid item xs={12} sm={4}>
                            <FormControl fullWidth size="small">
                              <InputLabel id={`subsite-label-${assignment.id}`}>Subsite (optional)</InputLabel>
                              <Select
                                labelId={`subsite-label-${assignment.id}`}
                                value={assignment.subsiteId || ''}
                                label="Subsite (optional)"
                                disabled={isReadOnly}
                                onChange={(e) => {
                                  const v = String(e.target.value)
                                  updateSiteAssignment(assignment.id, { subsiteId: v ? v : undefined })
                                }}
                              >
                                <MenuItem value="">None</MenuItem>
                                {getSubsitesForAssignment(assignment.siteId).map((sub: any) => (
                                  <MenuItem key={getSubsiteId(sub)} value={getSubsiteId(sub)}>
                                    {sub.name || sub.subsiteName}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </Grid>

                          <Grid item xs={12} sm={4}>
                            <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
                              <DatePicker
                                label="Start Date"
                                value={assignment.startDate ? new Date(assignment.startDate) : null}
                                disabled={isReadOnly}
                                onChange={(date: Date | null) => {
                                  updateSiteAssignment(assignment.id, { startDate: date && isValid(date) ? date.getTime() : undefined })
                                }}
                                slotProps={{ textField: { size: 'small', fullWidth: true } }}
                              />
                            </LocalizationProvider>
                          </Grid>
                        </Grid>
                      </Box>
                    </Paper>
                  ))
                )}

                {!isReadOnly && (
                  <Button
                    variant="outlined"
                    startIcon={<AddIcon />}
                    onClick={addSiteAssignment}
                    sx={{ alignSelf: 'center' }}
                  >
                    Add Site Assignment
                  </Button>
                )}
              </Box>
            </FormSection>
          </TabPanel>
        </Box>
      </Box>
    </LocalizationProvider>
  )
})

export default EmployeeCRUDForm
