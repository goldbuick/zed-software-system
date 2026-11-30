import {
  WASM_DEFAULT_BGPLAY_VOLUME,
  WASM_DEFAULT_MAIN_VOLUME,
  WASM_DEFAULT_PLAY_VOLUME,
  WASM_DEFAULT_TTS_VOLUME,
  WASM_MAIN_IDX,
  defaultwasmmainsab,
  effectivemainvolume,
} from 'zss/feature/synth/backend/wasm/wasmmainsab'

describe('wasmmainsab volume defaults', () => {
  it('defaults are linear master 50 and stem trims 90', () => {
    expect(WASM_DEFAULT_MAIN_VOLUME).toBe(50)
    expect(WASM_DEFAULT_PLAY_VOLUME).toBe(90)
    expect(WASM_DEFAULT_BGPLAY_VOLUME).toBe(90)
    expect(WASM_DEFAULT_TTS_VOLUME).toBe(90)
  })

  it('defaultwasmmainsab pushes raw stem trims and raw master', () => {
    const sab = defaultwasmmainsab()
    expect(sab[WASM_MAIN_IDX.PLAY]).toBe(90)
    expect(sab[WASM_MAIN_IDX.BGPLAY]).toBe(90)
    expect(sab[WASM_MAIN_IDX.TTS]).toBe(90)
    expect(sab[WASM_MAIN_IDX.VOL]).toBe(50)
  })

  it('effectivemainvolume is legacy combined level only', () => {
    expect(effectivemainvolume(90, 50)).toBe(45)
    expect(effectivemainvolume(100, 100)).toBe(100)
  })
})
