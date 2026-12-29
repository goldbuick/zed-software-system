/** Signaling recovery policy for the clique Peer. Keep live P2P calls up. */

export function issignalrecoverableerrortype(type: string): boolean {
  return (
    type === 'network' ||
    type === 'server-error' ||
    type === 'socket-error' ||
    type === 'socket-closed'
  )
}

export type NETTERMINAL_SIGNAL_ERROR_ACTION =
  | 'ignore'
  | 'keepalive'
  | 'recreate'
  | 'clearid'

export function netterminalsignalerroraction(opts: {
  type: string
  everopened: boolean
  destroyed: boolean
}): NETTERMINAL_SIGNAL_ERROR_ACTION {
  const type = opts.type
  if (
    type === 'disconnected' ||
    type === 'peer-unavailable' ||
    type === 'webrtc'
  ) {
    return 'ignore'
  }
  if (type === 'invalid-id' || type === 'unavailable-id') {
    if (!opts.everopened) {
      return 'clearid'
    }
    return opts.destroyed ? 'recreate' : 'keepalive'
  }
  if (issignalrecoverableerrortype(type)) {
    if (!opts.everopened || opts.destroyed) {
      return 'recreate'
    }
    return 'keepalive'
  }
  return 'ignore'
}

export type NETTERMINAL_RECONNECT_VERIFY_ACTION = 'ok' | 'retry' | 'recreate'

export function netterminalreconnectverifyaction(opts: {
  open: boolean
  destroyed: boolean
  everopened: boolean
}): NETTERMINAL_RECONNECT_VERIFY_ACTION {
  if (opts.open) {
    return 'ok'
  }
  if (!opts.everopened || opts.destroyed) {
    return 'recreate'
  }
  return 'retry'
}

export function netterminalhandshaketimeoutaction(opts: {
  open: boolean
  everopened: boolean
  destroyed: boolean
}): NETTERMINAL_RECONNECT_VERIFY_ACTION {
  return netterminalreconnectverifyaction(opts)
}

export type NETTERMINAL_OPEN_LOG = 'first' | 'reconnected' | 'quiet'

/** What the tape shows when the clique Peer opens. */
export function netterminalopenlog(opts: {
  everopened: boolean
  outagereported: boolean
}): NETTERMINAL_OPEN_LOG {
  if (!opts.everopened) {
    return 'first'
  }
  return opts.outagereported ? 'reconnected' : 'quiet'
}

export function netterminalshoulddialjoinhost(opts: {
  joindone: boolean
  hostconnopen: boolean
  dialpending: boolean
}): boolean {
  if (opts.hostconnopen || opts.dialpending) {
    return false
  }
  return true
}

/** PeerServer LEAVE for a mediapipe helper is signaling-plane only. */
export function netterminalshouldkeepaliveremoteleave(peerid: string): boolean {
  return peerid.trim().toLowerCase().startsWith('mp_')
}

export type NETTERMINAL_SIGNAL_MESSAGE = {
  type?: string
  src?: string
}

export type NETTERMINAL_SIGNAL_PEER = {
  _handleMessage: (message: NETTERMINAL_SIGNAL_MESSAGE) => void
}

/**
 * PeerJS closes every DataConnection / MediaConnection on LEAVE. Helper
 * signaling reconnect emits LEAVE while the P2P sessions are still live.
 */
export function netterminalinstallmediapipeleavekeepalive(peer: object): void {
  const signalpeer = peer as NETTERMINAL_SIGNAL_PEER
  const handle = signalpeer._handleMessage.bind(signalpeer)
  signalpeer._handleMessage = (message) => {
    if (
      message?.type === 'LEAVE' &&
      netterminalshouldkeepaliveremoteleave(String(message.src ?? ''))
    ) {
      return
    }
    handle(message)
  }
}
