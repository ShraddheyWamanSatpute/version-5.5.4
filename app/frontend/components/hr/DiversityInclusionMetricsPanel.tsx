"use client"

import React, { useMemo } from "react"
import {
  Box,
  Typography,
  Paper,
  Grid,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Alert,
} from "@mui/material"
import { Diversity3 as DiversityIcon, BarChart as BarChartIcon, People as PeopleIcon } from "@mui/icons-material"
import { useHR } from "../../../backend/context/HRContext"
import EmptyStateCard from "../reusable/EmptyStateCard"
import { themeConfig } from "../../../theme/AppTheme"

export type DiversityMetrics = {
  totalEmployees: number
  activeEmployees: number
  departmentDistribution: Record<string, number>
  roleDistribution: Record<string, number>
  genderDistribution: Record<string, number>
  ageBands: Record<string, number>
  diversityScore: number
}

function computeDiversityMetrics(employees: any[]): DiversityMetrics | null {
  if (!employees.length) return null

  const totalEmployees = employees.length
  const activeEmployees = employees.filter((emp) => emp.status === "active")

  const departmentDistribution = employees.reduce((acc: Record<string, number>, emp) => {
    const dept = emp.department || "Unassigned"
    acc[dept] = (acc[dept] || 0) + 1
    return acc
  }, {})

  const roleDistribution = employees.reduce((acc: Record<string, number>, emp) => {
    const role = typeof emp.role === "object" ? emp.role?.label : emp.role || "Unassigned"
    acc[role] = (acc[role] || 0) + 1
    return acc
  }, {})

  const genderDistribution = employees.reduce((acc: Record<string, number>, emp) => {
    const g = (emp.gender || "Unspecified").toString()
    acc[g] = (acc[g] || 0) + 1
    return acc
  }, {})

  const ageBands: Record<string, number> = { "<20": 0, "20-29": 0, "30-39": 0, "40-49": 0, "50+": 0 }
  employees.forEach((emp: any) => {
    if (!emp.dateOfBirth) return
    const dob = new Date(emp.dateOfBirth)
    const age = Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000))
    if (age < 20) ageBands["<20"]++
    else if (age < 30) ageBands["20-29"]++
    else if (age < 40) ageBands["30-39"]++
    else if (age < 50) ageBands["40-49"]++
    else ageBands["50+"]++
  })

  const roleCoverage = employees.filter((emp: any) => Boolean(emp.role)).length / totalEmployees
  const departmentCoverage = employees.filter((emp: any) => Boolean(emp.department)).length / totalEmployees
  const genderCoverage = employees.filter((emp: any) => Boolean(emp.gender)).length / totalEmployees
  const ageCoverage = employees.filter((emp: any) => Boolean(emp.dateOfBirth)).length / totalEmployees
  const representedGenderGroups = Object.keys(genderDistribution).filter((key) => key && key !== "Unspecified").length
  const diversityScore = Math.round(
    roleCoverage * 25 +
      departmentCoverage * 25 +
      genderCoverage * 20 +
      ageCoverage * 10 +
      Math.min(representedGenderGroups / 4, 1) * 20,
  )

  return {
    totalEmployees,
    activeEmployees: activeEmployees.length,
    departmentDistribution,
    roleDistribution,
    genderDistribution,
    ageBands,
    diversityScore,
  }
}

