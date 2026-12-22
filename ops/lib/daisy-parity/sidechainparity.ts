import {
  type LEVEL_STABILITY_METRICS,
  analyzelevelstability,
} from 'zss/feature/synth/backend/levelstabilitymetrics'

import { type PARITY_AUDIO_METRICS, audiopowermetrics } from './paritymetrics'

const SILENCE_PEAK_DB = -60

/** Bg stab onset in duck-bg-stab / main-duck-bg. */
export const SIDECHAIN_STAB_TIME_SEC = 0.75

export const SIDECHAIN_MIN_DUCK_DEPTH_DB = 4

export const SIDECHAIN_MAX_BYPASS_DUCK_DB = 2

export const SIDECHAIN_PARITY_PATCH_ID = 'main-duck-bg'

/** Short post-hit window so drum duck (kScReleaseSec 60 ms) is visible. */
export const SIDECHAIN_DRUM_POST_START_SEC = 0.01
export const SIDECHAIN_DRUM_POST_END_SEC = 0.08
export const SIDECHAIN_DRUM_WINDOW_MS = 10

export type SIDECHAIN_DUCK_METRICS = {
  duckdepthdb: number
  prepeakdb: number
  postpeakdb: number
  stabtime: number
}

export type SIDECHAIN_PARITY_RESULT = {
  duckon: SIDECHAIN_DUCK_METRICS
  duckoff: SIDECHAIN_DUCK_METRICS
  /** Post-stab sustain: SC-off median − SC-on (primary duck readout). */
  abduckdepthdb: number
  daisymetrics?: PARITY_AUDIO_METRICS
  tonemetrics?: PARITY_AUDIO_METRICS
}

export type SIDECHAIN_PARITY_GATE_RESULT = {
  pass: boolean
  reasons: string[]
  result: SIDECHAIN_PARITY_RESULT
}

function median(values: number[]): number {
  if (values.length === 0) {
    return -120
  }
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) * 0.5
    : sorted[mid]
}

function collectwindowpeaks(
  metrics: LEVEL_STABILITY_METRICS,
  tstart: number,
  tend: number,
): number[] {
  const peaks: number[] = []
  for (let i = 0; i < metrics.windowpeaksDb.length; i++) {
    const t = (i * metrics.windowms) / 1000
    const peak = metrics.windowpeaksDb[i]
    if (peak <= SILENCE_PEAK_DB) {
      continue
    }
    if (t >= tstart && t <= tend) {
      peaks.push(peak)
    }
  }
  return peaks
}

/** Median window peak in a time range (sustain / play level proxy). */
export function sustainpeakmedian(
  samples: Float32Array,
  samplerate: number,
  tstart: number,
  tend: number,
  windowms = 46,
): number {
  const metrics = analyzelevelstability(samples, samplerate, windowms)
  return median(collectwindowpeaks(metrics, tstart, tend))
}

/** Play level drop after bg stab on one render (higher = more duck). */
export function analyzeduckdepth(
  samples: Float32Array,
  samplerate: number,
  stabtime = SIDECHAIN_STAB_TIME_SEC,
  windowms = 46,
): SIDECHAIN_DUCK_METRICS {
  const metrics = analyzelevelstability(samples, samplerate, windowms)
  const preend = stabtime - 0.08
  const poststart = stabtime + 0.12
  const postend = stabtime + 1.2
  const pre = collectwindowpeaks(metrics, 0.12, preend)
  const post = collectwindowpeaks(metrics, poststart, postend)

  const prepeakdb = median(pre)
  const postpeakdb = median(post)
  const duckdepthdb =
    pre.length > 0 && post.length > 0 ? prepeakdb - postpeakdb : 0
  return {
    duckdepthdb,
    prepeakdb,
    postpeakdb,
    stabtime,
  }
}

/** A/B duck depth: louder post-stab sustain with SC bypassed vs active. */
export function analyzeduckdepthpair(
  onsamples: Float32Array,
  offsamples: Float32Array,
  samplerate: number,
  stabtime = SIDECHAIN_STAB_TIME_SEC,
  windowms = 46,
): number {
  const poststart = stabtime + 0.12
  const postend = stabtime + 1.2
  const onpost = sustainpeakmedian(
    onsamples,
    samplerate,
    poststart,
    postend,
    windowms,
  )
  const offpost = sustainpeakmedian(
    offsamples,
    samplerate,
    poststart,
    postend,
    windowms,
  )
  if (onpost <= SILENCE_PEAK_DB + 1 || offpost <= SILENCE_PEAK_DB + 1) {
    return 0
  }
  return offpost - onpost
}

function peakdbinrange(
  samples: Float32Array,
  samplerate: number,
  tstart: number,
  tend: number,
): number {
  const start = Math.max(0, Math.floor(tstart * samplerate))
  const end = Math.min(samples.length, Math.ceil(tend * samplerate))
  let peak = 0
  for (let i = start; i < end; i++) {
    const abs = samples[i] < 0 ? -samples[i] : samples[i]
    if (abs > peak) {
      peak = abs
    }
  }
  return peak > 0 ? 20 * Math.log10(peak) : -120
}

/** A/B duck depth in the short drum-hit window: SC-off peak − SC-on peak. */
export function analyzedrumduckdepthpair(
  onsamples: Float32Array,
  offsamples: Float32Array,
  samplerate: number,
  stabtime = SIDECHAIN_STAB_TIME_SEC,
): number {
  const poststart = stabtime + SIDECHAIN_DRUM_POST_START_SEC
  const postend = stabtime + SIDECHAIN_DRUM_POST_END_SEC
  const onpost = peakdbinrange(onsamples, samplerate, poststart, postend)
  const offpost = peakdbinrange(offsamples, samplerate, poststart, postend)
  if (onpost <= SILENCE_PEAK_DB + 1 || offpost <= SILENCE_PEAK_DB + 1) {
    return 0
  }
  return offpost - onpost
}

