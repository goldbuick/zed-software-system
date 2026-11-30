/**
 * Offline loudness sweep: each `#synth` voice mid-window RMS vs shared
 * TARGET_LEVEL_DBFS (−12). One-shots use a post-attack body window (not peak).
 * No TaskDef — invoke via Playwright (one voice per page; OfflineAudioContext
 * goes silent after the first render on the same page).
 */
import {
  bootisolateddaisyengine,
  startisolateddaisydsp,
} from 'zss/feature/synth/backend/daisy/daisyengine'
import { createdaisysynth } from 'zss/feature/synth/backend/daisy/daisysynth'
import {
  TARGET_LEVEL_DBFS,
  TARGET_LEVEL_VOICE_TOLERANCE_DB,
  volumemultidbfromrawlinear,
} from 'zss/feature/synth/backend/wasm/targetlevel'
import { defaultwasmalgoconfig } from 'zss/feature/synth/backend/wasm/wasmalgoconfigsab'
import { defaultwasmfxsab } from 'zss/feature/synth/backend/wasm/wasmfxstate'
import {
  WASM_DEFAULT_BGPLAY_VOLUME,
  WASM_DEFAULT_PLAY_VOLUME,
  WASM_DEFAULT_TTS_VOLUME,
  pushwasmmainsab,
} from 'zss/feature/synth/backend/wasm/wasmmainsab'
import { defaultwasmoscconfig } from 'zss/feature/synth/backend/wasm/wasmoscconfigsab'
import type { WASM_REPLAY_STATE } from 'zss/feature/synth/backend/wasm/wasmreplaystate'
import { defaultwasmvoicestate } from 'zss/feature/synth/backend/wasm/wasmvoiceconfig'
import {
  invokeplay,
  parseplay,
  tonenotationseconds,
} from 'zss/feature/synth/playnotation'
import type { SYNTH_NOTE_ENTRY } from 'zss/feature/synth/playnotation'
import { SYNTH_NAMED_TYPES } from 'zss/feature/synth/voiceconfig/validation'

const SAMPLERATE = 44100
/** Offline replay starts at currentTime (usually 0); live uses +0.05. */
const NOTE_ON_SEC = 0
/** Half-note C4 — ROM play notation (see play-notation skill). */
const NOTATION = '+hc'
const DURATION_SEC = 1.5
/** @deprecated use TARGET_LEVEL_VOICE_TOLERANCE_DB */
export const VOICE_LEVEL_TOLERANCE_DB = TARGET_LEVEL_VOICE_TOLERANCE_DB
const SILENT_DB = -120
/** Full-buffer RMS below this means the offline render produced no voice. */
const MIN_VALID_RMS_DB = -70

/** Osc / named voices beyond SYNTH_NAMED_TYPES */
const OSC_VOICES = [
  'sine',
  'square',
  'triangle',
  'sawtooth',
  'pulse',
  'pwm',
  'amsine',
  'amsquare',
  'amtriangle',
  'amsawtooth',
  'fmsine',
  'fmsquare',
  'fmtriangle',
  'fmsawtooth',
  'fatsine',
  'fatsquare',
  'fattriangle',
  'fatsawtooth',
] as const

/** Decaying / one-shot: measure body window, not held sustain */
const BODY_WINDOW_VOICES = new Set<string>([
  'pluck',
  'bells',
  'metallic',
  'clang',
  'buzz',
  'retro',
  'noise',
  'hollow',
  'doot',
  'steel',
])

export type VOICE_LEVEL_ROW = {
  voice: string
  kind: 'held' | 'body'
  rmsdb: number
  peakdb: number
  fullrmsdb: number
  linear: number
  deltadb: number
  pass: boolean
  silent: boolean
}

export type VOICE_LEVEL_SWEEP = {
  targetdbfs: number
  toleranceDb: number
  rows: VOICE_LEVEL_ROW[]
  failcount: number
}

