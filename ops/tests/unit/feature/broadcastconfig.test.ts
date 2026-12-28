import {
  broadcastconfigapplydest,
  broadcastconfigapplyencode,
  broadcastconfigapplyobservedsize,
  broadcastconfigcleardest,
  broadcastconfigclearobservedsize,
  broadcastconfighasmediapipedest,
  broadcastconfighastransport,
  broadcastconfigreadbitratek,
  broadcastconfigreadenhanced,
  broadcastconfigreadfps,
  broadcastconfigtablerows,
} from 'zss/feature/broadcast/broadcastconfig'
import { DEFAULT_STREAM_CONFIG } from 'zss/feature/broadcast/webbroadcastconstants'

describe('broadcastconfig helper sync', () => {
  afterEach(() => {
    broadcastconfigcleardest()
    broadcastconfigclearobservedsize()
    broadcastconfigapplyencode({
      enhanced: true,
      dualformat: false,
      cropoffsetx: 0.5,
      fps: DEFAULT_STREAM_CONFIG.maxFramerate,
      bitratek: DEFAULT_STREAM_CONFIG.maxBitrate,
    })
  })

  it('applies dest keyset without a streamkey', () => {
    broadcastconfigapplydest({
      kind: 'twitch',
      label: 'Twitch',
      rtmpurl: 'rtmp://live.twitch.tv/app',
      keyset: true,
    })
    expect(broadcastconfighasmediapipedest()).toBe(true)
    expect(broadcastconfighastransport()).toBe(true)
    const rows = broadcastconfigtablerows({
      mediapipelive: false,
      intablive: false,
    })
    expect(rows.find((r) => r[0] === 'key')?.[1]).toBe('set')
    expect(rows.find((r) => r[0] === 'dest')?.[1]).toBe('Twitch')
  })

  it('clears dest when helper has none enabled', () => {
    broadcastconfigapplydest({
      kind: 'youtube',
      label: 'YouTube',
      keyset: true,
    })
    broadcastconfigcleardest()
    expect(broadcastconfighasmediapipedest()).toBe(false)
    expect(broadcastconfighastransport()).toBe(false)
  })

  it('applies encode flags from helper status', () => {
    broadcastconfigapplyencode({ enhanced: false, dualformat: true })
    expect(broadcastconfigreadenhanced()).toBe(false)
    const rows = broadcastconfigtablerows({
      mediapipelive: true,
      intablive: false,
    })
    expect(rows.find((r) => r[0] === 'enhanced')?.[1]).toBe('off')
    expect(rows.find((r) => r[0] === 'dualformat')).toBeUndefined()
    expect(rows.find((r) => r[0] === 'crop')).toBeUndefined()
  })

  it('applies and clamps bitrate and fps', () => {
    broadcastconfigapplyencode({ fps: 24, bitratek: 2500 })
    expect(broadcastconfigreadfps()).toBe(24)
    expect(broadcastconfigreadbitratek()).toBe(2500)
    broadcastconfigapplyencode({ fps: 5, bitratek: 99999 })
    expect(broadcastconfigreadfps()).toBe(15)
    expect(broadcastconfigreadbitratek()).toBe(8000)
    const rows = broadcastconfigtablerows({
      mediapipelive: false,
      intablive: false,
    })
    expect(rows.find((r) => r[0] === 'fps')?.[1]).toBe('15')
    expect(rows.find((r) => r[0] === 'bitrate')?.[1]).toBe('8000k')
    expect(rows.find((r) => r[0] === 'size')).toBeUndefined()
  })

  it('shows observed size from helper status without storing as pref', () => {
    broadcastconfigapplyobservedsize({ width: 1280, height: 720 })
    const rows = broadcastconfigtablerows({
      mediapipelive: true,
      intablive: false,
    })
    expect(rows.find((r) => r[0] === 'size')?.[1]).toBe('1280x720')
  })
})
