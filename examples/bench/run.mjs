// Replays the benchmark gestures of the playground in headless Chrome and prints the frame times.
// Usage: node bench/run.mjs [datasets, e.g. 0,1,2] [--gpu] [--uncapped]
//   --gpu      ask for hardware acceleration (headless Chrome rasterises in software by default)
//   --uncapped remove the 60 Hz frame limit, so the frame time is the real cost of a frame
// Serves the built playground itself with `vite preview` unless BASE_URL points at a running one.
/* oxlint-disable no-await-in-loop -- polling a page and running datasets one after another are sequential by nature */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CANDIDATES = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
].filter(Boolean)
const CHROME = CANDIDATES.find((candidate) => existsSync(candidate))
if (!CHROME) throw new Error('No Chrome found; set CHROME=<path to chrome>')

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:4173'
const DATASETS = (process.argv[2] ?? '0,1,2').split(',').map(Number)
const PORT = 9333
const GPU = process.argv.includes('--gpu')
const UNCAPPED = process.argv.includes('--uncapped')

const profile = mkdtempSync(join(tmpdir(), 'auxer-bench-'))

/** Serve `examples/dist` for the duration of the run. */
async function startPreview() {
  if (process.env.BASE_URL) return null
  const vite = new URL('../node_modules/vite/bin/vite.js', import.meta.url)
  const server = spawn(
    process.execPath,
    [fileURLToPath(vite), 'preview', '--port', '4173', '--strictPort'],
    {
      stdio: 'ignore'
    }
  )
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      if ((await fetch('http://localhost:4173/')).ok) return server
    } catch {
      // Not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  server.kill()
  throw new Error('vite preview did not start; run `pnpm --filter examples build` first')
}
const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--window-size=1280,800',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    ...(GPU ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] : []),
    ...(UNCAPPED ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : []),
    'about:blank'
  ],
  { stdio: 'ignore' }
)

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitForChrome() {
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}/json/version`)
      if (response.ok) return
    } catch {
      // Not up yet.
    }
    await sleep(100)
  }
  throw new Error('Chrome did not start')
}

/** Open the playground in a new tab, poll for the benchmark result and return it. */
async function evaluate(dataset) {
  const url = `${BASE_URL}/?bench=1&dataset=${dataset}`
  const opened = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, {
    method: 'PUT'
  })
  const target = await opened.json()
  const socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })

  let nextId = 0
  const pending = new Map()
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id && pending.has(message.id)) pending.get(message.id)(message)
  })
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = ++nextId
      pending.set(id, resolve)
      socket.send(JSON.stringify({ id, method, params }))
    })

  const deadline = Date.now() + 240_000
  while (Date.now() < deadline) {
    const { result } = await send('Runtime.evaluate', {
      expression: `JSON.stringify({ text: document.querySelector('[data-bench]')?.textContent ?? null })`,
      returnByValue: true
    })
    const state = JSON.parse(result.result.value ?? '{}')
    if (state.text) {
      socket.close()
      await fetch(`http://127.0.0.1:${PORT}/json/close/${target.id}`)
      return JSON.parse(state.text)
    }
    await sleep(500)
  }
  throw new Error(`Benchmark for dataset ${dataset} did not finish in time`)
}

const ms = (value) => `${value.toFixed(2)} ms`
const row = (name, frameAvg, frameP95, fps, renderAvg, renderP95) =>
  [
    name.padEnd(10),
    frameAvg.padStart(12),
    frameP95.padStart(12),
    fps.padStart(7),
    renderAvg.padStart(13),
    renderP95.padStart(13)
  ].join('')

let preview = null
try {
  preview = await startPreview()
  await waitForChrome()
  for (const dataset of DATASETS) {
    const result = await evaluate(dataset)
    const { width, height } = result.canvas
    const mode = [GPU ? 'GPU flags' : 'software GL', UNCAPPED ? 'uncapped' : '60 Hz capped'].join(
      ', '
    )
    console.log(
      `\n# dataset ${dataset}: ${result.nodes.toLocaleString()} nodes, ${result.edges.toLocaleString()} edges, ${result.visibleNodes.toLocaleString()} in view, canvas ${width}x${height} @${result.dpr}x (${mode})`
    )
    console.log(row('phase', 'frame avg', 'frame p95', 'fps', 'render avg', 'render p95'))
    for (const [name, phase] of Object.entries(result.phases)) {
      console.log(
        row(
          name,
          ms(phase.avgFrameMs),
          ms(phase.p95FrameMs),
          phase.fps.toFixed(1),
          ms(phase.avgRenderMs),
          ms(phase.p95RenderMs)
        )
      )
    }
    console.log(`idle       ${result.idleFrames} frames drawn in 1.1 s while nothing changed`)
  }
} finally {
  chrome.kill()
  preview?.kill()
  await sleep(500)
  try {
    rmSync(profile, { recursive: true, force: true })
  } catch {
    // The profile is locked while Chrome shuts down; leaving it in the temp dir is harmless.
  }
}