export type VOICE_LEVEL_RENDER_OPTS = {
  /** Force voice volume 0 dB after type select (raw DSP loudness). */
  raw?: boolean
}

function buildreplay(): WASM_REPLAY_STATE {
  return {
    voicecfg: defaultwasmvoicestate(),
    oscconfig: defaultwasmoscconfig(),
    algoconfig: defaultwasmalgoconfig(),
    fxsab: defaultwasmfxsab(),
    playvolume: WASM_DEFAULT_PLAY_VOLUME,
    bgplayvolume: WASM_DEFAULT_BGPLAY_VOLUME,
  }
}

function patchentries(notation: string): SYNTH_NOTE_ENTRY[] {
  const invoke = parseplay(notation)[0]
  return invokeplay(0, 0, invoke, true)
}

function renderlengthsec(
  durationsec: number,
  ticks: SYNTH_NOTE_ENTRY[],
): number {
  let latest = durationsec
  for (let i = 0; i < ticks.length; i++) {
    const [time, value] = ticks[i]
    const [, notation] = value
    let eventend = time
    if (typeof notation === 'string') {
      eventend += tonenotationseconds(notation)
    }
    if (eventend > latest) {
      latest = eventend
    }
  }
  return Math.max(latest + 0.2, durationsec + 0.75)
}

function windowrmsdb(
  samples: Float32Array,
  samplerate: number,
  startsec: number,
  endsec: number,
): { rmsdb: number; peakdb: number } {
  const start = Math.max(0, Math.floor(startsec * samplerate))
  const end = Math.min(samples.length, Math.floor(endsec * samplerate))
  if (end <= start) {
    return { rmsdb: SILENT_DB, peakdb: SILENT_DB }
  }
  let sumsq = 0
  let peak = 0
  const n = end - start
  for (let i = start; i < end; i++) {
    const s = samples[i]
    sumsq += s * s
    const abs = s < 0 ? -s : s
    if (abs > peak) {
      peak = abs
    }
  }
  const rms = Math.sqrt(sumsq / n)
  return {
    rmsdb: rms > 0 ? 20 * Math.log10(rms) : SILENT_DB,
    peakdb: peak > 0 ? 20 * Math.log10(peak) : SILENT_DB,
  }
}

async function rendervoicebuffer(
  voice: string,
  opts: VOICE_LEVEL_RENDER_OPTS = {},
): Promise<AudioBuffer> {
  if (typeof OfflineAudioContext === 'undefined') {
    throw new Error('OfflineAudioContext not available')
  }
  const ticks = patchentries(NOTATION)
  const rendersec = renderlengthsec(DURATION_SEC, ticks)
  const length = Math.max(1, Math.ceil(rendersec * SAMPLERATE))
  const offlinectx = new OfflineAudioContext(1, length, SAMPLERATE)
  const engine = await bootisolateddaisyengine(offlinectx)
  startisolateddaisydsp(
    engine,
    WASM_DEFAULT_PLAY_VOLUME,
    WASM_DEFAULT_BGPLAY_VOLUME,
    WASM_DEFAULT_TTS_VOLUME,
  )
  const synth = createdaisysynth(engine)
  synth.applyreplay(buildreplay())
  synth.setvoiceconfig(0, voice, '')
  if (opts.raw) {
    synth.setvoiceconfig(0, 'vol', 0)
  }
  synth.setplayvolume(WASM_DEFAULT_PLAY_VOLUME)
  // Raw stem trims + unity master; bypass maincomp / SC / limiter.
  pushwasmmainsab(engine, [
    WASM_DEFAULT_PLAY_VOLUME,
    WASM_DEFAULT_BGPLAY_VOLUME,
    WASM_DEFAULT_TTS_VOLUME,
    1,
    1,
    0,
    100,
    1,
  ])
  synth.synthreplay(ticks, DURATION_SEC)
  synth.prepareofflinerender()
  const buffer = await offlinectx.startRendering()
  synth.destroy()
  return buffer
}

