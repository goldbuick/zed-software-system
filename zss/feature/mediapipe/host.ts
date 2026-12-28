import type { DataConnection, MediaConnection } from 'peerjs'
import { apierror, apilog } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { synthbroadcastdestination } from 'zss/device/synth'
import { readbroadcastactive } from 'zss/feature/broadcast/broadcastactive'
import {
  broadcastconfigapplydest,
  broadcastconfigapplyencode,
  broadcastconfigapplyobservedsize,
  broadcastconfigcleardest,
  broadcastconfigclearobservedsize,
  broadcastconfigreadfps,
} from 'zss/feature/broadcast/broadcastconfig'
import { BroadcastFrameClock } from 'zss/feature/broadcast/broadcastframeclock'
import {
  rememberbroadcastsecret,
  setmediapipecaptureactive,
} from 'zss/feature/broadcast/broadcastsecrets'
import { showbroadcastmenu } from 'zss/feature/mediapipe/broadcastmenu'
import { showmediamenu } from 'zss/feature/mediapipe/mediamenu'
import { mediaqueuereadaudiostream } from 'zss/feature/mediapipe/playerconnect'
import {
  MEDIAPIPE_AUDIO_TRACK,
  type MEDIAPIPE_AUDIO_TRACK_VALUE,
  type MEDIAPIPE_BROADCAST_METADATA,
  MEDIAPIPE_CALL_PURPOSE,
  MEDIAPIPE_DEFAULT_CAPABILITIES,
  type MEDIAPIPE_MESSAGE,
  MEDIAPIPE_PROTOCOL,
  type MEDIAPIPE_STREAM_STATUS,
  ismediapipemessage,
  withmpprefix,
} from 'zss/feature/mediapipe/protocol'
import {
  mediapipeclearboundpeerid,
  mediapipeisbound,
  mediapipereadboundpeerid,
  mediapipereadstreaming,
  mediapipewriteboundpeerid,
  mediapipewritesettings,
  mediapipewritestreaming,
} from 'zss/feature/mediapipe/session'
import {
  netterminaldataconnect,
  netterminalmediacall,
  readnetworkpeerid,
} from 'zss/feature/netterminal'
import {
  broadcasthiddenrendertick,
  broadcastvisibleframesubscribe,
} from 'zss/gadget/broadcasthiddenrender'
import { MAYBE, ispresent } from 'zss/mapping/types'

let appconn: MAYBE<DataConnection>
let capturecall: MAYBE<MediaConnection>
let capturestream: MAYBE<MediaStream>
// Board TV audio slot: the source track it mirrors and its RTP sender.
let capturetvsource: MAYBE<MediaStreamTrack>
let capturetvsender: MAYBE<RTCRtpSender>
let captureclock: BroadcastFrameClock | undefined
let capturevisibleunsub: (() => void) | undefined
let capturenextvisible = 0
let listenplayer = ''
let menuboardid = ''
let broadcastmenupending = false
let mediamenupending = false
let mediapipereconnecttimer: ReturnType<typeof setTimeout> | undefined
const MEDIAPIPE_RECONNECT_MS = 1000
let startpending = false
let stoppending = false
let startacktimer: ReturnType<typeof setTimeout> | undefined
let stopacktimer: ReturnType<typeof setTimeout> | undefined
const MEDIAPIPE_START_ACK_MS = 20000
const MEDIAPIPE_STOP_ACK_MS = 8000

/** PeerJS capture size. Full game-canvas frames (retina) congest the call until audio dies. */
const CAPTURE_WIDTH = 1280
const CAPTURE_HEIGHT = 720
/** Cafe-to-helper hop cap; Twitch bitrate is applied later by ffmpeg. */
const CAPTURE_MAX_BITRATEK = 8000

let captureel: HTMLCanvasElement | undefined
let capturectx: CanvasRenderingContext2D | undefined
let gamecanvas: HTMLCanvasElement | undefined

function capturefps(): number {
  return broadcastconfigreadfps()
}

