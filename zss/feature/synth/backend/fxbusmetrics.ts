import type { LEVEL_STABILITY_METRICS } from 'zss/feature/synth/backend/levelstabilitymetrics'

const SILENT_DB = -120

/** Solo FX scenarios used for wet-lift diagnosis (filter: fxmatrix, exclude dry/stacks). */
export const FX_BUS_SOLO_SCENARIO_SUFFIXES = [
  'fxmatrix-fc',
  'fxmatrix-echo',
  'fxmatrix-reverb',
  'fxmatrix-autofilter',
  'fxmatrix-distort',
  'fxmatrix-autowah',
  'fxmatrix-phaser',
  'fxmatrix-vibrato',
] as const

export type FX_BUS_METRICS = {
  scenarioId: string
  overallrmsdb: number
  /** vs fxmatrix-dry overall RMS (proxy for insert audibility). */
  rmsliftvsdrydb: number
  /** Serial mix RMS (same as overall RMS; additive orthogonal split does not apply). */
  estimatedwetrmsdb: number
  wetdryratioDb: number
}

function lineartodb(value: number): number {
  return value > 0 ? 20 * Math.log10(value) : SILENT_DB
}

function dbtolinear(db: number): number {
  return Math.pow(10, db / 20)
}

export function estimatewetfrommix(
  outrmsdb: number,
  dryrmsdb: number,
): { estimatedwetrmsdb: number; wetdryratioDb: number } {
  const outlin = dbtolinear(outrmsdb)
  const drylin = dbtolinear(dryrmsdb)
  const estimatedwetrmsdb = lineartodb(outlin)
  const wetdryratioDb =
    drylin > 1e-8 && outlin > 1e-8 ? lineartodb(outlin / drylin) : SILENT_DB
  return { estimatedwetrmsdb, wetdryratioDb }
}

export function computefxbusmetrics(
  scenarioId: string,
  metrics: LEVEL_STABILITY_METRICS,
  drymetrics: LEVEL_STABILITY_METRICS,
): FX_BUS_METRICS {
  const { estimatedwetrmsdb, wetdryratioDb } = estimatewetfrommix(
    metrics.overallrmsdb,
    drymetrics.overallrmsdb,
  )
  return {
    scenarioId,
    overallrmsdb: metrics.overallrmsdb,
    rmsliftvsdrydb: metrics.overallrmsdb - drymetrics.overallrmsdb,
    estimatedwetrmsdb,
    wetdryratioDb,
  }
}

export function isfxbussoloscenario(id: string): boolean {
  return (FX_BUS_SOLO_SCENARIO_SUFFIXES as readonly string[]).includes(id)
}

export function formatfxbusmetricsline(row: FX_BUS_METRICS): string {
  const lift = row.rmsliftvsdrydb
  const liftsign = lift >= 0 ? '+' : ''
  return [
    row.scenarioId.padEnd(28),
    `rms ${row.overallrmsdb.toFixed(1)} dBFS`,
    `lift ${liftsign}${lift.toFixed(1)} dB`,
    `mix ${row.estimatedwetrmsdb.toFixed(1)} dBFS`,
    `mix/dry ${row.wetdryratioDb.toFixed(1)} dB`,
  ].join('  ')
}
