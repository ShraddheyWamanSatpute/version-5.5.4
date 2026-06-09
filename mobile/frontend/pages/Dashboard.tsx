/**
 * ESS Dashboard
 * 
 * Main landing page for staff:
 * - Quick clock in/out
 * - Today's shift info
 * - Holiday balance overview
 * - Recent activity
 * - Quick links to other sections
 */

"use client"

import React, { useState, useEffect, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import { format } from "date-fns"
import {
  Box,
  Card,
  CardContent,
  CardActionArea,
  Typography,
  Button,
  Grid,
  Avatar,
  Divider,
  Collapse,
  useTheme,
} from "@mui/material"
import { alpha } from "@mui/material/styles"
import {
  AccessTime as ClockIcon,
  Receipt as PayslipIcon,
  EventNote as TimeOffIcon,
  ChevronRight as ChevronRightIcon,
  Schedule as ScheduleIcon,
  BeachAccess as HolidayIcon,
  Star as PerformanceIcon,
  AssignmentTurnedIn as MyChecklistsIcon,
  Description as DocumentsIcon,
} from "@mui/icons-material"
import { useESS } from "../../backend/context/MobileContext"
import { useCompany } from "../../../app/backend/context/CompanyContext"
import { getESSPath } from "../utils/mobileRouteUtils"

const ESSDashboard: React.FC = () => {
  const theme = useTheme()
  const navigate = useNavigate()
  const { state, clockIn, clockOut, refreshData } = useESS()
  const { hasPermission } = useCompany()
  const [currentHour, setCurrentHour] = useState(new Date().getHours())
  const [clockActionPending, setClockActionPending] = useState(false)
  const [clockTick, setClockTick] = useState(0)

  // Update current hour periodically to ensure greeting updates throughout the day
  useEffect(() => {
    const updateHour = () => {
      setCurrentHour(new Date().getHours())
    }
    
    // Update immediately
    updateHour()
    
    // Update every hour to ensure greeting changes at 12pm and 5pm
    const interval = setInterval(updateHour, 60 * 60 * 1000) // Every hour
    
    return () => clearInterval(interval)
  }, [])

  // Also update when employee data loads
  useEffect(() => {
    if (state.currentEmployee) {
      // Force a re-render when employee data is available
      setCurrentHour(new Date().getHours())
    }
  }, [state.currentEmployee])

  useEffect(() => {
    refreshData?.().catch?.(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.employeeId, state.emulatedEmployeeId])

  useEffect(() => {
    if (!state.isClockedIn) return
    const interval = setInterval(() => setClockTick((t) => t + 1), 60_000)
    return () => clearInterval(interval)
  }, [state.isClockedIn])

  // Format time helper
  const formatTime = (timestamp: number | null): string => {
    if (!timestamp) return "--:--"
    return new Date(timestamp).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    })
  }

  // Calculate worked hours
  const getWorkedHours = (): string => {
    void clockTick
    if (!state.clockInTime) return "0h 0m"
    const diff = Date.now() - state.clockInTime
    const hours = Math.floor(diff / (1000 * 60 * 60))
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
    return `${hours}h ${minutes}m`
  }

  // Get today's shift - matching EmployeeSelfService logic
  const getTodayShift = () => {
    const today = new Date()
    
    return state.upcomingShifts.find((s) => {
      if (!s.date) return false
      
      // Use exact same logic as main app: new Date(s.date)
      const scheduleDate = new Date(s.date)
      
      if (isNaN(scheduleDate.getTime())) return false
      
      // Use date-fns format for comparison (matching main app exactly)
      return format(scheduleDate, 'yyyy-MM-dd') === format(today, 'yyyy-MM-dd')
    })
  }

  const todayShift = getTodayShift()
  const canViewTeamSchedule = hasPermission("mobile", "teamSchedule", "view")
  const canViewPayslips = hasPermission("mobile", "payslips", "view")
  const canViewTimeOffHome = hasPermission("mobile", "timeOff", "view")
  const canViewPerformance = hasPermission("mobile", "performance", "view")
  const canViewMobileMyChecklists = hasPermission("mobile", "myChecklists", "view")

  const canViewDocuments = true
  const showQuickLinksSection =
    canViewPayslips ||
    canViewTimeOffHome ||
    canViewTeamSchedule ||
    canViewPerformance ||
    canViewMobileMyChecklists ||
    canViewDocuments
  const payslipTimeOffPair = canViewPayslips && canViewTimeOffHome
  const teamScheduleMyChecklistPair = canViewTeamSchedule && canViewMobileMyChecklists
  const appsDocsPerformancePair = canViewDocuments && canViewPerformance

  // Get greeting based on time of day - responsive to time changes
  const greeting = useMemo((): string => {
    const hour = currentHour
    if (hour < 12) return "Good morning"
    if (hour < 17) return "Good afternoon"
    return "Good evening"
  }, [currentHour])

  // Get user's first name, fallback to "there" if not available
  const userFirstName = useMemo((): string => {
    return state.currentEmployee?.firstName?.trim() || "there"
  }, [state.currentEmployee?.firstName])

  const todayLabel = useMemo(
    () =>
      new Date().toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
      }),
    []
  )

  // Handle clock action
  const handleClockAction = async () => {
    if (clockActionPending) return
    setClockActionPending(true)
    try {
      if (state.isClockedIn) {
        await clockOut()
      } else {
        await clockIn()
      }
    } finally {
      setClockActionPending(false)
    }
  }

  return (
    <Box sx={{ 
      p: { xs: 1.5, sm: 2 }, 
      pb: { xs: 12, sm: 4 },
      maxWidth: "100%",
      overflowX: "hidden",
    }}>
      {/* Welcome Section */}
      <Box
        sx={{
          mb: { xs: 2, sm: 3 },
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 1.5,
        }}
      >
        <Typography
          variant="h5"
          sx={{
            fontWeight: 600,
            fontSize: { xs: "1.25rem", sm: "1.5rem" },
            flex: 1,
            minWidth: 0,
          }}
        >
          {greeting}, {userFirstName}!
        </Typography>
        <Typography
          variant="body2"
          color="text.secondary"
          sx={{
            fontSize: { xs: "0.75rem", sm: "0.875rem" },
            flexShrink: 0,
            textAlign: "right",
            whiteSpace: "nowrap",
          }}
        >
          {todayLabel}
        </Typography>
      </Box>

      {/* Clock In/Out Card */}
      <Card
        sx={{
          mb: { xs: 2, sm: 2.5 },
          borderRadius: { xs: 2, sm: 3 },
          background: state.isClockedIn
            ? `linear-gradient(135deg, ${theme.palette.success.main} 0%, ${theme.palette.success.dark} 100%)`
            : `linear-gradient(135deg, ${theme.palette.primary.main} 0%, ${theme.palette.primary.dark} 100%)`,
          color: theme.palette.primary.contrastText,
          transition: "background 0.25s ease",
        }}
      >
        <CardContent sx={{ p: { xs: 1.5, sm: 2 }, "&:last-child": { pb: { xs: 1.5, sm: 2 } } }}>
          <Collapse in={state.isClockedIn} timeout={200} unmountOnExit>
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 1,
                mb: 1,
                minHeight: 40,
              }}
            >
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography
                  variant="caption"
                  sx={{
                    opacity: 0.9,
                    fontSize: { xs: "0.65rem", sm: "0.75rem" },
                    display: "block",
                    lineHeight: 1.2,
                  }}
                >
                  Currently working · {getWorkedHours()}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    opacity: 0.85,
                    fontSize: { xs: "0.65rem", sm: "0.75rem" },
                    display: "block",
                    mt: 0.25,
                  }}
                >
                  Since {formatTime(state.clockInTime)}
                </Typography>
              </Box>
              <Avatar
                sx={{
                  bgcolor: alpha(theme.palette.primary.contrastText, 0.2),
                  width: { xs: 36, sm: 40 },
                  height: { xs: 36, sm: 40 },
                  flexShrink: 0,
                }}
              >
                <ClockIcon sx={{ fontSize: { xs: 20, sm: 22 } }} />
              </Avatar>
            </Box>
          </Collapse>

          <Button
            variant="contained"
            fullWidth
            startIcon={<ClockIcon sx={{ fontSize: 20 }} />}
            onClick={handleClockAction}
            disabled={clockActionPending}
            sx={{
              bgcolor: alpha(theme.palette.primary.contrastText, 0.95),
              color: state.isClockedIn ? theme.palette.success.dark : theme.palette.primary.dark,
              transition: "color 0.25s ease",
              fontWeight: 600,
              py: { xs: 1.25, sm: 1.125 },
              minHeight: { xs: 44, sm: 42 },
              borderRadius: 2,
              fontSize: { xs: "0.9375rem", sm: "0.9375rem" },
              "&:hover": {
                bgcolor: theme.palette.primary.contrastText,
              },
              "&:active": {
                transform: clockActionPending ? "none" : "scale(0.98)",
              },
            }}
          >
            {clockActionPending
              ? state.isClockedIn
                ? "Clocking out..."
                : "Clocking in..."
              : state.isClockedIn
                ? "Clock Out"
                : "Clock In"}
          </Button>
        </CardContent>
      </Card>

      {/* Today's Shift Card */}
      {todayShift && (
        <Card sx={{ mb: { xs: 2, sm: 3 }, borderRadius: { xs: 2, sm: 3 } }}>
          <CardActionArea onClick={() => navigate(getESSPath("Schedule"))}>
            <CardContent sx={{ p: { xs: 2, sm: 2.5 } }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: { xs: 1.5, sm: 2 } }}>
                <Avatar sx={{ 
                  bgcolor: theme.palette.primary.light,
                  width: { xs: 40, sm: 48 },
                  height: { xs: 40, sm: 48 },
                }}>
                  <ScheduleIcon 
                    color="primary" 
                    sx={{ fontSize: { xs: 20, sm: 24 } }}
                  />
                </Avatar>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography 
                    variant="subtitle2" 
                    color="text.secondary"
                    sx={{ fontSize: { xs: "0.7rem", sm: "0.875rem" } }}
                  >
                    Today's Shift
                  </Typography>
                  <Typography 
                    variant="h6" 
                    sx={{ 
                      fontWeight: 600,
                      fontSize: { xs: "0.9375rem", sm: "1.25rem" },
                      wordBreak: "break-word",
                    }}
                  >
                    {todayShift.startTime} - {todayShift.endTime}
                  </Typography>
                </Box>
                <ChevronRightIcon 
                  color="action" 
                  sx={{ fontSize: { xs: 20, sm: 24 }, flexShrink: 0 }}
                />
              </Box>
            </CardContent>
          </CardActionArea>
        </Card>
      )}

      {/* Quick Stats: holidays & pending time off (Mobile → Time off & holidays) */}
      {canViewTimeOffHome && (
      <Grid container spacing={{ xs: 1, sm: 1.5 }} sx={{ mb: { xs: 2, sm: 3 } }}>
        <Grid item xs={6}>
          <Card sx={{ borderRadius: { xs: 1.5, sm: 2 }, height: "100%" }}>
            <CardActionArea
              onClick={() => navigate(getESSPath("Holidays"))}
              sx={{ minHeight: { xs: 64, sm: "auto" }, height: "100%" }}
            >
              <CardContent
                sx={{
                  p: { xs: 1.5, sm: 2 },
                  display: "flex",
                  alignItems: "center",
                  gap: { xs: 1, sm: 1.5 },
                }}
              >
                <Avatar
                  sx={{
                    bgcolor: theme.palette.grey[100],
                    width: { xs: 32, sm: 36 },
                    height: { xs: 32, sm: 36 },
                    flexShrink: 0,
                  }}
                >
                  <HolidayIcon sx={{ fontSize: { xs: 18, sm: 20 } }} color="primary" />
                </Avatar>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="body2"
                    sx={{
                      fontWeight: 500,
                      fontSize: { xs: "0.75rem", sm: "0.875rem" },
                      lineHeight: 1.3,
                    }}
                  >
                    Holidays
                  </Typography>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontSize: { xs: "0.65rem", sm: "0.75rem" }, display: "block" }}
                  >
                    {state.holidayBalance.remaining}{" "}
                    {state.holidayBalance.remaining === 1 ? "day" : "days"} remaining
                  </Typography>
                </Box>
              </CardContent>
            </CardActionArea>
          </Card>
        </Grid>

        <Grid item xs={6}>
          <Card sx={{ borderRadius: { xs: 1.5, sm: 2 }, height: "100%" }}>
            <CardActionArea
              onClick={() => navigate(getESSPath("TimeOff"))}
              sx={{ minHeight: { xs: 64, sm: "auto" }, height: "100%" }}
            >
              <CardContent
                sx={{
                  p: { xs: 1.5, sm: 2 },
                  display: "flex",
                  alignItems: "center",
                  gap: { xs: 1, sm: 1.5 },
                }}
              >
                <Avatar
                  sx={{
                    bgcolor: theme.palette.grey[100],
                    width: { xs: 32, sm: 36 },
                    height: { xs: 32, sm: 36 },
                    flexShrink: 0,
                  }}
                >
                  <TimeOffIcon sx={{ fontSize: { xs: 18, sm: 20 } }} color="warning" />
                </Avatar>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    variant="body2"
                    sx={{
                      fontWeight: 500,
                      fontSize: { xs: "0.75rem", sm: "0.875rem" },
                      lineHeight: 1.3,
                    }}
                  >
                    Pending
                  </Typography>
                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ fontSize: { xs: "0.65rem", sm: "0.75rem" }, display: "block" }}
                  >
                    {state.pendingTimeOff.length > 0
                      ? `${state.pendingTimeOff.length} request${state.pendingTimeOff.length === 1 ? "" : "s"}`
                      : "None pending"}
                  </Typography>
                </Box>
              </CardContent>
            </CardActionArea>
          </Card>
        </Grid>
      </Grid>
      )}

      {/* Upcoming Shifts */}
      <Card sx={{ mb: { xs: 2, sm: 3 }, borderRadius: { xs: 2, sm: 3 } }}>
        <CardContent sx={{ p: 0 }}>
          <Box sx={{ p: { xs: 1.5, sm: 2 }, pb: { xs: 0.75, sm: 1 } }}>
            <Typography 
              variant="subtitle1" 
              sx={{ 
                fontWeight: 600,
                fontSize: { xs: "0.9375rem", sm: "1rem" },
              }}
            >
              Upcoming Shifts
            </Typography>
          </Box>
          <Divider />
          {state.upcomingShifts.length > 0 ? (
            <Box>
              {state.upcomingShifts.slice(0, 3).map((shift, index) => (
                <Box key={shift.id || index}>
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: { xs: 1.5, sm: 2 },
                      p: { xs: 1.5, sm: 2 },
                    }}
                  >
                    <Box
                      sx={{
                        textAlign: "center",
                        minWidth: { xs: 40, sm: 45 },
                        flexShrink: 0,
                      }}
                    >
                      <Typography 
                        variant="caption" 
                        color="text.secondary"
                        sx={{ fontSize: { xs: "0.65rem", sm: "0.75rem" } }}
                      >
                        {new Date(shift.date).toLocaleDateString("en-GB", { weekday: "short" })}
                      </Typography>
                      <Typography 
                        variant="h6" 
                        sx={{ 
                          fontWeight: 600, 
                          lineHeight: 1,
                          fontSize: { xs: "1rem", sm: "1.25rem" },
                        }}
                      >
                        {new Date(shift.date).getDate()}
                      </Typography>
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography 
                        variant="body2" 
                        sx={{ 
                          fontWeight: 500,
                          fontSize: { xs: "0.8125rem", sm: "0.875rem" },
                          wordBreak: "break-word",
                        }}
                      >
                        {shift.startTime} - {shift.endTime}
                      </Typography>
                      <Typography 
                        variant="caption" 
                        color="text.secondary"
                        sx={{ fontSize: { xs: "0.65rem", sm: "0.75rem" } }}
                      >
                        {shift.role || shift.department || ""}
                      </Typography>
                    </Box>
                  </Box>
                  {index < state.upcomingShifts.slice(0, 3).length - 1 && <Divider />}
                </Box>
              ))}
            </Box>
          ) : (
            <Box sx={{ p: { xs: 2, sm: 3 }, textAlign: "center" }}>
              <Typography 
                variant="body2" 
                color="text.secondary"
                sx={{ fontSize: { xs: "0.75rem", sm: "0.875rem" } }}
              >
                No upcoming shifts scheduled
              </Typography>
            </Box>
          )}
          {state.upcomingShifts.length > 3 && (
            <>
              <Divider />
              <Box sx={{ p: { xs: 1, sm: 1.5 }, textAlign: "center" }}>
                <Button
                  size="small"
                  onClick={() => {
                    navigate(getESSPath("Schedule"))
                    // Scroll to top will be handled by ESSLayout useEffect
                  }}
                  endIcon={<ChevronRightIcon />}
                  sx={{
                    minHeight: { xs: 40, sm: 36 },
                    fontSize: { xs: "0.8125rem", sm: "0.875rem" },
                  }}
                >
                  View All Shifts
                </Button>
              </Box>
            </>
          )}
        </CardContent>
      </Card>

      {showQuickLinksSection && (
        <Grid container spacing={{ xs: 1, sm: 1.5 }} sx={{ mt: 2 }}>
            {canViewPayslips && (
              <Grid item xs={payslipTimeOffPair ? 6 : 12}>
                <Card sx={{ borderRadius: { xs: 1.5, sm: 2 } }}>
                  <CardActionArea
                    onClick={() => navigate(getESSPath("Payslips"))}
                    sx={{ minHeight: { xs: 64, sm: "auto" } }}
                  >
                    <CardContent
                      sx={{
                        p: { xs: 1.5, sm: 2 },
                        display: "flex",
                        alignItems: "center",
                        gap: { xs: 1, sm: 1.5 },
                      }}
                    >
                      <Avatar
                        sx={{
                          bgcolor: theme.palette.grey[100],
                          width: { xs: 32, sm: 36 },
                          height: { xs: 32, sm: 36 },
                        }}
                      >
                        <PayslipIcon sx={{ fontSize: { xs: 18, sm: 20 } }} color="primary" />
                      </Avatar>
                      <Typography
                        variant="body2"
                        sx={{
                          fontWeight: 500,
                          fontSize: { xs: "0.75rem", sm: "0.875rem" },
                        }}
                      >
                        Payslips
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>
            )}
            {canViewTimeOffHome && (
              <Grid item xs={payslipTimeOffPair ? 6 : 12}>
                <Card sx={{ borderRadius: { xs: 1.5, sm: 2 } }}>
                  <CardActionArea
                    onClick={() => navigate(`${getESSPath("TimeOff")}?request=true`)}
                    sx={{ minHeight: { xs: 64, sm: "auto" } }}
                  >
                    <CardContent
                      sx={{
                        p: { xs: 1.5, sm: 2 },
                        display: "flex",
                        alignItems: "center",
                        gap: { xs: 1, sm: 1.5 },
                      }}
                    >
                      <Avatar
                        sx={{
                          bgcolor: theme.palette.grey[100],
                          width: { xs: 32, sm: 36 },
                          height: { xs: 32, sm: 36 },
                        }}
                      >
                        <TimeOffIcon sx={{ fontSize: { xs: 18, sm: 20 } }} color="primary" />
                      </Avatar>
                      <Typography
                        variant="body2"
                        sx={{
                          fontWeight: 500,
                          fontSize: { xs: "0.75rem", sm: "0.875rem" },
                        }}
                      >
                        Request Time Off
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>
            )}
            {canViewTeamSchedule && (
              <Grid item xs={teamScheduleMyChecklistPair ? 6 : 12}>
                <Card sx={{ borderRadius: { xs: 1.5, sm: 2 }, height: "100%" }}>
                  <CardActionArea
                    onClick={() => navigate(getESSPath("MobileScheduling"))}
                    sx={{ minHeight: { xs: 64, sm: "auto" }, height: "100%" }}
                  >
                    <CardContent
                      sx={{
                        p: { xs: 1.5, sm: 2 },
                        display: "flex",
                        alignItems: "center",
                        gap: { xs: 1, sm: 1.5 },
                        ...(teamScheduleMyChecklistPair
                          ? {}
                          : { justifyContent: "center" }),
                      }}
                    >
                      <Avatar
                        sx={{
                          bgcolor: theme.palette.grey[100],
                          width: { xs: 32, sm: 36 },
                          height: { xs: 32, sm: 36 },
                          flexShrink: 0,
                        }}
                      >
                        <ScheduleIcon sx={{ fontSize: { xs: 18, sm: 20 } }} color="primary" />
                      </Avatar>
                      <Typography
                        variant="body2"
                        sx={{
                          fontWeight: 500,
                          fontSize: { xs: "0.75rem", sm: "0.875rem" },
                        }}
                      >
                        Team Schedule
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>
            )}
            {canViewMobileMyChecklists && (
              <Grid item xs={teamScheduleMyChecklistPair ? 6 : 12}>
                <Card sx={{ borderRadius: { xs: 1.5, sm: 2 }, height: "100%" }}>
                  <CardActionArea
                    onClick={() => navigate(getESSPath("MyChecklist"))}
                    sx={{ minHeight: { xs: 64, sm: "auto" }, height: "100%" }}
                  >
                    <CardContent
                      sx={{
                        p: { xs: 1.5, sm: 2 },
                        display: "flex",
                        alignItems: "center",
                        gap: { xs: 1, sm: 1.5 },
                        ...(teamScheduleMyChecklistPair
                          ? {}
                          : { justifyContent: "center" }),
                      }}
                    >
                      <Avatar
                        sx={{
                          bgcolor: theme.palette.grey[100],
                          width: { xs: 32, sm: 36 },
                          height: { xs: 32, sm: 36 },
                          flexShrink: 0,
                        }}
                      >
                        <MyChecklistsIcon sx={{ fontSize: { xs: 18, sm: 20 } }} color="primary" />
                      </Avatar>
                      <Typography
                        variant="body2"
                        sx={{
                          fontWeight: 500,
                          fontSize: { xs: "0.75rem", sm: "0.875rem" },
                        }}
                      >
                        My Checklists
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>
            )}
            {canViewDocuments && (
              <Grid item xs={appsDocsPerformancePair ? 6 : 12}>
                <Card sx={{ borderRadius: { xs: 1.5, sm: 2 }, height: "100%" }}>
                  <CardActionArea
                    onClick={() => navigate(getESSPath("Documents"))}
                    sx={{ minHeight: { xs: 64, sm: "auto" }, height: "100%" }}
                  >
                    <CardContent
                      sx={{
                        p: { xs: 1.5, sm: 2 },
                        display: "flex",
                        alignItems: "center",
                        gap: { xs: 1, sm: 1.5 },
                        ...(appsDocsPerformancePair ? {} : { justifyContent: "center" }),
                      }}
                    >
                      <Avatar
                        sx={{
                          bgcolor: theme.palette.grey[100],
                          width: { xs: 32, sm: 36 },
                          height: { xs: 32, sm: 36 },
                          flexShrink: 0,
                        }}
                      >
                        <DocumentsIcon sx={{ fontSize: { xs: 18, sm: 20 } }} color="primary" />
                      </Avatar>
                      <Typography
                        variant="body2"
                        sx={{
                          fontWeight: 500,
                          fontSize: { xs: "0.75rem", sm: "0.875rem" },
                        }}
                      >
                        Documents
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>
            )}
            {canViewPerformance && (
              <Grid item xs={appsDocsPerformancePair ? 6 : 12}>
                <Card sx={{ borderRadius: { xs: 1.5, sm: 2 }, height: "100%" }}>
                  <CardActionArea
                    onClick={() => navigate(getESSPath("Performance"))}
                    sx={{ minHeight: { xs: 64, sm: "auto" }, height: "100%" }}
                  >
                    <CardContent
                      sx={{
                        p: { xs: 1.5, sm: 2 },
                        display: "flex",
                        alignItems: "center",
                        gap: { xs: 1, sm: 1.5 },
                        ...(appsDocsPerformancePair ? {} : { justifyContent: "center" }),
                      }}
                    >
                      <Avatar
                        sx={{
                          bgcolor: theme.palette.grey[100],
                          width: { xs: 32, sm: 36 },
                          height: { xs: 32, sm: 36 },
                          flexShrink: 0,
                        }}
                      >
                        <PerformanceIcon sx={{ fontSize: { xs: 18, sm: 20 } }} color="primary" />
                      </Avatar>
                      <Typography
                        variant="body2"
                        sx={{
                          fontWeight: 500,
                          fontSize: { xs: "0.75rem", sm: "0.875rem" },
                        }}
                      >
                        Performance
                      </Typography>
                    </CardContent>
                  </CardActionArea>
                </Card>
              </Grid>
            )}
        </Grid>
      )}
    </Box>
  )
}

export default ESSDashboard
