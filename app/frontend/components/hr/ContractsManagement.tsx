import { themeConfig } from "../../../theme/AppTheme";
import { alpha } from "@mui/material/styles";
import React, { useRef, useState, useEffect, useMemo, type RefObject } from 'react'
import { useHR } from '../../../backend/context/HRContext'
import { useCompany } from '../../../backend/context/CompanyContext'
import CRUDModal, {
  isCrudModalHardDismiss,
  removeWorkspaceFormDraft,
  type CRUDModalFormRef,
} from '../reusable/CRUDModal'
import ContractCRUDForm, { type ContractCRUDFormHandle } from './forms/ContractCRUDForm'
import DataHeader from '../reusable/DataHeader'
import DateSelectField from '../reusable/DateSelectField'
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider'
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns'
import { useLocation } from "react-router-dom"
import {
  Box,
  Paper,
  Grid,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Button,
  Typography,
  Snackbar,
  Alert,
  Tooltip,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Divider,
} from '@mui/material'
import { 
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  ContentCopy as CopyIcon,
  Send as SendIcon,
  WhatsApp as WhatsAppIcon,
  Visibility as ViewIcon,
  PictureAsPdf as PdfIcon,
  Description as DescriptionIcon,
} from '@mui/icons-material'
import type { Department, Employee, Contract, ContractTemplate } from '../../../backend/interfaces/HRs'
import { format } from 'date-fns'
import jsPDF from 'jspdf'
import { usePermission } from "../../hooks/usePermission"
import EmptyStateCard from "../reusable/EmptyStateCard"
import {
  mergeContractTemplateBody,
  resolveCompanyDisplayName,
  resolveDepartmentName,
} from "../../utils/contractTemplateMerge"
import {
  formatContractStatusLabel,
  getContractStatusChipColor,
  normalizeContractStatus,
} from "../../utils/contractStatus"

const CONTRACTS_TAB = 0
const TEMPLATES_TAB = 1

