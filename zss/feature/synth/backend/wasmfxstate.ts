import type { SabEngine } from 'zss/feature/synth/backend/sabengine'
import {
  parsetimeseconds,
  tonenotationseconds,
} from 'zss/feature/synth/playnotation'
import type { SYNTH_STATE } from 'zss/gadget/data/types'
import { isnumber, isstring } from 'zss/mapping/types'

import { pushwasmsabvalues } from './sabpush'
import {
  WASM_AUTOFILTER_DEFAULT_BASE_FREQ,
  WASM_AUTOFILTER_DEFAULT_DEPTH,
  WASM_AUTOFILTER_DEFAULT_FREQUENCY,
  WASM_AUTOFILTER_DEFAULT_OCTAVES,
  WASM_AUTOFILTER_DEFAULT_Q,
  parseautofiltertype,
} from './wasmautofilter'
import {
  WASM_AUTOWAH_DEFAULT_BASE_FREQ,
  WASM_AUTOWAH_DEFAULT_FOLLOWER,
  WASM_AUTOWAH_DEFAULT_GAIN,
  WASM_AUTOWAH_DEFAULT_OCTAVES,
  WASM_AUTOWAH_DEFAULT_SENSITIVITY,
} from './wasmautowah'

export const WASM_FX_SAB = 'zss_fx'
export const WASM_FX_GROUP_COUNT = 4
export const WASM_FX_SEND_COUNT = 8
export const WASM_FX_PARAM_COUNT = 25
export const WASM_FX_SAB_LEN =
  WASM_FX_GROUP_COUNT * WASM_FX_SEND_COUNT +
  WASM_FX_GROUP_COUNT * WASM_FX_PARAM_COUNT

export const WASM_FX_SEND_IDX = {
  FC: 0,
  ECHO: 1,
  REVERB: 2,
  AUTOFILTER: 3,
  VIBRATO: 4,
  DISTORTION: 5,
  AUTOWAH: 6,
  PHASER: 7,
} as const

export const WASM_FX_PARAM_OFFSET = WASM_FX_GROUP_COUNT * WASM_FX_SEND_COUNT

export function wasmfxgroupparambase(group: number): number {
  return WASM_FX_PARAM_OFFSET + group * WASM_FX_PARAM_COUNT
}

export const WASM_FX_PARAM_IDX = {
  ECHO_DELAY: 0,
  ECHO_FEEDBACK: 1,
  REVERB_DECAY: 2,
  REVERB_PREDELAY: 3,
  FC_RATE: 4,
  DISTORTION: 5,
  AUTOFILTER_FREQ: 6,
  AUTOFILTER_DEPTH: 7,
  VIBRATO_MAXDELAY: 8,
  AUTOWAH_SENS: 9,
  VIBRATO_DEPTH: 10,
  VIBRATO_FREQ: 11,
  AUTOWAH_BASE_FREQ: 12,
  AUTOWAH_OCTAVES: 13,
  AUTOWAH_GAIN: 14,
  AUTOWAH_FOLLOWER: 15,
  AUTOFILTER_BASE_FREQ: 16,
  AUTOFILTER_OCTAVES: 17,
  AUTOFILTER_Q: 18,
  AUTOFILTER_TYPE: 19,
  PHASER_FREQ: 20,
  PHASER_DEPTH: 21,
  PHASER_FEEDBACK: 22,
  PHASER_BASE: 23,
  PHASER_POLES: 24,
} as const

export const WASM_PHASER_DEFAULT_FREQUENCY = 0.3
export const WASM_PHASER_DEFAULT_DEPTH = 0.9
export const WASM_PHASER_DEFAULT_FEEDBACK = 0.2
export const WASM_PHASER_DEFAULT_BASE_FREQ = 200
export const WASM_PHASER_DEFAULT_POLES = 4

export type WASM_FX_NAME =
  | 'fc'
  | 'fcrush'
  | 'echo'
  | 'reverb'
  | 'autofilter'
  | 'vibrato'
  | 'distortion'
  | 'distort'
  | 'autowah'
  | 'phaser'

/** Linear wet 0-1 from player `#fx 0-100`. */
function linearwet(value: number): number {
  if (value <= 0) {
    return 0
  }
  if (value >= 100) {
    return 1
  }
  return value / 100
}

/** `#fx on` wet: mid for time/filter inserts; full for crush/drive/wah. */
function insertonwet(fxname: WASM_FX_NAME): number {
  switch (fxname) {
    case 'echo':
    case 'reverb':
    case 'autofilter':
    case 'phaser':
      return 0.5
    case 'vibrato':
      return 1
    default:
      return 1
  }
}

