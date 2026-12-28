import type { NodeTypeRegistry } from '../node-types'
import type { FlowDocument, FlowNode, PortDefinition } from '../types'

const portsOf = (
  node: FlowNode,
  nodeTypes: NodeTypeRegistry
): readonly PortDefinition[] | undefined => node.ports ?? nodeTypes.get(node.type)?.ports

/**
 * Validates a `FlowDocument` before loading it into a store, failing fast with an actionable error
 * when the document references unknown node types, duplicate ids or missing ports.
 */
export const validateDocument = (document: FlowDocument, nodeTypes: NodeTypeRegistry): void => {
  if (document.version !== 1) {
    throw new Error(
      `FlowStore.load: unsupported document version "${String((document as { version: unknown }).version)}"`
    )
  }

  const nodeMap = new Map<string, FlowNode>()
  for (let index = 0; index < document.nodes.length; index++) {
    const node = document.nodes[index] as FlowNode
    if (!node.id) {
      throw new Error(`FlowStore.load: nodes[${index}] is missing an id`)
    }
    if (nodeMap.has(node.id)) {
      throw new Error(`FlowStore.load: duplicate node id "${node.id}"`)
    }
    if (!nodeTypes.has(node.type)) {
      throw new Error(
        `FlowStore.load: node "${node.id}" references unknown node type "${node.type}"`
      )
    }
    nodeMap.set(node.id, node)
  }

  const edgeIds = new Set<string>()
  for (let index = 0; index < document.edges.length; index++) {
    const edge = document.edges[index]
    if (!edge) continue
    if (!edge.id) {
      throw new Error(`FlowStore.load: edges[${index}] is missing an id`)
    }
    if (edgeIds.has(edge.id)) {
      throw new Error(`FlowStore.load: duplicate edge id "${edge.id}"`)
    }
    edgeIds.add(edge.id)

    for (const end of ['source', 'target'] as const) {
      const endpoint = edge[end]
      const targetNode = nodeMap.get(endpoint.node)
      if (!targetNode) {
        throw new Error(
          `FlowStore.load: edge "${edge.id}" ${end} references missing node "${endpoint.node}"`
        )
      }
      const ports = portsOf(targetNode, nodeTypes)
      if (!ports?.some((port) => port.id === endpoint.port)) {
        throw new Error(
          `FlowStore.load: edge "${edge.id}" ${end} references missing port "${endpoint.port}" on node "${endpoint.node}"`
        )
      }
    }
  }
}
