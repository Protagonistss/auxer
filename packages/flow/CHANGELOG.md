# @auxer/flow

## 0.1.1

### Patch Changes

- 6546ca7: Upgrade layered auto-layout and edge routing to eliminate edge-node and track collisions:
  
  - Add dual-sided `CorridorAllocator` with interval packing, label-vs-label and line-vs-label collision avoidance, and shortest-span-innermost arch nesting.
  - Route cross-rank forward skip edges (`skipEdges`) and feedback loops through collision-free corridors, adapt `TB` inter-rank and sibling spacing for edge labels, and support orthogonal multi-source convergence.
  - Add `alt` side port to `stateNodeType` and wire corridor-routed state-machine transitions orthogonally without duplicate multi-source labels.
  - Upgrade `FlowStore` and `orthogonalRouter` / `bezierRouter` with spatially ordered fan-out/fan-in lane offsets and fast local obstacle avoidance (`<= 2000` nodes).
