import {
  PORT_RADIUS,
  RESIZE_HANDLE_SIZE,
  resizeHandlePoints,
  worldToScreen,
  type EdgeGeometry,
  type FlowFrame,
  type FlowNode,
  type NodeShape,
  type NodeTypeRegistry,
  type Point,
  type Size
} from '../../core'
import { niceStep } from '../grid'
import {
  BADGE_HEIGHT,
  BADGE_SIZE,
  DETAIL_ZOOM,
  EDGE_DETAIL_SIZE,
  EDGE_LABEL_SIZE,
  FONT_FAMILY,
  GRID_PIXELS,
  MIN_LABEL_PIXELS,
  NODE_LABEL_SIZE,
  SIMPLE_SHAPE_ZOOM,
  edgeVisualStyle,
  estimateBadgeWidth,
  estimateTextWidth
} from '../lod'
import type { FlowRenderer } from '../renderer'
import { resolveTheme, type CanvasTheme, type ThemeOverrides } from '../theme'

const SVG_NS = 'http://www.w3.org/2000/svg'

let nextInstanceId = 0

export interface SvgRendererOptions {
  theme?: ThemeOverrides
  nodeTypes: NodeTypeRegistry
}

const el = <K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number>
): SVGElementTagNameMap[K] => {
  const node = document.createElementNS(SVG_NS, tag)
  if (attrs) setAttrs(node, attrs)
  return node
}

const setAttrs = (node: Element, attrs: Record<string, string | number>): void => {
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value))
}

/** Build an SVG `d` string for a straight, bezier or rounded-corner polyline edge. */
export const buildSvgEdgePath = (edge: EdgeGeometry, roundCorners: boolean): string => {
  if (edge.kind === 'bezier' && edge.control1 && edge.control2) {
    return `M ${edge.start.x} ${edge.start.y} C ${edge.control1.x} ${edge.control1.y}, ${edge.control2.x} ${edge.control2.y}, ${edge.end.x} ${edge.end.y}`
  }

  const points = edge.points
  if (points.length === 0) return ''
  const first = points[0] as Point
  const radius = roundCorners ? edge.cornerRadius : 0

  if (radius > 0 && points.length > 2) {
    let d = `M ${first.x} ${first.y}`
    for (let index = 1; index < points.length - 1; index++) {
      const prev = points[index - 1] as Point
      const curr = points[index] as Point
      const next = points[index + 1] as Point
      const vx1 = prev.x - curr.x
      const vy1 = prev.y - curr.y
      const vx2 = next.x - curr.x
      const vy2 = next.y - curr.y
      const len1 = Math.hypot(vx1, vy1)
      const len2 = Math.hypot(vx2, vy2)
      const r = Math.min(radius, len1 / 2, len2 / 2)
      if (r > 0.5 && len1 > 0 && len2 > 0) {
        const p1x = curr.x + (vx1 / len1) * r
        const p1y = curr.y + (vy1 / len1) * r
        const p2x = curr.x + (vx2 / len2) * r
        const p2y = curr.y + (vy2 / len2) * r
        d += ` L ${p1x} ${p1y} Q ${curr.x} ${curr.y} ${p2x} ${p2y}`
      } else {
        d += ` L ${curr.x} ${curr.y}`
      }
    }
    const last = points[points.length - 1] as Point
    d += ` L ${last.x} ${last.y}`
    return d
  }

  let d = `M ${first.x} ${first.y}`
  for (let index = 1; index < points.length; index++) {
    const point = points[index] as Point
    d += ` L ${point.x} ${point.y}`
  }
  return d
}

const buildNodeShape = (node: FlowNode, shape: NodeShape): SVGElement => {
  const { width, height } = node
  switch (shape) {
    case 'diamond':
      return el('polygon', {
        points: `${width / 2},0 ${width},${height / 2} ${width / 2},${height} 0,${height / 2}`
      })
    case 'circle': {
      const r = Math.min(width, height) / 2
      return el('circle', { cx: width / 2, cy: height / 2, r })
    }
    default: {
      const rx = shape === 'pill' ? height / 2 : shape === 'rounded' ? 8 : 0
      return el('rect', { x: 0, y: 0, width, height, rx, ry: rx })
    }
  }
}

interface PooledNode {
  group: SVGGElement
  shape: SVGElement
  shapeKind: NodeShape
  label: SVGTextElement
  badge: SVGGElement
  ports: SVGGElement
  portsKey: string
  handles: SVGGElement
  handlesKey: string
}

