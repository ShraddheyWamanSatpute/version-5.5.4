"use client"

import type React from "react"
import { useMemo } from "react"
import { Box } from "@mui/material"
import ReusableModal from "../reusable/ReusableModal"
import SimpleCalculatorWidget from "./SimpleCalculatorWidget"

interface ScientificCalculatorProps {
  open: boolean
  onClose: () => void
}

const ScientificCalculator: React.FC<ScientificCalculatorProps> = ({ open, onClose }) => {
  const modalBody = useMemo(
    () => (
      <Box
        sx={{
          height: "100%",
          width: "100%",
          p: 0,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          boxSizing: "border-box",
        }}
      >
        <SimpleCalculatorWidget onClose={onClose} />
      </Box>
    ),
    [onClose],
  )

  return (
    <ReusableModal
      open={open}
      onClose={onClose}
      title="Calculator"
      initialSize={{ width: 280, height: 420 }}
      minSize={{ width: 180, height: 270 }}
      maxSize={{ width: 400, height: 600 }}
      centerOnOpen={true}
      resizable={true}
      draggable={true}
      showMinimizeButton={true}
      showFullscreenButton={false}
      lockAspectRatio={true}
      aspectRatio={320 / 480}
      denseHeader={true}
      resizeHandles={['se', 'sw', 'ne', 'nw']}
      className="calculator-modal"
    >
      {modalBody}
    </ReusableModal>
  )
}

export default ScientificCalculator
