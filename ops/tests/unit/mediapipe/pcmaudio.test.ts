import {
  float32tos16le,
  interleaveplanar,
} from 'ops/mediapipe/src/shared/pcmaudio'
import { vodexcludesboardtv } from 'ops/mediapipe/src/shared/audiobus'
import { buildrtmpegressargs } from 'ops/mediapipe/src/main/lib/rtmpargs'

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
