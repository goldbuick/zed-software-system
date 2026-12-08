/** Last-known single broadcast path (host MAIN). Never stores stream keys. */

import { DEFAULT_STREAM_CONFIG } from 'zss/feature/broadcast/webbroadcastconstants'

type DEST_KIND = 'twitch' | 'youtube' | 'tiktok' | 'custom' | ''

type INTAB_KIND = '' | 'whip' | 'ivs-ll' | 'ivs-rt'

const ENCODE_FPS_MIN = 15
const ENCODE_FPS_MAX = 60
const ENCODE_BITRATEK_MIN = 500
const ENCODE_BITRATEK_MAX = 8000

let destkind: DEST_KIND = ''
let destlabel = ''
let desturl = ''
let destkeyset = false
let enhanced = true
let dualformat = false
let cropoffsetx = 0.5
let fps = DEFAULT_STREAM_CONFIG.maxFramerate
let bitratek = DEFAULT_STREAM_CONFIG.maxBitrate
let observedwidth = 0
let observedheight = 0
let intabkind: INTAB_KIND = ''
let intaburl = ''
let intabkeyset = false

function clampfps(value: number): number {
  return Math.min(ENCODE_FPS_MAX, Math.max(ENCODE_FPS_MIN, Math.round(value)))
}

function clampbitratek(value: number): number {
  return Math.min(
    ENCODE_BITRATEK_MAX,
    Math.max(ENCODE_BITRATEK_MIN, Math.round(value)),
  )
}

export function broadcastconfigapplydest(dest: {
  kind: string
  label?: string
  rtmpurl?: string
  streamkey?: string
  /** When set (helper status), overrides streamkey presence without sending the key. */
  keyset?: boolean
}): void {
  const kind = String(dest.kind || '')
    .trim()
    .toLowerCase()
  if (
    kind === 'twitch' ||
    kind === 'youtube' ||
    kind === 'tiktok' ||
    kind === 'custom'
  ) {
    destkind = kind
  } else {
    destkind = ''
  }
  destlabel = String((dest.label ?? destkind) || '').trim()
  desturl = String(dest.rtmpurl ?? '').trim()
  if (dest.keyset !== undefined) {
    destkeyset = !!dest.keyset
  } else {
    destkeyset = String(dest.streamkey ?? '').trim().length > 0
  }
  // Single path: mediapipe dest replaces any prior in-tab snapshot display.
  intabkind = ''
  intaburl = ''
  intabkeyset = false
}

/** Clear mediapipe dest snapshot (helper reports no enabled dest). */
export function broadcastconfigcleardest(): void {
  destkind = ''
  destlabel = ''
  desturl = ''
  destkeyset = false
}

export function broadcastconfigapplyencode(encode: {
  enhanced?: boolean
  dualformat?: boolean
  cropoffsetx?: number
  fps?: number
  bitratek?: number
}): void {
  if (encode.enhanced !== undefined) {
    enhanced = !!encode.enhanced
  }
  if (encode.dualformat !== undefined) {
    dualformat = !!encode.dualformat
  }
  if (encode.cropoffsetx !== undefined && Number.isFinite(encode.cropoffsetx)) {
    cropoffsetx = Math.min(1, Math.max(0, Number(encode.cropoffsetx)))
  }
  if (encode.fps !== undefined && Number.isFinite(encode.fps)) {
    fps = clampfps(Number(encode.fps))
  }
  if (encode.bitratek !== undefined && Number.isFinite(encode.bitratek)) {
    bitratek = clampbitratek(Number(encode.bitratek))
  }
}

/** Observed compositor/ffmpeg size from helper status (not a pref). */
export function broadcastconfigapplyobservedsize(size: {
  width?: number
  height?: number
}): void {
  if (
    typeof size.width === 'number' &&
    Number.isFinite(size.width) &&
    size.width > 0
  ) {
    observedwidth = Math.round(size.width)
  }
  if (
    typeof size.height === 'number' &&
    Number.isFinite(size.height) &&
    size.height > 0
  ) {
    observedheight = Math.round(size.height)
  }
}

export function broadcastconfigclearobservedsize(): void {
  observedwidth = 0
  observedheight = 0
}

export function broadcastconfigapplyintab(opts: {
  kind: INTAB_KIND
  url?: string
  keyset?: boolean
}): void {
  intabkind = opts.kind
  intaburl = String(opts.url ?? '').trim()
  intabkeyset = !!opts.keyset
}

export function broadcastconfigclearintab(): void {
  intabkind = ''
  intaburl = ''
  intabkeyset = false
}

export function broadcastconfigreadenhanced(): boolean {
  return enhanced
}

export function broadcastconfigreaddualformat(): boolean {
  return dualformat
}

export function broadcastconfigreadfps(): number {
  return fps
}

export function broadcastconfigreadbitratek(): number {
  return bitratek
}

export function broadcastconfighasmediapipedest(): boolean {
  return destkeyset && !!destkind
}

/** True when a mediapipe dest or in-tab path has been chosen. */
export function broadcastconfighastransport(): boolean {
  return !!destkind || !!intabkind
}

function onoff(value: boolean): string {
  return value ? 'on' : 'off'
}

/** Key/value rows for `#broadcast` menu status table (single path). */
export function broadcastconfigtablerows(opts: {
  mediapipelive: boolean
  intablive: boolean
}): string[][] {
  const live = opts.mediapipelive || opts.intablive
  let transport = 'none'
  if (opts.intablive && intabkind) {
    transport = intabkind
  } else if (opts.mediapipelive || destkind) {
    transport = 'mediapipe'
  } else if (intabkind) {
    transport = intabkind
  }

  const usingintab =
    transport === 'whip' || transport === 'ivs-ll' || transport === 'ivs-rt'
  const dest = usingintab
    ? intabkind || 'unset'
    : destlabel || destkind || 'unset'
  const url = usingintab ? intaburl || '-' : desturl || '-'
  const key = usingintab
    ? intabkeyset
      ? 'set'
      : 'unset'
    : destkeyset
      ? 'set'
      : 'unset'

  const rows: string[][] = [
    ['transport', transport],
    ['dest', dest],
    ['url', url],
    ['key', key],
    ['live', onoff(live)],
  ]
  if (!usingintab) {
    rows.push(['enhanced', onoff(enhanced)])
    rows.push(['dualformat', onoff(dualformat)])
    rows.push(['crop', String(cropoffsetx)])
    rows.push(['bitrate', `${bitratek}k`])
    rows.push(['fps', String(fps)])
    if (observedwidth > 0 && observedheight > 0) {
      rows.push(['size', `${observedwidth}x${observedheight}`])
    }
  }
  return rows
}
