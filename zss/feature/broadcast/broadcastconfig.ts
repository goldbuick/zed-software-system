/** Last-known single broadcast path (host MAIN). Never stores stream keys. */

type DEST_KIND = 'twitch' | 'youtube' | 'tiktok' | 'custom' | ''

type INTAB_KIND = '' | 'whip' | 'ivs-ll' | 'ivs-rt'

let destkind: DEST_KIND = ''
let destlabel = ''
let desturl = ''
let destkeyset = false
let enhanced = true
let dualformat = false
let cropoffsetx = 0.5
let intabkind: INTAB_KIND = ''
let intaburl = ''
let intabkeyset = false

export function broadcastconfigapplydest(dest: {
  kind: string
  label?: string
  rtmpurl?: string
  streamkey?: string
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
  destkeyset = String(dest.streamkey ?? '').trim().length > 0
  // Single path: mediapipe dest replaces any prior in-tab snapshot display.
  intabkind = ''
  intaburl = ''
  intabkeyset = false
}

export function broadcastconfigapplyencode(encode: {
  enhanced?: boolean
  dualformat?: boolean
  cropoffsetx?: number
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
  }
  return rows
}