interface PooledEdge {
  group: SVGGElement
  casing: SVGPathElement
  path: SVGPathElement
  junction: SVGCircleElement
  labelGroup: SVGGElement
  labelKey: string
}

/**
 * Vector SVG rendering backend implementing the exact same `FlowRenderer` contract as
 * `CanvasRenderer`. Ideal for embedded diagrams, accessibility (ARIA roles & labels), crisp
 * typography and CSS-token theming.
 *
 * Uses keyed DOM pooling reconciled against the culled `FlowFrame`, so panning/zooming only updates
 * a single world transform attribute.
 */
export class SvgRenderer implements FlowRenderer {
  readonly svg: SVGSVGElement
  #theme: CanvasTheme
  readonly #nodeTypes: NodeTypeRegistry
  readonly #uid: string

  readonly #world: SVGGElement
  readonly #gridLayer: SVGGElement
  readonly #edgesLayer: SVGGElement
  readonly #nodesLayer: SVGGElement
  readonly #overlayLayer: SVGGElement
  readonly #bgRect: SVGRectElement
  readonly #arrowPath: SVGPathElement
  readonly #arrowActivePath: SVGPathElement

  readonly #nodePool = new Map<string, PooledNode>()
  readonly #edgePool = new Map<string, PooledEdge>()
  #size: Size = { width: 0, height: 0 }
  #themeVersion = 0

