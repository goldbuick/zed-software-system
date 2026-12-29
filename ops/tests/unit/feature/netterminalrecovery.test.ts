import {
  issignalrecoverableerrortype,
  netterminalhandshaketimeoutaction,
  netterminalinstallmediapipeleavekeepalive,
  netterminalopenlog,
  netterminalreconnectverifyaction,
  netterminalshoulddialjoinhost,
  netterminalshouldkeepaliveremoteleave,
  netterminalsignalerroraction,
} from 'zss/feature/netterminalrecovery'

describe('netterminal keep-alive recovery policy', () => {
  it('treats signaling socket errors as recoverable', () => {
    expect(issignalrecoverableerrortype('network')).toBe(true)
    expect(issignalrecoverableerrortype('server-error')).toBe(true)
    expect(issignalrecoverableerrortype('socket-error')).toBe(true)
    expect(issignalrecoverableerrortype('socket-closed')).toBe(true)
    expect(issignalrecoverableerrortype('webrtc')).toBe(false)
  })

  it('keeps the same Peer on recoverable errors after the first open', () => {
    expect(
      netterminalsignalerroraction({
        type: 'network',
        everopened: true,
        destroyed: false,
      }),
    ).toBe('keepalive')
    expect(
      netterminalsignalerroraction({
        type: 'socket-closed',
        everopened: true,
        destroyed: false,
      }),
    ).toBe('keepalive')
  })

  it('recreates only when the Peer never opened or is destroyed', () => {
    expect(
      netterminalsignalerroraction({
        type: 'network',
        everopened: false,
        destroyed: false,
      }),
    ).toBe('recreate')
    expect(
      netterminalsignalerroraction({
        type: 'network',
        everopened: true,
        destroyed: true,
      }),
    ).toBe('recreate')
  })

  it('clears id only on the initial unavailable-id claim', () => {
    expect(
      netterminalsignalerroraction({
        type: 'unavailable-id',
        everopened: false,
        destroyed: false,
      }),
    ).toBe('clearid')
    expect(
      netterminalsignalerroraction({
        type: 'unavailable-id',
        everopened: true,
        destroyed: false,
      }),
    ).toBe('keepalive')
  })

  it('retries reconnect after open instead of recreating the Peer', () => {
    expect(
      netterminalreconnectverifyaction({
        open: false,
        destroyed: false,
        everopened: true,
      }),
    ).toBe('retry')
    expect(
      netterminalreconnectverifyaction({
        open: true,
        destroyed: false,
        everopened: true,
      }),
    ).toBe('ok')
    expect(
      netterminalhandshaketimeoutaction({
        open: false,
        destroyed: false,
        everopened: false,
      }),
    ).toBe('recreate')
  })

  it('logs only the first open and recovery from a reported outage', () => {
    expect(
      netterminalopenlog({ everopened: false, outagereported: false }),
    ).toBe('first')
    expect(
      netterminalopenlog({ everopened: false, outagereported: true }),
    ).toBe('first')
    expect(
      netterminalopenlog({ everopened: true, outagereported: false }),
    ).toBe('quiet')
    expect(netterminalopenlog({ everopened: true, outagereported: true })).toBe(
      'reconnected',
    )
  })

  it('does not redial the host while the join link is open or pending', () => {
    expect(
      netterminalshoulddialjoinhost({
        joindone: true,
        hostconnopen: true,
        dialpending: false,
      }),
    ).toBe(false)
    expect(
      netterminalshoulddialjoinhost({
        joindone: true,
        hostconnopen: false,
        dialpending: true,
      }),
    ).toBe(false)
    expect(
      netterminalshoulddialjoinhost({
        joindone: false,
        hostconnopen: false,
        dialpending: false,
      }),
    ).toBe(true)
  })

  it('treats mediapipe helper LEAVE as signaling keep-alive', () => {
    expect(netterminalshouldkeepaliveremoteleave('mp_abc')).toBe(true)
    expect(netterminalshouldkeepaliveremoteleave(' MP_ABC ')).toBe(true)
    expect(netterminalshouldkeepaliveremoteleave('joinpeer')).toBe(false)
  })

  it('does not forward mediapipe LEAVE into PeerJS connection cleanup', () => {
    const seen: string[] = []
    const peer = {
      _handleMessage(message: { type?: string; src?: string }) {
        seen.push(`${message.type}:${message.src ?? ''}`)
      },
    }
    netterminalinstallmediapipeleavekeepalive(peer)
    peer._handleMessage({ type: 'LEAVE', src: 'mp_helper' })
    peer._handleMessage({ type: 'LEAVE', src: 'joinpeer' })
    peer._handleMessage({ type: 'OFFER', src: 'mp_helper' })
    expect(seen).toEqual(['LEAVE:joinpeer', 'OFFER:mp_helper'])
  })
})
