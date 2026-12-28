#!/usr/bin/env node
// Rolls @auxer/flow's subpath declaration trees (in .dts-cache) into single, self-contained .d.ts
// entry files in dist/ so published tarballs contain zero internal type files.
import { join, resolve } from 'node:path'

import { Extractor, ExtractorConfig } from '@microsoft/api-extractor'

const ROOT = resolve(import.meta.dirname, '..')
const FLOW_DIR = join(ROOT, 'packages', 'flow')
const CACHE_DIR = join(FLOW_DIR, '.dts-cache')

const FLOW_ENTRIES = [
  { name: 'index', dtsSource: 'index.d.ts', dtsOut: 'dist/index.d.ts' },
  { name: 'layout', dtsSource: 'layout/index.d.ts', dtsOut: 'dist/layout.d.ts' },
  { name: 'renderer', dtsSource: 'renderer/index.d.ts', dtsOut: 'dist/renderer.d.ts' },
  {
    name: 'state-machine',
    dtsSource: 'adapters/index.d.ts',
    dtsOut: 'dist/state-machine.d.ts'
  },
  { name: 'testing', dtsSource: 'testing.d.ts', dtsOut: 'dist/testing.d.ts' }
]

let failed = false
for (const entry of FLOW_ENTRIES) {
  const config = ExtractorConfig.prepare({
    configObject: {
      projectFolder: FLOW_DIR,
      mainEntryPointFilePath: join(CACHE_DIR, entry.dtsSource),
      bundledPackages: [],
      newlineKind: 'lf',
      compiler: {
        overrideTsconfig: {
          compilerOptions: {
            module: 'esnext',
            target: 'es2023',
            moduleResolution: 'bundler',
            lib: ['ES2023', 'DOM', 'DOM.Iterable'],
            strict: true,
            skipLibCheck: true,
            types: [],
            customConditions: []
          }
        }
      },
      apiReport: { enabled: false },
      docModel: { enabled: false },
      tsdocMetadata: { enabled: false },
      dtsRollup: {
        enabled: true,
        untrimmedFilePath: join(FLOW_DIR, entry.dtsOut)
      },
      messages: {
        extractorMessageReporting: {
          'ae-missing-release-tag': { logLevel: 'none' }
        }
      }
    },
    configObjectFullPath: undefined,
    packageJsonFullPath: join(FLOW_DIR, 'package.json')
  })

  const result = Extractor.invoke(config, {
    localBuild: true,
    showVerboseMessages: false
  })

  if (!result.succeeded) {
    failed = true
    console.error(
      `✖ @auxer/flow (${entry.name}) failed with ${result.errorCount} error(s), ${result.warningCount} warning(s)`
    )
  } else {
    console.log(`✓ packages/flow/${entry.dtsOut}`)
  }
}

if (failed) process.exit(1)
