import { analyzelevelstability } from 'zss/feature/synth/backend/wasm/levelstabilitymetrics'
import {
  TARGET_LEVEL_DBFS,
  TARGET_LEVEL_DRUM_DBFS,
  TARGET_LEVEL_DRUM_MINUS_PLAY_DB,
  TARGET_LEVEL_DRUM_TOLERANCE_DB,
} from 'zss/feature/synth/backend/wasm/targetlevel'

/** Target: play mid RMS ≈ TARGET_LEVEL_DBFS, drum peak ≈ TARGET_LEVEL_DRUM_DBFS.
 * When gains are 0 (muted), drum peak hits the silence floor and gate PASSes.
 */
export const PLAY_DRUM_TARGET_DRUM_MINUS_PLAY_DB =
  TARGET_LEVEL_DRUM_MINUS_PLAY_DB

export const PLAY_DRUM_BALANCE_MIN_DB =
  PLAY_DRUM_TARGET_DRUM_MINUS_PLAY_DB - TARGET_LEVEL_DRUM_TOLERANCE_DB

export const PLAY_DRUM_BALANCE_MAX_DB =
  PLAY_DRUM_TARGET_DRUM_MINUS_PLAY_DB + TARGET_LEVEL_DRUM_TOLERANCE_DB

/** Peaks at/below this mean kit is muted (kDrumGains 0) — not a balance fail. */
export const PLAY_DRUM_MUTE_FLOOR_DB = -60

/** Match voicelevelsweep held-note mid window (first half-note body). */
const PLAY_MID_START_SEC = 0.25
const PLAY_MID_END_SEC = 0.7

export type PLAY_DRUM_BALANCE_METRICS = {
  /** Play stem mid-window RMS (aligned with voice level target). */
  playpeakdb: number
  drumpeakdb: number
  drumminusplaydb: number
}

export type PLAY_DRUM_BALANCE_GATE_RESULT = {
  pass: boolean
  metrics: PLAY_DRUM_BALANCE_METRICS
  reasons: string[]
}

function windowrmsdb(
  samples: Float32Array,
  samplerate: number,
  startsec: number,
  endsec: number,
): number {
  const start = Math.max(0, Math.floor(startsec * samplerate))
  const end = Math.min(samples.length, Math.floor(endsec * samplerate))
  if (end <= start) {
    return PLAY_DRUM_MUTE_FLOOR_DB
  }
  let sumsq = 0
  const n = end - start
  for (let i = start; i < end; i++) {
    sumsq += samples[i] * samples[i]
  }
  const rms = Math.sqrt(sumsq / n)
  return rms > 0 ? 20 * Math.log10(rms) : PLAY_DRUM_MUTE_FLOOR_DB
}

export function analyzestempeakdb(
  samples: Float32Array,
  samplerate: number,
  windowms = 46,
): number {
  const metrics = analyzelevelstability(samples, samplerate, windowms)
  return metrics.overallpeakdb
}

export function analyzeplaydrumbalance(
  playsamples: Float32Array,
  drumsamples: Float32Array,
  samplerate: number,
  windowms = 46,
): PLAY_DRUM_BALANCE_METRICS {
  const playpeakdb = windowrmsdb(
    playsamples,
    samplerate,
    PLAY_MID_START_SEC,
    PLAY_MID_END_SEC,
  )
  const drumpeakdb = analyzestempeakdb(drumsamples, samplerate, windowms)
  return {
    playpeakdb,
    drumpeakdb,
    drumminusplaydb: drumpeakdb - playpeakdb,
  }
}

export function evalplaydrumbalancegate(
  metrics: PLAY_DRUM_BALANCE_METRICS,
  targetdb = PLAY_DRUM_TARGET_DRUM_MINUS_PLAY_DB,
  minband = PLAY_DRUM_BALANCE_MIN_DB,
  maxband = PLAY_DRUM_BALANCE_MAX_DB,
): PLAY_DRUM_BALANCE_GATE_RESULT {
  if (metrics.drumpeakdb <= PLAY_DRUM_MUTE_FLOOR_DB) {
    return { pass: true, metrics, reasons: [] }
  }
  const reasons: string[] = []
  const delta = metrics.drumminusplaydb
  if (delta < minband || delta > maxband) {
    reasons.push(
      `drums ${Math.abs(delta).toFixed(1)} dB ${delta < 0 ? 'below' : 'above'} play (need ${minband}–${maxband} dB, target ${targetdb}; play ${TARGET_LEVEL_DBFS} / drum ${TARGET_LEVEL_DRUM_DBFS} dBFS)`,
    )
  }
  if (
    Math.abs(metrics.playpeakdb - TARGET_LEVEL_DBFS) >
    TARGET_LEVEL_DRUM_TOLERANCE_DB
  ) {
    reasons.push(
      `play mid RMS ${metrics.playpeakdb.toFixed(1)} dBFS (need ${TARGET_LEVEL_DBFS} ±${TARGET_LEVEL_DRUM_TOLERANCE_DB})`,
    )
  }
  if (
    Math.abs(metrics.drumpeakdb - TARGET_LEVEL_DRUM_DBFS) >
    TARGET_LEVEL_DRUM_TOLERANCE_DB
  ) {
    reasons.push(
      `drum peak ${metrics.drumpeakdb.toFixed(1)} dBFS (need ${TARGET_LEVEL_DRUM_DBFS} ±${TARGET_LEVEL_DRUM_TOLERANCE_DB})`,
    )
  }
  return { pass: reasons.length === 0, metrics, reasons }
}

export function formatplaydrumbalancereport(
  gate: PLAY_DRUM_BALANCE_GATE_RESULT,
): string {
  const m = gate.metrics
  const lines = [
    'Play vs drum balance (isolated stems)',
    `play mid RMS ${m.playpeakdb.toFixed(1)} dBFS (target ${TARGET_LEVEL_DBFS})`,
    `drum peak ${m.drumpeakdb.toFixed(1)} dBFS (target ${TARGET_LEVEL_DRUM_DBFS})`,
    m.drumpeakdb <= PLAY_DRUM_MUTE_FLOOR_DB
      ? `drum − play n/a (kit muted, peak ${m.drumpeakdb.toFixed(1)} dBFS)`
      : `drum − play ${m.drumminusplaydb.toFixed(1)} dB (target ${PLAY_DRUM_TARGET_DRUM_MINUS_PLAY_DB} ±${TARGET_LEVEL_DRUM_TOLERANCE_DB})`,
    gate.pass ? 'PASS' : `FAIL: ${gate.reasons.join('; ')}`,
  ]
  return lines.join('\n')
}
