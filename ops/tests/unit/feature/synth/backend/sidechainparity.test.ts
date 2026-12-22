import {
  SIDECHAIN_DRUM_POST_END_SEC,
  SIDECHAIN_DRUM_POST_START_SEC,
  SIDECHAIN_DRUM_WINDOW_MS,
  SIDECHAIN_MAX_BYPASS_DUCK_DB,
  SIDECHAIN_MIN_DUCK_DEPTH_DB,
  analyzedrumduckdepthpair,
  evaldrumsidechaingate,
  evalsidechainparitygate,
} from 'ops/lib/daisy-parity/sidechainparity'

describe('sidechainparity', () => {
  it('passes when SC on ducks and SC off does not', () => {
    const gate = evalsidechainparitygate({
      duckon: {
        duckdepthdb: 6,
        prepeakdb: -3,
        postpeakdb: -9,
        stabtime: 0.75,
      },
      duckoff: {
        duckdepthdb: 0.5,
        prepeakdb: -4,
        postpeakdb: -4.5,
        stabtime: 0.75,
      },
      abduckdepthdb: 7,
    })
    expect(gate.pass).toBe(true)
  })

  it('fails when bypass still ducks heavily', () => {
    const gate = evalsidechainparitygate({
      duckon: { duckdepthdb: 6, prepeakdb: -3, postpeakdb: -9, stabtime: 0.75 },
      duckoff: {
        duckdepthdb: 5,
        prepeakdb: -3,
        postpeakdb: -8,
        stabtime: 0.75,
      },
      abduckdepthdb: 1,
    })
    expect(gate.pass).toBe(false)
  })

  it('fails when SC on does not duck enough', () => {
    const gate = evalsidechainparitygate({
      duckon: { duckdepthdb: 1, prepeakdb: -5, postpeakdb: -6, stabtime: 0.75 },
      duckoff: {
        duckdepthdb: 0,
        prepeakdb: -5,
        postpeakdb: -5,
        stabtime: 0.75,
      },
      abduckdepthdb: 1,
    })
    expect(gate.pass).toBe(false)
  })

  it('uses documented thresholds', () => {
    expect(SIDECHAIN_MIN_DUCK_DEPTH_DB).toBe(4)
    expect(SIDECHAIN_MAX_BYPASS_DUCK_DB).toBe(2)
    expect(SIDECHAIN_DRUM_POST_START_SEC).toBe(0.01)
    expect(SIDECHAIN_DRUM_POST_END_SEC).toBe(0.08)
    expect(SIDECHAIN_DRUM_WINDOW_MS).toBe(10)
  })

  it('reads short-window A/B duck from synthetic drum hits', () => {
    const samplerate = 44100
    const onsamples = new Float32Array(samplerate * 2)
    const offsamples = new Float32Array(samplerate * 2)
    onsamples.fill(0.1)
    offsamples.fill(0.1)
    // 10-80 ms after stab @ 0.75s: SC-on quieter play, SC-off louder.
    const start = Math.floor((0.75 + 0.01) * samplerate)
    const end = Math.ceil((0.75 + 0.08) * samplerate)
    for (let i = start; i < end; i++) {
      onsamples[i] = 0.05
      offsamples[i] = 0.1
    }
    const ab = analyzedrumduckdepthpair(onsamples, offsamples, samplerate)
    expect(ab).toBeGreaterThan(4)
    expect(evaldrumsidechaingate('duck-drum-kick', ab).pass).toBe(true)
    expect(evaldrumsidechaingate('duck-drum-kick', 1).pass).toBe(false)
  })
})
