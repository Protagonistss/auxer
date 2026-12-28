export const FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", sans-serif'
export const NODE_LABEL_SIZE = 13
export const EDGE_LABEL_SIZE = 11
export const EDGE_DETAIL_SIZE = 10

/** Node badges: a short annotation sitting on a node's top-right corner. */
export const BADGE_SIZE = 10
export const BADGE_HEIGHT = 16
export const BADGE_PADDING = 6
/** Estimate single-line text width in world/CSS pixels without DOM measurement (CJK-aware). */
export const estimateTextWidth = (text: string, fontSize: number): number => {
  let ems = 0
  for (const char of text) ems += (char.codePointAt(0) ?? 0) > 0x2e7f ? 1 : 0.6
  return Math.ceil(ems * fontSize)
}

/** Both renderers size badges from this estimate, so they agree without measuring text. */
export const estimateBadgeWidth = (text: string): number =>
  estimateTextWidth(text, BADGE_SIZE) + BADGE_PADDING * 2

/** Labels are drawn once they are at least this many screen pixels tall. */
export const MIN_LABEL_PIXELS = 6
/** Ports, arrowheads and edge labels appear at or above this zoom level. */
export const DETAIL_ZOOM = 0.45
/** Rounded corners simplify to rectangles below this zoom (corners are < 2px on screen). */
export const SIMPLE_SHAPE_ZOOM = 0.25
/** Node borders and curve subdivisions are skipped at extreme zoom-out. */
export const ULTRA_LOW_ZOOM = 0.12
export const GRID_PIXELS = 20
export const FOCUS_DIM_ALPHA = 0.62

/** Compute zoom & density-aware stroke alpha and screen width so dense overviews stay legible. */
export const edgeVisualStyle = (
  zoom: number,
  visibleEdges: number
): { alpha: number; width: number } => {
  if (zoom >= DETAIL_ZOOM) return { alpha: 1, width: 1.5 }
  const zoomFactor = Math.max(0, Math.min(1, (zoom - 0.06) / (DETAIL_ZOOM - 0.06)))
  const densityFactor = visibleEdges > 400 ? Math.max(0.4, 1 - (visibleEdges - 400) / 4000) : 1
  return {
    alpha: 0.24 + 0.76 * zoomFactor * densityFactor,
    width: 0.9 + 0.6 * zoomFactor
  }
}
