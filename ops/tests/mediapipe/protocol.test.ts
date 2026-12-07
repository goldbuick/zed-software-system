import { readbroadcastactive, setbroadcastactive } from 'zss/feature/broadcast/broadcastactive'
import {
  ismediapipepeerid,
  withmpprefix,
  MEDIAPIPE_COMPAT_BLURB,
  MEDIAPIPE_PEER_PREFIX,
  ismediapipemessage,
} from 'zss/feature/mediapipe/protocol'
import {
  mediapipewritestreaming,
  mediapipereadstreaming,
  mediapipewriteboundpeerid,
  mediapipereadboundpeerid,
  mediapipeclearboundpeerid,
} from 'zss/feature/mediapipe/session'

describe('mediapipe protocol', () => {
  it('detects mp_ peer ids', () => {
    expect(ismediapipepeerid('mp_abc')).toBe(true)
    expect(ismediapipepeerid('ms_abc')).toBe(false)
    expect(ismediapipepeerid('mq_abc')).toBe(false)
    expect(withmpprefix('abc')).toBe('mp_abc')
    expect(withmpprefix('mp_xyz')).toBe('mp_xyz')
    expect(MEDIAPIPE_PEER_PREFIX).toBe('mp_')
  })

  it('exposes ASCII compat blurb', () => {
    expect(MEDIAPIPE_COMPAT_BLURB.includes('dualformat+enhanced')).toBe(true)
  })

  it('accepts settings message types', () => {
    expect(
      ismediapipemessage({
        type: 'mediapipe:settings:cookies',
        browser: 'firefox',
      }),
    ).toBe(true)
    expect(
      ismediapipemessage({ type: 'mediapipe:settings:cleardownloads' }),
    ).toBe(true)
    expect(ismediapipemessage({ type: 'mediapipe:settings:get' })).toBe(true)
    expect(
      ismediapipemessage({
        type: 'mediapipe:settings:status',
        cookiesbrowser: 'firefox',
        cachebytes: 0,
      }),
    ).toBe(true)
  })
})

describe('broadcast exclusivity flags', () => {
  afterEach(() => {
    mediapipewritestreaming(false)
    mediapipeclearboundpeerid()
    setbroadcastactive(false)
  })

  it('tracks companion streaming separately from WHIP', () => {
    expect(mediapipereadstreaming()).toBe(false)
    expect(readbroadcastactive()).toBe(false)
    mediapipewritestreaming(true)
    expect(mediapipereadstreaming()).toBe(true)
    expect(readbroadcastactive()).toBe(false)
    setbroadcastactive(true)
    expect(readbroadcastactive()).toBe(true)
  })

  it('tracks session bind peer id', () => {
    mediapipewriteboundpeerid('mp_testpeer')
    expect(mediapipereadboundpeerid()).toBe('mp_testpeer')
    mediapipeclearboundpeerid()
    expect(mediapipereadboundpeerid()).toBe('')
  })
})
