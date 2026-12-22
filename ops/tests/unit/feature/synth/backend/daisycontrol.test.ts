import {
  DAISY_CONTROL_LEN,
  DAISY_SAB_CHANNEL_LEN,
  DAISY_SAB_CHANNEL_OFFSET,
  formatdaisyworkletsablayout,
} from 'zss/feature/synth/backend/daisycontrol'
import { WASM_FX_SAB_LEN } from 'zss/feature/synth/backend/wasmfxstate'
import {
  WASM_ALGO_CFG_SAB_LEN,
  WASM_FX_SAB_LEN as WASM_CHANNEL_FX_SAB_LEN,
  WASM_OSC_CFG_SAB_LEN,
  WASM_SAB_CHANNELS,
  WASM_VIBRATO_SAB_LEN,
  WASM_VOICE_CFG_SAB_LEN,
  WASM_VOICE_SAB_LEN,
} from 'zss/feature/synth/backend/wasmsabchannels'

describe('daisycontrol layout', () => {
  it('matches wasm sab channel lengths', () => {
    expect(DAISY_SAB_CHANNEL_LEN.zss_voices).toBe(WASM_VOICE_SAB_LEN)
    expect(DAISY_SAB_CHANNEL_LEN.zss_voicecfg).toBe(WASM_VOICE_CFG_SAB_LEN)
    expect(DAISY_SAB_CHANNEL_LEN.zss_osccfg).toBe(WASM_OSC_CFG_SAB_LEN)
    expect(DAISY_SAB_CHANNEL_LEN.zss_algocfg).toBe(WASM_ALGO_CFG_SAB_LEN)
    expect(DAISY_SAB_CHANNEL_LEN.zss_vibrato).toBe(WASM_VIBRATO_SAB_LEN)
    expect(DAISY_SAB_CHANNEL_LEN.zss_fx).toBe(WASM_CHANNEL_FX_SAB_LEN)
    expect(DAISY_SAB_CHANNEL_LEN.zss_fx).toBe(WASM_FX_SAB_LEN)
  })

  it('packs sab channels contiguously to control len', () => {
    let end = 0
    for (let i = 0; i < WASM_SAB_CHANNELS.length; i++) {
      const ch = WASM_SAB_CHANNELS[i]
      expect(DAISY_SAB_CHANNEL_OFFSET[ch.id]).toBe(end)
      expect(DAISY_SAB_CHANNEL_LEN[ch.id]).toBe(ch.len)
      end += ch.len
    }
    expect(DAISY_CONTROL_LEN).toBe(end)
  })

  it('worklet sab layout uses expected voicecfg and osccfg offsets', () => {
    expect(DAISY_SAB_CHANNEL_LEN.zss_voicecfg).toBe(WASM_VOICE_CFG_SAB_LEN)
    expect(DAISY_SAB_CHANNEL_OFFSET.zss_osccfg).toBe(
      DAISY_SAB_CHANNEL_OFFSET.zss_voicecfg +
        DAISY_SAB_CHANNEL_LEN.zss_voicecfg,
    )
    expect(formatdaisyworkletsablayout()).toContain(
      `"zss_voicecfg": ${WASM_VOICE_CFG_SAB_LEN}`,
    )
  })
})