export type SIDECHAIN_DRUM_GATE_RESULT = {
  pass: boolean
  reasons: string[]
  scenarioid: string
  abduckdepthdb: number
}

export function evaldrumsidechaingate(
  scenarioid: string,
  abduckdepthdb: number,
  minduck = SIDECHAIN_MIN_DUCK_DEPTH_DB,
): SIDECHAIN_DRUM_GATE_RESULT {
  const reasons: string[] = []
  if (abduckdepthdb < minduck) {
    reasons.push(
      `${scenarioid} A/B duck ${abduckdepthdb.toFixed(1)} dB < ${minduck} dB (short post-hit OFF − ON)`,
    )
  }
  return {
    pass: reasons.length === 0,
    reasons,
    scenarioid,
    abduckdepthdb,
  }
}

export function formatdrumsidechaingate(
  gate: SIDECHAIN_DRUM_GATE_RESULT,
): string {
  const lines = [
    `Sidechain drum A/B: ${gate.scenarioid}`,
    `stab @ ${SIDECHAIN_STAB_TIME_SEC}s`,
    `window +${SIDECHAIN_DRUM_POST_START_SEC}-${SIDECHAIN_DRUM_POST_END_SEC}s`,
    `A/B duck ${gate.abduckdepthdb.toFixed(1)} dB (OFF - ON; need >= ${SIDECHAIN_MIN_DUCK_DEPTH_DB})`,
    '',
    gate.pass ? 'PASS' : `FAIL: ${gate.reasons.join('; ')}`,
  ]
  return lines.join('\n')
}

/** Decode mono 16-bit PCM WAV written by daisysongrender. */
export function readwavmono16(bytes: Uint8Array): {
  samples: Float32Array
  samplerate: number
} {
  if (bytes.length < 44) {
    throw new Error('wav too short')
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const samplerate = view.getUint32(24, true)
  const bits = view.getUint16(34, true)
  if (bits !== 16) {
    throw new Error(`expected 16-bit wav, got ${bits}`)
  }
  let offset = 12
  let dataoff = -1
  let datasize = 0
  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3],
    )
    const size = view.getUint32(offset + 4, true)
    if (id === 'data') {
      dataoff = offset + 8
      datasize = size
      break
    }
    offset += 8 + size
  }
  if (dataoff < 0) {
    throw new Error('wav missing data chunk')
  }
  const count = Math.floor(datasize / 2)
  const samples = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const v = view.getInt16(dataoff + i * 2, true)
    samples[i] = v < 0 ? v / 0x8000 : v / 0x7fff
  }
  return { samples, samplerate }
}

export function evalsidechainparitygate(
  result: SIDECHAIN_PARITY_RESULT,
  minduck = SIDECHAIN_MIN_DUCK_DEPTH_DB,
  maxbypassduck = SIDECHAIN_MAX_BYPASS_DUCK_DB,
): SIDECHAIN_PARITY_GATE_RESULT {
  const reasons: string[] = []

  if (result.duckon.duckdepthdb < minduck) {
    reasons.push(
      `sidechain ON duck ${result.duckon.duckdepthdb.toFixed(1)} dB < ${minduck} dB (pre ${result.duckon.prepeakdb.toFixed(1)} → post ${result.duckon.postpeakdb.toFixed(1)} dBFS; A/B advisory ${result.abduckdepthdb.toFixed(1)} dB)`,
    )
  }
  if (result.duckoff.duckdepthdb > maxbypassduck) {
    reasons.push(
      `sidechain OFF still ducks ${result.duckoff.duckdepthdb.toFixed(1)} dB > ${maxbypassduck} dB (bypass broken?)`,
    )
  }

  // Tone peak/RMS on main-duck-bg is advisory (bus gain); duck A/B is the gate.

  return {
    pass: reasons.length === 0,
    reasons,
    result,
  }
}

export function formatsidechainparityreport(
  gate: SIDECHAIN_PARITY_GATE_RESULT,
): string {
  const { duckon, duckoff, daisymetrics, tonemetrics } = gate.result
  const lines = [
    'Sidechain parity: duck-bg-stab',
    `stab @ ${SIDECHAIN_STAB_TIME_SEC}s`,
    '',
    `A/B duck ${gate.result.abduckdepthdb.toFixed(1)} dB (advisory — post-stab OFF − ON)`,
    `SC ON:  duck ${duckon.duckdepthdb.toFixed(1)} dB (pre ${duckon.prepeakdb.toFixed(1)} → post ${duckon.postpeakdb.toFixed(1)} dBFS)`,
    `SC OFF: duck ${duckoff.duckdepthdb.toFixed(1)} dB (pre ${duckoff.prepeakdb.toFixed(1)} → post ${duckoff.postpeakdb.toFixed(1)} dBFS)`,
  ]
  if (daisymetrics && tonemetrics) {
    lines.push(
      '',
      `Tone ref peak ${tonemetrics.peakdb.toFixed(1)} rms ${tonemetrics.rmsdb.toFixed(1)} dBFS`,
      `Daisy ON peak ${daisymetrics.peakdb.toFixed(1)} rms ${daisymetrics.rmsdb.toFixed(1)} dBFS`,
    )
  }
  lines.push('', gate.pass ? 'PASS' : `FAIL: ${gate.reasons.join('; ')}`)
  return lines.join('\n')
}

export function metricsfromsamples(
  samples: Float32Array,
  samplerate: number,
): PARITY_AUDIO_METRICS {
  return audiopowermetrics(samples, samplerate)
}
