import {
  float32tos16le,
  interleaveplanar,
} from 'ops/mediapipe/src/shared/pcmaudio'
import { vodexcludesboardtv } from 'ops/mediapipe/src/shared/audiobus'
import { buildrtmpegressargs } from 'ops/mediapipe/src/main/lib/rtmpargs'
import {
  buildtwitchv3configbody,
  parsetwitchv3config,
  picktwitchpublishurl,
} from 'ops/mediapipe/src/main/lib/ertmp'
import { clampstreamencodesize } from 'ops/mediapipe/src/shared/streamsize'

describe('pcmaudio', () => {
  it('converts float32 to s16le with clipping', () => {
    const buf = float32tos16le(new Float32Array([0, 1, -1, 2, -2, 0.5]))
    const view = new Int16Array(buf)
    expect(view[0]).toBe(0)
    expect(view[1]).toBe(0x7fff)
    expect(view[2]).toBe(-0x8000)
    expect(view[3]).toBe(0x7fff)
    expect(view[4]).toBe(-0x8000)
    expect(view[5]).toBe(Math.round(0.5 * 0x7fff))
  })

  it('interleaves planar channels', () => {
    const out = interleaveplanar(
      new Float32Array([1, 2]),
      new Float32Array([3, 4]),
    )
    expect(Array.from(out)).toEqual([1, 3, 2, 4])
  })
})

describe('vodexcludesboardtv', () => {
  it('returns true when vod has no board-tv track ids', () => {
    expect(vodexcludesboardtv(['a', 'b'], ['tv1'])).toBe(true)
    expect(vodexcludesboardtv(['a', 'tv1'], ['tv1'])).toBe(false)
  })
})

describe('buildrtmpegressargs', () => {
  it('builds classic single live pcm input before video pipe', () => {
    const args = buildrtmpegressargs({
      width: 1280,
      height: 720,
      fps: 30,
      bitratek: 3500,
      livepcmurl: 'tcp://127.0.0.1:9001?listen',
      dest: 'rtmp://example/live/key',
    })
    expect(args).toContain('pipe:0')
    expect(args).toContain('tcp://127.0.0.1:9001?listen')
    expect(args).not.toContain('anullsrc')
    expect(args.indexOf('tcp://127.0.0.1:9001?listen')).toBeLessThan(
      args.indexOf('pipe:0'),
    )
    expect(args).toContain('1:v:0')
    expect(args).toContain('0:a:0')
    expect(args).toContain('zerolatency')
    expect(args.filter((a) => a === '-map')).toHaveLength(2)
  })

  it('builds dual live+vod pcm maps with video last', () => {
    const args = buildrtmpegressargs({
      width: 1280,
      height: 720,
      fps: 30,
      bitratek: 3500,
      livepcmurl: 'tcp://127.0.0.1:9001?listen',
      vodpcmurl: 'tcp://127.0.0.1:9002?listen',
      dest: 'rtmp://example/live/key',
    })
    expect(args).toContain('tcp://127.0.0.1:9002?listen')
    expect(args.indexOf('tcp://127.0.0.1:9001?listen')).toBeLessThan(
      args.indexOf('pipe:0'),
    )
    expect(args).toContain('2:v:0')
    expect(args).toContain('0:a:0')
    expect(args).toContain('1:a:0')
    expect(args.filter((a) => a === '-map')).toHaveLength(3)
  })
})

describe('picktwitchpublishurl', () => {
  const classic = 'rtmp://live.twitch.tv/app/sk'
  const enhanced = 'rtmps://enhanced.example/app/sk'

  it('uses enhanced url only when dual audio is active', () => {
    const picked = picktwitchpublishurl({
      streamkey: 'sk',
      negotiated: { url: enhanced, enhanced: true },
      dualaudio: true,
      enhanced: true,
    })
    expect(picked.useDual).toBe(true)
    expect(picked.url).toBe(enhanced)
    expect(picked.error).toBeUndefined()
  })

  it('errors when enhanced wanted but dual flv unavailable', () => {
    const picked = picktwitchpublishurl({
      streamkey: 'sk',
      negotiated: { url: enhanced, enhanced: true },
      dualaudio: false,
      enhanced: true,
    })
    expect(picked.useDual).toBe(false)
    expect(picked.error).toMatch(/dual-AAC FLV/)
  })

  it('errors when enhanced wanted but eRTMP negotiation failed', () => {
    const picked = picktwitchpublishurl({
      streamkey: 'sk',
      negotiated: { url: classic, enhanced: false },
      dualaudio: true,
      enhanced: true,
    })
    expect(picked.useDual).toBe(false)
    expect(picked.error).toMatch(/eRTMP/)
  })

  it('uses classic when enhanced is off', () => {
    const picked = picktwitchpublishurl({
      streamkey: 'sk',
      negotiated: { url: enhanced, enhanced: true },
      dualaudio: false,
      enhanced: false,
    })
    expect(picked.url).toBe(classic)
    expect(picked.error).toBeUndefined()
  })
})

describe('twitch v3 GetClientConfiguration helpers', () => {
  it('builds v3 body with authentication and vod_track_audio', () => {
    const body = buildtwitchv3configbody({
      streamkey: 'live_abc',
      width: 1280,
      height: 720,
      fps: 30,
      bitratek: 2500,
      vodtrackaudio: true,
      gpu: {
        name: 'Test GPU',
        vendorid: 4318,
        deviceid: 8711,
        driverversion: '1.0',
      },
    })
    expect(body.authentication).toBe('live_abc')
    expect(body.service).toBe('IVS')
    expect(body.schema_version).toBe('2024-06-04')
    expect(body.preferences).toMatchObject({
      vod_track_audio: true,
      maximum_video_tracks: 1,
      width: 1280,
      height: 720,
    })
    const caps = body.capabilities as { gpu: Array<{ model: string }> }
    expect(caps.gpu[0].model).toBe('Test GPU')
  })

  it('parses minted auth + clientConfigId from v3 response', () => {
    const parsed = parsetwitchv3config(
      {
        ingest_endpoints: [
          {
            protocol: 'RTMP',
            url_template: 'rtmp://iad05.contribute.live-video.net/app/{stream_key}',
            authentication: 'v1_minted_auth',
          },
        ],
        meta: { config_id: 'cfg-123' },
        audio_configurations: {
          live: [{ track_id: 0 }],
          vod: [{ track_id: 1 }],
        },
      },
      { vodtrackaudio: true },
    )
    expect(parsed.enhanced).toBe(true)
    expect(parsed.url).toBe(
      'rtmp://iad05.contribute.live-video.net/app/v1_minted_auth?clientConfigId=cfg-123',
    )
  })

  it('rejects v3 response without vod when vod was requested', () => {
    const parsed = parsetwitchv3config(
      {
        ingest_endpoints: [
          {
            protocol: 'RTMP',
            url_template: 'rtmp://x/app/{stream_key}',
            authentication: 'v1_x',
          },
        ],
        meta: { config_id: 'cfg' },
        audio_configurations: { live: [{}], vod: [] },
      },
      { vodtrackaudio: true },
    )
    expect(parsed.enhanced).toBe(false)
    expect(parsed.error).toMatch(/VOD audio/)
  })
})

describe('clampstreamencodesize', () => {
  it('keeps 1280x720 unchanged', () => {
    expect(clampstreamencodesize(1280, 720)).toEqual({
      width: 1280,
      height: 720,
    })
  })

  it('scales 1920x1080 down to 1280x720', () => {
    expect(clampstreamencodesize(1920, 1080)).toEqual({
      width: 1280,
      height: 720,
    })
  })
})
