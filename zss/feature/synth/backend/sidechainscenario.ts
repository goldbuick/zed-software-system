import { findlevelstabilityscenario } from './levelstabilityscenarios'
import type { LEVEL_STABILITY_SCENARIO } from './levelstabilitytypes'

/** Sustained play + bgplay stab — isolates sidechain duck (see duck-bg-stab). */
export const SIDECHAIN_SCENARIO_ID = 'duck-bg-stab'

/** Drum-triggered duck A/B scenarios (kick / clap onset keys). */
export const SIDECHAIN_DRUM_SCENARIO_IDS = [
  'duck-drum-kick',
  'duck-drum-clap',
] as const

export function sidechainabscenario(): LEVEL_STABILITY_SCENARIO {
  const base = findlevelstabilityscenario(SIDECHAIN_SCENARIO_ID)
  if (!base) {
    throw new Error(`missing level stability scenario ${SIDECHAIN_SCENARIO_ID}`)
  }
  return { ...base }
}

export function sidechaindrumscenario(id: string): LEVEL_STABILITY_SCENARIO {
  const base = findlevelstabilityscenario(id)
  if (!base) {
    throw new Error(`missing level stability scenario ${id}`)
  }
  return { ...base }
}
