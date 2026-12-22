import { SOURCE_TYPE } from 'zss/feature/synth/shared/sourcetype'
import { validatesynthtype } from 'zss/feature/synth/voiceconfig/validation'
import { isarray, isnumber, isstring } from 'zss/mapping/types'
import { NAME } from 'zss/words/types'

import { voicelevelvolumedb } from './voicelevelvolume'
import {
  applywasmalgoconfig,
  resetwasmalgoconfig,
  seedalgodefaults,
} from './wasmalgoconfig'
import type { WASM_ALGO_CONFIG } from './wasmalgoconfigsab'
import {
  applywasmoscconfig,
  resetwasmoscconfig,
  seedomnioscdefaults,
} from './wasmoscconfig'
import { type WASM_OSC_CONFIG } from './wasmoscconfigsab'
import { WASM_OSC_TYPE, parsewasmosc } from './wasmosctype'
import {
  DEFAULT_WASM_BOWED,
  DEFAULT_WASM_ENVELOPE,
  DEFAULT_WASM_GUITAR,
  DEFAULT_WASM_ORGAN,
  DEFAULT_WASM_PIANO,
  DEFAULT_WASM_PLUCK,
  DEFAULT_WASM_STRING_ENSEMBLE,
  DEFAULT_WASM_TIMPANI,
  DEFAULT_WASM_VOICE_VOLUME_DB,
  DEFAULT_WASM_WIND,
  type WASM_BOWED_PARAMS,
  type WASM_GUITAR_PARAMS,
  type WASM_ORGAN_PARAMS,
  type WASM_PIANO_PARAMS,
  type WASM_PLUCK_PARAMS,
  type WASM_STRING_ENSEMBLE_PARAMS,
  type WASM_TIMPANI_PARAMS,
  type WASM_VOICE_ENVELOPE,
  type WASM_WIND_PARAMS,
} from './wasmvoicecfgsab'

export type WASM_VOICE_ENV_SNAP = {
  envelope: WASM_VOICE_ENVELOPE
  portamento: number
}

export type WASM_VOICE_STATE = {
  type: SOURCE_TYPE
  algo: number
  osc: WASM_OSC_TYPE
  envelope: WASM_VOICE_ENVELOPE
  portamento: number
  volume: number
  pluck: WASM_PLUCK_PARAMS
  stringensemble: WASM_STRING_ENSEMBLE_PARAMS
  wind: WASM_WIND_PARAMS
  piano: WASM_PIANO_PARAMS
  timpani: WASM_TIMPANI_PARAMS
  bowed: WASM_BOWED_PARAMS
  guitar: WASM_GUITAR_PARAMS
  organ: WASM_ORGAN_PARAMS
  /** Per-(type, algo) ADSR/portamento memory across voice switches. */
  envmemory: Record<string, WASM_VOICE_ENV_SNAP>
}

function defaultpluck(): WASM_PLUCK_PARAMS {
  return { ...DEFAULT_WASM_PLUCK }
}

function defaultstringensemble(): WASM_STRING_ENSEMBLE_PARAMS {
  return { ...DEFAULT_WASM_STRING_ENSEMBLE }
}

function defaultwind(): WASM_WIND_PARAMS {
  return { ...DEFAULT_WASM_WIND }
}

function defaultpiano(): WASM_PIANO_PARAMS {
  return { ...DEFAULT_WASM_PIANO }
}

function defaulttimpani(): WASM_TIMPANI_PARAMS {
  return { ...DEFAULT_WASM_TIMPANI }
}

function defaultbowed(): WASM_BOWED_PARAMS {
  return { ...DEFAULT_WASM_BOWED }
}

function defaultguitar(): WASM_GUITAR_PARAMS {
  return { ...DEFAULT_WASM_GUITAR }
}

function defaultorgan(): WASM_ORGAN_PARAMS {
  return { ...DEFAULT_WASM_ORGAN }
}

function defaultvoice(): WASM_VOICE_STATE {
  return {
    type: SOURCE_TYPE.SYNTH,
    algo: 0,
    osc: WASM_OSC_TYPE.SQUARE,
    envelope: { ...DEFAULT_WASM_ENVELOPE },
    portamento: 0,
    volume: DEFAULT_WASM_VOICE_VOLUME_DB,
    pluck: defaultpluck(),
    stringensemble: defaultstringensemble(),
    wind: defaultwind(),
    piano: defaultpiano(),
    timpani: defaulttimpani(),
    bowed: defaultbowed(),
    guitar: defaultguitar(),
    organ: defaultorgan(),
    envmemory: {},
  }
}

