#!/usr/bin/env node
// Rolls @auxer/flow's subpath declaration trees (in node_modules/.cache/dts) into single,
// self-contained .d.ts entry files in dist/ so published tarballs contain zero internal type files.
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import { Extractor, ExtractorConfig } from '@microsoft/api-extractor'

const ROOT = resolve(import.meta.dirname, '..')
const FLOW_DIR = join(ROOT, 'packages', 'flow')
const CACHE_DIR = join(FLOW_DIR, '.dts-cache')

export const FLOW_ENTRIES = [
  {
    name: 'index',
    dtsSource: 'index.d.ts',
    dtsOut: 'dist/index.d.ts',
    reportFile: 'flow.api.md'
  },
  {
    name: 'layout',
    dtsSource: 'layout/index.d.ts',
    dtsOut: 'dist/layout.d.ts',
    reportFile: 'flow-layout.api.md'
  },
  {
    name: 'renderer',
    dtsSource: 'renderer/index.d.ts',
    dtsOut: 'dist/renderer.d.ts',
    reportFile: 'flow-renderer.api.md'
  },
  {
    name: 'state-machine',
    dtsSource: 'adapters/index.d.ts',
    dtsOut: 'dist/state-machine.d.ts',
    reportFile: 'flow-state-machine.api.md'
  },
  {
    name: 'testing',
    dtsSource: 'testing.d.ts',
    dtsOut: 'dist/testing.d.ts',
    reportFile: null
  }
]

export function runFlowExtractor({ report = false, local = false } = {}) {
  const reportTemp = join(FLOW_DIR, 'node_modules', '.cache', 'api-extractor')
  mkdirSync(reportTemp, { recursive: true })

  let failed = false
  for (const entry of FLOW_ENTRIES) {
    const enableReport = report && entry.reportFile !== null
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
        apiReport: enableReport
          ? {
              enabled: true,
              reportFileName: entry.reportFile,
              reportFolder: join(ROOT, 'api'),
              reportTempFolder: reportTemp
            }
          : { enabled: false },
        docModel: { enabled: false },
        tsdocMetadata: { enabled: false },
        dtsRollup: report
          ? { enabled: false }
          : {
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
      localBuild: local,
      showVerboseMessages: false
    })

    if (!result.succeeded) {
      failed = true
      console.error(
        `✖ @auxer/flow (${entry.name}) failed with ${result.errorCount} error(s), ${result.warningCount} warning(s)`
      )
    } else if (report && enableReport) {
      console.log(`✓ api/${entry.reportFile}`)
    } else if (!report) {
      console.log(`✓ packages/flow/${entry.dtsOut}`)
    }
  }
  return !failed
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (!runFlowExtractor({ report: false, local: true })) process.exit(1)
}
