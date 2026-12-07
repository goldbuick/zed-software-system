import type { DataConnection, MediaConnection } from 'peerjs'
import { apierror, apilog } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { synthbroadcastdestination } from 'zss/device/synth'
import { readbroadcastactive } from 'zss/feature/broadcast/broadcastactive'
import { mediaqueuereadaudiostream } from 'zss/feature/mediaqueue/playerconnect'
import {
  MEDIAPIPE_CALL_PURPOSE,
  MEDIAPIPE_COMPAT_BLURB,
  MEDIAPIPE_DEFAULT_CAPABILITIES,
  MEDIAPIPE_PROTOCOL,
  type MEDIAPIPE_MESSAGE,
  ismediapipemessage,
  withmpprefix,
} from 'zss/feature/mediapipe/protocol'
import {
  mediapipeclearboundpeerid,
  mediapipeisbound,
  mediapipereadboundpeerid,
  mediapipewritestreaming,
  mediapipewriteboundpeerid,
  mediapipewritesettings,
  mediapipereadstreaming,
} from 'zss/feature/mediapipe/session'
import { showmediapipemenu } from 'zss/feature/mediapipe/mediapipemenu'
import {
  netterminaldataconnect,
  netterminalmediacall,
  readnetworkpeerid,
} from 'zss/feature/netterminal'
import { MAYBE, ispresent } from 'zss/mapping/types'

let appconn: MAYBE<DataConnection>
let capturecall: MAYBE<MediaConnection>
let capturestream: MAYBE<MediaStream>
let listenplayer = ''

const GATE_MEDIA =
  'use #media <peerid> first to bind mediapipe'

export function mediapipegatemedia(player: string): boolean {
  if (mediapipeisbound() && ispresent(appconn) && appconn.open) {
    return true
  }
  apierror(SOFTWARE, player, 'media', GATE_MEDIA)
  return false
}

export function mediapipegetgatecopy(): string {
  return GATE_MEDIA
}

function sendtoapp(message: MEDIAPIPE_MESSAGE) {
  if (!ispresent(appconn) || !appconn.open) {
    return
  }
  void appconn.send(message)
}

export function mediapipesend(message: MEDIAPIPE_MESSAGE) {
  sendtoapp(message)
}

function teardowncapture() {
  if (ispresent(capturecall)) {
    try {
      capturecall.close()
    } catch {
      // ignore
    }
  }
  capturecall = undefined
  if (ispresent(capturestream)) {
    for (const track of capturestream.getTracks()) {
      track.stop()
    }
  }
  capturestream = undefined
}

function buildcapturestream(): MAYBE<MediaStream> {
  if (typeof document === 'undefined') {
    return undefined
  }
  const canvas = document.querySelector('canvas')
  if (!ispresent(canvas)) {
    return undefined
  }
  const stream = canvas.captureStream(30)
  const audio = synthbroadcastdestination()
  if (ispresent(audio)) {
    for (const track of audio.stream.getAudioTracks()) {
      try {
        track.contentHint = 'music'
      } catch {
        // ignore
      }
      stream.addTrack(track)
    }
  }
  const tv = mediaqueuereadaudiostream()
  if (ispresent(tv)) {
    for (const track of tv.getAudioTracks()) {
      const cloned = track.clone()
      try {
        cloned.contentHint = 'speech'
      } catch {
        // ignore
      }
      stream.addTrack(cloned)
    }
  }
  return stream
}

function pushcapture() {
  const peerid = mediapipereadboundpeerid()
  if (!peerid) {
    return
  }
  const stream = buildcapturestream()
  if (!ispresent(stream)) {
    apierror(SOFTWARE, listenplayer, 'broadcast', 'no canvas capture')
    return
  }
  capturestream = stream
  const call = netterminalmediacall(peerid, stream, {
    purpose: MEDIAPIPE_CALL_PURPOSE.BROADCAST,
  })
  capturecall = call
}

