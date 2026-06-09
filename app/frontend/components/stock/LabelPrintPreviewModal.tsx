"use client"

import { useCallback, useMemo } from "react"
import { Box, Button, Typography } from "@mui/material"
import { Print as PrintIcon } from "@mui/icons-material"
import CRUDModal from "../reusable/CRUDModal"
import { themeConfig } from "../../../theme/AppTheme"
import {
  buildBarcodeLabelPrintHtml,
  buildExpiryLabelPrintHtml,
  formatStoredYmdAsDdMmYyyy,
  printLabelHtmlDocument,
  type BarcodeLabelPrintRow,
  type ExpiryLabelPrintRow,
} from "./utils/labelPrintHtml"

type BaseProps = { open: boolean; onClose: () => void }

export type LabelPrintPreviewModalExpiryProps = BaseProps & { variant: "expiry"; labels: ExpiryLabelPrintRow[] }

export type LabelPrintPreviewModalBarcodeProps = BaseProps & { variant: "barcode"; labels: BarcodeLabelPrintRow[] }

export type LabelPrintPreviewModalProps = LabelPrintPreviewModalExpiryProps | LabelPrintPreviewModalBarcodeProps

const previewGridSx = {
  display: "grid",
  gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)" },
  gap: 1.5,
  maxWidth: 720,
  mx: "auto",
} as const

const expiryTileSx = {
  border: "1px solid",
  borderColor: "text.primary",
  p: 1.25,
  minHeight: 132,
  fontFamily: "Arial, Helvetica, sans-serif",
} as const

const barcodeTileSx = {
  ...expiryTileSx,
  minHeight: 128,
} as const

export default function LabelPrintPreviewModal(props: LabelPrintPreviewModalProps) {
  const { open, onClose, variant, labels } = props

  const count = labels.length

  const subtitle = useMemo(() => {
    if (count === 0) return "No stickers selected."
    return `${count} sticker${count === 1 ? "" : "s"} — preview matches print layout.`
  }, [count])

  const handlePrint = useCallback(() => {
    if (labels.length === 0) return
    const html =
      variant === "expiry"
        ? buildExpiryLabelPrintHtml(labels as ExpiryLabelPrintRow[], { autoPrint: true })
        : buildBarcodeLabelPrintHtml(labels as BarcodeLabelPrintRow[], { autoPrint: true })
    printLabelHtmlDocument(html)
  }, [labels, variant])

  return (
    <CRUDModal
      open={open}
      onClose={() => onClose()}
      title="Print labels"
      subtitle={subtitle}
      icon={<PrintIcon sx={{ color: "inherit" }} />}
      mode="edit"
      maxWidth="md"
      hideSaveButton
      actions={
        <Button
          variant="contained"
          startIcon={<PrintIcon />}
          onClick={handlePrint}
          disabled={count === 0}
          sx={{
            bgcolor: themeConfig.brandColors.navy,
            color: themeConfig.brandColors.offWhite,
            "&:hover": { bgcolor: themeConfig.brandColors.navy },
          }}
        >
          Print
        </Button>
      }
    >
      {count === 0 ? (
        <Typography variant="body2" color="text.secondary">
          Nothing to preview.
        </Typography>
      ) : variant === "expiry" ? (
        <Box sx={previewGridSx}>
          {(labels as ExpiryLabelPrintRow[]).map((l, i) => (
            <Box key={`${l.name}-${l.barcode}-${i}`} sx={expiryTileSx}>
              <Typography sx={{ fontSize: "1rem", fontWeight: 700, lineHeight: 1.1 }}>{l.name}</Typography>
              <Typography sx={{ mt: 0.5, fontSize: "0.75rem" }}>
                EXP: {l.expiry ? formatStoredYmdAsDdMmYyyy(l.expiry) : "—"}
              </Typography>
              <Typography sx={{ fontSize: "0.75rem" }}>LOT: {l.lot || "—"}</Typography>
              <Typography sx={{ mt: 0.5, fontSize: "0.8rem", letterSpacing: 0.5 }}>{l.barcode || ""}</Typography>
            </Box>
          ))}
        </Box>
      ) : (
        <Box sx={previewGridSx}>
          {(labels as BarcodeLabelPrintRow[]).map((l, i) => (
            <Box key={`${l.name}-${l.barcode}-${i}`} sx={barcodeTileSx}>
              <Typography sx={{ fontSize: "1rem", fontWeight: 700, lineHeight: 1.1 }}>{l.name}</Typography>
              <Typography sx={{ mt: 0.5, fontSize: "0.72rem", color: "text.secondary" }}>
                Format: {l.format || "auto"}
              </Typography>
              <Typography sx={{ mt: 0.5, fontSize: "0.8rem", letterSpacing: 0.5 }}>{l.barcode || ""}</Typography>
            </Box>
          ))}
        </Box>
      )}
    </CRUDModal>
  )
}