  constructor(svg: SVGSVGElement, { theme, nodeTypes }: SvgRendererOptions) {
    this.svg = svg
    this.#theme = resolveTheme(theme)
    this.#nodeTypes = nodeTypes
    this.#uid = `auxer-svg-${++nextInstanceId}`

    this.svg.textContent = ''
    setAttrs(this.svg, { 'aria-label': 'Flow chart' })

    const defs = el('defs')
    const arrow = this.#createMarker(`${this.#uid}-arrow`, this.#theme.edge)
    const arrowActive = this.#createMarker(`${this.#uid}-arrow-active`, this.#theme.edgeActive)
    this.#arrowPath = arrow.firstElementChild as SVGPathElement
    this.#arrowActivePath = arrowActive.firstElementChild as SVGPathElement
    defs.append(arrow, arrowActive)

    this.#bgRect = el('rect', { x: 0, y: 0, width: 1, height: 1, fill: this.#theme.background })
    this.#world = el('g', { 'data-layer': 'world' })
    this.#gridLayer = el('g', { 'data-layer': 'grid' })
    this.#edgesLayer = el('g', { 'data-layer': 'edges' })
    this.#nodesLayer = el('g', { 'data-layer': 'nodes' })
    this.#overlayLayer = el('g', { 'data-layer': 'overlay' })

    this.#world.append(this.#gridLayer, this.#edgesLayer, this.#nodesLayer)
    this.svg.append(defs, this.#bgRect, this.#world, this.#overlayLayer)
  }

  setTheme(theme?: ThemeOverrides): void {
    this.#theme = resolveTheme(theme)
    this.#themeVersion++
    this.#bgRect.setAttribute('fill', this.#theme.background)
    this.#arrowPath.setAttribute('fill', this.#theme.edge)
    this.#arrowActivePath.setAttribute('fill', this.#theme.edgeActive)
    const gridPath = this.#gridLayer.firstElementChild as SVGPathElement | null
    if (gridPath) gridPath.setAttribute('stroke', this.#theme.grid)
    for (const pooled of this.#edgePool.values()) {
      pooled.casing.setAttribute('stroke', this.#theme.background)
      pooled.labelKey = ''
    }
    for (const pooled of this.#nodePool.values()) {
      pooled.label.setAttribute('fill', this.#theme.label)
      const [badgeRect] = pooled.badge.children
      if (badgeRect) badgeRect.setAttribute('fill', this.#theme.edgeLabelFill)
      pooled.portsKey = ''
      pooled.handlesKey = ''
    }
  }

  resize(size: Size, _dpr: number): void {
    this.#size = size
    const width = Math.max(1, Math.round(size.width))
    const height = Math.max(1, Math.round(size.height))
    setAttrs(this.svg, { width, height, viewBox: `0 0 ${width} ${height}` })
    setAttrs(this.#bgRect, { width, height })
  }

  render(frame: FlowFrame): void {
    // A static picture is one image with a summary; an interactive one is a group of buttons.
    setAttrs(this.svg, {
      role: frame.interactive ? 'group' : 'img',
      'aria-label': frame.interactive ? 'Flow chart' : (frame.ariaLabel ?? 'Flow chart')
    })
    if (frame.size.width !== this.#size.width || frame.size.height !== this.#size.height) {
      this.resize(frame.size, frame.dpr)
    }

    const { x, y, zoom } = frame.viewport
    this.#world.setAttribute('transform', `translate(${x} ${y}) scale(${zoom})`)

    this.#renderGrid(frame)
    this.#renderEdges(frame)
    this.#renderNodes(frame)
    this.#renderOverlay(frame)
  }

  dispose(): void {
    this.#nodePool.clear()
    this.#edgePool.clear()
    this.svg.textContent = ''
  }

  #createMarker(id: string, color: string): SVGMarkerElement {
    const marker = el('marker', {
      id,
      viewBox: '0 0 10 10',
      refX: 9,
      refY: 5,
      markerWidth: 7,
      markerHeight: 7,
      orient: 'auto-start-reverse'
    })
    marker.append(el('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: color }))
    return marker
  }

  #renderGrid(frame: FlowFrame): void {
    const step = niceStep(GRID_PIXELS / frame.viewport.zoom)
    const left = -frame.viewport.x / frame.viewport.zoom
    const top = -frame.viewport.y / frame.viewport.zoom
    const right = left + frame.size.width / frame.viewport.zoom
    const bottom = top + frame.size.height / frame.viewport.zoom
    const firstX = Math.floor(left / step) * step
    const firstY = Math.floor(top / step) * step

    let d = ''
    for (let gx = firstX; gx <= right; gx += step) d += `M ${gx} ${top} L ${gx} ${bottom} `
    for (let gy = firstY; gy <= bottom; gy += step) d += `M ${left} ${gy} L ${right} ${gy} `

    let path = this.#gridLayer.firstElementChild as SVGPathElement | null
    if (!path) {
      path = el('path', { fill: 'none', stroke: this.#theme.grid })
      this.#gridLayer.append(path)
    }
    setAttrs(path, { d, 'stroke-width': 1 / frame.viewport.zoom })
  }

  #renderEdges(frame: FlowFrame): void {
    const { zoom } = frame.viewport
    const hasFocus = frame.draggingIds.size === 0 && frame.focusedEdgeIds.size > 0
    const { alpha: baseAlpha, width: baseWidth } = edgeVisualStyle(zoom, frame.edges.length)
    const roundCorners = zoom >= SIMPLE_SHAPE_ZOOM
    const showArrows = zoom >= DETAIL_ZOOM
    const showLabels = EDGE_LABEL_SIZE * zoom >= MIN_LABEL_PIXELS && zoom >= DETAIL_ZOOM
    const visibleIds = new Set<string>()

    for (const edge of frame.edges) {
      visibleIds.add(edge.id)
      const isFocused = frame.focusedEdgeIds.has(edge.id)
      const isActive =
        isFocused ||
        frame.selection.has(edge.id) ||
        (frame.hover?.kind === 'edge' && frame.hover.id === edge.id)

      let pooled = this.#edgePool.get(edge.id)
      if (!pooled) {
        const group = el('g', { 'data-edge-id': edge.id })
        const casing = el('path', {
          fill: 'none',
          stroke: this.#theme.background,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round'
        })
        const path = el('path', {
          fill: 'none',
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round'
        })
        const junction = el('circle', { r: 3.5 })
        const labelGroup = el('g', { 'data-part': 'edge-label' })
        group.append(casing, path, junction, labelGroup)
        this.#edgesLayer.append(group)
        pooled = { group, casing, path, junction, labelGroup, labelKey: '' }
        this.#edgePool.set(edge.id, pooled)
      }

      const d = buildSvgEdgePath(edge, roundCorners)
      const strokeWidth = (isActive ? 2.2 : baseWidth) / zoom
      const opacity = hasFocus && !isFocused ? 0.22 : isActive ? 1 : baseAlpha
      const color = isActive
        ? this.#theme.edgeActive
        : edge.accent
          ? this.#theme.accent[edge.accent]
          : this.#theme.edge

      setAttrs(pooled.group, { opacity })
      if (isActive) {
        setAttrs(pooled.casing, { d, 'stroke-width': (2.2 + 3.5) / zoom, visibility: 'visible' })
      } else {
        pooled.casing.setAttribute('visibility', 'hidden')
      }

      setAttrs(pooled.path, {
        d,
        stroke: color,
        'stroke-width': strokeWidth,
        'marker-end':
          showArrows || isActive
            ? `url(#${this.#uid}-${isActive ? 'arrow-active' : 'arrow'})`
            : 'none'
      })

      if (edge.junction && zoom >= SIMPLE_SHAPE_ZOOM) {
        setAttrs(pooled.junction, {
          cx: edge.junction.x,
          cy: edge.junction.y,
          fill: color,
          visibility: 'visible'
        })
      } else {
        pooled.junction.setAttribute('visibility', 'hidden')
      }

      this.#syncEdgeLabel(pooled, edge, showLabels, zoom)
    }

    for (const [id, pooled] of this.#edgePool) {
      if (!visibleIds.has(id)) {
        pooled.group.remove()
        this.#edgePool.delete(id)
      }
    }
  }

  #syncEdgeLabel(pooled: PooledEdge, edge: EdgeGeometry, show: boolean, zoom: number): void {
    const group = pooled.labelGroup
    const title = edge.label ?? ''
    const details = edge.labelLines ?? []
    if (!show || (!title && details.length === 0)) {
      group.setAttribute('visibility', 'hidden')
      return
    }

    const lineHeight = 14
    const maxWidth = Math.max(
      title ? estimateTextWidth(title, EDGE_LABEL_SIZE) : 0,
      ...details.map((line) => estimateTextWidth(line, EDGE_DETAIL_SIZE))
    )
    const boxW = Math.max(36, maxWidth + 14)
    const lineCount = (title ? 1 : 0) + details.length
    const boxH = lineCount * lineHeight + 8

    group.setAttribute('visibility', 'visible')
    group.setAttribute(
      'transform',
      `translate(${edge.labelPosition.x - boxW / 2} ${edge.labelPosition.y - boxH / 2})`
    )

    const strokeWidth = 1 / zoom
    const contentKey = `${this.#themeVersion}|${title}|${details.join('\n')}|${boxW}|${boxH}`
    if (pooled.labelKey === contentKey) {
      const rect = group.firstElementChild as SVGRectElement | null
      if (rect) rect.setAttribute('stroke-width', String(strokeWidth))
      return
    }
    pooled.labelKey = contentKey
    group.textContent = ''

    group.append(
      el('rect', {
        width: boxW,
        height: boxH,
        rx: 5,
        fill: this.#theme.edgeLabelFill,
        stroke: this.#theme.edgeLabelStroke,
        'stroke-width': strokeWidth
      })
    )

    let cursorY = 4 + lineHeight / 2
    if (title) {
      const text = el('text', {
        x: boxW / 2,
        y: cursorY,
        fill: this.#theme.edgeLabelText,
        'font-size': EDGE_LABEL_SIZE,
        'font-weight': 500,
        'font-family': FONT_FAMILY,
        'text-anchor': 'middle',
        'dominant-baseline': 'central'
      })
      text.textContent = title
      group.append(text)
      cursorY += lineHeight
    }
    for (const line of details) {
      const text = el('text', {
        x: boxW / 2,
        y: cursorY,
        fill: this.#theme.edgeLabelDetail,
        'font-size': EDGE_DETAIL_SIZE,
        'font-family': FONT_FAMILY,
        'text-anchor': 'middle',
        'dominant-baseline': 'central'
      })
      text.textContent = line
      group.append(text)
      cursorY += lineHeight
    }
  }

  #renderNodes(frame: FlowFrame): void {
    const { zoom } = frame.viewport
    const hasFocus = frame.draggingIds.size === 0 && frame.focusedNodeIds.size > 0
    const showLabels = NODE_LABEL_SIZE * zoom >= MIN_LABEL_PIXELS
    const showDetails = zoom >= DETAIL_ZOOM
    const singleSelected = frame.selection.size === 1
    const hoveredNode =
      frame.hover?.kind === 'node'
        ? frame.hover.id
        : frame.hover?.kind === 'port'
          ? frame.hover.node
          : null
    const visibleIds = new Set<string>()

    for (const node of frame.nodes) {
      visibleIds.add(node.id)
      const definition = this.#nodeTypes.get(node.type)
      const shapeKind = definition?.shape ?? 'rect'
      const isSelected = frame.selection.has(node.id)
      const isHovered = hoveredNode === node.id
      const isFocused = frame.focusedNodeIds.has(node.id)

      let pooled = this.#nodePool.get(node.id)
      if (!pooled) {
        const group = el('g', { 'data-node-id': node.id })
        const shape = buildNodeShape(node, shapeKind)
        const label = el('text', {
          fill: this.#theme.label,
          'font-size': NODE_LABEL_SIZE,
          'font-weight': 500,
          'font-family': FONT_FAMILY,
          'text-anchor': 'middle',
          'dominant-baseline': 'central'
        })
        const ports = el('g', { 'data-part': 'ports' })
        const handles = el('g', { 'data-part': 'handles' })
        const badge = el('g', { 'data-part': 'badge' })
        badge.append(
          el('rect', {
            height: BADGE_HEIGHT,
            rx: BADGE_HEIGHT / 2,
            fill: this.#theme.edgeLabelFill,
            'stroke-width': 1
          }),
          el('text', {
            'font-size': BADGE_SIZE,
            'font-weight': 500,
            'font-family': FONT_FAMILY,
            'text-anchor': 'middle',
            'dominant-baseline': 'central'
          })
        )
        group.append(shape, label, badge, ports, handles)
        this.#nodesLayer.append(group)
        pooled = {
          group,
          shape,
          shapeKind,
          label,
          badge,
          ports,
          portsKey: '',
          handles,
          handlesKey: ''
        }
        this.#nodePool.set(node.id, pooled)
      } else if (pooled.shapeKind !== shapeKind) {
        const replacement = buildNodeShape(node, shapeKind)
        pooled.shape.replaceWith(replacement)
        pooled.shape = replacement
        pooled.shapeKind = shapeKind
      }

      setAttrs(pooled.group, {
        transform: `translate(${node.position.x} ${node.position.y})`,
        opacity: hasFocus && !isFocused ? 0.35 : 1
      })
      // Inside an image the nodes are presentational, so they are neither buttons nor named.
      if (frame.interactive) {
        setAttrs(pooled.group, { role: 'button', 'aria-label': node.label })
      } else {
        pooled.group.removeAttribute('role')
        pooled.group.removeAttribute('aria-label')
      }

      this.#updateNodeShape(pooled.shape, node, shapeKind, isSelected, isHovered, zoom)
      this.#updateBadge(pooled.badge, node, showLabels, zoom)

      if (showLabels) {
        setAttrs(pooled.label, {
          x: node.width / 2,
          y: node.height / 2,
          visibility: 'visible'
        })
        if (pooled.label.textContent !== node.label) pooled.label.textContent = node.label
      } else {
        pooled.label.setAttribute('visibility', 'hidden')
      }

      // Ports on hovered or selected nodes (rebuilt only when visibility, geometry, zoom or theme changed).
      const activePorts =
        showDetails && (isHovered || isSelected) ? (node.ports ?? definition?.ports ?? []) : null
      const portsKey = activePorts
        ? `${this.#themeVersion}|${zoom}|${node.width}|${node.height}|${activePorts.map((p) => `${p.id}:${p.x},${p.y}`).join(';')}`
        : ''
      if (pooled.portsKey !== portsKey) {
        pooled.portsKey = portsKey
        pooled.ports.textContent = ''
        if (activePorts) {
          const radius = PORT_RADIUS / zoom
          for (const port of activePorts) {
            pooled.ports.append(
              el('circle', {
                cx: port.x * node.width,
                cy: port.y * node.height,
                r: radius,
                fill: this.#theme.port,
                stroke: this.#theme.portStroke,
                'stroke-width': 1.5 / zoom
              })
            )
          }
        }
      }

      // 8 resize handles when single-selected and editable.
      const showHandles =
        showDetails &&
        frame.showResizeHandles &&
        singleSelected &&
        isSelected &&
        node.resizable !== false
      const handlesKey = showHandles
        ? `${this.#themeVersion}|${zoom}|${node.width}|${node.height}`
        : ''
      if (pooled.handlesKey !== handlesKey) {
        pooled.handlesKey = handlesKey
        pooled.handles.textContent = ''
        if (showHandles) {
          const size = RESIZE_HANDLE_SIZE / zoom
          const half = size / 2
          for (const { point } of resizeHandlePoints(node)) {
            pooled.handles.append(
              el('rect', {
                x: point.x - node.position.x - half,
                y: point.y - node.position.y - half,
                width: size,
                height: size,
                fill: this.#theme.handle,
                stroke: this.#theme.handleStroke,
                'stroke-width': 1.5 / zoom
              })
            )
          }
        }
      }
    }

    for (const [id, pooled] of this.#nodePool) {
      if (!visibleIds.has(id)) {
        pooled.group.remove()
        this.#nodePool.delete(id)
      }
    }
  }

  #updateNodeShape(
    shape: SVGElement,
    node: FlowNode,
    kind: NodeShape,
    isSelected: boolean,
    isHovered: boolean,
    zoom: number
  ): void {
    const fill = this.#theme.nodeFillByType[node.type] ?? this.#theme.nodeFill
    const accent = node.appearance?.accent
    const stroke = isSelected
      ? this.#theme.selection
      : isHovered
        ? this.#theme.nodeHover
        : accent
          ? this.#theme.accent[accent]
          : this.#theme.nodeStroke
    const strokeWidth = (isSelected ? 2 : isHovered ? 1.5 : 1) / zoom
    const dashed = node.appearance?.stroke === 'dashed'

    if (kind === 'diamond') {
      const { width, height } = node
      setAttrs(shape, {
        points: `${width / 2},0 ${width},${height / 2} ${width / 2},${height} 0,${height / 2}`,
        fill,
        stroke,
        'stroke-width': strokeWidth
      })
    } else if (kind === 'circle') {
      const r = Math.min(node.width, node.height) / 2
      setAttrs(shape, {
        cx: node.width / 2,
        cy: node.height / 2,
        r,
        fill,
        stroke,
        'stroke-width': strokeWidth
      })
    } else {
      const rx = kind === 'pill' ? node.height / 2 : kind === 'rounded' ? 8 : 0
      setAttrs(shape, {
        width: node.width,
        height: node.height,
        rx,
        ry: rx,
        fill,
        stroke,
        'stroke-width': strokeWidth
      })
    }
    // Dashes live in node-local units too, so like the stroke width they are divided to stay constant on screen.
    if (dashed) shape.setAttribute('stroke-dasharray', `${4 / zoom} ${3 / zoom}`)
    else shape.removeAttribute('stroke-dasharray')
  }

  /** A short annotation straddling the node's top-right corner, bordered and lettered in its accent. */
  #updateBadge(badge: SVGGElement, node: FlowNode, show: boolean, zoom: number): void {
    const text = node.appearance?.badge
    if (!text || !show) {
      badge.setAttribute('visibility', 'hidden')
      return
    }
    const width = estimateBadgeWidth(text)
    const color = node.appearance?.accent
      ? this.#theme.accent[node.appearance.accent]
      : this.#theme.label
    const [rect, label] = badge.children
    setAttrs(badge, { visibility: 'visible' })
    setAttrs(rect, {
      x: node.width - width,
      y: -BADGE_HEIGHT / 2,
      width,
      stroke: color,
      'stroke-width': 1 / zoom
    })
    setAttrs(label, { x: node.width - width / 2, y: 0, fill: color })
    if (label.textContent !== text) label.textContent = text
  }

  #renderOverlay(frame: FlowFrame): void {
    this.#overlayLayer.textContent = ''

    const guides = frame.overlay.guides
    if (guides) {
      for (const guide of guides) {
        const a =
          guide.axis === 'x'
            ? worldToScreen(frame.viewport, { x: guide.coord, y: guide.start })
            : worldToScreen(frame.viewport, { x: guide.start, y: guide.coord })
        const b =
          guide.axis === 'x'
            ? worldToScreen(frame.viewport, { x: guide.coord, y: guide.end })
            : worldToScreen(frame.viewport, { x: guide.end, y: guide.coord })
        this.#overlayLayer.append(
          el('line', {
            x1: a.x,
            y1: a.y,
            x2: b.x,
            y2: b.y,
            stroke: this.#theme.guide,
            'stroke-width': 1,
            'stroke-dasharray': '4 4'
          })
        )
      }
    }

    if (frame.overlay.marquee) {
      const { x, y, width, height } = frame.overlay.marquee
      this.#overlayLayer.append(
        el('rect', {
          x,
          y,
          width,
          height,
          fill: this.#theme.marqueeFill,
          stroke: this.#theme.marquee,
          'stroke-width': 1
        })
      )
    }

    if (frame.overlay.connecting) {
      const from = worldToScreen(frame.viewport, frame.overlay.connecting.from)
      const to = worldToScreen(frame.viewport, frame.overlay.connecting.to)
      this.#overlayLayer.append(
        el('line', {
          x1: from.x,
          y1: from.y,
          x2: to.x,
          y2: to.y,
          stroke: this.#theme.selection,
          'stroke-width': 2,
          'stroke-dasharray': '6 4'
        }),
        el('circle', { cx: to.x, cy: to.y, r: 4, fill: this.#theme.selection })
      )
    }
  }
}