function defaultfxparams(): number[] {
  return [
    tonenotationseconds('8n'),
    0.666,
    2.5,
    0.01,
    32,
    0.4,
    WASM_AUTOFILTER_DEFAULT_FREQUENCY,
    WASM_AUTOFILTER_DEFAULT_DEPTH,
    0.02,
    WASM_AUTOWAH_DEFAULT_SENSITIVITY,
    0,
    5,
    WASM_AUTOWAH_DEFAULT_BASE_FREQ,
    WASM_AUTOWAH_DEFAULT_OCTAVES,
    WASM_AUTOWAH_DEFAULT_GAIN,
    WASM_AUTOWAH_DEFAULT_FOLLOWER,
    WASM_AUTOFILTER_DEFAULT_BASE_FREQ,
    WASM_AUTOFILTER_DEFAULT_OCTAVES,
    WASM_AUTOFILTER_DEFAULT_Q,
    0,
    WASM_PHASER_DEFAULT_FREQUENCY,
    WASM_PHASER_DEFAULT_DEPTH,
    WASM_PHASER_DEFAULT_FEEDBACK,
    WASM_PHASER_DEFAULT_BASE_FREQ,
    WASM_PHASER_DEFAULT_POLES,
  ]
}

export function defaultwasmfxsab(): number[] {
  const sab = new Array(WASM_FX_SAB_LEN).fill(0)
  const params = defaultfxparams()
  for (let group = 0; group < WASM_FX_GROUP_COUNT; group++) {
    const parambase = wasmfxgroupparambase(group)
    for (let i = 0; i < params.length; i++) {
      sab[parambase + i] = params[i]
    }
  }
  return sab
}

function normalizefxname(fxname: string): WASM_FX_NAME | undefined {
  switch (fxname) {
    case 'fc':
    case 'fcrush':
      return 'fc'
    case 'echo':
      return 'echo'
    case 'reverb':
      return 'reverb'
    case 'autofilter':
      return 'autofilter'
    case 'vibrato':
      return 'vibrato'
    case 'distortion':
    case 'distort':
      return 'distortion'
    case 'autowah':
      return 'autowah'
    case 'phaser':
      return 'phaser'
    default:
      return undefined
  }
}

function sendindexfor(fxname: WASM_FX_NAME): number {
  switch (fxname) {
    case 'fc':
    case 'fcrush':
      return WASM_FX_SEND_IDX.FC
    case 'echo':
      return WASM_FX_SEND_IDX.ECHO
    case 'reverb':
      return WASM_FX_SEND_IDX.REVERB
    case 'autofilter':
      return WASM_FX_SEND_IDX.AUTOFILTER
    case 'vibrato':
      return WASM_FX_SEND_IDX.VIBRATO
    case 'distortion':
    case 'distort':
      return WASM_FX_SEND_IDX.DISTORTION
    case 'autowah':
      return WASM_FX_SEND_IDX.AUTOWAH
    case 'phaser':
      return WASM_FX_SEND_IDX.PHASER
  }
}

function groupsendbase(group: number): number {
  return group * WASM_FX_SEND_COUNT
}

export function initwasmfxsab(maxi: SabEngine) {
  pushwasmsabvalues(maxi, WASM_FX_SAB, defaultwasmfxsab())
}

export function pushwasmfxsab(maxi: SabEngine, sab: number[]) {
  pushwasmsabvalues(maxi, WASM_FX_SAB, sab)
}