function exportDiversityCsv(metrics: DiversityMetrics) {
  const lines: string[] = []
  lines.push("Metric,Value")
  lines.push(`Total employees,${metrics.totalEmployees}`)
  lines.push(`Active employees,${metrics.activeEmployees}`)
  lines.push(`Diversity score,${metrics.diversityScore}`)
  lines.push("")
  lines.push("Department,Count,Percentage")
  Object.entries(metrics.departmentDistribution).forEach(([dept, count]) => {
    const pct = ((count / metrics.totalEmployees) * 100).toFixed(1)
    lines.push(`"${dept.replace(/"/g, '""')}",${count},${pct}`)
  })
  lines.push("")
  lines.push("Role,Count,Percentage")
  Object.entries(metrics.roleDistribution).forEach(([role, count]) => {
    const pct = ((count / metrics.totalEmployees) * 100).toFixed(1)
    lines.push(`"${String(role).replace(/"/g, '""')}",${count},${pct}`)
  })
  lines.push("")
  lines.push("Gender,Count,Percentage")
  Object.entries(metrics.genderDistribution || {}).forEach(([g, count]) => {
    const pct = ((count / metrics.totalEmployees) * 100).toFixed(1)
    lines.push(`"${g.replace(/"/g, '""')}",${count},${pct}`)
  })
  lines.push("")
  lines.push("Age band,Count")
  Object.entries(metrics.ageBands || {}).forEach(([band, count]) => {
    lines.push(`${band},${count}`)
  })
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" })
  const link = document.createElement("a")
  const url = URL.createObjectURL(blob)
  link.setAttribute("href", url)
  link.setAttribute("download", `diversity_report_${new Date().toISOString().split("T")[0]}.csv`)
  link.click()
  URL.revokeObjectURL(url)
}