function ensurecaptureel(): HTMLCanvasElement | undefined {
  if (typeof document === 'undefined') {
    return undefined
  }
  if (captureel && capturectx) {
    return captureel
  }
  const el = document.createElement('canvas')
  el.width = CAPTURE_WIDTH
  el.height = CAPTURE_HEIGHT
  const ctx = el.getContext('2d', { alpha: false, desynchronized: true })
  if (!ctx) {
    return undefined
  }
  captureel = el
  capturectx = ctx
  return el
}

function readgamecanvas(): HTMLCanvasElement | undefined {
  if (typeof document === 'undefined') {
    return undefined
  }
  if (
    ispresent(gamecanvas) &&
    gamecanvas.isConnected &&
    gamecanvas !== captureel
  ) {
    return gamecanvas
  }
  let best: HTMLCanvasElement | undefined
  let bestarea = 0
  for (const el of document.querySelectorAll('canvas')) {
    if (
      !(el instanceof HTMLCanvasElement) ||
      el === captureel ||
      !el.isConnected
    ) {
      continue
    }
    const area = el.width * el.height
    if (area > bestarea) {
      bestarea = area
      best = el
    }
  }
  gamecanvas = best
  return gamecanvas
}

function drawcaptureframe(): void {
  if (!capturectx || typeof document === 'undefined') {
    return
  }
  const game = readgamecanvas()
  capturectx.fillStyle = '#000'
  capturectx.fillRect(0, 0, CAPTURE_WIDTH, CAPTURE_HEIGHT)
  if (!game) {
    return
  }
  const sw = game.width
  const sh = game.height
  if (sw < 2 || sh < 2) {
    return
  }
  const scale = Math.min(CAPTURE_WIDTH / sw, CAPTURE_HEIGHT / sh)
  const dw = Math.round(sw * scale)
  const dh = Math.round(sh * scale)
  const dx = Math.round((CAPTURE_WIDTH - dw) / 2)
  const dy = Math.round((CAPTURE_HEIGHT - dh) / 2)
  capturectx.drawImage(game, dx, dy, dw, dh)
}

function readtvaudiosource(): MAYBE<MediaStreamTrack> {
  return mediaqueuereadaudiostream()?.getAudioTracks()[0]
}

/** Board TV call bound / redialed / dropped after go-live: swap the slot track. */
function synccapturetvtrack(): void {
  if (!ispresent(capturetvsender)) {
    return
  }
  const source = readtvaudiosource()
  if (source === capturetvsource) {
    return
  }
  capturetvsource = source
  const prev = capturetvsender.track
  capturetvsender
    .replaceTrack(ispresent(source) ? source.clone() : null)
    .then(() => {
      prev?.stop()
    })
    .catch((err: unknown) => {
      apierror(
        SOFTWARE,
        listenplayer,
        'broadcast',
        `board tv audio swap failed: ${String(err)}`,
      )
    })
}

function requestcaptureframe(): void {
  if (!ispresent(capturestream)) {
    return
  }
  synccapturetvtrack()
  drawcaptureframe()
  const track = capturestream.getVideoTracks()[0]
  if (
    track &&
    'requestFrame' in track &&
    typeof track.requestFrame === 'function'
  ) {
    track.requestFrame()
  }
}

/**
 * Same hidden/visible split as WHIP: worker clock + R3F advance when rAF stops.
 * Visible path must gate to the encode fps -- uncapped after-effects track the
 * game loop (often 60fps) and flood PeerJS / helper decode until audio dies.
 */
function startcaptureframepump(): void {
  stopcaptureframepump()
  capturenextvisible = 0
  const fps = capturefps()
  const clock = new BroadcastFrameClock()
  clock.setonrender(() => {
    broadcasthiddenrendertick()
  })
  clock.setoncapture(() => {
    if (typeof document !== 'undefined' && !document.hidden) {
      return
    }
    requestcaptureframe()
  })
  clock.start(fps)
  captureclock = clock
  const interval = 1000 / fps
  capturevisibleunsub = broadcastvisibleframesubscribe((now) => {
    if (now < capturenextvisible) {
      return
    }
    capturenextvisible =
      (capturenextvisible < now ? now : capturenextvisible) + interval
    requestcaptureframe()
  })
}

function stopcaptureframepump(): void {
  if (capturevisibleunsub) {
    capturevisibleunsub()
    capturevisibleunsub = undefined
  }
  if (captureclock) {
    captureclock.delete()
    captureclock = undefined
  }
}

