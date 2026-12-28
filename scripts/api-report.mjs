#!/usr/bin/env node
// Verifies or updates the committed public API reports in api/ for @auxer/flow's subpaths.
//
//   pnpm api         rewrite the reports in api/ after an intentional API change, then review and commit
//   pnpm api:check   CI: fail when the public API changed and the report was not updated
import { runFlowExtractor } from './finalize-dts.mjs'

const local = process.argv.includes('--local')
if (!runFlowExtractor({ report: true, local })) {
  console.error(
    local
      ? 'api-extractor failed for @auxer/flow'
      : 'The public API of @auxer/flow differs from api/. Run `pnpm api`, review the report, and commit it.'
  )
  process.exit(1)
}
