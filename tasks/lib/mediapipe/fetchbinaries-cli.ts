/**
 * Docker / one-shot entry for sidecar fetch.
 * MQ_FETCH_TARGETS=linux-x64 tsx tasks/lib/mediapipe/fetchbinaries-cli.ts [mediapiperoot]
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { fetchmediapipebinaries } from './fetchbinaries'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.resolve(here, '../../../ops/mediapipe')

void fetchmediapipebinaries(root).catch((err: unknown) => {
  console.error(err)
  process.exit(1)
})