function applyhelperstreamstatus(raw: MEDIAPIPE_STREAM_STATUS): void {
  mediapipewritestreaming(!!raw.streaming)
  broadcastconfigapplyencode({
    enhanced: raw.enhanced,
    dualformat: raw.dualformat,
    cropoffsetx: raw.cropoffsetx,
    fps: raw.fps,
    bitratek: raw.bitratek,
  })
  if (raw.width || raw.height) {
    broadcastconfigapplyobservedsize({
      width: raw.width,
      height: raw.height,
    })
  } else if (!raw.streaming) {
    broadcastconfigclearobservedsize()
  }
  const dests = Array.isArray(raw.destinations) ? raw.destinations : []
  let enabled:
    | {
        id: string
        label: string
        kind: string
        enabled: boolean
        keyset?: boolean
        rtmpurl?: string
      }
    | undefined
  for (let i = 0; i < dests.length; ++i) {
    if (dests[i]?.enabled) {
      enabled = dests[i]
      break
    }
  }
  if (enabled) {
    broadcastconfigapplydest({
      kind: enabled.kind,
      label: enabled.label,
      rtmpurl: enabled.rtmpurl,
      keyset: enabled.keyset === true,
    })
  } else {
    broadcastconfigcleardest()
  }
}

const GATE_MEDIA = 'use #media <peerid> first to bind mediapipe'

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

function sendtoapp(message: MEDIAPIPE_MESSAGE): boolean {
  if (!ispresent(appconn) || !appconn.open) {
    return false
  }
  void appconn.send(message)
  return true
}

function clearstartacktimer(): void {
  if (startacktimer) {
    clearTimeout(startacktimer)
    startacktimer = undefined
  }
}

function clearstopacktimer(): void {
  if (stopacktimer) {
    clearTimeout(stopacktimer)
    stopacktimer = undefined
  }
}

function clearacktimers(): void {
  clearstartacktimer()
  clearstopacktimer()
  startpending = false
  stoppending = false
}

function clearmediapipereconnecttimer(): void {
  if (mediapipereconnecttimer) {
    clearTimeout(mediapipereconnecttimer)
    mediapipereconnecttimer = undefined
  }
}

function schedulemediapipereconnect(): void {
  if (!mediapipeisbound() || mediapipereconnecttimer) {
    return
  }
  const peerid = mediapipereadboundpeerid()
  const player = listenplayer
  mediapipereconnecttimer = setTimeout(() => {
    mediapipereconnecttimer = undefined
    if (!mediapipeisbound() || mediapipeconnopen() || !peerid) {
      return
    }
    mediapipebind(player, peerid)
  }, MEDIAPIPE_RECONNECT_MS)
}

export function mediapipesend(message: MEDIAPIPE_MESSAGE) {
  sendtoapp(message)
}

function teardowncapture() {
  stopcaptureframepump()
  capturetvsender?.track?.stop()
  capturetvsender = undefined
  capturetvsource = undefined
  const call = capturecall
  capturecall = undefined
  if (ispresent(call)) {
    try {
      call.close()
    } catch {
      // ignore
    }
  }
  if (ispresent(capturestream)) {
    for (const track of capturestream.getTracks()) {
      track.stop()
    }
  }
  capturestream = undefined
  gamecanvas = undefined
  setmediapipecaptureactive(false)
}