export function defaultwasmvoicestate(): WASM_VOICE_STATE[] {
  return Array.from({ length: 8 }, () => defaultvoice())
}

function winddefaults(algo: number): WASM_WIND_PARAMS {
  if (algo === 1) {
    return { breath: 0.25, pressure: 0.35, brightness: 0.3, resonance: 0.2 }
  }
  if (algo === 2) {
    return { breath: 0.15, pressure: 0.65, brightness: 0.55, resonance: 0.35 }
  }
  if (algo === 3) {
    return { breath: 0.4, pressure: 0.25, brightness: 0.35, resonance: 0.08 }
  }
  return { breath: 0.35, pressure: 0.4, brightness: 0.45, resonance: 0.1 }
}

function windenvelope(algo: number): WASM_VOICE_ENVELOPE {
  if (algo === 1) {
    return { attack: 0.08, decay: 0.18, sustain: 0.8, release: 0.7 }
  }
  if (algo === 2) {
    return { attack: 0.04, decay: 0.12, sustain: 0.75, release: 0.5 }
  }
  if (algo === 3) {
    return { attack: 0.1, decay: 0.2, sustain: 0.85, release: 0.75 }
  }
  return { attack: 0.12, decay: 0.2, sustain: 0.85, release: 0.8 }
}

function ispluckparamkey(key: string): boolean {
  return (
    key === 'structure' ||
    key === 'brightness' ||
    key === 'damping' ||
    key === 'accent'
  )
}

function isstringensembleparamkey(key: string): boolean {
  return key === 'detune' || key === 'pwm' || key === 'vib' || key === 'filter'
}

function iswindparamkey(key: string): boolean {
  return (
    key === 'breath' ||
    key === 'pressure' ||
    key === 'brightness' ||
    key === 'resonance'
  )
}

function ispianoparamkey(key: string): boolean {
  return (
    key === 'spread' ||
    key === 'hammer' ||
    key === 'brightness' ||
    key === 'damping'
  )
}

function istimpaniparamkey(key: string): boolean {
  return (
    key === 'tension' || key === 'decay' || key === 'tone' || key === 'strike'
  )
}

function isbowedparamkey(key: string): boolean {
  return key === 'bow' || key === 'pressure' || key === 'vib' || key === 'body'
}

function isguitarparamkey(key: string): boolean {
  return (
    key === 'pick' || key === 'body' || key === 'damping' || key === 'position'
  )
}

function isorganparamkey(key: string): boolean {
  return (
    key === 'drawbar' || key === 'click' || key === 'leak' || key === 'bright'
  )
}

function applynumericparam(
  target: Record<string, number>,
  key: string,
  value: number | string | number[],
): boolean {
  if (!isnumber(value)) {
    return false
  }
  if (key in target) {
    target[key] = value
    return true
  }
  return false
}

function applywasmpluckconfig(
  voice: WASM_VOICE_STATE,
  key: string,
  value: number | string | number[],
): boolean {
  if (!isnumber(value)) {
    return false
  }
  switch (key) {
    case 'structure':
      voice.pluck.structure = value
      return true
    case 'brightness':
      voice.pluck.brightness = value
      return true
    case 'damping':
      voice.pluck.damping = value
      return true
    case 'accent':
      voice.pluck.accent = value
      return true
    default:
      return false
  }
}

function applywasmstringensembleconfig(
  voice: WASM_VOICE_STATE,
  key: string,
  value: number | string | number[],
): boolean {
  if (!isnumber(value)) {
    return false
  }
  switch (key) {
    case 'detune':
      voice.stringensemble.detune = value
      return true
    case 'pwm':
      voice.stringensemble.pwm = value
      return true
    case 'vib':
      voice.stringensemble.vib = value
      return true
    case 'filter':
      voice.stringensemble.filter = value
      return true
    default:
      return false
  }
}

/** Slot key for per-type ADSR memory (type + algo). */
function voiceslotkey(type: SOURCE_TYPE, algo: number): string {
  return `${type}:${algo}`
}

/**
 * Named / family switch: preserve family blobs; snapshot/restore ADSR per slot.
 * First visit applies patch family presets + envelope; return visit restores envmemory.
 */
