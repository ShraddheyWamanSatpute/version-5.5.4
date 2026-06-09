"use client"

import React, { useCallback, useEffect, useImperativeHandle, useState } from "react"
import { Box, TextField, FormControl, InputLabel, Select, MenuItem, Grid } from "@mui/material"
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider"
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns"
import { enGB } from "date-fns/locale"
import { format, isValid, parse, parseISO } from "date-fns"
import DateSelectField from "../../reusable/DateSelectField"
import type { DiversitySurvey } from "../../../../backend/interfaces/HRs"

export interface DiversitySurveyCRUDFormHandle {
  submit: () => void
}

interface DiversitySurveyCRUDFormProps {
  survey?: DiversitySurvey | null
  mode: "create" | "edit" | "view"
  onSave: (data: Omit<DiversitySurvey, "id" | "createdAt" | "updatedAt">) => void
}


function parseStoredDateString(s: string): Date {
  if (!s?.trim()) return new Date()
  if (s.includes("T")) {
    const d = parseISO(s)
    return isValid(d) ? d : new Date()
  }
  const d = parse(s, "yyyy-MM-dd", new Date())
  if (isValid(d)) return d
  const d2 = new Date(s)
  return isValid(d2) ? d2 : new Date()
}

function isPartialInt(raw: string): boolean {
  return raw === "" || /^\d+$/.test(raw)
}

function intFromDraft(raw: string, max = 1_000_000_000): number {
  const t = raw.trim()
  if (t === "") return 0
  const n = parseInt(t, 10)
  if (Number.isNaN(n)) return 0
  return Math.min(max, Math.max(0, n))
}

const DiversitySurveyCRUDForm = React.forwardRef<DiversitySurveyCRUDFormHandle, DiversitySurveyCRUDFormProps>(
  ({ survey, mode, onSave }, ref) => {
    const isReadOnly = mode === "view"

    const [title, setTitle] = useState("")
    const [surveyDate, setSurveyDate] = useState<Date>(() => new Date())
    const [status, setStatus] = useState<DiversitySurvey["status"]>("upcoming")
    const [participantsDraft, setParticipantsDraft] = useState("")
    const [participationRateDraft, setParticipationRateDraft] = useState("")
    const [overallScoreDraft, setOverallScoreDraft] = useState("")
    const [keyFindingsText, setKeyFindingsText] = useState("")

    useEffect(() => {
      if (survey) {
        setTitle(survey.title || "")
        setSurveyDate(parseStoredDateString(survey.date))
        setStatus(survey.status || "upcoming")
        setParticipantsDraft(survey.participants === 0 ? "" : String(survey.participants))
        setParticipationRateDraft(survey.participationRate === 0 ? "" : String(survey.participationRate))
        setOverallScoreDraft(survey.overallScore === 0 ? "" : String(survey.overallScore))
        setKeyFindingsText((survey.keyFindings || []).join("\n"))
      } else {
        setTitle("")
        const t = new Date()
        t.setHours(0, 0, 0, 0)
        setSurveyDate(new Date(t))
        setStatus("upcoming")
        setParticipantsDraft("")
        setParticipationRateDraft("")
        setOverallScoreDraft("")
        setKeyFindingsText("")
      }
    }, [survey])

    const handleSubmit = useCallback(() => {
      const t = title.trim()
      if (!t) return
      const findings = keyFindingsText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
      onSave({
        title: t,
        date: format(surveyDate, "yyyy-MM-dd"),
        status,
        participants: intFromDraft(participantsDraft),
        participationRate: Math.min(100, intFromDraft(participationRateDraft, 100)),
        overallScore: Math.min(100, intFromDraft(overallScoreDraft, 100)),
        keyFindings: status === "completed" ? findings : (survey?.keyFindings ?? []),
      })
    }, [title, surveyDate, status, participantsDraft, participationRateDraft, overallScoreDraft, keyFindingsText, survey?.keyFindings, onSave])

    useImperativeHandle(ref, () => ({ submit: handleSubmit }), [handleSubmit])

    return (
      <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={enGB}>
        <Box sx={{ width: "100%" }}>
            <Grid container spacing={2}>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  required
                  label="Survey title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <DateSelectField
                  label="Survey date"
                  required
                  value={surveyDate}
                  onChange={(d) => setSurveyDate(d ?? new Date())}
                  disabled={isReadOnly}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth disabled={isReadOnly}>
                  <InputLabel>Status</InputLabel>
                  <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value as DiversitySurvey["status"])}>
                    <MenuItem value="upcoming">Upcoming</MenuItem>
                    <MenuItem value="active">Active</MenuItem>
                    <MenuItem value="completed">Completed</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              {status === "completed" && (
                <>
                  <Grid item xs={12} sm={4}>
                    <TextField
                      fullWidth
                      label="Participants"
                      type="text"
                      inputProps={{ inputMode: "numeric" }}
                      value={participantsDraft}
                      onChange={(e) => {
                        const raw = e.target.value
                        if (isPartialInt(raw)) setParticipantsDraft(raw)
                      }}
                      disabled={isReadOnly}
                      placeholder="0"
                    />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <TextField
                      fullWidth
                      label="Participation rate (%)"
                      type="text"
                      inputProps={{ inputMode: "numeric" }}
                      value={participationRateDraft}
                      onChange={(e) => {
                        const raw = e.target.value
                        if (isPartialInt(raw)) setParticipationRateDraft(raw)
                      }}
                      disabled={isReadOnly}
                      placeholder="0"
                    />
                  </Grid>
                  <Grid item xs={12} sm={4}>
                    <TextField
                      fullWidth
                      label="Overall score"
                      type="text"
                      inputProps={{ inputMode: "numeric" }}
                      value={overallScoreDraft}
                      onChange={(e) => {
                        const raw = e.target.value
                        if (isPartialInt(raw)) setOverallScoreDraft(raw)
                      }}
                      disabled={isReadOnly}
                      placeholder="0"
                    />
                  </Grid>
                  <Grid item xs={12}>
                    <TextField
                      fullWidth
                      label="Key findings (one per line)"
                      multiline
                      rows={4}
                      value={keyFindingsText}
                      onChange={(e) => setKeyFindingsText(e.target.value)}
                      disabled={isReadOnly}
                      helperText="Enter each finding on a new line"
                    />
                  </Grid>
                </>
              )}
            </Grid>
        </Box>
      </LocalizationProvider>
    )
  },
)

DiversitySurveyCRUDForm.displayName = "DiversitySurveyCRUDForm"

export default DiversitySurveyCRUDForm