export function applywasmfxconfig(
  sab: number[],
  group: number,
  fxname: string,
  config: number | string,
  value: number | string,
): boolean {
  if (group < 0 || group >= WASM_FX_GROUP_COUNT) {
    return false
  }
  const fx = normalizefxname(fxname)
  if (!fx) {
    return false
  }
  const sendbase = groupsendbase(group)
  const sendidx = sendindexfor(fx)

  if (config === 'on') {
    sab[sendbase + sendidx] = insertonwet(fx)
    return true
  }
  if (config === 'off') {
    sab[sendbase + sendidx] = 0
    return true
  }
  if (isnumber(config)) {
    sab[sendbase + sendidx] = linearwet(config)
    return true
  }

  const parambase = wasmfxgroupparambase(group)
  if (!isstring(config)) {
    return false
  }

  switch (fx) {
    case 'echo':
      if (config === 'delaytime') {
        const delaysec = parsetimeseconds(value)
        if (delaysec !== undefined) {
          sab[parambase + WASM_FX_PARAM_IDX.ECHO_DELAY] = delaysec
          return true
        }
      }
      if (config === 'feedback' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.ECHO_FEEDBACK] = value
        return true
      }
      break
    case 'reverb':
      if (config === 'decay' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.REVERB_DECAY] = value
        return true
      }
      if (config === 'predelay' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.REVERB_PREDELAY] = value
        return true
      }
      break
    case 'fc':
      if (config === 'rate' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.FC_RATE] = value
        return true
      }
      break
    case 'distortion':
      if (config === 'distortion' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.DISTORTION] = value
        return true
      }
      break
    case 'autofilter':
      if (config === 'frequency' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.AUTOFILTER_FREQ] = value
        return true
      }
      if (config === 'depth' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.AUTOFILTER_DEPTH] = value
        return true
      }
      if (config === 'basefrequency' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.AUTOFILTER_BASE_FREQ] = value
        return true
      }
      if (config === 'octaves' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.AUTOFILTER_OCTAVES] = value
        return true
      }
      if (config === 'q' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.AUTOFILTER_Q] = value
        return true
      }
      if (config === 'type' && isstring(value)) {
        const typeid = parseautofiltertype(value)
        if (typeid !== undefined) {
          sab[parambase + WASM_FX_PARAM_IDX.AUTOFILTER_TYPE] = typeid
          return true
        }
      }
      break
    case 'vibrato':
      if (config === 'maxdelay' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.VIBRATO_MAXDELAY] = value
        return true
      }
      if (config === 'depth' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.VIBRATO_DEPTH] = value
        return true
      }
      if (config === 'frequency' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.VIBRATO_FREQ] = value
        return true
      }
      break
    case 'autowah':
      if (config === 'basefrequency' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.AUTOWAH_BASE_FREQ] = value
        return true
      }
      if (config === 'octaves' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.AUTOWAH_OCTAVES] = value
        return true
      }
      if (config === 'sensitivity' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.AUTOWAH_SENS] = value
        return true
      }
      if (config === 'gain' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.AUTOWAH_GAIN] = value
        return true
      }
      if (config === 'follower' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.AUTOWAH_FOLLOWER] = value
        return true
      }
      break
    case 'phaser':
      if (config === 'frequency' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.PHASER_FREQ] = value
        return true
      }
      if (config === 'depth' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.PHASER_DEPTH] = value
        return true
      }
      if (config === 'feedback' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.PHASER_FEEDBACK] = value
        return true
      }
      if (config === 'basefrequency' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.PHASER_BASE] = value
        return true
      }
      if (config === 'poles' && isnumber(value)) {
        sab[parambase + WASM_FX_PARAM_IDX.PHASER_POLES] = value
        return true
      }
      break
  }

  return false
}

export function replaywasmfxfromstate(
  sab: number[],
  voicefx: SYNTH_STATE['voicefx'],
) {
  const next = defaultwasmfxsab()
  const groupkeys = Object.keys(voicefx)
  for (let g = 0; g < groupkeys.length; g++) {
    const groupkey = groupkeys[g]
    const groupidx = Number(groupkey)
    if (groupidx < 0 || groupidx >= WASM_FX_GROUP_COUNT) {
      continue
    }
    const fxmap = voicefx[groupkey]
    if (!fxmap) {
      continue
    }
    const fxnames = Object.keys(fxmap)
    for (let f = 0; f < fxnames.length; f++) {
      const fxname = fxnames[f]
      const fxstate = fxmap[fxname]
      if (!fxstate) {
        continue
      }
      const configs = Object.keys(fxstate)
      for (let c = 0; c < configs.length; c++) {
        const config = configs[c]
        const fxvalue = fxstate[config]
        if (fxvalue === undefined) {
          continue
        }
        if (config === 'on') {
          if (isnumber(fxvalue)) {
            applywasmfxconfig(next, groupidx, fxname, fxvalue, '')
          } else if (isstring(fxvalue)) {
            applywasmfxconfig(next, groupidx, fxname, fxvalue, '')
          }
        } else if (isnumber(fxvalue) || isstring(fxvalue)) {
          applywasmfxconfig(next, groupidx, fxname, config, fxvalue)
        }
      }
    }
  }
  for (let i = 0; i < next.length; i++) {
    sab[i] = next[i]
  }
}
