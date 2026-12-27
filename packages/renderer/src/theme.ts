export interface CanvasTheme {
  background: string
  grid: string
  /** Fill of the node body. `nodeFillByType` wins when it has an entry for the node type. */
  nodeFill: string
  nodeFillByType: Readonly<Record<string, string>>
  nodeStroke: string
  nodeHover: string
  label: string
  edge: string
  edgeActive: string
  selection: string
  port: string
  portStroke: string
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
  label: 'rgb(0 0 0 / 82%)',
  edge: 'rgb(128 128 128 / 55%)',
  edgeActive: '#18a058',
  selection: '#18a058',
  port: '#ffffff',
  portStroke: '#18a058',
  marquee: 'rgb(24 160 88 / 80%)',
  marqueeFill: 'rgb(24 160 88 / 8%)'
}
