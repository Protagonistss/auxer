#!/usr/bin/env node
// Verifies built packages as real consumers will install them:
//   1. `publint --strict` validates package.json exports, types and ESM rules.
//   2. `attw --pack --profile esm-only` packs a real tarball and validates type resolution across
//      node16, nodenext and bundler.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const PACKAGES = [
  { rel: 'packages/flow', attwArgs: [] },
  { rel: 'packages/flow-vue', attwArgs: ['--exclude-entrypoints', './style.css'] }
]

const bin = (name) =>
  join(ROOT, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name)

const runBin = (name, args, cwd) => {
  if (process.platform === 'win32') {
    execFileSync('cmd.exe', ['/c', bin(name), ...args], { cwd, stdio: 'inherit' })
  } else {
    execFileSync(bin(name), args, { cwd, stdio: 'inherit' })
  }
}

for (const { rel, attwArgs } of PACKAGES) {
  const dir = join(ROOT, rel)
  console.log(`\n▸ Checking ${rel} with publint`)
  runBin('publint', ['--strict'], dir)

  console.log(`\n▸ Checking ${rel} with @arethetypeswrong/cli (attw --pack)`)
  const packDir = mkdtempSync(join(tmpdir(), 'auxer-pack-'))
  try {
    const tarball = execFileSync(
      process.platform === 'win32' ? 'cmd.exe' : 'pnpm',
      process.platform === 'win32'
        ? ['/c', 'pnpm', 'pack', '--pack-destination', packDir]
        : ['pack', '--pack-destination', packDir],
      { cwd: dir, encoding: 'utf8' }
    )
      .trim()
      .split(/\r?\n/)
      .at(-1)
      ?.trim()

    if (!tarball) throw new Error(`pnpm pack did not output a tarball path for ${rel}`)
    runBin('attw', [tarball, '--profile', 'esm-only', ...attwArgs], ROOT)
  } finally {
    rmSync(packDir, { recursive: true, force: true })
  }
}

console.log('\n✓ All packages passed publint and attw checks')
