"use client"

import { themeConfig } from "../../../theme/AppTheme"
import { alpha } from "@mui/material/styles"
import React, { useState, useEffect, useRef, type RefObject } from "react"
import { useLocation } from "react-router-dom"
import {
  Box,
  Typography,
  Paper,
  Grid,
  Card,
  CardContent,
  Button,
  Chip,
  LinearProgress,
  List,
  ListItem,
  ListItemText,
  Alert,
  IconButton,
  Divider,
  Avatar,
  Snackbar,
} from "@mui/material"
import {
  Diversity3 as DiversityIcon,
  School as SchoolIcon,
  Celebration as CelebrationIcon,
  People as PeopleIcon,
  Accessibility as AccessibilityIcon,
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  CalendarToday as CalendarIcon,
  BarChart as BarChartIcon,
} from "@mui/icons-material"
import EmptyStateCard from "../reusable/EmptyStateCard"
import { useHR } from "../../../backend/context/HRContext"
import DataHeader from "../reusable/DataHeader"
import CRUDModal, {
  isCrudModalHardDismiss,
  removeWorkspaceFormDraft,
  type CRUDModalFormRef,
} from "../reusable/CRUDModal"
import DiversityInitiativeCRUDForm, {
  type DiversityInitiativeCRUDFormHandle,
} from "./forms/DiversityInitiativeCRUDForm"
import DiversitySurveyCRUDForm, { type DiversitySurveyCRUDFormHandle } from "./forms/DiversitySurveyCRUDForm"
import { usePermission } from "../../hooks/usePermission"
// Company state is now handled through HRContext
import type { DiversityInitiative, DiversitySurvey } from "../../../backend/interfaces/HRs"
// Functions now accessed through HRContext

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
      id={`diversity-tabpanel-${index}`}
      aria-labelledby={`diversity-tab-${index}`}
      {...other}
    >
      {value === index && (
        <Box sx={{ px: 2, pb: 2, pt: 0 }}>{children}</Box>
      )}
    </div>
  )
}

