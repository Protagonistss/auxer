import type { EdgeGeometry, Point } from '../../core'
import {
  DETAIL_ZOOM,
  EDGE_DETAIL_SIZE,
  EDGE_LABEL_SIZE,
  FONT_FAMILY,
  MIN_LABEL_PIXELS,
  SIMPLE_SHAPE_ZOOM,
  ULTRA_LOW_ZOOM
} from '../lod'
import type { CanvasTheme } from '../theme'

const ARROW_LENGTH = 9
const ARROW_HALF_WIDTH = 4

export interface DrawEdgesOptions {
  zoom: number
  exclude: ReadonlySet<string> | null
  strokeStyle: string
  screenLineWidth: number
  alpha: number
  casing: boolean
  theme: CanvasTheme
  /**
   * Draw edges that carry an `accent` in that color instead of `strokeStyle`. Off for the active
   * pass, so hover and selection feedback win over the accent.
   */
  honorAccent?: boolean
}

const traceEdge = (
  ctx: CanvasRenderingContext2D,
  edge: EdgeGeometry,
  simplify: boolean,
  roundCorners: boolean
): void => {
  ctx.moveTo(edge.start.x, edge.start.y)
  if (simplify) {
    ctx.lineTo(edge.end.x, edge.end.y)
    return
  }
  if (edge.kind === 'bezier' && edge.control1 && edge.control2) {
    ctx.bezierCurveTo(
      edge.control1.x,
      edge.control1.y,
      edge.control2.x,
      edge.control2.y,
      edge.end.x,
      edge.end.y
    )
    return
  }

  const points = edge.points
  const radius = roundCorners ? edge.cornerRadius : 0
  if (radius > 0 && points.length > 2) {
    for (let index = 1; index < points.length - 1; index++) {
      const prev = points[index - 1] as Point
      const curr = points[index] as Point
      const next = points[index + 1] as Point
      const lenA = Math.hypot(curr.x - prev.x, curr.y - prev.y)
      const lenB = Math.hypot(next.x - curr.x, next.y - curr.y)
      const r = Math.min(radius, lenA / 2, lenB / 2)
      if (r > 0.5) ctx.arcTo(curr.x, curr.y, next.x, next.y, r)
      else ctx.lineTo(curr.x, curr.y)
    }
    const last = points[points.length - 1] as Point
    ctx.lineTo(last.x, last.y)
    return
  }

  for (let index = 1; index < points.length; index++) {
    const point = points[index] as Point
    ctx.lineTo(point.x, point.y)
  }
}

const drawArrowheads = (
  ctx: CanvasRenderingContext2D,
  edges: readonly EdgeGeometry[],
  exclude: ReadonlySet<string> | null,
  fillStyle: string
): void => {
  ctx.beginPath()
  let any = false
  for (let index = 0; index < edges.length; index++) {
    const edge = edges[index] as EdgeGeometry
    if (exclude?.has(edge.id)) continue
    const cos = Math.cos(edge.endAngle)
    const sin = Math.sin(edge.endAngle)
    const tipX = edge.end.x
    const tipY = edge.end.y
    const baseX = tipX - cos * ARROW_LENGTH
    const baseY = tipY - sin * ARROW_LENGTH
    const perpX = -sin * ARROW_HALF_WIDTH
    const perpY = cos * ARROW_HALF_WIDTH

    ctx.moveTo(tipX, tipY)
    ctx.lineTo(baseX + perpX, baseY + perpY)
    ctx.lineTo(baseX - perpX, baseY - perpY)
    ctx.closePath()
    any = true
  }
  if (!any) return
  ctx.fillStyle = fillStyle
  ctx.fill()
}

