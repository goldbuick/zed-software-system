import { setbroadcastactive } from 'zss/feature/broadcast/broadcastactive'
import {
  clearbroadcastsecrets,
  maskbroadcastsecrets,
  readbroadcastsecretslive,
  rememberbroadcastsecret,
  rememberbroadcastsecretsfromcli,
  secretstringsfromcliline,
  setmediapipecaptureactive,
} from 'zss/feature/broadcast/broadcastsecrets'
import { mediapipeclearboundpeerid } from 'zss/feature/mediapipe/session'
import { nextterminalhistory } from 'zss/screens/terminal/terminalinputhelpers'

describe('broadcast secrets mask', () => {
  afterEach(() => {
    clearbroadcastsecrets()
    setbroadcastactive(false)
    setmediapipecaptureactive(false)
    mediapipeclearboundpeerid()
  })

  it('parses broadcast, chat, and media credential args', () => {
    expect(secretstringsfromcliline('#broadcast twitch live_abc')).toEqual([
      'live_abc',
    ])
    expect(
      secretstringsfromcliline(
        '#broadcast youtube rtmp://a.example/app yt_secret',
      ),
    ).toEqual(['yt_secret'])
    expect(
      secretstringsfromcliline('#broadcast whip twitch whip_bearer'),
    ).toEqual(['whip_bearer'])
    expect(secretstringsfromcliline('#broadcast ivs-ll ivs_key')).toEqual([
      'ivs_key',
    ])
    expect(secretstringsfromcliline('#broadcast ivs-rt part_token')).toEqual([
      'part_token',
    ])
    expect(
      secretstringsfromcliline('#chat start twitch chan twitchtoken=oauth:tok'),
    ).toEqual(['oauth:tok'])
    expect(
      secretstringsfromcliline(
        '#chat profile save home bluesky rk handle at://feed app_pw',
      ),
    ).toEqual(['app_pw'])
    expect(secretstringsfromcliline('#media mp_peerid123')).toEqual([
      'mp_peerid123',
    ])
    expect(secretstringsfromcliline('#broadcast fps 60')).toEqual([])
    expect(secretstringsfromcliline('#chat start twitch mychannel')).toEqual([])
  })

  it('does not mask when idle', () => {
    rememberbroadcastsecret('live_abc')
    expect(readbroadcastsecretslive()).toBe(false)
    expect(maskbroadcastsecrets('#broadcast twitch live_abc')).toBe(
      '#broadcast twitch live_abc',
    )
  })

  it('masks same-length stars while WHIP or mediapipe capture is live', () => {
    rememberbroadcastsecret('live_abc')
    setbroadcastactive(true)
    expect(readbroadcastsecretslive()).toBe(true)
    expect(maskbroadcastsecrets('key live_abc')).toBe('key ********')
    expect(maskbroadcastsecrets('key live_abc').length).toBe('key live_abc'.length)

    setbroadcastactive(false)
    setmediapipecaptureactive(true)
    expect(maskbroadcastsecrets('#broadcast twitch live_abc')).toBe(
      '#broadcast twitch ********',
    )
  })

  it('masks mp_ ids in painted text while live', () => {
    setmediapipecaptureactive(true)
    const line = 'mediapipe connecting mp_peerid123'
    expect(maskbroadcastsecrets(line)).toBe(
      'mediapipe connecting ************',
    )
    expect(maskbroadcastsecrets(line).length).toBe(line.length)
  })

  it('masks CLI credential args from the current line while live', () => {
    setbroadcastactive(true)
    expect(maskbroadcastsecrets('#broadcast twitch live_xyz')).toBe(
      '#broadcast twitch ********',
    )
    expect(
      maskbroadcastsecrets('#chat start twitch chan twitchtoken=secretok'),
    ).toBe('#chat start twitch chan twitchtoken=********')
  })

  it('keeps public config visible while live', () => {
    setbroadcastactive(true)
    rememberbroadcastsecretsfromcli(
      '#broadcast custom rtmp://live.example/app streamkey99',
    )
    expect(
      maskbroadcastsecrets('#broadcast custom rtmp://live.example/app streamkey99'),
    ).toBe('#broadcast custom rtmp://live.example/app ***********')
    expect(maskbroadcastsecrets('#broadcast fps 60')).toBe('#broadcast fps 60')
  })
})

describe('cli history keeps broadcast lines', () => {
  it('stores #broadcast commands in history', () => {
    const next = nextterminalhistory(
      ['', '#watch foo', '#broadcast twitch live_abc'],
      '#broadcast start',
    )
    expect(next).toEqual([
      '',
      '#broadcast start',
      '#watch foo',
      '#broadcast twitch live_abc',
    ])
  })
})
