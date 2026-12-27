import type { EdgeRouterFn } from './types'

export const straightRouter: EdgeRouterFn = ({ source, target }) => {
  const start = source.point
  const end = target.point
  return {
    kind: 'line',
    control1: null,
    control2: null,
    points: [start, end],
    labelPosition: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
    endAngle: Math.atan2(end.y - start.y, end.x - start.x),
    cornerRadius: 0
  }
}