const drawEdgeLabels = (
  ctx: CanvasRenderingContext2D,
  edges: readonly EdgeGeometry[],
  exclude: ReadonlySet<string> | null,
  zoom: number,
  theme: CanvasTheme
): void => {
  if (EDGE_LABEL_SIZE * zoom < MIN_LABEL_PIXELS) return
  const lineHeight = 14
  const padX = 7
  const padY = 4

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  for (let index = 0; index < edges.length; index++) {
    const edge = edges[index] as EdgeGeometry
    if (exclude?.has(edge.id)) continue
    if (!edge.label && (!edge.labelLines || edge.labelLines.length === 0)) continue

    const title = edge.label ?? ''
    const details = edge.labelLines ?? []
    ctx.font = `500 ${EDGE_LABEL_SIZE}px ${FONT_FAMILY}`
    let maxWidth = title ? ctx.measureText(title).width : 0
    if (details.length > 0) {
      ctx.font = `400 ${EDGE_DETAIL_SIZE}px ${FONT_FAMILY}`
      for (const line of details) maxWidth = Math.max(maxWidth, ctx.measureText(line).width)
    }

    const lineCount = (title ? 1 : 0) + details.length
    const boxW = maxWidth + padX * 2
    const boxH = lineCount * lineHeight + padY * 2
    const boxX = edge.labelPosition.x - boxW / 2
    const boxY = edge.labelPosition.y - boxH / 2

    ctx.beginPath()
    ctx.roundRect(boxX, boxY, boxW, boxH, 5)
    ctx.fillStyle = theme.edgeLabelFill
    ctx.fill()
    ctx.lineWidth = 1 / zoom
    ctx.strokeStyle = theme.edgeLabelStroke
    ctx.stroke()

    let cursorY = boxY + padY + lineHeight / 2
    if (title) {
      ctx.font = `500 ${EDGE_LABEL_SIZE}px ${FONT_FAMILY}`
      ctx.fillStyle = theme.edgeLabelText
      ctx.fillText(title, edge.labelPosition.x, cursorY)
      cursorY += lineHeight
    }
    if (details.length > 0) {
      ctx.font = `400 ${EDGE_DETAIL_SIZE}px ${FONT_FAMILY}`
      ctx.fillStyle = theme.edgeLabelDetail
      for (const line of details) {
        ctx.fillText(line, edge.labelPosition.x, cursorY)
        cursorY += lineHeight
      }
    }
  }
}

export const drawEdgesLayer = (
  ctx: CanvasRenderingContext2D,
  edges: readonly EdgeGeometry[],
  options: DrawEdgesOptions
): void => {
  if (!options.honorAccent) {
    drawEdgeGroup(ctx, edges, options, options.strokeStyle)
    return
  }
  // One path per color keeps the batched stroke while letting a few edges stand out.
  const plain: EdgeGeometry[] = []
  const byColor = new Map<string, EdgeGeometry[]>()
  for (const edge of edges) {
    if (edge.accent === undefined) {
      plain.push(edge)
      continue
    }
    const color = options.theme.accent[edge.accent]
    let group = byColor.get(color)
    if (!group) byColor.set(color, (group = []))
    group.push(edge)
  }
  drawEdgeGroup(ctx, plain, options, options.strokeStyle)
  for (const [color, group] of byColor) drawEdgeGroup(ctx, group, options, color)
}

const drawEdgeGroup = (
  ctx: CanvasRenderingContext2D,
  edges: readonly EdgeGeometry[],
  { zoom, exclude, screenLineWidth, alpha, casing, theme }: DrawEdgesOptions,
  strokeStyle: string
): void => {
  if (edges.length === 0) return
  const simplify = !casing && zoom < ULTRA_LOW_ZOOM
  const roundCorners = zoom >= SIMPLE_SHAPE_ZOOM

  ctx.beginPath()
  let count = 0
  for (let index = 0; index < edges.length; index++) {
    const edge = edges[index] as EdgeGeometry
    if (exclude?.has(edge.id)) continue
    traceEdge(ctx, edge, simplify, roundCorners)
    count++
  }
  if (count === 0) return

  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (casing) {
    ctx.lineWidth = (screenLineWidth + 3.5) / zoom
    ctx.strokeStyle = theme.background
    ctx.stroke()
  }

  if (alpha < 1) ctx.globalAlpha = alpha
  ctx.lineWidth = screenLineWidth / zoom
  ctx.strokeStyle = strokeStyle
  ctx.stroke()
  if (alpha < 1) ctx.globalAlpha = 1

  if (zoom >= DETAIL_ZOOM || casing) {
    if (zoom >= SIMPLE_SHAPE_ZOOM) {
      drawArrowheads(ctx, edges, exclude, strokeStyle)
      drawJunctionDots(ctx, edges, exclude, strokeStyle, zoom)
    }
    if (zoom >= DETAIL_ZOOM) drawEdgeLabels(ctx, edges, exclude, zoom, theme)
  }
}

const drawJunctionDots = (
  ctx: CanvasRenderingContext2D,
  edges: readonly EdgeGeometry[],
  exclude: ReadonlySet<string> | null,
  fillStyle: string,
  zoom: number
): void => {
  ctx.beginPath()
  let any = false
  const radius = Math.min(4.5, 3.5 / Math.max(zoom, 0.5))
  for (let index = 0; index < edges.length; index++) {
    const edge = edges[index] as EdgeGeometry
    if (!edge.junction || exclude?.has(edge.id)) continue
    ctx.moveTo(edge.junction.x + radius, edge.junction.y)
    ctx.arc(edge.junction.x, edge.junction.y, radius, 0, Math.PI * 2)
    any = true
  }
  if (!any) return
  ctx.fillStyle = fillStyle
  ctx.fill()
}
