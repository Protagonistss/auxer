import { bezierRouter } from './bezier'
import { busRouter } from './bus'
import { orthogonalRouter } from './orthogonal'
import { straightRouter } from './straight'
import type { EdgeRouterFn } from './types'

export const defaultEdgeRouters: Readonly<Record<string, EdgeRouterFn>> = {
  straight: straightRouter,
  bezier: bezierRouter,
  orthogonal: orthogonalRouter,
  bus: busRouter
}

/**
 * Registry of named edge routing algorithms, mirroring `NodeTypeRegistry`.
 * Applications can register custom routers (e.g. obstacle-avoiding A* or domain-specific arcs)
 * without modifying `@auxer/core`.
 */
export class EdgeRouterRegistry {
  readonly #routers = new Map<string, EdgeRouterFn>()

  constructor(entries: Readonly<Record<string, EdgeRouterFn>> = defaultEdgeRouters) {
    for (const [name, fn] of Object.entries(entries)) this.register(name, fn)
  }

  register(name: string, fn: EdgeRouterFn): void {
    this.#routers.set(name, fn)
  }

  get(name: string): EdgeRouterFn | undefined {
    return this.#routers.get(name)
  }

  list(): string[] {
    return [...this.#routers.keys()]
  }
}
