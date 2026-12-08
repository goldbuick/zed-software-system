import {
  MS_ENCODE_BITRATEK_DEFAULT,
  MS_ENCODE_FPS_DEFAULT,
  msencodeclampbitratek,
  msencodeclampfps,
  msencodedefault,
  msdestinationsanitize,
} from 'ops/mediapipe/src/shared/destinations'

describe('ms encode prefs', () => {
  it('defaults match WHIP bitrate and fps', () => {
    const encode = msencodedefault()
    expect(encode.fps).toBe(MS_ENCODE_FPS_DEFAULT)
    expect(encode.bitratek).toBe(MS_ENCODE_BITRATEK_DEFAULT)
    expect(encode.fps).toBe(30)
    expect(encode.bitratek).toBe(3500)
    expect(encode).not.toHaveProperty('width')
    expect(encode).not.toHaveProperty('height')
  })

  it('clamps fps and bitratek', () => {
    expect(msencodeclampfps(12)).toBe(15)
    expect(msencodeclampfps(90)).toBe(60)
    expect(msencodeclampfps('bad')).toBe(30)
    expect(msencodeclampbitratek(100)).toBe(500)
    expect(msencodeclampbitratek(20000)).toBe(8000)
    expect(msencodeclampbitratek(undefined)).toBe(3500)
  })

  it('sanitizes encode fps/bitratek and ignores width/height', () => {
    const disk = msdestinationsanitize({
      destinations: [],
      encode: {
        enhanced: false,
        dualformat: true,
        cropoffsetx: 0.2,
        fps: 48,
        bitratek: 4200,
        width: 1920,
        height: 1080,
      },
    })
    expect(disk.encode.enhanced).toBe(false)
    expect(disk.encode.dualformat).toBe(true)
    expect(disk.encode.cropoffsetx).toBe(0.2)
    expect(disk.encode.fps).toBe(48)
    expect(disk.encode.bitratek).toBe(4200)
    expect(disk.encode).not.toHaveProperty('width')
    expect(disk.encode).not.toHaveProperty('height')
  })
})