const ContractsManagement: React.FC = () => {
  const location = useLocation()
  const { state: companyState } = useCompany()
  const { canEdit, canDelete } = usePermission()
  const canMutate = canEdit("hr", "employees")
  const canRemove = canDelete("hr", "employees")
  const { 
    state, 
    fetchContractTemplates, 
    createContractTemplate,
    updateContractTemplate,
    deleteContractTemplate,
    initializeDefaultContractTemplates,
    refreshContracts,
    addContract,
    updateContract,
    deleteContract,
  } = useHR()
  
  const [tab, setTab] = useState(CONTRACTS_TAB)
  const templates = state.contractTemplates || []
  const contracts = state.contracts || []
  
  // Snackbar state
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' as 'success' | 'error' })
  const [loading, setLoading] = useState(false)

  // CRUD Modal states
  const [contractCRUDModalOpen, setContractCRUDModalOpen] = useState(false)
  const [selectedContractForCRUD, setSelectedContractForCRUD] = useState<any>(null)
  const [contractCrudMode, setContractCrudMode] = useState<'create' | 'edit' | 'view'>('create')
  const contractCRUDFormRef = useRef<ContractCRUDFormHandle | null>(null)

  // Template Dialog state
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false)
  const [selectedTemplate, setSelectedTemplate] = useState<ContractTemplate | null>(null)
  const [templateForm, setTemplateForm] = useState<{ name: string; bodyHtml: string }>({ name: '', bodyHtml: '' })
  const [templateMode, setTemplateMode] = useState<'create' | 'edit'>('create')

  /** New contract from template: employee + template → preview → create (replaces raw create form). */
  const [generateContractModalOpen, setGenerateContractModalOpen] = useState(false)
  const [genEmployeeId, setGenEmployeeId] = useState("")
  const [genTemplateId, setGenTemplateId] = useState("")
  const [genStartDate, setGenStartDate] = useState<Date>(() => new Date())
  const [genSaving, setGenSaving] = useState(false)

  // Delete confirmation
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [itemToDelete, setItemToDelete] = useState<{ type: 'template' | 'contract', id: string, name: string } | null>(null)

  // DataHeader state
  const [searchTerm, setSearchTerm] = useState('')
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const [statusFilter, setStatusFilter] = useState<string[]>([])
  // Must match the current tab's available sort options (prevents MUI out-of-range warnings)
  const [sortBy, setSortBy] = useState<string>('contractTitle')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')

  const getEmployeeFullName = (employee?: Employee | null) => {
    if (!employee) return ''
    return `${employee.firstName || ''} ${employee.lastName || ''}`.trim()
      || (employee as any).name
      || (employee as any).fullName
      || (employee as any).employeeName
      || ''
  }

  // Ensure sort value is always valid for the active tab.
  useEffect(() => {
    const allowed =
      tab === CONTRACTS_TAB ? ['contractTitle', 'status', 'createdAt'] : ['name', 'createdAt']
    if (!allowed.includes(sortBy)) {
      setSortBy(allowed[0])
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab])

  // Data is loaded centrally by HRContext on HR entry.
  // Avoid fetching-on-navigation here; use explicit refresh actions instead.

  // Update selected contract when contracts state changes (after update/refresh)
  useEffect(() => {
    if (selectedContractForCRUD?.id && contracts.length > 0) {
      const updatedContract = contracts.find((c: any) => c.id === selectedContractForCRUD.id)
      if (updatedContract && JSON.stringify(updatedContract) !== JSON.stringify(selectedContractForCRUD)) {
        setSelectedContractForCRUD(updatedContract)
      }
    }
  }, [contracts, selectedContractForCRUD?.id])

  // Template CRUD handlers
  const handleOpenTemplateDialog = (template: ContractTemplate | null = null, mode: 'create' | 'edit' = 'create') => {
    if (!canMutate) return
    setSelectedTemplate(template)
    setTemplateMode(mode)
    if (template) {
      setTemplateForm({ name: template.name, bodyHtml: template.bodyHtml })
    } else {
      setTemplateForm({ name: '', bodyHtml: '' })
    }
    setTemplateDialogOpen(true)
  }

  const handleCloseTemplateDialog = () => {
    setTemplateDialogOpen(false)
    setSelectedTemplate(null)
    setTemplateForm({ name: '', bodyHtml: '' })
  }

  const handleOpenGenerateContract = () => {
    if (!canMutate) return
    setGenEmployeeId("")
    setGenTemplateId(templates[0]?.id || "")
    setGenStartDate(new Date())
    setGenerateContractModalOpen(true)
  }

  const handleCloseGenerateContract = () => {
    setGenerateContractModalOpen(false)
    setGenEmployeeId("")
    setGenTemplateId("")
    setGenStartDate(new Date())
  }

  const generatePreviewHtml = useMemo(() => {
    if (!genEmployeeId || !genTemplateId) return ""
    const emp = state.employees.find((e: Employee) => e.id === genEmployeeId)
    const tpl = templates.find((t) => t.id === genTemplateId)
    if (!emp || !tpl?.bodyHtml) return ""
    const start = genStartDate
    if (Number.isNaN(start.getTime())) return ""
    return mergeContractTemplateBody(tpl.bodyHtml, emp, {
      companyName: resolveCompanyDisplayName(companyState as { company?: { companyName?: string; name?: string } | null }),
      contractStart: start,
      contractEnd: null,
      departments: (state.departments || []) as Department[],
    })
  }, [
    genEmployeeId,
    genTemplateId,
    genStartDate,
    state.employees,
    state.departments,
    templates,
    companyState,
  ])

  const handleConfirmGenerateContract = async () => {
    if (!canMutate) throw new Error("No permission")
    const tpl = templates.find((t) => t.id === genTemplateId)
    const emp = state.employees.find((e: Employee) => e.id === genEmployeeId)
    if (!tpl || !emp) {
      setSnackbar({ open: true, message: "Select an employee and a template.", severity: "error" })
      throw new Error("Validation")
    }
    if (!templates.length) {
      setSnackbar({ open: true, message: "Create a contract template first (Templates tab).", severity: "error" })
      throw new Error("Validation")
    }
    const start = genStartDate
    if (Number.isNaN(start.getTime())) {
      setSnackbar({ open: true, message: "Choose a valid start date.", severity: "error" })
      throw new Error("Validation")
    }
    const bodyHtml = mergeContractTemplateBody(tpl.bodyHtml, emp, {
      companyName: resolveCompanyDisplayName(companyState as { company?: { companyName?: string; name?: string } | null }),
      contractStart: start,
      contractEnd: null,
      departments: (state.departments || []) as Department[],
    })
    const title = `${tpl.name} – ${getEmployeeFullName(emp)}`
    const payload: Omit<Contract, "id"> = {
      employeeId: emp.id,
      type: tpl.defaultType,
      startDate: start.getTime(),
      salary: emp.salary ?? 0,
      benefits: tpl.defaultBenefits || [],
      terms: tpl.terms || [],
      status: "draft",
      createdBy: "user",
      contractTitle: title,
      bodyHtml,
      templateId: tpl.id,
    }
    setGenSaving(true)
    try {
      const result = await addContract(payload as any)
      if (result) {
        await refreshContracts()
        setSnackbar({ open: true, message: "Contract created successfully", severity: "success" })
        try {
          removeWorkspaceFormDraft(location.pathname, {
            crudEntity: "contractsManagementGenerateModal",
            crudMode: "create",
          })
        } catch {
          // ignore
        }
        handleCloseGenerateContract()
      } else {
        setSnackbar({ open: true, message: "Failed to create contract", severity: "error" })
        throw new Error("Create failed")
      }
    } catch (e) {
      console.error(e)
      setSnackbar({ open: true, message: "Failed to create contract", severity: "error" })
      throw e
    } finally {
      setGenSaving(false)
    }
  }

  const handleSaveTemplate = async () => {
    if (!canMutate) {
      throw new Error("No permission")
    }
    if (!templateForm.name?.trim() || !templateForm.bodyHtml?.trim()) {
      setSnackbar({ open: true, message: "Please fill in all fields", severity: "error" })
      throw new Error("Validation")
    }

    try {
      setLoading(true)
      if (templateMode === "create") {
        const newTemplate = await createContractTemplate({
          name: templateForm.name.trim(),
          bodyHtml: templateForm.bodyHtml,
          defaultType: "permanent",
          terms: [],
          active: true,
          createdBy: "user",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        })
        if (newTemplate) {
          setSnackbar({ open: true, message: "Template created successfully", severity: "success" })
        }
      } else if (templateMode === "edit" && selectedTemplate) {
        const updatedTemplate = await updateContractTemplate(selectedTemplate.id, {
          name: templateForm.name.trim(),
          bodyHtml: templateForm.bodyHtml,
          updatedAt: Date.now(),
        })
        if (updatedTemplate) {
          setSnackbar({ open: true, message: "Template updated successfully", severity: "success" })
        }
      }
      try {
        removeWorkspaceFormDraft(location.pathname, {
          crudEntity: "contractsManagementTemplateModal",
          crudMode: templateMode,
          id: selectedTemplate?.id,
          itemLabel: templateForm.name?.trim() || selectedTemplate?.name,
        })
      } catch {
        // ignore
      }
      handleCloseTemplateDialog()
    } catch (error) {
      console.error("Error saving template:", error)
      setSnackbar({ open: true, message: `Failed to ${templateMode} template`, severity: "error" })
      throw error
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteTemplate = async (templateId: string, templateName: string) => {
    if (!canRemove) return
    setItemToDelete({ type: 'template', id: templateId, name: templateName })
    setDeleteConfirmOpen(true)
  }

  // Contract CRUD handlers
  const handleOpenContractCRUD = (contract: any = null, mode: 'create' | 'edit' | 'view' = 'create') => {
    if ((mode === "create" || mode === "edit") && !canMutate) return
    setSelectedContractForCRUD(contract)
    setContractCrudMode(mode)
    setContractCRUDModalOpen(true)
  }

  const handleCloseContractCRUD = () => {
    setContractCRUDModalOpen(false)
    setSelectedContractForCRUD(null)
    setContractCrudMode('create')
  }

  const handleSaveContractCRUD = async (contractData: any) => {
    if (!canMutate) return
    try {
      setLoading(true)
      if (contractCrudMode === 'create') {
        const result = await addContract(contractData)
        if (result) {
          await refreshContracts()
          setSnackbar({ open: true, message: 'Contract created successfully', severity: 'success' })
          try {
            removeWorkspaceFormDraft(location.pathname, {
              crudEntity: "contractsManagementModal1",
              crudMode: "create",
            })
          } catch {
            // ignore
          }
        } else {
          setSnackbar({ open: true, message: 'Failed to create contract', severity: 'error' })
        }
      } else if (contractCrudMode === 'edit' && selectedContractForCRUD) {
        const result = await updateContract(selectedContractForCRUD.id, contractData)
        if (result) {
          // Force refresh contracts to get latest data
          await refreshContracts()
          
          // Update the selected contract with the result so form shows updated data if reopened
          setSelectedContractForCRUD(result)
          
          setSnackbar({ open: true, message: 'Contract updated successfully', severity: 'success' })
          try {
            removeWorkspaceFormDraft(location.pathname, {
              crudEntity: "contractsManagementModal1",
              crudMode: "edit",
              id: selectedContractForCRUD.id,
              itemLabel:
                (selectedContractForCRUD as Contract)?.contractTitle?.trim() ||
                (result as Contract)?.contractTitle?.trim(),
            })
          } catch {
            // ignore
          }
        } else {
          setSnackbar({ open: true, message: 'Failed to update contract', severity: 'error' })
        }
      }
      
      // Don't close immediately - let user see the success message
      // Only close if it's a create operation or if there was an error
      if (contractCrudMode === 'create' || !contractCrudMode) {
        handleCloseContractCRUD()
      }
    } catch (error) {
      console.error('Error saving contract:', error)
      setSnackbar({ open: true, message: `Failed to ${contractCrudMode === 'create' ? 'create' : 'update'} contract`, severity: 'error' })
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteContract = async (contractId: string, contractTitle: string) => {
    if (!canRemove) return
    setItemToDelete({ type: 'contract', id: contractId, name: contractTitle })
    setDeleteConfirmOpen(true)
  }

  const handleConfirmDelete = async () => {
    if (!canRemove) return
    if (!itemToDelete) return

    try {
      setLoading(true)
      if (itemToDelete.type === 'template') {
        await deleteContractTemplate(itemToDelete.id)
        setSnackbar({ open: true, message: 'Template deleted successfully', severity: 'success' })
      } else {
        await deleteContract(itemToDelete.id)
        await refreshContracts()
        setSnackbar({ open: true, message: 'Contract deleted successfully', severity: 'success' })
      }
      setDeleteConfirmOpen(false)
      setItemToDelete(null)
    } catch (error) {
      console.error('Error deleting item:', error)
      setSnackbar({ open: true, message: 'Failed to delete item', severity: 'error' })
    } finally {
      setLoading(false)
    }
  }

  // Utility functions
  const handleCopyLink = async (contract: Contract) => {
    const shareLink = `${window.location.origin}/contract/${contract.id}`
    try {
      await navigator.clipboard.writeText(shareLink)
      setSnackbar({ open: true, message: 'Link copied to clipboard', severity: 'success' })
    } catch (error) {
      setSnackbar({ open: true, message: 'Failed to copy link', severity: 'error' })
    }
  }

  const handleSendContract = async (contract: Contract) => {
    if (!canMutate) return

    const employee = state.employees.find((e: Employee) => e.id === contract.employeeId)
    if (!employee) {
      setSnackbar({ open: true, message: "Employee not found for this contract", severity: "error" })
      return
    }

    if (normalizeContractStatus(contract.status, contract.signedDate) === "signed") {
      setSnackbar({ open: true, message: "Contract is already signed", severity: "info" })
      return
    }

    const shareLink = `${window.location.origin}/contract/${contract.id}`
    const contractTitle = contract.contractTitle || "Employment Contract"

    try {
      await updateContract(contract.id, {
        status: "sent",
        originalBodyHtml: contract.originalBodyHtml || contract.bodyHtml,
      })
      await refreshContracts()

      if (employee.email?.trim()) {
        const subject = encodeURIComponent(`Contract: ${contractTitle}`)
        const emailBody = encodeURIComponent(
          `Hello ${employee.firstName},\n\nPlease review and sign your contract here: ${shareLink}\n\nThanks`,
        )
        window.open(`mailto:${employee.email}?subject=${subject}&body=${emailBody}`, "_blank")
      }

      setSnackbar({
        open: true,
        message: employee.email?.trim()
          ? "Contract marked as sent — email opened for the employee"
          : "Contract marked as sent (no employee email on file)",
        severity: "success",
      })
    } catch (error) {
      console.error("Error sending contract:", error)
      setSnackbar({ open: true, message: "Failed to send contract", severity: "error" })
    }
  }

  const handleSendWhatsApp = (contract: Contract) => {
    const employee = state.employees.find((e: Employee) => e.id === contract.employeeId)
    if (!employee || !employee.phone) return

    const shareLink = `${window.location.origin}/contract/${contract.id}`
    const text = encodeURIComponent(`Hello ${employee.firstName}, please review and sign your contract: ${shareLink}`)
    const phoneNumber = employee.phone.replace(/\D/g, '')
    
    window.open(`https://wa.me/${phoneNumber}?text=${text}`, "_blank")
  }

  const handleDownloadPDF = (contract: Contract) => {
    try {
      const doc = new jsPDF()
      const employee = state.employees.find((e: Employee) => e.id === contract.employeeId)
      const employeeName = employee ? `${employee.firstName} ${employee.lastName}` : 'Employee'
      const contractTitle = contract.contractTitle || `${contract.type} Contract - ${employeeName}`
      
      // Add title
      doc.setFontSize(16)
      doc.text(contractTitle, 14, 20)
      
      // Add contract details
      doc.setFontSize(10)
      let y = 30
      doc.text(`Employee: ${employeeName}`, 14, y)
      y += 7
      doc.text(`Type: ${contract.type || 'N/A'}`, 14, y)
      y += 7
      doc.text(`Status: ${contract.status || 'N/A'}`, 14, y)
      y += 7
      doc.text(`Start Date: ${contract.startDate ? format(new Date(contract.startDate), 'dd MMM yyyy') : 'N/A'}`, 14, y)
      y += 7
      if (contract.endDate) {
        doc.text(`End Date: ${format(new Date(contract.endDate), 'dd MMM yyyy')}`, 14, y)
        y += 7
      }
      y += 5
      
      // Add contract body HTML content (strip HTML tags and convert to text)
      if (contract.bodyHtml) {
        // Create a temporary div to extract text from HTML
        const tempDiv = document.createElement('div')
        tempDiv.innerHTML = contract.bodyHtml
        const textContent = tempDiv.textContent || tempDiv.innerText || ''
        
        // Split text into lines that fit the page width
        const pageWidth = doc.internal.pageSize.width - 28 // margins
        const lines = doc.splitTextToSize(textContent, pageWidth)
        
        // Add lines to PDF
        lines.forEach((line: string) => {
          if (y > doc.internal.pageSize.height - 20) {
            doc.addPage()
            y = 20
          }
          doc.text(line, 14, y)
          y += 7
        })
      }
      
      // Save PDF
      const fileName = `contract_${contract.id}_${format(new Date(), 'yyyy-MM-dd')}.pdf`
      doc.save(fileName)
      
      setSnackbar({ open: true, message: 'PDF downloaded successfully', severity: 'success' })
    } catch (error) {
      console.error('Error generating PDF:', error)
      setSnackbar({ open: true, message: 'Failed to generate PDF', severity: 'error' })
    }
  }

  // DataHeader handlers
  const handleSortChange = (value: string, direction: 'asc' | 'desc') => {
    setSortBy(value)
    setSortOrder(direction)
  }

  const handleRefresh = async () => {
    try {
      setLoading(true)
      await refreshContracts()
      await fetchContractTemplates()
    } catch (error) {
      console.error('Error refreshing data:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleExportCSV = () => {
    const data = tab === CONTRACTS_TAB ? sortedContracts : templates
    const headers =
      tab === CONTRACTS_TAB
        ? ['Title', 'Employee', 'Status', 'Created']
        : ['Name', 'Created', 'Status']

    const csvData = data.map((item: any) => {
      if (tab === TEMPLATES_TAB) {
        return {
          Name: item.name,
          Created: item.createdAt ? format(new Date(item.createdAt), 'yyyy-MM-dd') : 'N/A',
          Status: item.active ? 'Active' : 'Inactive',
        }
      } else {
        const employee = state.employees.find((e: Employee) => e.id === item.employeeId)
        const employeeName = employee ? `${employee.firstName} ${employee.lastName}` : 'Unknown'
        return {
          Title: item.contractTitle || `${item.type} Contract`,
          Employee: employeeName,
          Status: formatContractStatusLabel(item.status, item.signedDate),
          Created: item.createdAt ? format(new Date(item.createdAt), 'yyyy-MM-dd') : 'N/A'
        }
      }
    })
    
    const csvContent = [
      headers.join(','),
      ...csvData.map(row => headers.map(header => `"${row[header] || ''}"`).join(','))
    ].join('\n')
    
    const blob = new Blob([csvContent], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${tab === CONTRACTS_TAB ? 'contracts' : 'contract-templates'}-${format(new Date(), 'yyyy-MM-dd')}.csv`
    link.click()
    URL.revokeObjectURL(url)
    
    setSnackbar({ open: true, message: 'CSV exported successfully', severity: 'success' })
  }

  // Filter and sort templates
  const filteredTemplates = useMemo(() => {
    return templates.filter(template => 
      (template.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (template.bodyHtml || '').toLowerCase().includes(searchTerm.toLowerCase())
    )
  }, [templates, searchTerm])

  const sortedTemplates = useMemo(() => {
    return [...filteredTemplates].sort((a, b) => {
      let aValue = ''
      let bValue = ''
      
      switch (sortBy) {
        case 'name':
          aValue = a.name || ''
          bValue = b.name || ''
          break
        case 'createdAt':
          aValue = a.createdAt?.toString() || ''
          bValue = b.createdAt?.toString() || ''
          break
        default:
          aValue = a.name || ''
          bValue = b.name || ''
      }
      
      const comparison = aValue.localeCompare(bValue)
      return sortOrder === 'asc' ? comparison : -comparison
    })
  }, [filteredTemplates, sortBy, sortOrder])

  // Filter and sort contracts
  const filteredContracts = useMemo(() => {
    return contracts.filter(contract => {
      const employee = state.employees.find((e: Employee) => e.id === contract.employeeId)
      const employeeName = getEmployeeFullName(employee)
      const contractTitle = contract.contractTitle || `${contract.type} Contract - ${employeeName}`
      
      const matchesSearch = contractTitle.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           employeeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           (contract.type || '').toLowerCase().includes(searchTerm.toLowerCase())
      const matchesStatus =
        statusFilter.length === 0 ||
        statusFilter.includes(normalizeContractStatus(contract.status, contract.signedDate))
      
      return matchesSearch && matchesStatus
    })
  }, [contracts, getEmployeeFullName, searchTerm, statusFilter, state.employees])

  const sortedContracts = useMemo(() => {
    return [...filteredContracts].sort((a, b) => {
      let aValue = ''
      let bValue = ''
      
      switch (sortBy) {
        case 'contractTitle':
          const aEmployee = state.employees.find((e: Employee) => e.id === a.employeeId)
          const bEmployee = state.employees.find((e: Employee) => e.id === b.employeeId)
          const aEmployeeName = getEmployeeFullName(aEmployee)
          const bEmployeeName = getEmployeeFullName(bEmployee)
          aValue = a.contractTitle || `${a.type} Contract - ${aEmployeeName}`
          bValue = b.contractTitle || `${b.type} Contract - ${bEmployeeName}`
          break
        case 'status':
          aValue = a.status || ''
          bValue = b.status || ''
          break
        case 'createdAt':
          aValue = a.createdAt?.toString() || ''
          bValue = b.createdAt?.toString() || ''
          break
        default:
          const aEmployeeDefault = state.employees.find((e: Employee) => e.id === a.employeeId)
          const bEmployeeDefault = state.employees.find((e: Employee) => e.id === b.employeeId)
          const aEmployeeNameDefault = getEmployeeFullName(aEmployeeDefault)
          const bEmployeeNameDefault = getEmployeeFullName(bEmployeeDefault)
          aValue = a.contractTitle || `${a.type} Contract - ${aEmployeeNameDefault}`
          bValue = b.contractTitle || `${b.type} Contract - ${bEmployeeNameDefault}`
      }
      
      const comparison = aValue.localeCompare(bValue)
      return sortOrder === 'asc' ? comparison : -comparison
    })
  }, [filteredContracts, getEmployeeFullName, sortBy, sortOrder, state.employees])

  // DataHeader configuration
  const filters = [
    {
      label: "Status",
      options: [
        { id: "draft", name: "Draft", color: "#9e9e9e" },
        { id: "sent", name: "Sent", color: "#ff9800" },
        { id: "signed", name: "Signed", color: "#4caf50" },
      ],
      selectedValues: statusFilter,
      onSelectionChange: setStatusFilter,
    },
  ]

  const sortOptions =
    tab === CONTRACTS_TAB
      ? [
          { value: "contractTitle", label: "Title" },
          { value: "status", label: "Status" },
          { value: "createdAt", label: "Created Date" },
        ]
      : [
          { value: "name", label: "Name" },
          { value: "createdAt", label: "Created Date" },
        ]

  return (
    <Box>
      <DataHeader
        onCreateNew={() =>
          tab === CONTRACTS_TAB ? handleOpenGenerateContract() : handleOpenTemplateDialog(null, "create")
        }
        onExportCSV={handleExportCSV}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder={tab === CONTRACTS_TAB ? "Search contracts..." : "Search templates..."}
        showDateControls={false}
        filters={tab === CONTRACTS_TAB ? filters : []}
        filtersExpanded={filtersExpanded}
        onFiltersToggle={() => setFiltersExpanded(!filtersExpanded)}
        sortOptions={sortOptions}
        sortValue={sortBy}
        sortDirection={sortOrder}
        onSortChange={handleSortChange}
        onRefresh={handleRefresh}
        createButtonLabel={tab === CONTRACTS_TAB ? "New Contract" : "New Template"}
        createDisabled={!canMutate}
        createDisabledTooltip="You don't have permission to create or edit contracts."
        additionalControls={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <Button
              variant={tab === CONTRACTS_TAB ? "contained" : "outlined"}
              size="small"
              onClick={() => {
                setTab(CONTRACTS_TAB)
                setSortBy("contractTitle")
              }}
              sx={
                tab === CONTRACTS_TAB
                  ? {
                      bgcolor: "white",
                      color: themeConfig.brandColors.navy,
                      "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                      whiteSpace: "nowrap",
                    }
                  : {
                      color: "white",
                      borderColor: alpha(themeConfig.brandColors.offWhite, 0.5),
                      "&:hover": { borderColor: "white", bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                      whiteSpace: "nowrap",
                    }
              }
            >
              Contracts ({sortedContracts.length})
            </Button>
            <Button
              variant={tab === TEMPLATES_TAB ? "contained" : "outlined"}
              size="small"
              onClick={() => {
                setTab(TEMPLATES_TAB)
                setSortBy("name")
              }}
              sx={
                tab === TEMPLATES_TAB
                  ? {
                      bgcolor: "white",
                      color: themeConfig.brandColors.navy,
                      "&:hover": { bgcolor: alpha(themeConfig.brandColors.navy, 0.04) },
                      whiteSpace: "nowrap",
                    }
                  : {
                      color: "white",
                      borderColor: alpha(themeConfig.brandColors.offWhite, 0.5),
                      "&:hover": { borderColor: "white", bgcolor: alpha(themeConfig.brandColors.offWhite, 0.1) },
                      whiteSpace: "nowrap",
                    }
              }
            >
              Templates ({templates.length})
            </Button>
          </Box>
        }
      />

      {/* Contracts Table */}
      {tab === CONTRACTS_TAB && (
        <TableContainer component={Paper} elevation={1} sx={{ mt: 2 }}>
          <Table>
            <TableHead sx={{ bgcolor: "action.hover" }}>
              <TableRow>
                <TableCell align="center" sx={{ fontWeight: "bold" }}>Contract Title</TableCell>
                <TableCell align="center" sx={{ fontWeight: "bold" }}>Employee</TableCell>
                <TableCell align="center" sx={{ fontWeight: "bold" }}>Status</TableCell>
                <TableCell align="center" sx={{ fontWeight: "bold" }}>Created</TableCell>
                <TableCell align="center" sx={{ fontWeight: "bold" }}>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {sortedContracts.map((contract) => {
                const employee = state.employees.find((e: Employee) => e.id === contract.employeeId)
                const employeeName = getEmployeeFullName(employee) || 'Unknown Employee'
                const contractTitle = contract.contractTitle || `${contract.type} Contract - ${employeeName}`
                
                return (
                  <TableRow 
                    key={contract.id} 
                    hover
                    onClick={() => handleOpenContractCRUD(contract, 'view')}
                    sx={{ 
                      cursor: "pointer",
                      '& > td': {
                        paddingTop: 1,
                        paddingBottom: 1,
                      }
                    }}
                  >
                    <TableCell align="center" sx={{ verticalAlign: 'middle' }}>{contractTitle}</TableCell>
                    <TableCell align="center" sx={{ verticalAlign: 'middle' }}>{employeeName}</TableCell>
                    <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                      <Chip
                        label={formatContractStatusLabel(contract.status, contract.signedDate)}
                        size="small"
                        color={getContractStatusChipColor(contract.status, contract.signedDate)}
                      />
                    </TableCell>
                    <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                      {contract.createdAt ? format(new Date(contract.createdAt), 'MMM dd, yyyy') : 'N/A'}
                    </TableCell>
                    <TableCell align="center" sx={{ verticalAlign: 'middle' }}>
                      <Box display="flex" gap={0.5} justifyContent="center">
                        <Tooltip title="View Contract">
                          <IconButton 
                            size="small" 
                            onClick={(e) => {
                              e.stopPropagation()
                              handleOpenContractCRUD(contract, 'view')
                            }}
                          >
                            <ViewIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Edit Contract">
                          <IconButton 
                            size="small" 
                            onClick={(e) => {
                              e.stopPropagation()
                              handleOpenContractCRUD(contract, 'edit')
                            }}
                            disabled={!canMutate}
                          >
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Copy Link">
                          <IconButton 
                            size="small" 
                            onClick={(e) => {
                              e.stopPropagation()
                              handleCopyLink(contract)
                            }}
                          >
                            <CopyIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip
                          title={
                            normalizeContractStatus(contract.status, contract.signedDate) === "signed"
                              ? "Already signed"
                              : canMutate
                                ? "Send contract"
                                : "No permission to send"
                          }
                        >
                          <span>
                            <IconButton
                              size="small"
                              color="primary"
                              disabled={
                                !canMutate ||
                                normalizeContractStatus(contract.status, contract.signedDate) === "signed"
                              }
                              onClick={(e) => {
                                e.stopPropagation()
                                void handleSendContract(contract)
                              }}
                            >
                              <SendIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                        <Tooltip title="Send WhatsApp">
                          <IconButton 
                            size="small" 
                            onClick={(e) => {
                              e.stopPropagation()
                              handleSendWhatsApp(contract)
                            }}
                          >
                            <WhatsAppIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Download PDF">
                          <IconButton 
                            size="small" 
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDownloadPDF(contract)
                            }}
                          >
                            <PdfIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete Contract">
                          <IconButton 
                            size="small" 
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDeleteContract(contract.id, contractTitle)
                            }}
                            color="error"
                            disabled={!canRemove}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          {sortedContracts.length === 0 && (
            <Box sx={{ py: 4, px: 2 }}>
              <EmptyStateCard
                icon={DescriptionIcon}
                title={contracts.length === 0 ? "No contracts found" : "No contracts match your filters"}
                description={
                  contracts.length === 0
                    ? "No contracts created yet. Create your first contract from a template."
                    : "Try adjusting your search or filters."
                }
                action={
                  <Button
                    variant="contained"
                    startIcon={<AddIcon />}
                    onClick={() => handleOpenGenerateContract()}
                    disabled={!canMutate}
                  >
                    Create Contract
                  </Button>
                }
                cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
              />
            </Box>
          )}
        </TableContainer>
      )}

      {/* Templates Table */}
      {tab === TEMPLATES_TAB && (
        <TableContainer component={Paper} elevation={1} sx={{ mt: 2 }}>
          <Table>
            <TableHead sx={{ bgcolor: "action.hover" }}>
              <TableRow>
                <TableCell align="center" sx={{ fontWeight: "bold" }}>Template Name</TableCell>
                <TableCell align="center" sx={{ fontWeight: "bold" }}>Created</TableCell>
                <TableCell align="center" sx={{ fontWeight: "bold" }}>Status</TableCell>
                <TableCell align="center" sx={{ fontWeight: "bold" }}>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {sortedTemplates.map((template) => (
                <TableRow
                  key={template.id}
                  hover
                  onClick={() => handleOpenTemplateDialog(template, "edit")}
                  sx={{
                    cursor: "pointer",
                    "& > td": {
                      paddingTop: 1,
                      paddingBottom: 1,
                    },
                  }}
                >
                  <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                    {template.name}
                  </TableCell>
                  <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                    {template.createdAt ? format(new Date(template.createdAt), "MMM dd, yyyy") : "N/A"}
                  </TableCell>
                  <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                    <Chip
                      label={template.active ? "Active" : "Inactive"}
                      size="small"
                      color={template.active ? "success" : "default"}
                    />
                  </TableCell>
                  <TableCell align="center" sx={{ verticalAlign: "middle" }}>
                    <Box display="flex" gap={1} justifyContent="center">
                      <IconButton
                        size="small"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleOpenTemplateDialog(template, "edit")
                        }}
                        disabled={!canMutate}
                        title={canMutate ? "Edit Template" : "No permission to edit"}
                      >
                        <EditIcon />
                      </IconButton>
                      <IconButton
                        size="small"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDeleteTemplate(template.id, template.name)
                        }}
                        disabled={!canRemove}
                        title={canRemove ? "Delete Template" : "No permission to delete"}
                        color="error"
                      >
                        <DeleteIcon />
                      </IconButton>
                    </Box>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {sortedTemplates.length === 0 && (
            <Box sx={{ py: 4, px: 2 }}>
              <EmptyStateCard
                icon={DescriptionIcon}
                title={searchTerm ? "No templates match your search" : "No templates found"}
                description={
                  searchTerm ? "Try adjusting your search." : "Get started by creating your first template."
                }
                action={
                  <Button
                    variant="contained"
                    startIcon={<AddIcon />}
                    onClick={() => handleOpenTemplateDialog(null, "create")}
                    disabled={!canMutate}
                  >
                    Create Template
                  </Button>
                }
                cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
              />
            </Box>
          )}
        </TableContainer>
      )}

      <CRUDModal
        open={templateDialogOpen}
        onClose={(reason) => {
          setTemplateDialogOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            handleCloseTemplateDialog()
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "contractsManagementTemplateModal",
          crudMode: templateMode,
          id: selectedTemplate?.id,
          itemLabel: selectedTemplate?.name || templateForm.name?.trim(),
        }}
        title={templateMode === "create" ? "Create contract template" : "Edit contract template"}
        subtitle="HTML body with optional merge fields for employees."
        icon={<DescriptionIcon sx={{ color: "inherit" }} />}
        mode={templateMode}
        maxWidth="md"
        fullWidth
        saveButtonText="Save template"
        loading={loading}
        disabled={!canMutate}
        onSave={async () => {
          await handleSaveTemplate()
        }}
      >
        <Box sx={{ pt: 0.5 }}>
          <TextField
            fullWidth
            label="Template name"
            value={templateForm.name}
            onChange={(e) => setTemplateForm((prev) => ({ ...prev, name: e.target.value }))}
            sx={{ mb: 2 }}
            disabled={!canMutate}
          />
          <TextField
            fullWidth
            label="Contract body (HTML)"
            multiline
            minRows={8}
            value={templateForm.bodyHtml}
            onChange={(e) => setTemplateForm((prev) => ({ ...prev, bodyHtml: e.target.value }))}
            disabled={!canMutate}
          />
          <Box sx={{ mt: 2, p: 2, bgcolor: "grey.50", borderRadius: 1, border: 1, borderColor: "divider" }}>
            <Typography variant="caption" fontWeight="bold" display="block" gutterBottom>
              Available placeholders
            </Typography>
            <Typography variant="caption" component="div" sx={{ fontSize: "0.75rem" }}>
              <strong>Employee:</strong> {"{{"}employeeName{"}}"}, {"{{"}firstName{"}}"}, {"{{"}lastName{"}}"},{" "}
              {"{{"}role{"}}"} / {"{{"}position{"}}"}, {"{{"}department{"}}"}, {"{{"}email{"}}"}, {"{{"}phone{"}}"},{" "}
              {"{{"}address{"}}"}, {"{{"}nationalInsuranceNumber{"}}"}
              <br />
              <strong>Employment:</strong> {"{{"}startDate{"}}"}, {"{{"}hireDate{"}}"}, {"{{"}endDate{"}}"},{" "}
              {"{{"}contractDuration{"}}"}, {"{{"}employmentType{"}}"}, {"{{"}hoursPerWeek{"}}"},{" "}
              {"{{"}holidaysPerYear{"}}"}
              <br />
              <strong>Compensation:</strong> {"{{"}salary{"}}"}, {"{{"}hourlyRate{"}}"}
              <br />
              <strong>Company:</strong> {"{{"}companyName{"}}"}
            </Typography>
          </Box>
        </Box>
      </CRUDModal>

      <CRUDModal
        open={generateContractModalOpen}
        onClose={(reason) => {
          setGenerateContractModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            handleCloseGenerateContract()
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "contractsManagementGenerateModal",
          crudMode: "create",
        }}
        title="New contract from template"
        icon={<DescriptionIcon sx={{ color: "inherit" }} />}
        mode="create"
        maxWidth="lg"
        fullWidth
        saveButtonText="Create contract"
        loading={genSaving || loading}
        disabled={!canMutate || !genEmployeeId || !genTemplateId || !templates.length}
        onSave={async () => {
          await handleConfirmGenerateContract()
        }}
      >
        <Box sx={{ pt: 0.5 }}>
          <LocalizationProvider dateAdapter={AdapterDateFns}>
            <Grid container spacing={2}>
              <Grid item xs={12} md={4}>
                <FormControl fullWidth required>
                  <InputLabel>Employee</InputLabel>
                  <Select
                    label="Employee"
                    value={genEmployeeId}
                    onChange={(e) => setGenEmployeeId(String(e.target.value))}
                    disabled={!canMutate}
                  >
                    <MenuItem value="">
                      <em>Select employee</em>
                    </MenuItem>
                    {(state.employees || []).map((emp: Employee) => (
                      <MenuItem key={emp.id} value={emp.id}>
                        {getEmployeeFullName(emp) || "Unnamed"} —{" "}
                        {resolveDepartmentName(emp, (state.departments || []) as Department[])}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} md={4}>
                <FormControl fullWidth required>
                  <InputLabel>Template</InputLabel>
                  <Select
                    label="Template"
                    value={genTemplateId}
                    onChange={(e) => setGenTemplateId(String(e.target.value))}
                    disabled={!canMutate || !templates.length}
                  >
                    {templates.map((t) => (
                      <MenuItem key={t.id} value={t.id}>
                        {t.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} md={4}>
                <DateSelectField
                  label="Start date"
                  value={genStartDate}
                  onChange={(date) => setGenStartDate(date ?? new Date())}
                  disabled={!canMutate}
                  required
                />
              </Grid>
            </Grid>
          </LocalizationProvider>
          <Divider sx={{ my: 2 }} />
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
            Preview (merged for selected employee)
          </Typography>
          {generatePreviewHtml ? (
            <Box
              component="div"
              sx={{
                border: 1,
                borderColor: "divider",
                borderRadius: 1,
                p: 2,
                maxHeight: 440,
                overflow: "auto",
                bgcolor: "background.paper",
                "& img": { maxWidth: "100%", height: "auto" },
                "& table": { width: "100%", borderCollapse: "collapse" },
              }}
              dangerouslySetInnerHTML={{ __html: generatePreviewHtml }}
            />
          ) : (
            <Box sx={{ minHeight: 120 }} aria-hidden />
          )}
        </Box>
      </CRUDModal>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)}>
        <DialogTitle>Confirm Delete</DialogTitle>
        <DialogContent>
          <Typography>
            Are you sure you want to delete this {itemToDelete?.type === 'template' ? 'template' : 'contract'}? 
            This action cannot be undone.
          </Typography>
          {itemToDelete && (
            <Typography variant="body2" sx={{ mt: 1, fontWeight: 'bold' }}>
              {itemToDelete.name}
            </Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={handleConfirmDelete} color="error" variant="contained" disabled={loading || !canRemove}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>

      {/* Contract CRUD Modal */}
      <CRUDModal
        open={contractCRUDModalOpen}
        onClose={(reason) => {
          setContractCRUDModalOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            const __workspaceOnClose = handleCloseContractCRUD
            if (typeof __workspaceOnClose === "function") {
              __workspaceOnClose(reason)
            }
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "contractsManagementModal1",
          crudMode: contractCrudMode,
          id: (selectedContractForCRUD as Contract | null)?.id,
          itemLabel:
            (selectedContractForCRUD as Contract | null)?.contractTitle?.trim() || undefined,
        }}
        title={
          contractCrudMode === "create"
            ? "Add contract"
            : contractCrudMode === "edit"
              ? "Edit contract"
              : "View contract"
        }
        icon={<DescriptionIcon sx={{ color: "inherit" }} />}
        mode={contractCrudMode}
        maxWidth="lg"
        formRef={contractCRUDFormRef as RefObject<CRUDModalFormRef | null>}
        hideSaveButton={contractCrudMode === "view"}
        onEdit={() => setContractCrudMode("edit")}
        onSave={
          contractCrudMode !== "view"
            ? () => void contractCRUDFormRef.current?.submit()
            : undefined
        }
        loading={loading}
        disabled={(contractCrudMode === "create" || contractCrudMode === "edit") && !canMutate}
      >
        <ContractCRUDForm
          key={(selectedContractForCRUD as Contract | null)?.id ?? "new"}
          ref={contractCRUDFormRef}
          contract={selectedContractForCRUD}
          mode={contractCrudMode}
          onSave={handleSaveContractCRUD}
        />
      </CRUDModal>

      {/* Snackbar for notifications */}
      <Snackbar 
        open={snackbar.open} 
        autoHideDuration={6000} 
        onClose={() => setSnackbar(prev => ({ ...prev, open: false }))}
      >
        <Alert 
          onClose={() => setSnackbar(prev => ({ ...prev, open: false }))} 
          severity={snackbar.severity}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  )
}

export default ContractsManagement
