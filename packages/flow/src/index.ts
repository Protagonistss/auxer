/**
 * `@auxer/flow` — Headless flow-chart engine (zero DOM dependencies).
 *
 * Subpath entries:
 * - `@auxer/flow/layout`        Auto-layout engine and Web Worker protocol
 * - `@auxer/flow/renderer`      Canvas 2D & vector SVG renderers and themes
 * - `@auxer/flow/state-machine` State-machine specification adapter
 * - `@auxer/flow/testing`       Deterministic sample & benchmark generators
 */

export {
  FlowStore,
  validateDocument,
  type ApplyLayoutOptions,
  type Change,
  type ChangeType,
  type EdgeInput,
  type EdgePatch,
  type FlowStoreOptions,
  type Hover,
  type Listener,
  type NodeInput,
  type NodePatch,
  type TransactionOptions
} from './store'

export { NodeTypeRegistry, defaultNodeTypes, type NodeTypeRegistryListener } from './node-types'

export {
  EdgeRouterRegistry,
  bezierRouter,
  busRouter,
  defaultEdgeRouters,
  orthogonalRouter,
  straightRouter
} from './geometry/routers'
export {
  computeEdgeGeometry,
  type ComputeEdgeOptions,
  type EdgeGeometry,
  type EdgeRouteContext,
  type EdgeRouteOutput,
  type EdgeRouterFn,
  type PathKind,
  type PortAnchor
} from './geometry/edge'
export { nodeRect, portAnchor } from './geometry/node'

export {
  FlowController,
  type ControllerHost,
  type ControllerOptions,
  type Cursor,
  type EditTarget,
  type GestureState,
  type KeyInfo,
  type Overlay,
  type PointerInfo,
  type Tool,
  type WheelBehavior,
  type WheelInfo
} from './interaction/controller'
export { FlowClipboard, type ClipboardSnapshot } from './interaction/clipboard'
export { hitTest } from './interaction/hitTest'
export type { ResizeHandle } from './interaction/resize'
export type { AlignmentGuide } from './interaction/snap'

export { buildFrame, type FlowFrame, type FrameStats, type FrameView } from './frame'
export { SpatialHashGrid, type SpatialHashGridOptions, type SpatialIndex } from './spatial/grid'
export {
  MAX_ZOOM,
  MIN_ZOOM,
  fitViewport,
  panViewport,
  screenToWorld,
  visibleWorldRect,
  worldToScreen,
  zoomViewport
} from './math/viewport'
export { createId } from './id'

export type {
  Accent,
  BuiltInEdgeRouter,
  EdgeEndpoint,
  EdgeRouter,
  FlowDocument,
  FlowEdge,
  FlowNode,
  NodeAppearance,
  NodeShape,
  NodeTypeDefinition,
  Point,
  PortDefinition,
  PortDirection,
  Rect,
  Size,
  Viewport
} from './types'
