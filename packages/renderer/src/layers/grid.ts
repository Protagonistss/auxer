import type { FlowFrame } from '@auxer/core'

import { niceStep } from '../grid'
import { GRID_PIXELS } from '../lod'
import type { CanvasTheme } from '../theme'

export const drawGridLayer = (
  ctx: CanvasRenderingContext2D,
  frame: FlowFrame,
  theme: CanvasTheme
): void => {
  const step = niceStep(GRID_PIXELS / frame.viewport.zoom)
  const left = -frame.viewport.x / frame.viewport.zoom
  const top = -frame.viewport.y / frame.viewport.zoom
  const right = left + frame.size.width / frame.viewport.zoom
  const bottom = top + frame.size.height / frame.viewport.zoom
  const firstX = Math.floor(left / step) * step
  const firstY = Math.floor(top / step) * step

  ctx.beginPath()
  for (let gridX = firstX; gridX <= right; gridX += step) {
    ctx.moveTo(gridX, top)
    ctx.lineTo(gridX, bottom)
  }
  for (let gridY = firstY; gridY <= bottom; gridY += step) {
    ctx.moveTo(left, gridY)
    ctx.lineTo(right, gridY)
  }
  ctx.lineWidth = 1 / frame.viewport.zoom
  ctx.strokeStyle = theme.grid
  ctx.stroke()
}
