import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from "react"
import { Box, Checkbox, FormControl, FormControlLabel, Grid, InputLabel, MenuItem, Select, TextField } from "@mui/material"
import type { ContentPost } from "../../../backend/interfaces/Content"

export type ContentPostCRUDFormHandle = {
  submit: () => void | Promise<void>
}

type Mode = "create" | "edit" | "view"

type Props = {
  post: ContentPost | null
  mode: Mode
  onSave: (payload: {
    platform: ContentPost["platform"]
    content: string
    scheduledDate: number
    status: ContentPost["status"]
    hashtags: string[]
    targetAudience: string
    isAd: boolean
    adBudget: number
    mediaUrls: string[]
  }) => void | Promise<void>
}

const ContentPostCRUDForm = forwardRef<ContentPostCRUDFormHandle, Props>(({ post, mode, onSave }, ref) => {
  const disabled = mode === "view"

  const initial = useMemo(() => {
    return {
      platform: (post?.platform as ContentPost["platform"]) || "instagram",
      content: post?.content || "",
      scheduledDate: new Date(post?.scheduledDate || Date.now()).toISOString().slice(0, 16),
      status: (post?.status as ContentPost["status"]) || "draft",
      hashtagsText: (post?.hashtags || []).join(", "),
      targetAudience: post?.targetAudience || "",
      isAd: Boolean(post?.isAd),
      adBudget: Number(post?.adBudget || 0),
      mediaUrlsText: (post?.mediaUrls || []).join(", "),
    }
  }, [post])

  const [draft, setDraft] = useState(() => initial)
  useEffect(() => setDraft(initial), [initial])

  const submit = async () => {
    const content = String(draft.content || "").trim()
    if (!content) return
    const scheduledDate = new Date(String(draft.scheduledDate || "")).getTime() || Date.now()
    const hashtags = String(draft.hashtagsText || "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
    const mediaUrls = String(draft.mediaUrlsText || "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)

    await onSave({
      platform: draft.platform,
      content,
      scheduledDate,
      status: draft.status,
      hashtags,
      targetAudience: String(draft.targetAudience || "").trim(),
      isAd: Boolean(draft.isAd),
      adBudget: Number(draft.adBudget || 0),
      mediaUrls,
    })
  }

  useImperativeHandle(ref, () => ({ submit }), [draft, onSave])

  return (
    <Box component="form" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <Grid container spacing={2}>
        <Grid item xs={12} md={6}>
          <FormControl fullWidth disabled={disabled}>
            <InputLabel>Platform</InputLabel>
            <Select
              value={draft.platform}
              label="Platform"
              onChange={(e) => setDraft((p) => ({ ...p, platform: e.target.value as any }))}
            >
              <MenuItem value="instagram">Instagram</MenuItem>
              <MenuItem value="facebook">Facebook</MenuItem>
              <MenuItem value="linkedin">LinkedIn</MenuItem>
              <MenuItem value="twitter">Twitter</MenuItem>
              <MenuItem value="google_ads">Google Ads</MenuItem>
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12} md={6}>
          <FormControl fullWidth disabled={disabled}>
            <InputLabel>Status</InputLabel>
            <Select
              value={draft.status}
              label="Status"
              onChange={(e) => setDraft((p) => ({ ...p, status: e.target.value as any }))}
            >
              <MenuItem value="draft">Draft</MenuItem>
              <MenuItem value="scheduled">Scheduled</MenuItem>
              <MenuItem value="published">Published</MenuItem>
              <MenuItem value="failed">Failed</MenuItem>
            </Select>
          </FormControl>
        </Grid>
        <Grid item xs={12}>
          <TextField
            label="Scheduled date/time"
            type="datetime-local"
            fullWidth
            value={draft.scheduledDate}
            disabled={disabled}
            onChange={(e) => setDraft((p) => ({ ...p, scheduledDate: e.target.value }))}
            InputLabelProps={{ shrink: true }}
          />
        </Grid>
        <Grid item xs={12}>
          <TextField
            label="Content"
            fullWidth
            multiline
            minRows={6}
            value={draft.content}
            disabled={disabled}
            onChange={(e) => setDraft((p) => ({ ...p, content: e.target.value }))}
          />
        </Grid>
        <Grid item xs={12}>
          <TextField
            label="Media URLs (comma separated)"
            fullWidth
            value={draft.mediaUrlsText}
            disabled={disabled}
            onChange={(e) => setDraft((p) => ({ ...p, mediaUrlsText: e.target.value }))}
          />
        </Grid>
        <Grid item xs={12}>
          <TextField
            label="Hashtags (comma separated)"
            fullWidth
            value={draft.hashtagsText}
            disabled={disabled}
            onChange={(e) => setDraft((p) => ({ ...p, hashtagsText: e.target.value }))}
          />
        </Grid>
        <Grid item xs={12}>
          <TextField
            label="Target audience"
            fullWidth
            value={draft.targetAudience}
            disabled={disabled}
            onChange={(e) => setDraft((p) => ({ ...p, targetAudience: e.target.value }))}
          />
        </Grid>
        <Grid item xs={12}>
          <FormControlLabel
            control={
              <Checkbox
                checked={Boolean(draft.isAd)}
                disabled={disabled}
                onChange={(e) => setDraft((p) => ({ ...p, isAd: e.target.checked }))}
              />
            }
            label="Promote as advertisement"
          />
        </Grid>
        {draft.isAd ? (
          <Grid item xs={12} md={6}>
            <TextField
              label="Ad budget"
              type="number"
              fullWidth
              value={draft.adBudget}
              disabled={disabled}
              onChange={(e) => setDraft((p) => ({ ...p, adBudget: Number(e.target.value) }))}
            />
          </Grid>
        ) : null}
      </Grid>
    </Box>
  )
})

ContentPostCRUDForm.displayName = "ContentPostCRUDForm"

export default ContentPostCRUDForm