function buildcapturestream(): MAYBE<{
  stream: MediaStream
  audiotracks: MEDIAPIPE_AUDIO_TRACK_VALUE[]
  tvslot: MAYBE<MediaStreamTrack>
}> {
  if (typeof document === 'undefined') {
    return undefined
  }
  const canvas = ensurecaptureel()
  if (!ispresent(canvas)) {
    return undefined
  }
  // 0 + requestFrame when supported (hidden-page driver); else timed capture.
  const usecaptureframe = typeof CanvasCaptureMediaStreamTrack !== 'undefined'
  const stream = canvas.captureStream(usecaptureframe ? 0 : capturefps())
  const capturevideo = stream.getVideoTracks()[0]
  if (ispresent(capturevideo)) {
    capturevideo.contentHint = 'detail'
  }
  // Receiver demuxes by index; contentHint does not survive WebRTC.
  const audiotracks: MEDIAPIPE_AUDIO_TRACK_VALUE[] = []
  const audio = synthbroadcastdestination()
  if (ispresent(audio)) {
    for (const track of audio.stream.getAudioTracks()) {
      // Clone so teardowncapture stop() cannot end the Daisy singleton tracks.
      stream.addTrack(track.clone())
      audiotracks.push(MEDIAPIPE_AUDIO_TRACK.SYNTH)
    }
  }
  // The board TV m-line must exist at offer time; a TV bound later only
  // replaceTracks into it (synccapturetvtrack), so idle TV sends silence.
  const tv = readtvaudiosource()
  const synthcontext = audio?.context
  const tvslot = ispresent(tv)
    ? tv.clone()
    : synthcontext instanceof AudioContext
      ? synthcontext.createMediaStreamDestination().stream.getAudioTracks()[0]
      : undefined
  if (ispresent(tvslot)) {
    stream.addTrack(tvslot)
    audiotracks.push(MEDIAPIPE_AUDIO_TRACK.BOARDTV)
  }
  capturetvsource = tv
  return { stream, audiotracks, tvslot }
}

function recaptureiflive() {
  teardowncapture()
  if (stoppending) {
    return
  }
  if (mediapipereadstreaming() || startpending) {
    pushcapture()
  }
}

function wirecapturecall(call: MediaConnection) {
  call.on('close', () => {
    if (capturecall !== call) {
      return
    }
    recaptureiflive()
  })
  call.on('error', (err: unknown) => {
    if (capturecall !== call) {
      return
    }
    const message =
      err &&
      typeof err === 'object' &&
      'message' in err &&
      typeof (err as { message: unknown }).message === 'string'
        ? (err as { message: string }).message
        : 'unknown error'
    apierror(SOFTWARE, listenplayer, 'broadcast', `capture call: ${message}`)
    recaptureiflive()
  })
  const pc = call.peerConnection
  if (ispresent(pc)) {
    pc.addEventListener('connectionstatechange', () => {
      if (capturecall !== call) {
        return
      }
      if (pc.connectionState === 'connected') {
        void applycapturevideocaps(call)
      }
    })
  }
}

function pushcapture() {
  teardowncapture()
  const peerid = mediapipereadboundpeerid()
  if (!peerid) {
    return
  }
  const capture = buildcapturestream()
  if (!ispresent(capture)) {
    apierror(SOFTWARE, listenplayer, 'broadcast', 'no canvas capture')
    return
  }
  capturestream = capture.stream
  setmediapipecaptureactive(true)
  startcaptureframepump()
  const metadata: MEDIAPIPE_BROADCAST_METADATA = {
    purpose: MEDIAPIPE_CALL_PURPOSE.BROADCAST,
    audiotracks: capture.audiotracks,
  }
  const call = netterminalmediacall(peerid, capture.stream, metadata)
  if (!ispresent(call)) {
    teardowncapture()
    apierror(SOFTWARE, listenplayer, 'broadcast', 'broadcast call failed')
    return
  }
  capturecall = call
  wirecapturecall(call)
  capturetvsender = call.peerConnection
    ?.getSenders()
    .find((sender) => sender.track === capture.tvslot)
  void applycapturevideocaps(call)
}

async function applycapturevideocaps(
  call: MAYBE<MediaConnection>,
): Promise<void> {
  const pc = call?.peerConnection
  if (!ispresent(pc)) {
    return
  }
  const fps = capturefps()
  const maxbitratebps = CAPTURE_MAX_BITRATEK * 1000
  try {
    for (const sender of pc.getSenders()) {
      if (sender.track?.kind !== 'video') {
        continue
      }
      const params = sender.getParameters()
      const encodings = params.encodings?.length ? [...params.encodings] : [{}]
      encodings[0] = {
        ...encodings[0],
        maxBitrate: maxbitratebps,
        maxFramerate: fps,
      }
      await sender.setParameters({
        ...params,
        encodings,
      })
    }
  } catch (err: unknown) {
    apierror(
      SOFTWARE,
      listenplayer,
      'broadcast',
      `capture encode caps failed: ${String(err)}`,
    )
  }
}