/** Diversity & inclusion workforce composition (moved from Diversity & Inclusion → Reports tab). */
const DiversityInclusionMetricsPanel: React.FC = () => {
  const { state: hrState } = useHR()
  const diversityMetrics = useMemo(
    () => computeDiversityMetrics(hrState.employees || []),
    [hrState.employees],
  )

  return (
    <Grid container spacing={3}>
      <Grid item xs={12}>
        <Paper sx={{ p: 3 }}>
          <Box sx={{ display: "flex", alignItems: "center", mb: 2 }}>
            <DiversityIcon color="primary" fontSize="large" sx={{ mr: 2 }} />
            <Typography variant="h5">Diversity &amp; inclusion metrics</Typography>
          </Box>
          <Typography variant="body1" color="text.secondary" paragraph>
            Track workforce composition and a simple diversity coverage score from employee records. Manage initiatives
            and surveys under HR → Diversity &amp; Inclusion.
          </Typography>
          {diversityMetrics && (
            <Alert severity="info" sx={{ mb: 0 }}>
              <Typography variant="body2">
                {diversityMetrics.totalEmployees} total employees, {diversityMetrics.activeEmployees} active. Diversity
                score: {diversityMetrics.diversityScore}/100
              </Typography>
            </Alert>
          )}
        </Paper>
      </Grid>

      <Grid item xs={12}>
        <Paper sx={{ p: 3 }}>
          <Typography variant="h6" gutterBottom>
            Key metrics
          </Typography>
          {diversityMetrics ? (
            <>
              <Grid container spacing={3} sx={{ mb: 3 }}>
                <Grid item xs={6} sm={3}>
                  <Typography variant="body2" color="text.secondary">
                    Total employees
                  </Typography>
                  <Typography variant="h6" fontWeight="bold">
                    {diversityMetrics.totalEmployees}
                  </Typography>
                </Grid>
                <Grid item xs={6} sm={3}>
                  <Typography variant="body2" color="text.secondary">
                    Active employees
                  </Typography>
                  <Typography variant="h6" fontWeight="bold">
                    {diversityMetrics.activeEmployees}
                  </Typography>
                </Grid>
                <Grid item xs={6} sm={3}>
                  <Typography variant="body2" color="text.secondary">
                    Departments
                  </Typography>
                  <Typography variant="h6" fontWeight="bold">
                    {Object.keys(diversityMetrics.departmentDistribution).length}
                  </Typography>
                </Grid>
                <Grid item xs={6} sm={3}>
                  <Typography variant="body2" color="text.secondary">
                    Diversity score
                  </Typography>
                  <Typography variant="h6" fontWeight="bold">
                    {diversityMetrics.diversityScore}/100
                  </Typography>
                </Grid>
              </Grid>

              <Typography variant="subtitle1" gutterBottom>
                Department distribution
              </Typography>
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Department</TableCell>
                      <TableCell align="right">Employees</TableCell>
                      <TableCell align="right">Percentage</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {Object.entries(diversityMetrics.departmentDistribution).map(([dept, count]) => (
                      <TableRow key={dept} hover>
                        <TableCell>{dept}</TableCell>
                        <TableCell align="right">{count}</TableCell>
                        <TableCell align="right">
                          {((count / diversityMetrics.totalEmployees) * 100).toFixed(1)}%
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </>
          ) : (
            <EmptyStateCard
              icon={PeopleIcon}
              title="No employee data available"
              description="Employee data is required to calculate diversity metrics."
              cardSx={{ boxShadow: "none" }}
              contentSx={{ py: 2 }}
            />
          )}
        </Paper>
      </Grid>

      <Grid item xs={12}>
        <Paper elevation={1} sx={{ p: 3, borderRadius: 1 }}>
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              mb: 2,
              flexWrap: "wrap",
              gap: 1,
            }}
          >
            <Typography variant="h6" sx={{ color: themeConfig.brandColors.navy }}>
              Workforce demographics
            </Typography>
            <Button
              variant="outlined"
              startIcon={<BarChartIcon />}
              disabled={!diversityMetrics}
              onClick={() => diversityMetrics && exportDiversityCsv(diversityMetrics)}
            >
              Export CSV
            </Button>
          </Box>

          {diversityMetrics ? (
            <Grid container spacing={3}>
              <Grid item xs={12} md={6}>
                <Typography variant="subtitle1" gutterBottom>
                  Role distribution
                </Typography>
                <TableContainer>
                  <Table size="small">
                    <TableHead sx={{ bgcolor: "action.hover" }}>
                      <TableRow>
                        <TableCell>Role</TableCell>
                        <TableCell align="right">Count</TableCell>
                        <TableCell align="right">Percentage</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {Object.entries(diversityMetrics.roleDistribution).map(([role, count]) => (
                        <TableRow key={role} hover>
                          <TableCell>{role}</TableCell>
                          <TableCell align="right">{count}</TableCell>
                          <TableCell align="right">
                            {((count / diversityMetrics.totalEmployees) * 100).toFixed(1)}%
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Grid>

              <Grid item xs={12} md={6}>
                <Typography variant="subtitle1" gutterBottom>
                  Gender distribution
                </Typography>
                <TableContainer>
                  <Table size="small">
                    <TableHead sx={{ bgcolor: "action.hover" }}>
                      <TableRow>
                        <TableCell>Gender</TableCell>
                        <TableCell align="right">Count</TableCell>
                        <TableCell align="right">Percentage</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {Object.entries(diversityMetrics.genderDistribution || {}).map(([g, count]) => (
                        <TableRow key={g} hover>
                          <TableCell>{g}</TableCell>
                          <TableCell align="right">{count}</TableCell>
                          <TableCell align="right">
                            {((count / diversityMetrics.totalEmployees) * 100).toFixed(1)}%
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Grid>

              <Grid item xs={12} md={6}>
                <Typography variant="subtitle1" gutterBottom>
                  Age bands
                </Typography>
                <TableContainer>
                  <Table size="small">
                    <TableHead sx={{ bgcolor: "action.hover" }}>
                      <TableRow>
                        <TableCell>Band</TableCell>
                        <TableCell align="right">Count</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {Object.entries(diversityMetrics.ageBands || {}).map(([band, count]) => (
                        <TableRow key={band} hover>
                          <TableCell>{band}</TableCell>
                          <TableCell align="right">{count as number}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Grid>
            </Grid>
          ) : (
            <Typography variant="body2" color="text.secondary">
              No employee data available for demographic analysis.
            </Typography>
          )}
        </Paper>
      </Grid>
    </Grid>
  )
}

export default DiversityInclusionMetricsPanel
