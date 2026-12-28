#!/usr/bin/env node
// The public API of each publishable package, as a reviewable report.
//
//   pnpm api         rewrite the reports in api/ after an intentional API change, then review and commit
//   pnpm api:check   CI: fail when the API changed and the report was not updated
//
// The same pass rolls each entry's type declarations into the single file the published package
// ships. Both use @microsoft/api-extractor with the committed api-extractor.json of each package;
// run `pnpm build` first, it analyzes the build output.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const PACKAGES = ['flow', 'flow-vue']
const local = process.argv.includes('--local')
// Run the JS entry with this Node, not the `.cmd` shim, which Node's execFileSync cannot start on Windows.
const API_EXTRACTOR = join(
  dirname(createRequire(import.meta.url).resolve('@microsoft/api-extractor/package.json')),
  'bin',
  'api-extractor'
)

let failed = false
for (const name of PACKAGES) {
  console.log(`\n▸ @auxer/${name}`)
  try {
    execFileSync(
      process.execPath,
      [
        API_EXTRACTOR,
        'run',
        ...(local ? ['--local'] : []),
        '-c',
        `packages/${name}/api-extractor.json`
      ],
      { stdio: 'inherit', cwd: ROOT }
    )
  } catch {
    failed = true
    console.error(
      local
        ? `api-extractor failed for @auxer/${name}`
        : `The public API of @auxer/${name} differs from api/. Run \`pnpm api\`, review the report, and commit it.`
    )
  }
}
if (failed) process.exit(1)
