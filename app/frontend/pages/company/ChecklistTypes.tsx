"use client"
import type React from "react"
import { useLocation } from "react-router-dom"
import {
  Box,
  Typography,
  Card,
  CardContent,
  Button,
  Chip,
  IconButton,
  TextField,
  Alert,
  Tooltip,
  Snackbar,
} from "@mui/material"
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Save as SaveIcon,
  Category as CategoryIcon,
} from "@mui/icons-material"
import { useState, useEffect, useMemo, useCallback, useRef } from "react"
import { useCompany } from "../../../backend/context/CompanyContext"
import CRUDModal, {
  isCrudModalHardDismiss,
  removeWorkspaceFormDraft,
  type CRUDModalFormRef,
} from "../../components/reusable/CRUDModal"
import DataHeader from "../../components/reusable/DataHeader"
import RequireCompanyContext from "../../components/global/RequireCompanyContext"
import EmptyStateCard from "../../components/reusable/EmptyStateCard"

const ChecklistTypesPage: React.FC = () => {
  const location = useLocation()
  const { state: companyState, fetchChecklistCategories, saveChecklistType, deleteChecklistType } = useCompany()
  const [checklistCategories, setChecklistCategories] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [sortBy, setSortBy] = useState<string>("name")
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>("asc")

  // CRUD Modal state
  const [categoryFormOpen, setCategoryFormOpen] = useState(false)
  const [selectedCategoryForForm, setSelectedCategoryForForm] = useState<string | null>(null)
  const [crudMode, setCrudMode] = useState<'create' | 'edit' | 'view'>('create')
  const [categoryName, setCategoryName] = useState("")
  const categoryFormRef = useRef<CRUDModalFormRef>(null)

  // Notification state
  const [notification, setNotification] = useState<{
    open: boolean
    message: string
    severity: "success" | "error" | "warning" | "info"
  }>({
    open: false,
    message: "",
    severity: "success"
  })

  const defaultCategories = ["Safety", "Maintenance", "Quality", "Operations", "Compliance", "Training"]

  const loadChecklistCategories = useCallback(
    async (forceRefresh = false) => {
      if (!companyState.companyID) return
      try {
        setLoading(true)
        const categories = await fetchChecklistCategories(companyState.companyID, forceRefresh)
        setChecklistCategories(categories)
      } catch (err) {
        console.error("Error loading checklist categories:", err)
        setError("Failed to load checklist categories")
        setChecklistCategories(defaultCategories)
      } finally {
        setLoading(false)
      }
    },
    [companyState.companyID, fetchChecklistCategories],
  )

  useEffect(() => {
    void loadChecklistCategories()
  }, [loadChecklistCategories])

  // Defaults first, then any extra names from API (API may return only custom rows or the full merged list).
  const allCategories = useMemo(() => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const c of defaultCategories) {
      const t = String(c).trim()
      if (!t || seen.has(t)) continue
      seen.add(t)
      out.push(t)
    }
    for (const c of checklistCategories) {
      const t = String(c).trim()
      if (!t || seen.has(t)) continue
      seen.add(t)
      out.push(t)
    }
    return out
  }, [checklistCategories])

  // Filter and sort categories
  const filteredAndSortedCategories = useMemo(() => {
    let categories = [...allCategories]

    // Filter by search term
    if (searchTerm.trim()) {
      const search = searchTerm.toLowerCase()
      categories = categories.filter((cat) => cat.toLowerCase().includes(search))
    }

    // Sort
    categories.sort((a, b) => {
      const comparison = a.localeCompare(b)
      return sortDirection === "asc" ? comparison : -comparison
    })

    return categories
  }, [allCategories, searchTerm, sortBy, sortDirection])

  // CRUD handlers
  const handleOpenCategoryForm = (category: string | null = null, mode: 'create' | 'edit' | 'view' = 'create') => {
    setSelectedCategoryForForm(category)
    setCrudMode(mode)
    setCategoryName(category || "")
    setCategoryFormOpen(true)
  }

  const handleCloseCategoryForm = () => {
    setCategoryFormOpen(false)
    setSelectedCategoryForForm(null)
    setCrudMode('create')
    setCategoryName("")
  }

  const categoryNameExists = useCallback(
    (name: string, ignoreName?: string) => {
      const normalized = name.trim().toLowerCase()
      const ignore = ignoreName?.trim().toLowerCase()
      return allCategories.some((c) => {
        const key = c.trim().toLowerCase()
        if (!key) return false
        if (ignore && key === ignore) return false
        return key === normalized
      })
    },
    [allCategories],
  )

  const handleSaveCategoryForm = useCallback(async () => {
    if (!companyState.companyID || !categoryName.trim()) {
      setNotification({
        open: true,
        message: "Category name is required",
        severity: "error",
      })
      return
    }

    const trimmedCategory = categoryName.trim()
    const originalCategory = selectedCategoryForForm?.trim() || ""
    const isRename =
      crudMode === "edit" &&
      originalCategory.length > 0 &&
      originalCategory.toLowerCase() !== trimmedCategory.toLowerCase()

    if (crudMode === "create" && categoryNameExists(trimmedCategory)) {
      setNotification({
        open: true,
        message: "This category already exists",
        severity: "error",
      })
      return
    }

    if (crudMode === "edit" && isRename && categoryNameExists(trimmedCategory, originalCategory)) {
      setNotification({
        open: true,
        message: "A category with this name already exists",
        severity: "error",
      })
      return
    }

    if (defaultCategories.some((d) => d.toLowerCase() === trimmedCategory.toLowerCase()) && crudMode === "create") {
      setNotification({
        open: true,
        message: "That name is already used by a default category",
        severity: "error",
      })
      return
    }

    try {
      setLoading(true)
      if (crudMode === "edit" && !originalCategory) {
        throw new Error("Original category could not be determined")
      }

      if (crudMode === "edit" && !isRename) {
        removeWorkspaceFormDraft(location.pathname, {
          crudEntity: "checklistTypesModal1",
          crudMode,
          itemLabel: originalCategory || undefined,
        })
        handleCloseCategoryForm()
        setNotification({
          open: true,
          message: "No category changes to save",
          severity: "info",
        })
        return
      }

      if (isRename) {
        await saveChecklistType(companyState.companyID, trimmedCategory)
        await deleteChecklistType(companyState.companyID, originalCategory)
      } else {
        await saveChecklistType(companyState.companyID, trimmedCategory)
      }

      await loadChecklistCategories(true)
      removeWorkspaceFormDraft(location.pathname, {
        crudEntity: "checklistTypesModal1",
        crudMode,
        itemLabel: trimmedCategory,
      })
      handleCloseCategoryForm()
      setNotification({
        open: true,
        message: crudMode === "create" ? "Category created successfully" : "Category updated successfully",
        severity: "success",
      })
    } catch (err: unknown) {
      console.error("Error saving checklist category:", err)
      const message = err instanceof Error ? err.message : "Failed to save checklist category"
      setNotification({
        open: true,
        message,
        severity: "error",
      })
      throw err
    } finally {
      setLoading(false)
    }
  }, [
    allCategories,
    categoryName,
    categoryNameExists,
    companyState.companyID,
    crudMode,
    defaultCategories,
    deleteChecklistType,
    loadChecklistCategories,
    location.pathname,
    saveChecklistType,
    selectedCategoryForForm,
  ])

  useEffect(() => {
    categoryFormRef.current = {
      submit: () => handleSaveCategoryForm(),
    }
  }, [handleSaveCategoryForm])

  const handleDeleteCategory = async (category: string) => {
    if (!companyState.companyID || !category) return
    if (defaultCategories.includes(category)) {
      setNotification({
        open: true,
        message: "Default categories cannot be deleted",
        severity: "warning"
      })
      return
    }

    if (!window.confirm(`Are you sure you want to delete the category "${category}"?`)) return

    try {
      setLoading(true)
      await deleteChecklistType(companyState.companyID, category)
      await loadChecklistCategories(true)
      setNotification({
        open: true,
        message: "Category deleted successfully",
        severity: "success"
      })
    } catch (err: any) {
      console.error("Error deleting checklist category:", err)
      setNotification({
        open: true,
        message: err.message || "Failed to delete checklist category",
        severity: "error"
      })
    } finally {
      setLoading(false)
    }
  }

  const sortOptions = [
    { value: "name", label: "Name" },
  ]

  return (
    <RequireCompanyContext>
    <Box sx={{ p: 0 }}>
      <DataHeader
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search categories..."
        showDateControls={false}
        sortOptions={sortOptions}
        sortValue={sortBy}
        sortDirection={sortDirection}
        onSortChange={(value, direction) => {
          setSortBy(value)
          setSortDirection(direction)
        }}
        onCreateNew={() => handleOpenCategoryForm(null, 'create')}
        createButtonLabel="Create Category"
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2, mx: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* No loading indicators — UI renders and fills as data arrives */}

      <Box
        sx={{
          p: 2,
          display: "grid",
          gap: 1.5,
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, minmax(0, 1fr))",
            // Smaller cards (more columns) on larger screens
            md: "repeat(3, minmax(0, 1fr))",
            lg: "repeat(4, minmax(0, 1fr))",
          },
        }}
      >
        {filteredAndSortedCategories.map((category) => {
          const isDefault = defaultCategories.includes(category)
          return (
            <Card
              key={category}
              variant="outlined"
              onClick={() => handleOpenCategoryForm(category, "view")}
              sx={{
                borderRadius: 1,
                display: "flex",
                flexDirection: "column",
                cursor: "pointer",
                transition: "box-shadow 0.15s, transform 0.15s",
                "&:hover": {
                  boxShadow: 1,
                  transform: "translateY(-1px)",
                },
              }}
            >
              <CardContent
                sx={{
                  p: 1.25,
                  "&:last-child": { pb: isDefault ? 1.25 : 0.75 },
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 0.75,
                  textAlign: "center",
                }}
              >
                <Typography
                  variant="body1"
                  sx={{
                    fontWeight: 700,
                    lineHeight: 1.25,
                    wordBreak: "break-word",
                  }}
                >
                  {category}
                </Typography>
                {isDefault && (
                  <Chip
                    label="Default"
                    size="small"
                    color="primary"
                    onClick={(e) => e.stopPropagation()}
                  />
                )}
              </CardContent>

              {!isDefault && (
                <Box
                  sx={{
                    display: "flex",
                    justifyContent: "flex-end",
                    gap: 0.25,
                    px: 0.75,
                    pb: 0.75,
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Tooltip title="Edit">
                    <IconButton
                      size="small"
                      onClick={(e) => {
                        ;(e.currentTarget as HTMLButtonElement).blur()
                        handleOpenCategoryForm(category, "edit")
                      }}
                      sx={{ p: 0.5 }}
                    >
                      <EditIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                  <Tooltip title="Delete">
                    <IconButton
                      size="small"
                      onClick={(e) => {
                        ;(e.currentTarget as HTMLButtonElement).blur()
                        handleDeleteCategory(category)
                      }}
                      color="error"
                      sx={{ p: 0.5 }}
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Box>
              )}
            </Card>
          )
        })}
      </Box>

      {filteredAndSortedCategories.length === 0 && (
        <Box sx={{ mx: 2 }}>
          <EmptyStateCard
            icon={CategoryIcon}
            title="No categories found"
            description="Click 'Create Category' to create your first category."
          />
        </Box>
      )}

      {/* CRUD Modal */}
      <CRUDModal
        open={categoryFormOpen}
        onClose={(reason) => {
          setCategoryFormOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            setSelectedCategoryForForm(null)
            setCrudMode("create")
            setCategoryName("")
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "checklistTypesModal1",
          crudMode: crudMode,
          itemLabel: selectedCategoryForForm || categoryName || undefined,
        }}
        title={
          crudMode === "create"
            ? "Create category"
            : crudMode === "edit"
              ? "Edit category"
              : "View category"
        }
        icon={<CategoryIcon />}
        mode={crudMode}
        onSave={crudMode !== "view" ? () => handleSaveCategoryForm() : undefined}
        hideSaveButton={crudMode === "view"}
        loading={loading}
        formRef={categoryFormRef}
      >
        <Box
          component="form"
          onSubmit={(e) => {
            e.preventDefault()
            void handleSaveCategoryForm()
          }}
        >
          <TextField
            autoFocus
            fullWidth
            size="small"
            label="Category Name"
            value={categoryName}
            onChange={(e) => setCategoryName(e.target.value)}
            disabled={crudMode === "view"}
            required
            placeholder="e.g., Safety, Maintenance, Quality"
          />
        </Box>
        {crudMode === 'view' && selectedCategoryForForm && (
          <Alert severity="info" sx={{ mt: 2 }}>
            {defaultCategories.includes(selectedCategoryForForm) 
              ? "This is a default category and cannot be modified or deleted."
              : "This is a custom category that can be edited or deleted."}
          </Alert>
        )}
      </CRUDModal>

      <Snackbar
        open={notification.open}
        autoHideDuration={6000}
        onClose={() => setNotification({ ...notification, open: false })}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert 
          onClose={() => setNotification({ ...notification, open: false })} 
          severity={notification.severity} 
          sx={{ width: "100%" }}
        >
          {notification.message}
        </Alert>
      </Snackbar>
    </Box>
    </RequireCompanyContext>
  )
}

export default ChecklistTypesPage
