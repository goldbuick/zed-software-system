import {
  WASM_DEFAULT_BGPLAY_VOLUME,
  WASM_DEFAULT_MAIN_VOLUME,
  WASM_DEFAULT_PLAY_VOLUME,
  WASM_DEFAULT_TTS_VOLUME,
  initwasmmainsab,
} from 'zss/feature/synth/backend/wasmmainsab'
import type { SynthBackend } from 'zss/feature/synth/frontend/synthbackend'
import {
  SYNTH_DEFAULT_WAVE,
  SYNTH_VOICE_COUNT,
} from 'zss/feature/synth/synthdefaults'

import {
  ensuredaisysynthwasm,
  setdaisysynthbgplayvolume,
  setdaisysynthmainvolume,
  setdaisysynthplayvolume,
  setdaisysynthttsvolume,
} from './daisyengine'
import { createdaisyrecordhandler } from './daisyrecordhandler'
import { type DAISY_SYNTH, createdaisysynth } from './daisysynth'
import { createdaisysynthadapter } from './daisysynthadapter'
import {
  isdaisylimiterbypass,
  isdaisymaincompbypass,
  isdaisysidechainbypass,
  isdaisysidechainkeymute,
} from './flags'

export async function bootdaisysynth(): Promise<DAISY_SYNTH> {
  const engine = await ensuredaisysynthwasm()
  initwasmmainsab(
    engine,
    WASM_DEFAULT_PLAY_VOLUME,
    WASM_DEFAULT_BGPLAY_VOLUME,
    WASM_DEFAULT_TTS_VOLUME,
    isdaisymaincompbypass() ? 1 : 0,
    isdaisysidechainbypass() ? 1 : 0,
    isdaisysidechainkeymute() ? 1 : 0,
    WASM_DEFAULT_MAIN_VOLUME,
    isdaisylimiterbypass() ? 1 : 0,
  )
  const synth = createdaisysynth(
    engine,
    {
      setmainvolume: setdaisysynthmainvolume,
      setplayvolume: setdaisysynthplayvolume,
      setbgplayvolume: setdaisysynthbgplayvolume,
      setttsvolume: setdaisysynthttsvolume,
    },
    createdaisyrecordhandler,
  )
  synth.resyncsabs()
  for (let i = 0; i < SYNTH_VOICE_COUNT; i++) {
    synth.setvoiceconfig(i, SYNTH_DEFAULT_WAVE, '')
  }
  return synth
}

export async function createsynthbackend(): Promise<SynthBackend> {
  return createdaisysynthadapter(await bootdaisysynth())
}