function measurevoice(
  samples: Float32Array,
  samplerate: number,
  voice: string,
): { kind: 'held' | 'body'; rmsdb: number; peakdb: number } {
  const noteon = NOTE_ON_SEC
  if (BODY_WINDOW_VOICES.has(voice)) {
    if (voice === 'drip') {
      const m = windowrmsdb(samples, samplerate, noteon + 0.05, noteon + 0.25)
      return { kind: 'body', ...m }
    }
    const m = windowrmsdb(samples, samplerate, noteon + 0.1, noteon + 0.4)
    return { kind: 'body', ...m }
  }
  if (voice === 'string') {
    const m = windowrmsdb(samples, samplerate, noteon + 0.75, noteon + 1.15)
    return { kind: 'held', ...m }
  }
  const m = windowrmsdb(samples, samplerate, noteon + 0.25, noteon + 0.7)
  return { kind: 'held', ...m }
}

export function voicelevelcatalog(): string[] {
  const named = [...SYNTH_NAMED_TYPES]
  const all = new Set<string>([...OSC_VOICES, ...named])
  return [...all]
}

/** Render one voice; must run alone on a fresh page. */
export async function rendervoicelevelmetrics(
  voice: string,
  opts: VOICE_LEVEL_RENDER_OPTS = {},
): Promise<{
  voice: string
  kind: 'held' | 'body'
  rmsdb: number
  peakdb: number
  fullrmsdb: number
  linear: number
  silent: boolean
}> {
  const buf = await rendervoicebuffer(voice, opts)
  const samples = buf.getChannelData(0)
  let sumsq = 0
  for (let i = 0; i < samples.length; i++) {
    sumsq += samples[i] * samples[i]
  }
  const fullrms = samples.length > 0 ? Math.sqrt(sumsq / samples.length) : 0
  const fullrmsdb = fullrms > 0 ? 20 * Math.log10(fullrms) : SILENT_DB
  const m = measurevoice(samples, buf.sampleRate, voice)
  const linear = m.rmsdb > SILENT_DB + 1 ? 10 ** (m.rmsdb / 20) : 0
  return {
    voice,
    kind: m.kind,
    rmsdb: m.rmsdb,
    peakdb: m.peakdb,
    fullrmsdb,
    linear,
    silent: fullrmsdb < MIN_VALID_RMS_DB,
  }
}

export function buildvoicelevelsweep(
  metrics: Awaited<ReturnType<typeof rendervoicelevelmetrics>>[],
  targetdbfs = TARGET_LEVEL_DBFS,
  toleranceDb = TARGET_LEVEL_VOICE_TOLERANCE_DB,
): VOICE_LEVEL_SWEEP {
  const rows: VOICE_LEVEL_ROW[] = metrics.map((m) => {
    const deltadb = m.rmsdb - targetdbfs
    const pass = !m.silent && Math.abs(deltadb) <= toleranceDb
    return {
      voice: m.voice,
      kind: m.kind,
      rmsdb: m.rmsdb,
      peakdb: m.peakdb,
      fullrmsdb: m.fullrmsdb,
      linear: m.linear,
      deltadb,
      pass,
      silent: m.silent,
    }
  })
  rows.sort((a, b) => a.deltadb - b.deltadb)
  return {
    targetdbfs,
    toleranceDb,
    rows,
    failcount: rows.filter((r) => !r.pass).length,
  }
}

/** Per-type volume dB so raw mid RMS lands at TARGET_LEVEL_DBFS. */
export function voicevolumedbfromrawmetrics(
  metrics: Awaited<ReturnType<typeof rendervoicelevelmetrics>>[],
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const m of metrics) {
    if (m.silent || !(m.linear > 0)) {
      throw new Error(`voice ${m.voice}: silent or invalid raw linear`)
    }
    out[m.voice] = Math.round(volumemultidbfromrawlinear(m.linear) * 10) / 10
  }
  return out
}
