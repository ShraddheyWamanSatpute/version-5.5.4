import React from "react"
import { Box } from "@mui/material"
import type { SxProps, Theme } from "@mui/material/styles"

interface AutoFitTextProps {
  children: React.ReactNode
  measureText?: string | number
  minFontSize?: number
  maxFontSize?: number
  lineHeight?: number
  fontWeight?: React.CSSProperties["fontWeight"]
  whiteSpace?: React.CSSProperties["whiteSpace"]
  textAlign?: React.CSSProperties["textAlign"]
  sx?: SxProps<Theme>
}

const AutoFitText: React.FC<AutoFitTextProps> = ({
  children,
  measureText,
  minFontSize = 12,
  maxFontSize = 32,
  lineHeight = 1.1,
  fontWeight,
  whiteSpace = "nowrap",
  textAlign = "center",
  sx,
}) => {
  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const measureRef = React.useRef<HTMLDivElement | null>(null)
  const frameRef = React.useRef<number | null>(null)
  const [fontSize, setFontSize] = React.useState(maxFontSize)

  const fitText = React.useCallback(() => {
    const container = containerRef.current
    const measure = measureRef.current
    if (!container || !measure) return

    const width = container.clientWidth
    const height = container.clientHeight
    if (width <= 0 || height <= 0) return

    let low = minFontSize
    let high = maxFontSize
    let best = minFontSize

    measure.style.width = whiteSpace === "nowrap" ? "auto" : `${width}px`
    measure.style.whiteSpace = whiteSpace
    measure.style.lineHeight = String(lineHeight)
    measure.style.textAlign = textAlign
    if (fontWeight) {
      measure.style.fontWeight = String(fontWeight)
    }

    while (low <= high) {
      const mid = Math.floor((low + high) / 2)
      measure.style.fontSize = `${mid}px`

      const fitsWidth = measure.scrollWidth <= width + 1
      const fitsHeight = measure.scrollHeight <= height + 1

      if (fitsWidth && fitsHeight) {
        best = mid
        low = mid + 1
      } else {
        high = mid - 1
      }
    }

    setFontSize((current) => (current === best ? current : best))
  }, [fontWeight, lineHeight, maxFontSize, minFontSize, textAlign, whiteSpace])

  React.useLayoutEffect(() => {
    const run = () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current)
      }
      frameRef.current = requestAnimationFrame(() => {
        fitText()
        frameRef.current = null
      })
    }

    run()

    const container = containerRef.current
    if (!container || typeof ResizeObserver === "undefined") {
      return () => {
        if (frameRef.current !== null) {
          cancelAnimationFrame(frameRef.current)
        }
      }
    }

    const observer = new ResizeObserver(run)
    observer.observe(container)

    return () => {
      observer.disconnect()
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current)
      }
    }
  }, [children, fitText, measureText])

  return (
    <Box
      ref={containerRef}
      sx={{
        position: "relative",
        width: "100%",
        height: "100%",
        minWidth: 0,
        minHeight: 0,
        overflow: "hidden",
      }}
    >
      <Box
        sx={[
          {
            width: "100%",
            height: "100%",
            minWidth: 0,
            minHeight: 0,
            fontSize: `${fontSize}px`,
            lineHeight,
            fontWeight,
            whiteSpace,
            textAlign,
            overflow: "hidden",
            textOverflow: whiteSpace === "nowrap" ? "ellipsis" : "clip",
          },
          ...(Array.isArray(sx) ? sx : [sx]),
        ]}
      >
        {children}
      </Box>
      <Box
        ref={measureRef}
        aria-hidden
        sx={{
          position: "absolute",
          inset: 0,
          visibility: "hidden",
          pointerEvents: "none",
          whiteSpace,
          textAlign,
          overflow: "visible",
        }}
      >
        {measureText ?? children}
      </Box>
    </Box>
  )
}

export default AutoFitText
