#!/usr/bin/env node
// Runs `changeset publish`, pushes any newly created git tags, and creates a lockstep GitHub
// Release (`v<version>`) when running in GitHub Actions with `GITHUB_TOKEN`.
//
// Why not rely solely on changesets/action's built-in GitHub Release creation?
// `@changesets/cli` v3 changed its terminal output format, so `changesets/action@v1` may fail to
// parse new tags from stdout and silently skip creating tags/releases on GitHub.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')

const run = (cmd, args, options = {}) =>
  execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', ...options })

const runBin = (name, args) => {
  const bin = join(
    ROOT,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? `${name}.cmd` : name
  )
  if (process.platform === 'win32') {
    execFileSync('cmd.exe', ['/c', bin, ...args], { cwd: ROOT, stdio: 'inherit' })
  } else {
    execFileSync(bin, args, { cwd: ROOT, stdio: 'inherit' })
  }
}

const listTags = () =>
  new Set(
    run('git', ['tag', '--list'])
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
  )

const extractChangelogSection = (file, version) => {
  if (!existsSync(file)) return ''
  const content = readFileSync(file, 'utf8')
  const escaped = version.replaceAll('.', '\\.')
  const match = content.match(new RegExp(`^## ${escaped}\\r?\\n([\\s\\S]*?)(?=^## |\\Z)`, 'm'))
  return match?.[1]?.trim() ?? ''
}

const tagsBefore = listTags()
runBin('changeset', ['publish'])
const tagsAfter = listTags()

const newTags = [...tagsAfter].filter((tag) => !tagsBefore.has(tag))
if (newTags.length === 0) {
  console.log('No new package tags created.')
  process.exit(0)
}

console.log(`Pushing new git tags: ${newTags.join(', ')}`)
run('git', ['push', 'origin', ...newTags], { stdio: 'inherit' })

if (!process.env.GITHUB_TOKEN) {
  console.log('Skipping GitHub Release creation (GITHUB_TOKEN not set).')
  process.exit(0)
}

const flowPkg = JSON.parse(readFileSync(join(ROOT, 'packages/flow/package.json'), 'utf8'))
const flowVuePkg = JSON.parse(readFileSync(join(ROOT, 'packages/flow-vue/package.json'), 'utf8'))
const version = flowPkg.version
const releaseTag = `v${version}`

const flowNotes = extractChangelogSection(join(ROOT, 'packages/flow/CHANGELOG.md'), version)
const flowVueNotes = extractChangelogSection(join(ROOT, 'packages/flow-vue/CHANGELOG.md'), version)

const sections = [
  '## Published Packages',
  `- [\`@auxer/flow@${flowPkg.version}\`](https://www.npmjs.com/package/@auxer/flow)`,
  `- [\`@auxer/flow-vue@${flowVuePkg.version}\`](https://www.npmjs.com/package/@auxer/flow-vue)`
]
if (flowNotes) sections.push('\n## @auxer/flow\n' + flowNotes)
if (flowVueNotes) sections.push('\n## @auxer/flow-vue\n' + flowVueNotes)

const existing = (() => {
  try {
    run('gh', ['release', 'view', releaseTag])
    return true
  } catch {
    return false
  }
})()

if (!existing) {
  console.log(`Creating GitHub Release ${releaseTag}...`)
  run(
    'gh',
    ['release', 'create', releaseTag, '--title', releaseTag, '--notes', sections.join('\n')],
    {
      stdio: 'inherit'
    }
  )
}