function handlemessage(raw: unknown) {
  if (!ismediapipemessage(raw)) {
    return
  }
  if (raw.type === 'mediapipe:bindack' && raw.ok) {
    const detail = String(raw.detail || '').trim()
    apilog(
      SOFTWARE,
      listenplayer,
      detail
        ? `mediapipe bound ${raw.peerid} ${detail}`
        : `mediapipe bound ${raw.peerid}`,
    )
    const bound = onboundlistener
    if (bound) {
      bound(raw.peerid)
    }
  }
  if (raw.type === 'mediapipe:stream:status') {
    mediapipewritestreaming(!!raw.streaming)
    if (!raw.streaming) {
      teardowncapture()
    }
    if (raw.compat) {
      apilog(SOFTWARE, listenplayer, raw.compat)
    } else if (raw.streaming) {
      apilog(SOFTWARE, listenplayer, MEDIAPIPE_COMPAT_BLURB)
    }
  }
  if (raw.type === 'mediapipe:stream:stop') {
    mediapipewritestreaming(false)
    teardowncapture()
  }
  if (raw.type === 'mediapipe:queue:snapshot') {
    // forwarded via existing mediaqueue snapshot handlers if wired
    const handler = queuesnapshotlistener
    if (handler) {
      handler(raw)
    }
  }
  if (raw.type === 'mediapipe:queue:status') {
    const handler = queuestatuslistener
    if (handler) {
      handler(raw)
    }
  }
  if (raw.type === 'mediapipe:settings:status') {
    const detail = String(raw.detail || '').trim()
    const cookies = String(raw.cookiesbrowser || '').trim()
    const cache = Number(raw.cachebytes) || 0
    mediapipewritesettings({
      cookiesbrowser: cookies,
      cachebytes: cache,
    })
    if (detail) {
      apierror(SOFTWARE, listenplayer, 'media', detail)
      return
    }
    showmediapipemenu(listenplayer)
  }
}

type QUEUE_SNAP = Extract<
  MEDIAPIPE_MESSAGE,
  { type: 'mediapipe:queue:snapshot' }
>
type QUEUE_STAT = Extract<MEDIAPIPE_MESSAGE, { type: 'mediapipe:queue:status' }>

let queuesnapshotlistener: MAYBE<(msg: QUEUE_SNAP) => void>
let queuestatuslistener: MAYBE<(msg: QUEUE_STAT) => void>

export function mediapiperegisterqueuelisteners(opts: {
  onsnapshot?: (msg: QUEUE_SNAP) => void
  onstatus?: (msg: QUEUE_STAT) => void
}) {
  queuesnapshotlistener = opts.onsnapshot
  queuestatuslistener = opts.onstatus
}

function wireconnection(conn: DataConnection) {
  appconn = conn
  conn.on('data', (raw) => {
    handlemessage(raw)
  })
  conn.on('open', () => {
    const local = readnetworkpeerid()
    sendtoapp({
      type: 'mediapipe:hello',
      protocol: MEDIAPIPE_PROTOCOL,
      role: 'cafe',
      peerid: local || '',
      capabilities: MEDIAPIPE_DEFAULT_CAPABILITIES,
    })
  })
  conn.on('close', () => {
    if (appconn === conn) {
      appconn = undefined
      const closed = oncloseboundlistener
      if (closed) {
        closed()
      }
    }
  })
}

export function mediapipebind(player: string, peerid: string): void {
  const trimmed = withmpprefix(peerid)
  if (!trimmed || !trimmed.toLowerCase().startsWith('mp_')) {
    apierror(
      SOFTWARE,
      player,
      'media',
      'usage: #media <mp_peerid>',
    )
    return
  }
  listenplayer = player
  mediapipewriteboundpeerid(trimmed)
  if (ispresent(appconn)) {
    try {
      appconn.close()
    } catch {
      // ignore
    }
    appconn = undefined
  }
  const conn = netterminaldataconnect(trimmed)
  if (!ispresent(conn)) {
    apierror(SOFTWARE, player, 'media', 'peer connect failed')
    return
  }
  wireconnection(conn)
  apilog(SOFTWARE, player, `mediapipe connecting ${trimmed}`)
}

export function mediapipeunbindsession(): void {
  sendtoapp({ type: 'mediapipe:stream:stop' })
  mediapipewritestreaming(false)
  teardowncapture()
  if (ispresent(appconn)) {
    try {
      appconn.close()
    } catch {
      // ignore
    }
  }
  appconn = undefined
  mediapipeclearboundpeerid()
}

export function mediapipeconnopen(): boolean {
  return ispresent(appconn) && !!appconn.open
}

