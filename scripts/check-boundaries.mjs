#!/usr/bin/env node
// The layering rules of docs/design/architecture.md, as an executable check: `pnpm boundaries`.
// Imports are the only way a layer can reach another one, so checking imports is enough.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, posix, relative, resolve, sep } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const FLOW_SRC = 'packages/flow/src'
const CORE_BARREL = `${FLOW_SRC}/core.ts`
/** The `@auxer/flow/testing` entry is public API as well, so tests may use its fixtures. */
const TESTING_ENTRY = `${FLOW_SRC}/testing.ts`
const FLOW_ENTRY = `${FLOW_SRC}/index.ts`
const PLUGINS = [`${FLOW_SRC}/layout/`, `${FLOW_SRC}/renderer/`]
const ADAPTERS = `${FLOW_SRC}/adapters/`
const LAYOUT_BARREL = `${FLOW_SRC}/layout/index.ts`
const EXTENSIONS = ['.ts', '.mts', '.vue']

/** Each layer: which files it covers, which bare imports it may use (type-only imports count), and
 * which relative targets it may reach. Anything not allowed is a violation. */
const layers = [
  {
    name: 'L0 core',
    includes: (file) =>
      under(file, `${FLOW_SRC}/`) &&
      !PLUGINS.some((dir) => under(file, dir)) &&
      !under(file, ADAPTERS) &&
      file !== FLOW_ENTRY,
    packages: [],
    // The core knows nothing about the plugins, the adapters or the entry that assembles them.
    reaches: (_file, target) =>
      !PLUGINS.some((dir) => under(target, dir)) &&
      !under(target, ADAPTERS) &&
      target !== FLOW_ENTRY &&
      target !== CORE_BARREL
  },
  {
    name: 'L1 plugins (layout, renderer)',
    includes: (file) => PLUGINS.some((dir) => under(file, dir)),
    packages: [],
    // Plugins see the core through its barrel only, and never each other; their tests may use the
    // public testing fixtures.
    reaches: (file, target, isTest) =>
      inSamePlugin(file, target) || target === CORE_BARREL || (isTest && target === TESTING_ENTRY)
  },
  {
    name: 'L1 adapters (state machine)',
    includes: (file) => under(file, ADAPTERS),
    packages: [],
    // Adapters compose the core and the layout engine through their barrels.
    reaches: (file, target) =>
      (under(file, ADAPTERS) && under(target, ADAPTERS)) ||
      target === CORE_BARREL ||
      target === LAYOUT_BARREL
  },
  {
    name: 'L2 binding (flow-vue)',
    includes: (file) => under(file, 'packages/flow-vue/src/'),
    packages: ['vue', '@auxer/flow', '@atlaskit/pragmatic-drag-and-drop'],
    reaches: () => true
  }
]

const violations = []
let checked = 0

for (const file of walk(join(ROOT, 'packages'))) {
  if (!EXTENSIONS.includes(posix.extname(file))) continue
  const layer = layers.find((candidate) => candidate.includes(file))
  if (!layer) continue
  checked++

  const source = stripComments(readFileSync(join(ROOT, file), 'utf8'))
  const isTest = /(?:^|\/)__tests__\/|\.(?:spec|test)\.[cm]?ts$/.test(file)

  for (const { specifier, index } of importsOf(source)) {
    const line = source.slice(0, index).split('\n').length
    const target = resolveRelative(file, specifier)
    if (target) {
      if (!layer.reaches(file, target, isTest)) {
        violations.push(
          `${file}:${line}  ${layer.name} may not reach ${target} (via '${specifier}')`
        )
      }
      continue
    }
    // Tests may use the test runner; everything else must stay inside the layer's dependency list.
    if (isTest) continue
    const name = packageName(specifier)
    if (name !== undefined && !layer.packages.includes(name)) {
      const allowed = layer.packages.length > 0 ? layer.packages.join(', ') : 'nothing'
      violations.push(
        `${file}:${line}  ${layer.name} may not depend on '${name}' (allowed: ${allowed})`
      )
    }
  }
}

if (violations.length > 0) {
  console.error(`✖ ${violations.length} layering violation(s):\n`)
  for (const violation of violations) console.error(`  ${violation}`)
  console.error('\nSee docs/design/architecture.md.')
  process.exit(1)
}
console.log(`✓ Layering rules hold (${checked} files checked)`)

function under(file, dir) {
  return file === dir || file.startsWith(dir)
}

function inSamePlugin(a, b) {
  return PLUGINS.some((dir) => under(a, dir) && under(b, dir))
}

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(full)
    else yield relative(ROOT, full).split(sep).join('/')
  }
}

/** Blanks comments while keeping every character index and line, so examples in JSDoc are not
 * mistaken for imports and reported line numbers stay right. */
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replaceAll(/[^\n]/g, ' '))
    .replace(/(^|\n)([ \t]*)\/\/[^\n]*/g, (_match, newline, indent) => `${newline}${indent}`)
}

function* importsOf(source) {
  const patterns = [
    /\bfrom\s+['"]([^'"]+)['"]/g,
    /\bimport\s+['"]([^'"]+)['"]/g,
    /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g
  ]
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) yield { specifier: match[1], index: match.index }
  }
}

/** Resolves a relative specifier to a repo-relative file, or returns undefined for bare specifiers. */
function resolveRelative(file, specifier) {
  if (!specifier.startsWith('.')) return undefined
  const base = posix.normalize(posix.join(posix.dirname(file), specifier))
  const candidates = [
    base,
    ...EXTENSIONS.map((ext) => base + ext),
    ...EXTENSIONS.map((ext) => `${base}/index${ext}`)
  ]
  return candidates.find((candidate) => isFile(join(ROOT, candidate))) ?? base
}

function isFile(path) {
  return statSync(path, { throwIfNoEntry: false })?.isFile() ?? false
}

function packageName(specifier) {
  const parts = specifier.split('/')
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]
}
