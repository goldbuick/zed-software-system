import type { SabEngine } from 'zss/feature/synth/backend/shared/sabengine'

import { pushwasmsabvalues } from './sabpush'

export const WASM_MAIN_SAB = 'zss_main'
export const WASM_MAIN_SAB_LEN = 8

export const WASM_MAIN_IDX = {
  PLAY: 0,
  BGPLAY: 1,
  TTS: 2,
  /** 1 = bypass main bus compressor (debug / offline A/B). */
  COMP_BYPASS: 3,
  /** 1 = bypass play-bus sidechain duck (debug / offline A/B). */
  SC_BYPASS: 4,
  /** 1 = mute sidechain key; duck stays wired at idle makeup. */
  SC_KEY_MUTE: 5,
  /** Raw `#vol` (0-100) linear master after limiter (native). */
  VOL: 6,
  /** 1 = bypass master Daisy Limiter (debug / offline A/B). */
  LIM_BYPASS: 7,
} as const

/** CLI `#vol` linear master (0-100). */
export const WASM_DEFAULT_MAIN_VOLUME = 50
/** CLI `#playvol` linear stem trim (0-100). */
export const WASM_DEFAULT_PLAY_VOLUME = 90
/** CLI `#bgvol` linear stem trim (0-100). */
export const WASM_DEFAULT_BGPLAY_VOLUME = 90
/** CLI `#ttsvol` linear stem trim (0-100). */
export const WASM_DEFAULT_TTS_VOLUME = 90

/**
 * Legacy helper: `trim * main / 100`. Live Daisy no longer premultiplies stems
 * by `#vol` — prefer pushing raw trims. Kept for offline/parity callers that
 * still want a combined level.
 */
export function effectivemainvolume(
  trim: number,
  main = WASM_DEFAULT_MAIN_VOLUME,
): number {
  return (trim * main) / 100
}

export function defaultwasmmainsab(): number[] {
  return [
    WASM_DEFAULT_PLAY_VOLUME,
    WASM_DEFAULT_BGPLAY_VOLUME,
    WASM_DEFAULT_TTS_VOLUME,
    0,
    0,
    0,
    WASM_DEFAULT_MAIN_VOLUME,
    0,
  ]
}

export function pushwasmmainsab(maxi: SabEngine, sab: number[]) {
  pushwasmsabvalues(maxi, WASM_MAIN_SAB, sab)
}

export function initwasmmainsab(
  maxi: SabEngine,
  playvolume = WASM_DEFAULT_PLAY_VOLUME,
  bgplayvolume = WASM_DEFAULT_BGPLAY_VOLUME,
  ttsvolume = WASM_DEFAULT_TTS_VOLUME,
  compbypass = 0,
  scbypass = 0,
  sckeymute = 0,
  vol = WASM_DEFAULT_MAIN_VOLUME,
  limbypass = 0,
) {
  pushwasmmainsab(maxi, [
    playvolume,
    bgplayvolume,
    ttsvolume,
    compbypass,
    scbypass,
    sckeymute,
    vol,
    limbypass,
  ])
}