const DiversityInclusion: React.FC = () => {
  const location = useLocation()
  const { canEdit, canDelete } = usePermission()
  const canMutate = canEdit("hr", "diversity")
  const canRemove = canDelete("hr", "diversity")

  const {
    state: hrState,
    refreshDiversityInitiatives,
    createDiversityInitiative,
    updateDiversityInitiative,
    deleteDiversityInitiative,
    refreshDiversitySurveys,
    createDiversitySurvey,
    updateDiversitySurvey,
    deleteDiversitySurvey,
  } = useHR()
  // Company state is now handled through HRContext

  const [tabValue, setTabValue] = useState(0)
  const [initiativeCrudOpen, setInitiativeCrudOpen] = useState(false)
  const [selectedInitiativeForCrud, setSelectedInitiativeForCrud] = useState<DiversityInitiative | null>(null)
  const [initiativeCrudMode, setInitiativeCrudMode] = useState<"create" | "edit" | "view">("create")
  const initiativeFormRef = useRef<DiversityInitiativeCRUDFormHandle | null>(null)

  const [surveyCrudOpen, setSurveyCrudOpen] = useState(false)
  const [selectedSurveyForCrud, setSelectedSurveyForCrud] = useState<DiversitySurvey | null>(null)
  const [surveyCrudMode, setSurveyCrudMode] = useState<"create" | "edit" | "view">("create")
  const surveyFormRef = useRef<DiversitySurveyCRUDFormHandle | null>(null)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notification, setNotification] = useState<{ message: string; type: "success" | "error" } | null>(null)

  // Local state for diversity data
  const [initiatives, setInitiatives] = useState<DiversityInitiative[]>([])
  const [surveys, setSurveys] = useState<DiversitySurvey[]>([])

  // Load diversity data
  useEffect(() => {
    loadDiversityData()
  }, []) // Company state handled internally

  useEffect(() => {
    setInitiatives((hrState.diversityInitiatives || []) as DiversityInitiative[])
  }, [hrState.diversityInitiatives])

  useEffect(() => {
    setSurveys((hrState.diversitySurveys || []) as DiversitySurvey[])
  }, [hrState.diversitySurveys])

  const loadDiversityData = async () => {
    setLoading(true)
    try {
      await Promise.all([
        refreshDiversityInitiatives(),
        refreshDiversitySurveys(),
      ])

      setError(null)
    } catch (err: any) {
      console.error("Error loading diversity data:", err)
      setError(err.message || "Failed to load diversity data")
    } finally {
      setLoading(false)
    }
  }

  const handleOpenInitiativeCrud = (
    item: DiversityInitiative | null = null,
    mode: "create" | "edit" | "view" = "create",
  ) => {
    if ((mode === "create" || mode === "edit") && !canMutate) return
    setSelectedInitiativeForCrud(item)
    setInitiativeCrudMode(mode)
    setInitiativeCrudOpen(true)
  }

  const handleCloseInitiativeCrud = () => {
    setInitiativeCrudOpen(false)
    setSelectedInitiativeForCrud(null)
    setInitiativeCrudMode("create")
  }

  const handleOpenSurveyCrud = (item: DiversitySurvey | null = null, mode: "create" | "edit" | "view" = "create") => {
    if ((mode === "create" || mode === "edit") && !canMutate) return
    setSelectedSurveyForCrud(item)
    setSurveyCrudMode(mode)
    setSurveyCrudOpen(true)
  }

  const handleCloseSurveyCrud = () => {
    setSurveyCrudOpen(false)
    setSelectedSurveyForCrud(null)
    setSurveyCrudMode("create")
  }

  const handleSaveInitiative = async (initiativeData: Omit<DiversityInitiative, "id" | "createdAt" | "updatedAt">) => {
    if (!canMutate) return
    setLoading(true)
    try {
      if (initiativeCrudMode === "create") {
        await createDiversityInitiative({
          ...initiativeData,
          improvementAreas: initiativeData.improvementAreas ?? [],
        })
        setNotification({ message: "Initiative created successfully", type: "success" })
        try {
          removeWorkspaceFormDraft(location.pathname, {
            crudEntity: "diversityInitiativeModal1",
            crudMode: "create",
          })
        } catch {
          // ignore
        }
      } else if (initiativeCrudMode === "edit" && selectedInitiativeForCrud) {
        await updateDiversityInitiative(selectedInitiativeForCrud.id, initiativeData)
        setNotification({ message: "Initiative updated successfully", type: "success" })
        try {
          removeWorkspaceFormDraft(location.pathname, {
            crudEntity: "diversityInitiativeModal1",
            crudMode: "edit",
            id: selectedInitiativeForCrud.id,
            itemLabel: selectedInitiativeForCrud.title,
          })
        } catch {
          // ignore
        }
      }

      handleCloseInitiativeCrud()
      setError(null)
      loadDiversityData().catch((err) => console.error("Background refresh error:", err))
    } catch (err: any) {
      console.error("Error saving initiative:", err)
      setError(err.message || "Failed to save initiative")
    } finally {
      setLoading(false)
    }
  }

  const handleSaveSurvey = async (surveyData: Omit<DiversitySurvey, "id" | "createdAt" | "updatedAt">) => {
    if (!canMutate) return
    setLoading(true)
    try {
      if (surveyCrudMode === "create") {
        await createDiversitySurvey(surveyData)
        setNotification({ message: "Survey created successfully", type: "success" })
        try {
          removeWorkspaceFormDraft(location.pathname, {
            crudEntity: "diversitySurveyModal1",
            crudMode: "create",
          })
        } catch {
          // ignore
        }
      } else if (surveyCrudMode === "edit" && selectedSurveyForCrud) {
        await updateDiversitySurvey(selectedSurveyForCrud.id, surveyData)
        setNotification({ message: "Survey updated successfully", type: "success" })
        try {
          removeWorkspaceFormDraft(location.pathname, {
            crudEntity: "diversitySurveyModal1",
            crudMode: "edit",
            id: selectedSurveyForCrud.id,
            itemLabel: selectedSurveyForCrud.title,
          })
        } catch {
          // ignore
        }
      }

      handleCloseSurveyCrud()
      setError(null)
      loadDiversityData().catch((err) => console.error("Background refresh error:", err))
    } catch (err: any) {
      console.error("Error saving survey:", err)
      setError(err.message || "Failed to save survey")
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteInitiative = async (initiativeId: string) => {
    if (!canRemove) return
    setLoading(true)
    try {
      await deleteDiversityInitiative(initiativeId)
      setNotification({ message: "Initiative deleted successfully", type: "success" })
      await loadDiversityData()
      setError(null)
    } catch (err: any) {
      console.error("Error deleting initiative:", err)
      setError(err.message || "Failed to delete initiative")
    } finally {
      setLoading(false)
    }
  }

  const handleDeleteSurvey = async (surveyId: string) => {
    if (!canRemove) return
    setLoading(true)
    try {
      await deleteDiversitySurvey(surveyId)
      setNotification({ message: "Survey deleted successfully", type: "success" })
      await loadDiversityData()
      setError(null)
    } catch (err: any) {
      console.error("Error deleting survey:", err)
      setError(err.message || "Failed to delete survey")
    } finally {
      setLoading(false)
    }
  }

  const getInitiativeIcon = (category: string) => {
    switch (category) {
      case "training":
        return <SchoolIcon color="primary" />
      case "cultural":
        return <CelebrationIcon color="secondary" />
      case "recruitment":
        return <PeopleIcon color="success" />
      case "accessibility":
        return <AccessibilityIcon color="info" />
      default:
        return <DiversityIcon color="primary" />
    }
  }

  const getStatusChip = (status: string) => {
    switch (status) {
      case "active":
        return <Chip label="Active" size="small" color="success" variant="outlined" />
      case "planning":
        return <Chip label="Planning" size="small" color="primary" variant="outlined" />
      case "completed":
        return <Chip label="Completed" size="small" color="default" variant="outlined" />
      case "upcoming":
        return <Chip label="Upcoming" size="small" color="info" variant="outlined" />
      default:
        return <Chip label={status} size="small" color="default" variant="outlined" />
    }
  }

  // No loading UI — render and let data fill in.

  return (
    <Box sx={{ p: 0 }}>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <DataHeader
        showDateControls={false}
        onCreateNew={() =>
          tabValue === 0 ? handleOpenInitiativeCrud(null, "create") : handleOpenSurveyCrud(null, "create")
        }
        createButtonLabel={tabValue === 0 ? "New initiative" : "New survey"}
        createDisabled={!canMutate}
        createDisabledTooltip="You don't have permission to create or edit diversity records."
        additionalControls={
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.5, flexWrap: "wrap" }}>
            <Button
              variant={tabValue === 0 ? "contained" : "outlined"}
              size="small"
              onClick={() => setTabValue(0)}
              sx={
                tabValue === 0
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
              Initiatives ({initiatives.length})
            </Button>
            <Button
              variant={tabValue === 1 ? "contained" : "outlined"}
              size="small"
              onClick={() => setTabValue(1)}
              sx={
                tabValue === 1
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
              Surveys ({surveys.length})
            </Button>
          </Box>
        }
      />

      {/* Initiatives Tab */}
      <TabPanel value={tabValue} index={0}>
        <Grid container spacing={3} sx={{ pt: 1 }}>
          {initiatives.map((initiative) => (
            <Grid item xs={12} md={6} key={initiative.id}>
              <Card variant="outlined" sx={{ cursor: "pointer" }} onClick={() => handleOpenInitiativeCrud(initiative, "view")}>
                <CardContent>
                  <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", mb: 2 }}>
                    <Box sx={{ display: "flex", alignItems: "center" }}>
                      <Avatar sx={{ bgcolor: "primary.light", mr: 2 }}>{getInitiativeIcon(initiative.category)}</Avatar>
                      <Box>
                        <Typography variant="h6">{initiative.title}</Typography>
                        <Typography variant="caption" color="text.secondary">
                          {initiative.startDate} - {initiative.endDate}
                        </Typography>
                      </Box>
                    </Box>
                    {getStatusChip(initiative.status)}
                  </Box>

                  <Typography variant="body2" paragraph>
                    {initiative.description}
                  </Typography>

                  <Box sx={{ mb: 2 }}>
                    <Typography variant="body2" color="text.secondary" gutterBottom>
                      Progress
                    </Typography>
                    <Box sx={{ display: "flex", alignItems: "center" }}>
                      <Box sx={{ width: "100%", mr: 1 }}>
                        <LinearProgress
                          variant="determinate"
                          value={initiative.progress}
                          sx={{ height: 10, borderRadius: 5 }}
                        />
                      </Box>
                      <Box sx={{ minWidth: 35 }}>
                        <Typography variant="body2" fontWeight="bold">
                          {initiative.progress}%
                        </Typography>
                      </Box>
                    </Box>
                  </Box>

                  <Grid container spacing={2}>
                    <Grid item xs={6}>
                      <Typography variant="body2" color="text.secondary">
                        Participants
                      </Typography>
                      <Typography variant="body1" fontWeight="medium">
                        {initiative.participants} employees
                      </Typography>
                    </Grid>
                    <Grid item xs={6}>
                      <Typography variant="body2" color="text.secondary">
                        Budget
                      </Typography>
                      <Typography variant="body1" fontWeight="medium">
                        £{initiative.budget}
                      </Typography>
                    </Grid>
                  </Grid>
                </CardContent>
                <Divider />
                <Box sx={{ display: "flex", justifyContent: "flex-end", p: 1 }}>
                  <Button
                    size="small"
                    startIcon={<EditIcon />}
                    onClick={(e) => { e.stopPropagation(); handleOpenInitiativeCrud(initiative, "edit") }}
                    disabled={!canMutate}
                    sx={{ mr: 1 }}
                  >
                    Edit
                  </Button>
                  <Button
                    size="small"
                    color="error"
                    startIcon={<DeleteIcon />}
                    disabled={!canRemove}
                    onClick={(e) => { e.stopPropagation(); handleDeleteInitiative(initiative.id) }}
                  >
                    Delete
                  </Button>
                </Box>
              </Card>
            </Grid>
          ))}

          {initiatives.length === 0 && (
            <Grid item xs={12}>
              <EmptyStateCard
                icon={CelebrationIcon}
                title="No initiatives yet"
                description="Create your first diversity and inclusion initiative to get started."
                action={
                  <Button
                    variant="contained"
                    startIcon={<AddIcon />}
                    disabled={!canMutate}
                    onClick={() => handleOpenInitiativeCrud(null, "create")}
                  >
                    Create First Initiative
                  </Button>
                }
                cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
              />
            </Grid>
          )}
        </Grid>
      </TabPanel>

      {/* Surveys Tab */}
      <TabPanel value={tabValue} index={1}>
        <Grid container spacing={3} sx={{ pt: 1 }}>
          {surveys.map((survey) => (
            <Grid item xs={12} key={survey.id}>
              <Paper sx={{ p: 3 }}>
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", mb: 2 }}>
                  <Box>
                    <Typography variant="h6">{survey.title}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {survey.date}
                    </Typography>
                  </Box>
                  <Box sx={{ display: "flex", gap: 1 }}>
                    {getStatusChip(survey.status)}
                    <IconButton
                      size="small"
                      disabled={!canMutate}
                      onClick={() => handleOpenSurveyCrud(survey, "edit")}
                    >
                      <EditIcon fontSize="small" />
                    </IconButton>
                    <IconButton
                      size="small"
                      color="error"
                      disabled={!canRemove}
                      onClick={() => handleDeleteSurvey(survey.id)}
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Box>
                </Box>

                {survey.status === "completed" ? (
                  <>
                    <Grid container spacing={3} sx={{ mb: 3 }}>
                      <Grid item xs={12} sm={4}>
                        <Box
                          sx={{
                            textAlign: "center",
                            p: 2,
                            border: "1px solid",
                            borderColor: "divider",
                            borderRadius: 1,
                          }}
                        >
                          <Typography variant="body2" color="text.secondary" gutterBottom>
                            Participation Rate
                          </Typography>
                          <Typography variant="h4" fontWeight="bold" sx={{ color: themeConfig.brandColors.navy }}>
                            {survey.participationRate}%
                          </Typography>
                          <Typography variant="body2">{survey.participants} employees</Typography>
                        </Box>
                      </Grid>
                      <Grid item xs={12} sm={8}>
                        <Box
                          sx={{ p: 2, border: "1px solid", borderColor: "divider", borderRadius: 1, height: "100%" }}
                        >
                          <Typography variant="body2" color="text.secondary" gutterBottom>
                            Overall Inclusion Score
                          </Typography>
                          <Box sx={{ display: "flex", alignItems: "center" }}>
                            <Box sx={{ width: "100%", mr: 1 }}>
                              <LinearProgress
                                variant="determinate"
                                value={survey.overallScore}
                                color={
                                  survey.overallScore >= 80
                                    ? "success"
                                    : survey.overallScore >= 60
                                      ? "primary"
                                      : "error"
                                }
                                sx={{ height: 20, borderRadius: 5 }}
                              />
                            </Box>
                            <Box sx={{ minWidth: 50 }}>
                              <Typography variant="h5" fontWeight="bold">
                                {survey.overallScore}/100
                              </Typography>
                            </Box>
                          </Box>
                        </Box>
                      </Grid>
                    </Grid>

                    <Typography variant="subtitle1" gutterBottom>
                      Key Findings
                    </Typography>
                    <List>
                      {survey.keyFindings.map((finding: string, index: number) => (
                        <ListItem key={index}>
                          <ListItemText primary={finding} />
                        </ListItem>
                      ))}
                    </List>
                  </>
                ) : (
                  <Box sx={{ textAlign: "center", py: 4 }}>
                    <Typography variant="body1" paragraph>
                      This survey is scheduled for {survey.date}.
                    </Typography>
                    <Button variant="contained" startIcon={<CalendarIcon />}>
                      Send Reminders
                    </Button>
                  </Box>
                )}
              </Paper>
            </Grid>
          ))}

          {surveys.length === 0 && (
            <Grid item xs={12}>
              <EmptyStateCard
                icon={BarChartIcon}
                title="No surveys yet"
                description="Create your first inclusion survey to gather feedback from employees."
                action={
                  <Button
                    variant="contained"
                    startIcon={<AddIcon />}
                    disabled={!canMutate}
                    onClick={() => handleOpenSurveyCrud(null, "create")}
                  >
                    Create First Survey
                  </Button>
                }
                cardSx={{ maxWidth: 560, mx: "auto", boxShadow: "none" }}
              />
            </Grid>
          )}
        </Grid>
      </TabPanel>

      <CRUDModal
        open={initiativeCrudOpen}
        onClose={(reason) => {
          setInitiativeCrudOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            handleCloseInitiativeCrud()
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "diversityInitiativeModal1",
          crudMode: initiativeCrudMode,
          id: selectedInitiativeForCrud?.id,
          itemLabel: selectedInitiativeForCrud?.title,
        }}
        title={
          initiativeCrudMode === "create" ?
            "Add initiative"
          : initiativeCrudMode === "edit" ?
            "Edit initiative"
          : "View initiative"
        }
        icon={<CelebrationIcon sx={{ color: "inherit" }} />}
        mode={initiativeCrudMode}
        maxWidth="md"
        formRef={initiativeFormRef as RefObject<CRUDModalFormRef | null>}
        hideSaveButton={initiativeCrudMode === "view"}
        onEdit={() => setInitiativeCrudMode("edit")}
        onSave={initiativeCrudMode !== "view" ? () => void initiativeFormRef.current?.submit() : undefined}
        loading={loading}
        disabled={(initiativeCrudMode === "create" || initiativeCrudMode === "edit") && !canMutate}
      >
        <DiversityInitiativeCRUDForm
          key={selectedInitiativeForCrud?.id ?? "new"}
          ref={initiativeFormRef}
          initiative={selectedInitiativeForCrud}
          mode={initiativeCrudMode}
          onSave={handleSaveInitiative}
        />
      </CRUDModal>

      <CRUDModal
        open={surveyCrudOpen}
        onClose={(reason) => {
          setSurveyCrudOpen(false)
          if (isCrudModalHardDismiss(reason)) {
            handleCloseSurveyCrud()
          }
        }}
        workspaceFormShortcut={{
          crudEntity: "diversitySurveyModal1",
          crudMode: surveyCrudMode,
          id: selectedSurveyForCrud?.id,
          itemLabel: selectedSurveyForCrud?.title,
        }}
        title={
          surveyCrudMode === "create" ? "Add survey" : surveyCrudMode === "edit" ? "Edit survey" : "View survey"
        }
        icon={<BarChartIcon sx={{ color: "inherit" }} />}
        mode={surveyCrudMode}
        maxWidth="md"
        formRef={surveyFormRef as RefObject<CRUDModalFormRef | null>}
        hideSaveButton={surveyCrudMode === "view"}
        onEdit={() => setSurveyCrudMode("edit")}
        onSave={surveyCrudMode !== "view" ? () => void surveyFormRef.current?.submit() : undefined}
        loading={loading}
        disabled={(surveyCrudMode === "create" || surveyCrudMode === "edit") && !canMutate}
      >
        <DiversitySurveyCRUDForm
          key={selectedSurveyForCrud?.id ?? "new"}
          ref={surveyFormRef}
          survey={selectedSurveyForCrud}
          mode={surveyCrudMode}
          onSave={handleSaveSurvey}
        />
      </CRUDModal>

      {/* Notification Snackbar */}
      <Snackbar
        open={!!notification}
        autoHideDuration={6000}
        onClose={() => setNotification(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
      >
        <Alert onClose={() => setNotification(null)} severity={notification?.type} sx={{ width: "100%" }}>
          {notification?.message}
        </Alert>
      </Snackbar>
    </Box>
  )
}

export default DiversityInclusion
