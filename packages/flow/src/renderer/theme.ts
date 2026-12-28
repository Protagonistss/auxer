import type { Accent } from '../core'

export interface CanvasTheme {
  background: string
  grid: string
  /** Fill of the node body. `nodeFillByType` wins when it has an entry for the node type. */
  nodeFill: string
  nodeFillByType: Readonly<Record<string, string>>
  nodeStroke: string
  nodeHover: string
  /** Colors of the semantic accents a node border or an edge may carry. */
  accent: Readonly<Record<Accent, string>>
  label: string
  edge: string
  edgeActive: string
  edgeLabelFill: string
  edgeLabelStroke: string
  edgeLabelText: string
  edgeLabelDetail: string
  selection: string
  port: string
  portStroke: string
  handle: string
  handleStroke: string
  guide: string
  marquee: string
  marqueeFill: string
}

export const defaultTheme: CanvasTheme = {
  background: '#f8f9fb',
  grid: 'rgb(0 0 0 / 6%)',
  nodeFill: '#ffffff',
  nodeFillByType: {
    start: '#e8f5ee',
    end: '#fdecec',
    decision: '#fff7e6'
  },
  nodeStroke: 'rgb(0 0 0 / 18%)',
  nodeHover: 'rgb(0 0 0 / 45%)',
  accent: {
    primary: '#18a058',
    warning: '#f0a020',
    danger: '#d03050'
  },
  label: 'rgb(0 0 0 / 82%)',
  edge: 'rgb(128 128 128 / 55%)',
  edgeActive: '#18a058',
  edgeLabelFill: 'rgb(255 255 255 / 92%)',
  edgeLabelStroke: 'rgb(0 0 0 / 14%)',
  edgeLabelText: 'rgb(0 0 0 / 82%)',
  edgeLabelDetail: 'rgb(0 0 0 / 55%)',
  selection: '#18a058',
  port: '#ffffff',
  portStroke: '#18a058',
  handle: '#ffffff',
  handleStroke: '#18a058',
  guide: '#e03177',
  marquee: 'rgb(24 160 88 / 80%)',
  marqueeFill: 'rgb(24 160 88 / 8%)'
}

/** What hosts pass in: anything may be left out, down to a single accent color. */
export type ThemeOverrides = Partial<Omit<CanvasTheme, 'accent'>> & {
  accent?: Partial<Record<Accent, string>>
}

/** Fills the gaps with the defaults, so both renderers always work from a complete theme. */
export const resolveTheme = (overrides?: ThemeOverrides): CanvasTheme => ({
  ...defaultTheme,
  ...overrides,
  nodeFillByType: { ...defaultTheme.nodeFillByType, ...overrides?.nodeFillByType },
  accent: { ...defaultTheme.accent, ...overrides?.accent }
})
