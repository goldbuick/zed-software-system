/** Cafe <-> mediapipe PeerJS control protocol (single peer mp_). */

export const MEDIAPIPE_PROTOCOL = 'mediapipe/v1'

export const MEDIAPIPE_PEER_PREFIX = 'mp_'

/** MediaConnection metadata.purpose */
export const MEDIAPIPE_CALL_PURPOSE = {
  BOARDTV: 'boardtv',
  BROADCAST: 'broadcast',
} as const

export type MEDIAPIPE_CALL_PURPOSE_VALUE =
  (typeof MEDIAPIPE_CALL_PURPOSE)[keyof typeof MEDIAPIPE_CALL_PURPOSE]

/** Broadcast metadata.audiotracks: one entry per audio track, in addTrack order. */
export const MEDIAPIPE_AUDIO_TRACK = {
  SYNTH: 'synth',
  BOARDTV: 'boardtv',
} as const

export type MEDIAPIPE_AUDIO_TRACK_VALUE =
  (typeof MEDIAPIPE_AUDIO_TRACK)[keyof typeof MEDIAPIPE_AUDIO_TRACK]

export type MEDIAPIPE_BROADCAST_METADATA = {
  purpose: typeof MEDIAPIPE_CALL_PURPOSE.BROADCAST
  audiotracks: MEDIAPIPE_AUDIO_TRACK_VALUE[]
}

export type MEDIAPIPE_CAPABILITIES = {
  queue: boolean
  stream: boolean
}

export type MEDIAPIPE_HELLO = {
  type: 'mediapipe:hello'
  protocol: typeof MEDIAPIPE_PROTOCOL
  role: 'cafe' | 'app'
  peerid: string
  capabilities: MEDIAPIPE_CAPABILITIES
}

export type MEDIAPIPE_BIND_ACK = {
  type: 'mediapipe:bindack'
  ok: boolean
  peerid: string
  capabilities: MEDIAPIPE_CAPABILITIES
  /** Optional link detail (e.g. data open, cafe hello). */
  detail?: string
}

export type MEDIAPIPE_QUEUE_ADD = {
  type: 'mediapipe:queue:add'
  url: string
  player: string
  name: string
}

export type MEDIAPIPE_QUEUE_SKIP = {
  type: 'mediapipe:queue:skip'
}

export type MEDIAPIPE_QUEUE_CLEAR = {
  type: 'mediapipe:queue:clear'
}

export type MEDIAPIPE_QUEUE_SET_LIMIT = {
  type: 'mediapipe:queue:setlimit'
  limit: number
}

export type MEDIAPIPE_QUEUE_APPROVE = {
  type: 'mediapipe:queue:approve'
  index: number
}

export type MEDIAPIPE_QUEUE_REJECT = {
  type: 'mediapipe:queue:reject'
  index: number
}

export type MEDIAPIPE_QUEUE_REQUEST_CALL = {
  type: 'mediapipe:queue:requestcall'
}

export type MEDIAPIPE_QUEUE_SNAPSHOT = {
  type: 'mediapipe:queue:snapshot'
  urls: string[]
  names: string[]
  titles?: string[]
  submittedats?: number[]
  index: number
  limit: number
  pendingurls?: string[]
  pendingnames?: string[]
  pendingtitles?: string[]
  pendingdurations?: number[]
  playedurls?: string[]
  playednames?: string[]
  playedtitles?: string[]
  playedsubmittedats?: number[]
}

export type MEDIAPIPE_QUEUE_STATUS = {
  type: 'mediapipe:queue:status'
  status: string
  detail?: string
  player?: string
}

export type MEDIAPIPE_STREAM_DEST = {
  id: string
  kind: 'twitch' | 'youtube' | 'tiktok' | 'custom'
  label: string
  rtmpurl: string
  /** Present only on destset from cafe; never echoed in status. */
  streamkey?: string
  enabled: boolean
}

export type MEDIAPIPE_STREAM_DEST_LIST = {
  type: 'mediapipe:stream:destlist'
}

export type MEDIAPIPE_STREAM_DEST_SET = {
  type: 'mediapipe:stream:destset'
  dest: MEDIAPIPE_STREAM_DEST
}

export type MEDIAPIPE_STREAM_DEST_ENABLE = {
  type: 'mediapipe:stream:destenable'
  id: string
  enabled: boolean
}