/** Cafe-initiated go-live (always from #broadcast start). */
export function mediapipegolive(player: string): void {
  if (!mediapipegatemedia(player)) {
    return
  }
  if (readbroadcastactive()) {
    apierror(
      SOFTWARE,
      player,
      'broadcast',
      'WHIP broadcast is live; stop it before mediapipe start',
    )
    return
  }
  listenplayer = player
  mediapipewritestreaming(true)
  sendtoapp({ type: 'mediapipe:stream:golive' })
  void pushcapture()
  apilog(SOFTWARE, player, 'mediapipe golive')
}

export function mediapipestopstream(player: string): boolean {
  if (!mediapipereadstreaming() && !mediapipeisbound()) {
    return false
  }
  sendtoapp({ type: 'mediapipe:stream:stop' })
  mediapipewritestreaming(false)
  teardowncapture()
  apilog(SOFTWARE, player, 'mediapipe stream stopped')
  return true
}

export function mediapipestreamingactive(): boolean {
  return mediapipereadstreaming()
}

export function mediapipestatus(player: string): void {
  listenplayer = player
  const peerid = mediapipereadboundpeerid()
  if (!peerid || !mediapipeconnopen()) {
    apilog(
      SOFTWARE,
      player,
      'usage: #media <mp_peerid> (paste from mediapipe helper)',
    )
    return
  }
  sendtoapp({ type: 'mediapipe:stream:destlist' })
  sendtoapp({ type: 'mediapipe:settings:get' })
  apilog(
    SOFTWARE,
    player,
    `mediapipe peer ${peerid} streaming=${mediapipereadstreaming() ? 'yes' : 'no'}`,
  )
  apilog(SOFTWARE, player, MEDIAPIPE_COMPAT_BLURB)
}

export function mediapipemenu(player: string): void {
  listenplayer = player
  if (mediapipeisbound() && mediapipeconnopen()) {
    sendtoapp({ type: 'mediapipe:settings:get' })
    return
  }
  showmediapipemenu(player)
}

export function mediapipesetcookies(player: string, browser: string): void {
  if (!mediapipegatemedia(player)) {
    return
  }
  listenplayer = player
  const trimmed = String(browser || '').trim()
  const value = trimmed.toLowerCase() === 'off' ? '' : trimmed
  sendtoapp({ type: 'mediapipe:settings:cookies', browser: value })
}

export function mediapipesettingsget(player: string): void {
  if (!mediapipegatemedia(player)) {
    return
  }
  listenplayer = player
  sendtoapp({ type: 'mediapipe:settings:get' })
}

export function mediapipecleardownloads(player: string): void {
  if (!mediapipegatemedia(player)) {
    return
  }
  listenplayer = player
  sendtoapp({ type: 'mediapipe:settings:cleardownloads' })
}

export function mediapipesetdest(
  player: string,
  dest: {
    id: string
    kind: 'twitch' | 'youtube' | 'tiktok' | 'custom'
    label: string
    rtmpurl: string
    streamkey?: string
    enabled: boolean
  },
): void {
  if (!mediapipegatemedia(player)) {
    return
  }
  listenplayer = player
  sendtoapp({ type: 'mediapipe:stream:destset', dest })
  apilog(SOFTWARE, player, `mediapipe dest ${dest.kind} ${dest.enabled ? 'on' : 'off'}`)
}

export function mediapipesetencode(
  player: string,
  encode: {
    enhanced?: boolean
    dualformat?: boolean
    cropoffsetx?: number
  },
): void {
  if (!mediapipegatemedia(player)) {
    return
  }
  listenplayer = player
  sendtoapp({ type: 'mediapipe:stream:encode', ...encode })
  const parts: string[] = []
  if (encode.enhanced !== undefined) {
    parts.push(`enhanced ${encode.enhanced ? 'on' : 'off'}`)
  }
  if (encode.dualformat !== undefined) {
    parts.push(`dualformat ${encode.dualformat ? 'on' : 'off'}`)
  }
  if (encode.cropoffsetx !== undefined) {
    parts.push(`crop ${encode.cropoffsetx}`)
  }
  apilog(SOFTWARE, player, `mediapipe encode ${parts.join(' ')}`.trim())
}

let onboundlistener: MAYBE<(peerid: string) => void>
let oncloseboundlistener: MAYBE<() => void>

export function mediapiperegisterboundlistener(opts: {
  onbound?: (peerid: string) => void
  onclose?: () => void
}) {
  onboundlistener = opts.onbound
  oncloseboundlistener = opts.onclose
}