function handlemessage(raw: unknown) {
  if (!ismediapipemessage(raw)) {
    return
  }
  if (raw.type === 'mediapipe:bindack' && raw.ok) {
    const detail = String(raw.detail ?? '').trim()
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
    applyhelperstreamstatus(raw)
    const statusline = String(raw.status ?? '').trim()
    if (statusline) {
      apilog(SOFTWARE, listenplayer, `mediapipe ${statusline}`)
    }
    if (raw.streaming) {
      clearstartacktimer()
      startpending = false
    } else {
      const destlistrefresh =
        statusline === 'idle' || statusline === 'streaming'
      if (destlistrefresh && (startpending || stoppending)) {
        // destlist during start/stop wait must not tear capture or clear acks
      } else {
        clearstopacktimer()
        stoppending = false
        startpending = false
        teardowncapture()
      }
    }
    if (broadcastmenupending) {
      broadcastmenupending = false
      showbroadcastmenu(listenplayer)
    }
    if (mediamenupending) {
      mediamenupending = false
      sendtoapp({ type: 'mediapipe:settings:get' })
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
    const detail = String(raw.detail ?? '').trim()
    const cookies = String(raw.cookiesbrowser ?? '').trim()
    const cache = Number(raw.cachebytes) || 0
    mediapipewritesettings({
      cookiesbrowser: cookies,
      cachebytes: cache,
    })
    if (detail) {
      apierror(SOFTWARE, listenplayer, 'media', detail)
      return
    }
    showmediamenu(listenplayer, menuboardid)
  }
  if (raw.type === 'mediapipe:viz:status') {
    const detail = String(raw.detail ?? '').trim()
    const label = String(raw.label ?? raw.preset ?? '').trim()
    if (!raw.ok) {
      apierror(
        SOFTWARE,
        listenplayer,
        'media',
        detail || 'no audio-only visualizer playing',
      )
      return
    }
    apilog(
      SOFTWARE,
      listenplayer,
      label ? `media viz ${label}` : 'media viz ok',
    )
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
      peerid: local ?? '',
      capabilities: MEDIAPIPE_DEFAULT_CAPABILITIES,
    })
  })
  conn.on('close', () => {
    if (appconn === conn) {
      appconn = undefined
      clearacktimers()
      mediapipewritestreaming(false)
      teardowncapture()
      const closed = oncloseboundlistener
      if (closed) {
        closed()
      }
      schedulemediapipereconnect()
    }
  })
}

export function mediapipebind(player: string, peerid: string): void {
  const trimmed = withmpprefix(peerid)
  if (!trimmed?.toLowerCase().startsWith('mp_')) {
    apierror(SOFTWARE, player, 'media', 'usage: #media <mp_peerid>')
    return
  }
  listenplayer = player
  rememberbroadcastsecret(trimmed)
  mediapipewriteboundpeerid(trimmed)
  clearmediapipereconnecttimer()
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
  clearmediapipereconnecttimer()
  clearacktimers()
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
  startpending = true
  stoppending = false
  clearstopacktimer()
  pushcapture()
  if (!ispresent(capturecall)) {
    startpending = false
    return
  }
  if (!sendtoapp({ type: 'mediapipe:stream:golive' })) {
    startpending = false
    teardowncapture()
    apierror(
      SOFTWARE,
      player,
      'broadcast',
      'mediapipe disconnected; start did not reach helper',
    )
    return
  }
  apilog(SOFTWARE, player, 'mediapipe starting')
  clearstartacktimer()
  startacktimer = setTimeout(() => {
    startacktimer = undefined
    if (!startpending) {
      return
    }
    startpending = false
    sendtoapp({ type: 'mediapipe:stream:stop' })
    teardowncapture()
    apierror(SOFTWARE, listenplayer, 'broadcast', 'mediapipe start timed out')
  }, MEDIAPIPE_START_ACK_MS)
}

