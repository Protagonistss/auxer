import { worldToScreen, type FlowFrame, type Point } from '@auxer/core'

import type { CanvasTheme } from '../theme'

export const drawOverlayLayer = (
  ctx: CanvasRenderingContext2D,
  frame: FlowFrame,
  theme: CanvasTheme
): void => {
  const guides = frame.overlay.guides
  if (guides && guides.length > 0) {
    ctx.save()
    ctx.setLineDash([4, 4])
    ctx.lineWidth = 1
    ctx.strokeStyle = theme.guide
    ctx.beginPath()
    for (const guide of guides) {
      if (guide.axis === 'x') {
        const a = worldToScreen(frame.viewport, { x: guide.coord, y: guide.start })
        const b = worldToScreen(frame.viewport, { x: guide.coord, y: guide.end })
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
      } else {
        const a = worldToScreen(frame.viewport, { x: guide.start, y: guide.coord })
        const b = worldToScreen(frame.viewport, { x: guide.end, y: guide.coord })
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
      }
    }
    ctx.stroke()
    ctx.restore()
  }

  if (frame.overlay.marquee) {
    const { x, y, width, height } = frame.overlay.marquee
    ctx.fillStyle = theme.marqueeFill
    ctx.fillRect(x, y, width, height)
    ctx.lineWidth = 1
    ctx.strokeStyle = theme.marquee
    ctx.strokeRect(x, y, width, height)
  }

  if (frame.overlay.connecting) {
    const from: Point = worldToScreen(frame.viewport, frame.overlay.connecting.from)
    const to: Point = worldToScreen(frame.viewport, frame.overlay.connecting.to)
    ctx.setLineDash([6, 4])
    ctx.lineWidth = 2
    ctx.strokeStyle = theme.selection
    ctx.beginPath()
    ctx.moveTo(from.x, from.y)
    ctx.lineTo(to.x, to.y)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.beginPath()
    ctx.arc(to.x, to.y, 4, 0, Math.PI * 2)
    ctx.fillStyle = theme.selection
    ctx.fill()
  }
}