function namedvoiceswitch(
  current: WASM_VOICE_STATE,
  patch: {
    type: SOURCE_TYPE
    algo: number
    envelope?: WASM_VOICE_ENVELOPE
    osc?: WASM_OSC_TYPE
    pluck?: WASM_PLUCK_PARAMS
    stringensemble?: WASM_STRING_ENSEMBLE_PARAMS
    wind?: WASM_WIND_PARAMS
    piano?: WASM_PIANO_PARAMS
    timpani?: WASM_TIMPANI_PARAMS
    bowed?: WASM_BOWED_PARAMS
    guitar?: WASM_GUITAR_PARAMS
    organ?: WASM_ORGAN_PARAMS
  },
): WASM_VOICE_STATE {
  const fromkey = voiceslotkey(current.type, current.algo)
  const tokey = voiceslotkey(patch.type, patch.algo)
  if (fromkey === tokey) {
    if (patch.osc !== undefined) {
      return { ...current, osc: patch.osc }
    }
    return current
  }

  const returning = Object.prototype.hasOwnProperty.call(
    current.envmemory,
    tokey,
  )
  const envmemory: Record<string, WASM_VOICE_ENV_SNAP> = {
    ...current.envmemory,
    [fromkey]: {
      envelope: { ...current.envelope },
      portamento: current.portamento,
    },
  }

  let envelope: WASM_VOICE_ENVELOPE
  let portamento: number
  if (returning) {
    const snap = current.envmemory[tokey]
    envelope = { ...snap.envelope }
    portamento = snap.portamento
  } else {
    envelope = patch.envelope
      ? { ...patch.envelope }
      : { ...DEFAULT_WASM_ENVELOPE }
    portamento = 0
  }

  const next: WASM_VOICE_STATE = {
    ...current,
    type: patch.type,
    algo: patch.algo,
    envelope,
    portamento,
    envmemory,
  }
  if (patch.osc !== undefined) {
    next.osc = patch.osc
  }
  if (!returning) {
    if (patch.pluck) {
      next.pluck = { ...patch.pluck }
    }
    if (patch.stringensemble) {
      next.stringensemble = { ...patch.stringensemble }
    }
    if (patch.wind) {
      next.wind = { ...patch.wind }
    }
    if (patch.piano) {
      next.piano = { ...patch.piano }
    }
    if (patch.timpani) {
      next.timpani = { ...patch.timpani }
    }
    if (patch.bowed) {
      next.bowed = { ...patch.bowed }
    }
    if (patch.guitar) {
      next.guitar = { ...patch.guitar }
    }
    if (patch.organ) {
      next.organ = { ...patch.organ }
    }
  }
  return next
}

function withlevelvolume(
  state: WASM_VOICE_STATE,
  typename: string,
): WASM_VOICE_STATE {
  return { ...state, volume: voicelevelvolumedb(typename) }
}

function parsesourcetype(
  config: string,
  current: WASM_VOICE_STATE,
): WASM_VOICE_STATE | undefined {
  const type = NAME(config)
  switch (type) {
    case 'retro':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.RETRO_NOISE,
          algo: 0,
        }),
        type,
      )
    case 'buzz':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.BUZZ_NOISE,
          algo: 0,
        }),
        type,
      )
    case 'clang':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.CLANG_NOISE,
          algo: 0,
        }),
        type,
      )
    case 'metallic':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.METALLIC_NOISE,
          algo: 0,
        }),
        type,
      )
    case 'noise':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.WHITE_NOISE,
          algo: 0,
        }),
        type,
      )
    case 'hollow':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.HOLLOW_NOISE,
          algo: 0,
        }),
        type,
      )
    case 'bells':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.BELLS,
          algo: 0,
          // Percussive hit — sustain 0 so amp follows modal decay, not a hold.
          envelope: { attack: 0.001, decay: 2.5, sustain: 0, release: 1.2 },
        }),
        type,
      )
    case 'doot':
      return withlevelvolume(
        namedvoiceswitch(current, { type: SOURCE_TYPE.DOOT, algo: 0 }),
        type,
      )
    case 'algo0':
    case 'algo1':
    case 'algo2':
    case 'algo3':
    case 'algo4':
    case 'algo5':
    case 'algo6':
    case 'algo7':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.ALGO_SYNTH,
          algo: Number(type.slice(4)),
        }),
        type,
      )
    case 'string':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.STRING_VOICE,
          algo: 0,
          stringensemble: defaultstringensemble(),
          envelope: { attack: 0.6, decay: 0.15, sustain: 0.88, release: 1.0 },
        }),
        type,
      )
    case 'pluck':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.STRING_VOICE,
          algo: 1,
          pluck: defaultpluck(),
          envelope: { attack: 0.008, decay: 0.05, sustain: 1, release: 0.35 },
        }),
        type,
      )
    case 'flute':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.WIND_VOICE,
          algo: 0,
          wind: winddefaults(0),
          envelope: windenvelope(0),
        }),
        type,
      )
    case 'clarinet':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.WIND_VOICE,
          algo: 1,
          wind: winddefaults(1),
          envelope: windenvelope(1),
        }),
        type,
      )
    case 'brass':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.WIND_VOICE,
          algo: 2,
          wind: winddefaults(2),
          envelope: windenvelope(2),
        }),
        type,
      )
    case 'piano':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.PIANO_VOICE,
          algo: 0,
          piano: defaultpiano(),
          envelope: { attack: 0.001, decay: 1.8, sustain: 0.55, release: 1.2 },
        }),
        type,
      )
    case 'violin':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.BOWED_VOICE,
          algo: 0,
          bowed: { bow: 0.2, pressure: 0.5, vib: 0.4, body: 0.55 },
          envelope: { attack: 0.2, decay: 0.25, sustain: 0.9, release: 0.6 },
        }),
        type,
      )
    case 'steel':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.GUITAR_VOICE,
          algo: 1,
          guitar: { pick: 0.5, body: 0.35, damping: 0.7, position: 0.6 },
          envelope: { attack: 0.008, decay: 0.04, sustain: 1, release: 0.3 },
        }),
        type,
      )
    case 'tonewheel':
      return withlevelvolume(
        namedvoiceswitch(current, {
          type: SOURCE_TYPE.ORGAN_VOICE,
          algo: 0,
          organ: defaultorgan(),
          envelope: { attack: 0.001, decay: 0.01, sustain: 1, release: 0.05 },
        }),
        type,
      )
    default:
      return undefined
  }
}

