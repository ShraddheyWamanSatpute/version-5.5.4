import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"

interface UseResponsiveWidgetCanvasOptions {
  widgets: Array<{ x?: unknown; width?: unknown }>
  containerHeight: number
  minCanvasWidth?: number
  canvasPadding?: number
  /**
   * Passed through for call-site context only. Scaling is always applied in
   * read and edit mode; dashboards pass `scale={canvasScale}` to each
   * `<Rnd>` so drag/resize math stays correct under CSS transform.
   */
  isEditing?: boolean
  /** @deprecated Replaced by `isEditing` — fit-to-viewport is the default. */
  fitToViewportWidth?: boolean
}

const DEFAULT_MIN_CANVAS_WIDTH = 640
const DEFAULT_CANVAS_PADDING = 32

/**
 * Lays out the widget canvas at its natural pixel size and (when not editing)
 * uniformly scales it via CSS transform so it always fills the host viewport
 * width — retaining every widget's aspect ratio.
 *
 * - Reading view: viewport width is measured via ResizeObserver and the
 *   canvas is uniformly scaled to exactly fit the viewport width. It scales
 *   DOWN on narrow screens (never a horizontal scrollbar) and UP on wide
 *   screens (no empty gutter on the right). Because it's a single uniform
 *   transform, widget aspect ratios are always preserved.
 * - Editing view: uses the same scale as read mode so margins match. Each
 *   `<Rnd>` must receive `scale={canvasScale}` (react-rnd compensates for the
 *   parent transform so drag/resize coordinates stay in canvas pixel space).
 *
 * Consumers should apply `transform: scale(canvasScale)` with
 * `transformOrigin: "top left"` to the inner canvas box and use `scaledHeight`
 * (which already accounts for the scale) for layout reservations.
 */
export function useResponsiveWidgetCanvas({
  widgets,
  containerHeight,
  minCanvasWidth = DEFAULT_MIN_CANVAS_WIDTH,
  canvasPadding = DEFAULT_CANVAS_PADDING,
  isEditing = false,
}: UseResponsiveWidgetCanvasOptions) {
  const canvasViewportRef = useRef<HTMLDivElement | null>(null)
  const [viewportWidth, setViewportWidth] = useState<number>(0)

  const canvasWidth = useMemo(() => {
    let widestWidgetEdge = 0
    let leftMostX = Number.POSITIVE_INFINITY
    for (const widget of widgets) {
      const x = Number(widget.x || 0)
      const right = x + Number(widget.width || 0)
      if (right > widestWidgetEdge) widestWidgetEdge = right
      if (x < leftMostX) leftMostX = x
    }
    if (!Number.isFinite(leftMostX)) leftMostX = 0

    // Mirror the widgets' left offset on the right so the canvas margins are
    // symmetric once it's scaled to the viewport width. Widgets are typically
    // flush-left (x = 0), so this collapses the right gutter to match the
    // left edge. Previously a fixed `canvasPadding` was added only on the
    // right, which produced a visible right-side gap that didn't line up with
    // the flush-left widgets. `canvasPadding` is now only used as a floor so
    // the rightmost widget never sits hard against the very edge on layouts
    // that also start hard against the left.
    const symmetricRightPad = Math.max(0, leftMostX)
    return Math.max(minCanvasWidth, Math.ceil(widestWidgetEdge + symmetricRightPad), 1)
  }, [minCanvasWidth, widgets])

  // `canvasPadding` retained in the public options for backwards compat; the
  // symmetric layout above no longer needs it. Reference it to avoid an
  // unused-parameter lint without changing behavior.
  void canvasPadding

  // Measure the viewport synchronously so the very first paint already uses
  // the correct scale (avoids a one-frame horizontal overflow flash).
  useLayoutEffect(() => {
    const el = canvasViewportRef.current
    if (!el) return
    const initial = el.clientWidth || el.getBoundingClientRect().width || 0
    if (initial && initial !== viewportWidth) setViewportWidth(initial)
    // We intentionally read-then-set; don't depend on viewportWidth here or
    // the effect would loop. The conditional set above already prevents the
    // double render in the steady state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const el = canvasViewportRef.current
    if (!el || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const next = Math.round(entry.contentRect.width)
      if (next > 0) {
        setViewportWidth((prev) => (prev === next ? prev : next))
      }
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const canvasScale = useMemo(() => {
    if (!viewportWidth || viewportWidth <= 0) return 1
    if (canvasWidth <= 0) return 1
    // Always scale (up OR down) so the canvas fills the viewport width in
    // both read and edit mode. A single uniform transform keeps every
    // widget's aspect ratio intact. Floor to 4 decimals to keep React's
    // prop diff stable across tiny ResizeObserver jitter.
    const scale = viewportWidth / canvasWidth
    return Math.max(0.1, Math.floor(scale * 10000) / 10000)
  }, [canvasWidth, viewportWidth])

  // Retained for API compatibility; scaling no longer branches on edit mode.
  void isEditing

  return {
    canvasViewportRef,
    canvasWidth,
    canvasScale,
    scaledHeight: Math.max(0, Math.ceil(containerHeight * canvasScale)),
  }
}

export default useResponsiveWidgetCanvas
