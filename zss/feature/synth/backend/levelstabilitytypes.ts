import type { SYNTH_NOTE_ENTRY } from 'zss/feature/synth/playnotation'

export type LEVEL_STABILITY_FX = {
  fx: string
  config: string | number
  value?: string | number
  group?: number
}

export type LEVEL_STABILITY_VOICE_CONFIG = [string, string | number | number[]]

export type LEVEL_STABILITY_SCENARIO = {
  id: string
  description: string
  notation?: string
  ticks?: SYNTH_NOTE_ENTRY[]
  playsequence?: string[]
  durationsec?: number
  voiceconfig?: string
  voiceconfigs?: LEVEL_STABILITY_VOICE_CONFIG[]
  fx?: LEVEL_STABILITY_FX[]
  /** When true, bypass main bus compressor (offline A/B). */
  maincompbypass?: boolean
  /** When true, bypass play-bus sidechain duck (offline A/B). */
  sidechainbypass?: boolean
  /** When true, bypass master Daisy Limiter (offline A/B / level targets). */
  limbypass?: boolean
}