export function applywasmvoiceconfig(
  voicestate: WASM_VOICE_STATE[],
  oscconfig: WASM_OSC_CONFIG[],
  algoconfig: WASM_ALGO_CONFIG[],
  index: number,
  config: number | string,
  value: number | string | number[],
): boolean {
  if (index < 0 || index >= voicestate.length) {
    return false
  }

  if (config === 'restart') {
    voicestate.splice(0, voicestate.length, ...defaultwasmvoicestate())
    resetwasmoscconfig(oscconfig)
    resetwasmalgoconfig(algoconfig)
    return true
  }

  switch (config) {
    case 'vol':
    case 'volume':
      if (isnumber(value)) {
        voicestate[index].volume = value
        return true
      }
      return false
    case 'env':
    case 'envelope':
      if (isarray(value) && value.length >= 4) {
        const [attack, decay, sustain, release] = value
        if (
          isnumber(attack) &&
          isnumber(decay) &&
          isnumber(sustain) &&
          isnumber(release)
        ) {
          voicestate[index].envelope = { attack, decay, sustain, release }
          return true
        }
      }
      return false
    case 'port':
    case 'portamento':
      if (isnumber(value)) {
        const voice = voicestate[index]
        if (
          voice.type === SOURCE_TYPE.SYNTH ||
          voice.type === SOURCE_TYPE.ALGO_SYNTH ||
          voice.type === SOURCE_TYPE.BOWED_VOICE
        ) {
          voice.portamento = value
          return true
        }
      }
      return false
  }

  if (isstring(config)) {
    const voice = voicestate[index]
    if (ispluckparamkey(config)) {
      if (voice.type === SOURCE_TYPE.STRING_VOICE && voice.algo === 1) {
        return applywasmpluckconfig(voice, config, value)
      }
      // Exclusive pluck keys: dormant write into pluck blob.
      if (config === 'structure' || config === 'accent') {
        if (isnumber(value)) {
          return applywasmpluckconfig(voice, config, value)
        }
        return false
      }
    }
    if (isstringensembleparamkey(config)) {
      if (voice.type === SOURCE_TYPE.STRING_VOICE && voice.algo === 0) {
        if (applywasmstringensembleconfig(voice, config, value)) {
          return true
        }
      }
      // Exclusive string keys: dormant numeric write; non-numeric falls through
      // so `#synth pwm` can still select the pwm wave.
      if (config === 'detune' || config === 'pwm' || config === 'filter') {
        if (isnumber(value)) {
          return applywasmstringensembleconfig(voice, config, value)
        }
      }
    }
    if (iswindparamkey(config)) {
      if (voice.type === SOURCE_TYPE.WIND_VOICE) {
        return applynumericparam(voice.wind, config, value)
      }
      if (config === 'breath' || config === 'resonance') {
        if (isnumber(value)) {
          return applynumericparam(voice.wind, config, value)
        }
        return false
      }
    }
    if (ispianoparamkey(config)) {
      if (voice.type === SOURCE_TYPE.PIANO_VOICE) {
        return applynumericparam(voice.piano, config, value)
      }
      if (config === 'hammer') {
        if (isnumber(value)) {
          return applynumericparam(voice.piano, config, value)
        }
        return false
      }
    }
    if (istimpaniparamkey(config)) {
      if (isnumber(value)) {
        return applynumericparam(voice.timpani, config, value)
      }
      return false
    }
    if (isbowedparamkey(config)) {
      if (voice.type === SOURCE_TYPE.BOWED_VOICE) {
        return applynumericparam(voice.bowed, config, value)
      }
      if (config === 'bow') {
        if (isnumber(value)) {
          return applynumericparam(voice.bowed, config, value)
        }
        return false
      }
    }
    if (isguitarparamkey(config)) {
      if (voice.type === SOURCE_TYPE.GUITAR_VOICE) {
        return applynumericparam(voice.guitar, config, value)
      }
      if (config === 'pick' || config === 'position') {
        if (isnumber(value)) {
          return applynumericparam(voice.guitar, config, value)
        }
        return false
      }
    }
    if (isorganparamkey(config)) {
      if (applynumericparam(voice.organ, config, value)) {
        return true
      }
      if (config !== 'drawbar') {
        return false
      }
      // bare `drawbar` is no longer a voice type — reject
      return false
    }
    // Wave names select Omni type first; partials apply after reseed.
    const waveselect = parsewasmosc(config) !== undefined
    // Osc vs algo: active family first; dormant write into the other row.
    if (voice.type === SOURCE_TYPE.ALGO_SYNTH) {
      if (applywasmalgoconfig(algoconfig, index, config, value)) {
        return true
      }
      if (!waveselect && applywasmoscconfig(oscconfig, index, config, value)) {
        return true
      }
    } else if (voice.type === SOURCE_TYPE.SYNTH) {
      if (!waveselect && applywasmoscconfig(oscconfig, index, config, value)) {
        return true
      }
      if (applywasmalgoconfig(algoconfig, index, config, value)) {
        return true
      }
    } else {
      if (!waveselect && applywasmoscconfig(oscconfig, index, config, value)) {
        return true
      }
      if (applywasmalgoconfig(algoconfig, index, config, value)) {
        return true
      }
    }
  }

  if (isstring(config) && validatesynthtype(config, value)) {
    const source = parsesourcetype(config, voicestate[index])
    if (source) {
      voicestate[index] = source
      // Tone AlgoSynth: selecting algoN reseeds op defaults (like Omni wave).
      if (source.type === SOURCE_TYPE.ALGO_SYNTH) {
        seedalgodefaults(algoconfig, index)
      }
      return true
    }

    const osc = parsewasmosc(config)
    if (osc !== undefined) {
      const prev = voicestate[index]
      const wavename = NAME(config).replace(/[0-9]+$/, '')
      if (prev.type !== SOURCE_TYPE.SYNTH) {
        // Keep oscconfig row; restore SYNTH ADSR from envmemory when returning.
        voicestate[index] = withlevelvolume(
          namedvoiceswitch(prev, {
            type: SOURCE_TYPE.SYNTH,
            algo: 0,
            osc,
            envelope: { ...DEFAULT_WASM_ENVELOPE },
          }),
          wavename,
        )
      } else {
        voicestate[index] = withlevelvolume(
          {
            ...prev,
            type: SOURCE_TYPE.SYNTH,
            algo: 0,
            osc,
          },
          wavename,
        )
      }
      // Tone OmniOscillator: new subclass defaults on each wave select.
      seedomnioscdefaults(oscconfig, index, osc)
      // Pulse/PWM ignore partials (Tone OmniOscillator).
      const pulseorpwm =
        osc === WASM_OSC_TYPE.PULSE || osc === WASM_OSC_TYPE.PWM
      if (!pulseorpwm && (isarray(value) || isnumber(value))) {
        applywasmoscconfig(oscconfig, index, config, value)
      }
      return true
    }
  }

  return false
}

export function wasmvoicestatetosab(
  voicestate: WASM_VOICE_STATE[],
  playstate: number[],
  stride: number,
): number[] {
  const out = playstate.slice()
  for (let i = 0; i < voicestate.length; i++) {
    const base = i * stride
    out[base + 2] = voicestate[i].type
    out[base + 3] = voicestate[i].algo
    out[base + 5] = voicestate[i].osc
  }
  return out
}