export function mediapipestopstream(player: string): boolean {
  if (
    !mediapipereadstreaming() &&
    !mediapipeisbound() &&
    !startpending &&
    !stoppending
  ) {
    return false
  }
  if (!sendtoapp({ type: 'mediapipe:stream:stop' })) {
    clearacktimers()
    mediapipewritestreaming(false)
    teardowncapture()
    apierror(
      SOFTWARE,
      player,
      'broadcast',
      'mediapipe disconnected; stop did not reach helper',
    )
    return true
  }
  startpending = false
  clearstartacktimer()
  stoppending = true
  apilog(SOFTWARE, player, 'mediapipe stopping')
  clearstopacktimer()
  stopacktimer = setTimeout(() => {
    stopacktimer = undefined
    if (!stoppending) {
      return
    }
    stoppending = false
    apierror(SOFTWARE, listenplayer, 'broadcast', 'mediapipe stop timed out')
  }, MEDIAPIPE_STOP_ACK_MS)
  return true
}

export function mediapipestreamingactive(): boolean {
  return mediapipereadstreaming()
}

export function mediapipemenu(player: string, boardid = ''): void {
  listenplayer = player
  menuboardid = boardid.trim()
  if (mediapipeisbound() && mediapipeconnopen()) {
    mediamenupending = true
    if (!sendtoapp({ type: 'mediapipe:stream:destlist' })) {
      mediamenupending = false
      showmediamenu(player, menuboardid)
    }
    return
  }
  showmediamenu(player, menuboardid)
}

/** Open #broadcast menu; when #media is bound, refresh from helper stream status first. */
export function mediapipebroadcastmenu(player: string): void {
  listenplayer = player
  if (mediapipeisbound() && mediapipeconnopen()) {
    broadcastmenupending = true
    sendtoapp({ type: 'mediapipe:stream:destlist' })
    return
  }
  showbroadcastmenu(player)
}

export function mediapipesetcookies(player: string, browser: string): void {
  if (!mediapipegatemedia(player)) {
    return
  }
  listenplayer = player
  const trimmed = String(browser ?? '').trim()
  const value = trimmed.toLowerCase() === 'off' ? '' : trimmed
  sendtoapp({ type: 'mediapipe:settings:cookies', browser: value })
}

/** Switch audio-only visualizer to a new random preset. */
export function mediapipevizrandom(player: string): void {
  if (!mediapipegatemedia(player)) {
    return
  }
  listenplayer = player
  sendtoapp({ type: 'mediapipe:viz:random' })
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
  rememberbroadcastsecret(dest.streamkey)
  broadcastconfigapplydest(dest)
  sendtoapp({ type: 'mediapipe:stream:destset', dest })
  apilog(
    SOFTWARE,
    player,
    `mediapipe dest ${dest.kind} ${dest.enabled ? 'on' : 'off'}`,
  )
}

export function mediapipesetencode(
  player: string,
  encode: {
    enhanced?: boolean
    dualformat?: boolean
    cropoffsetx?: number
    fps?: number
    bitratek?: number
  },
): void {
  if (!mediapipegatemedia(player)) {
    return
  }
  if (
    (encode.fps !== undefined ||
      encode.bitratek !== undefined ||
      encode.enhanced !== undefined) &&
    mediapipereadstreaming()
  ) {
    apierror(
      SOFTWARE,
      player,
      'broadcast',
      'stop broadcast before changing bitrate|fps|enhanced',
    )
    return
  }
  listenplayer = player
  const payload: {
    enhanced?: boolean
    fps?: number
    bitratek?: number
  } = {}
  if (encode.enhanced !== undefined) {
    payload.enhanced = encode.enhanced
  }
  if (encode.fps !== undefined) {
    payload.fps = encode.fps
  }
  if (encode.bitratek !== undefined) {
    payload.bitratek = encode.bitratek
  }
  broadcastconfigapplyencode(payload)
  sendtoapp({ type: 'mediapipe:stream:encode', ...payload })
  const parts: string[] = []
  if (encode.enhanced !== undefined) {
    parts.push(`enhanced ${encode.enhanced ? 'on' : 'off'}`)
  }
  if (encode.fps !== undefined) {
    parts.push(`fps ${encode.fps}`)
  }
  if (encode.bitratek !== undefined) {
    parts.push(`bitrate ${encode.bitratek}`)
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
