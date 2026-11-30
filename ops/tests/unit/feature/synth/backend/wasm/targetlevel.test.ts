import {
  TARGET_LEVEL_DBFS,
  TARGET_LEVEL_DRUM_DBFS,
  TARGET_LEVEL_DRUM_MINUS_PLAY_DB,
  TARGET_LEVEL_DRUM_TOLERANCE_DB,
  TARGET_LEVEL_LINEAR,
  TARGET_LEVEL_VOICE_TOLERANCE_DB,
  volumemultidbfromrawlinear,
} from 'zss/feature/synth/backend/wasm/targetlevel'

describe('targetlevel', () => {
  it('locks play -12 and drum -10 dBFS targets', () => {
    expect(TARGET_LEVEL_DBFS).toBe(-12)
    expect(TARGET_LEVEL_DRUM_DBFS).toBe(-10)
    expect(TARGET_LEVEL_DRUM_MINUS_PLAY_DB).toBe(2)
    expect(TARGET_LEVEL_VOICE_TOLERANCE_DB).toBe(1.5)
    expect(TARGET_LEVEL_DRUM_TOLERANCE_DB).toBe(2)
    expect(TARGET_LEVEL_LINEAR).toBeCloseTo(10 ** (-12 / 20), 5)
  })

  it('computes volume dB so raw * mult hits target linear', () => {
    const raw = 0.15
    const db = volumemultidbfromrawlinear(raw)
    const out = raw * 10 ** (db / 20)
    expect(out).toBeCloseTo(TARGET_LEVEL_LINEAR, 5)
  })
})