export type MEDIAPIPE_STREAM_ENCODE = {
  type: 'mediapipe:stream:encode'
  enhanced?: boolean
  dualformat?: boolean
  cropoffsetx?: number
  fps?: number
  bitratek?: number
}

export type MEDIAPIPE_STREAM_GOLIVE = {
  type: 'mediapipe:stream:golive'
}

export type MEDIAPIPE_STREAM_STOP = {
  type: 'mediapipe:stream:stop'
}

export type MEDIAPIPE_STREAM_STATUS = {
  type: 'mediapipe:stream:status'
  status: string
  streaming: boolean
  enhanced?: boolean
  dualformat?: boolean
  cropoffsetx?: number
  fps?: number
  bitratek?: number
  /** Observed job size (read-only; not an encode pref). */
  width?: number
  height?: number
  destinations?: {
    id: string
    label: string
    kind: string
    enabled: boolean
    /** Present when helper has a stream key; key itself is never sent. */
    keyset?: boolean
    rtmpurl?: string
  }[]
}

export type MEDIAPIPE_SETTINGS_COOKIES = {
  type: 'mediapipe:settings:cookies'
  browser: string
}

export type MEDIAPIPE_SETTINGS_CLEAR_DOWNLOADS = {
  type: 'mediapipe:settings:cleardownloads'
}

export type MEDIAPIPE_SETTINGS_GET = {
  type: 'mediapipe:settings:get'
}

export type MEDIAPIPE_SETTINGS_STATUS = {
  type: 'mediapipe:settings:status'
  cookiesbrowser: string
  cachebytes: number
  detail?: string
}

export type MEDIAPIPE_VIZ_RANDOM = {
  type: 'mediapipe:viz:random'
}

export type MEDIAPIPE_VIZ_STATUS = {
  type: 'mediapipe:viz:status'
  ok: boolean
  preset?: string
  label?: string
  detail?: string
}

export type MEDIAPIPE_MESSAGE =
  | MEDIAPIPE_HELLO
  | MEDIAPIPE_BIND_ACK
  | MEDIAPIPE_QUEUE_ADD
  | MEDIAPIPE_QUEUE_SKIP
  | MEDIAPIPE_QUEUE_CLEAR
  | MEDIAPIPE_QUEUE_SET_LIMIT
  | MEDIAPIPE_QUEUE_APPROVE
  | MEDIAPIPE_QUEUE_REJECT
  | MEDIAPIPE_QUEUE_REQUEST_CALL
  | MEDIAPIPE_QUEUE_SNAPSHOT
  | MEDIAPIPE_QUEUE_STATUS
  | MEDIAPIPE_STREAM_DEST_LIST
  | MEDIAPIPE_STREAM_DEST_SET
  | MEDIAPIPE_STREAM_DEST_ENABLE
  | MEDIAPIPE_STREAM_ENCODE
  | MEDIAPIPE_STREAM_GOLIVE
  | MEDIAPIPE_STREAM_STOP
  | MEDIAPIPE_STREAM_STATUS
  | MEDIAPIPE_SETTINGS_COOKIES
  | MEDIAPIPE_SETTINGS_CLEAR_DOWNLOADS
  | MEDIAPIPE_SETTINGS_GET
  | MEDIAPIPE_SETTINGS_STATUS
  | MEDIAPIPE_VIZ_RANDOM
  | MEDIAPIPE_VIZ_STATUS

export function ismediapipemessage(data: unknown): data is MEDIAPIPE_MESSAGE {
  if (!data || typeof data !== 'object') {
    return false
  }
  const type = (data as { type?: unknown }).type
  return typeof type === 'string' && type.startsWith('mediapipe:')
}

export function ismediapipepeerid(value: string): boolean {
  return String(value || '')
    .trim()
    .toLowerCase()
    .startsWith(MEDIAPIPE_PEER_PREFIX)
}

export function withmpprefix(peerid: string): string {
  const trimmed = String(peerid || '').trim()
  if (!trimmed) {
    return trimmed
  }
  if (trimmed.toLowerCase().startsWith(MEDIAPIPE_PEER_PREFIX)) {
    return trimmed
  }
  return MEDIAPIPE_PEER_PREFIX + trimmed
}

export const MEDIAPIPE_DEFAULT_CAPABILITIES: MEDIAPIPE_CAPABILITIES = {
  queue: true,
  stream: true,
}
