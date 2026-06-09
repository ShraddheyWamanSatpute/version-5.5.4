"use client"

import { useCallback, useEffect, useRef, type ReactNode } from "react"
import {
  Box,
  Divider,
  IconButton,
  MenuItem,
  Select,
  Tooltip,
  Typography,
} from "@mui/material"
import {
  FormatBold,
  FormatItalic,
  FormatListBulleted,
  FormatListNumbered,
  FormatUnderlined,
} from "@mui/icons-material"

export type RichTextEditorProps = {
  label?: string
  value: string
  onChange: (html: string) => void
  disabled?: boolean
  minHeight?: number | { xs?: number; sm?: number; md?: number; lg?: number; xl?: number }
  placeholder?: string
}

function execCommand(command: string, value?: string) {
  try {
    document.execCommand(command, false, value)
  } catch {
    // ignore unsupported commands
  }
}

function plainTextToHtml(text: string): string {
  const raw = String(text || "").trim()
  if (!raw) return ""
  if (/<[a-z][\s\S]*>/i.test(raw)) return raw
  return raw
    .split(/\r?\n\r?\n/)
    .map((para) => `<p>${para.replace(/\r?\n/g, "<br>")}</p>`)
    .join("")
}

export default function RichTextEditor({
  label = "Content",
  value,
  onChange,
  disabled,
  minHeight = 280,
  placeholder = "Write your note…",
}: RichTextEditorProps) {
  const resolvedMinHeight = typeof minHeight === "number" ? minHeight : minHeight?.md || minHeight?.sm || minHeight?.xs || 280
  const editorRef = useRef<HTMLDivElement>(null)
  const lastEmitted = useRef(value)

  useEffect(() => {
    const el = editorRef.current
    if (!el) return
    const next = plainTextToHtml(value || "")
    if (el.innerHTML !== next && lastEmitted.current !== el.innerHTML) {
      el.innerHTML = next
    }
    lastEmitted.current = next
  }, [value])

  const emitChange = useCallback(() => {
    const html = editorRef.current?.innerHTML || ""
    lastEmitted.current = html
    onChange(html)
  }, [onChange])

  const toolbarBtn = (title: string, icon: ReactNode, onClick: () => void) => (
    <Tooltip title={title}>
      <span>
        <IconButton size="small" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>
          {icon}
        </IconButton>
      </span>
    </Tooltip>
  )

  if (disabled) {
    const html = plainTextToHtml(value || "")
    return (
      <Box>
        {label ? (
          <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1 }}>
            {label}
          </Typography>
        ) : null}
        <Box
          sx={{
            minHeight: typeof minHeight === "number" ? minHeight : minHeight,
            p: 2,
            borderRadius: 1,
            border: 1,
            borderColor: "divider",
            bgcolor: "background.paper",
            "& p": { my: 0.75 },
            "& ul, & ol": { pl: 3, my: 0.75 },
          }}
          dangerouslySetInnerHTML={{ __html: html || `<p style="color:var(--mui-palette-text-secondary)">${placeholder}</p>` }}
        />
      </Box>
    )
  }

  return (
    <Box>
      {label ? (
        <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1 }}>
          {label}
        </Typography>
      ) : null}
      <Box
        sx={{
          border: 1,
          borderColor: "divider",
          borderRadius: 1,
          overflow: "hidden",
          bgcolor: "background.paper",
        }}
      >
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 0.25,
            px: 0.5,
            py: 0.25,
            bgcolor: "action.hover",
          }}
        >
          {toolbarBtn("Bold", <FormatBold fontSize="small" />, () => {
            editorRef.current?.focus()
            execCommand("bold")
            emitChange()
          })}
          {toolbarBtn("Italic", <FormatItalic fontSize="small" />, () => {
            editorRef.current?.focus()
            execCommand("italic")
            emitChange()
          })}
          {toolbarBtn("Underline", <FormatUnderlined fontSize="small" />, () => {
            editorRef.current?.focus()
            execCommand("underline")
            emitChange()
          })}
          <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
          {toolbarBtn("Bullet list", <FormatListBulleted fontSize="small" />, () => {
            editorRef.current?.focus()
            execCommand("insertUnorderedList")
            emitChange()
          })}
          {toolbarBtn("Numbered list", <FormatListNumbered fontSize="small" />, () => {
            editorRef.current?.focus()
            execCommand("insertOrderedList")
            emitChange()
          })}
          <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
          <Select
            size="small"
            variant="standard"
            displayEmpty
            value=""
            disabled={disabled}
            onChange={(e) => {
              const size = String(e.target.value || "")
              if (!size) return
              editorRef.current?.focus()
              execCommand("fontSize", size)
              emitChange()
            }}
            sx={{ minWidth: 88, fontSize: "0.8rem", "& .MuiSelect-select": { py: 0.5 } }}
            renderValue={() => "Size"}
          >
            <MenuItem value="1">Small</MenuItem>
            <MenuItem value="3">Normal</MenuItem>
            <MenuItem value="5">Large</MenuItem>
            <MenuItem value="7">Extra large</MenuItem>
          </Select>
        </Box>
        <Box
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={emitChange}
          onBlur={emitChange}
          data-placeholder={placeholder}
          sx={{
            minHeight: typeof minHeight === "number" ? minHeight : minHeight,
            p: 2,
            outline: "none",
            "&:empty:before": {
              content: "attr(data-placeholder)",
              color: "text.secondary",
              pointerEvents: "none",
            },
            "& p": { my: 0.75 },
            "& ul, & ol": { pl: 3, my: 0.75 },
          }}
        />
      </Box>
    </Box>
  )
}
