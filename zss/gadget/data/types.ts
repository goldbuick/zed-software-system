import type {
  COMMAND_ARGS_SIGNATURE,
  COMMAND_ARG_AUTOCOMPLETE,
} from 'zss/firmware'
import { MAYBE } from 'zss/mapping/types'
import { BOARD_HEIGHT, BOARD_WIDTH } from 'zss/memory/types'
import { COLOR, WORD } from 'zss/words/types'

export const FILE_BYTES_PER_CHAR = 14
export const FILE_BYTES_PER_COLOR = 3

export const CHAR_WIDTH = 8
export const CHAR_HEIGHT = 14

export const CHARS_PER_ROW = 16
export const CHARS_TOTAL_ROWS = 16

export const PALETTE_COLORS = 16

export type TILES = {
  char: number[]
  color: number[]
  bg: number[]
}

export type SPRITE = {
  id: string
  x: number
  y: number
  char: number
  color: number
  bg: number
  stat: number
  pid?: string
}

export enum LAYER_TYPE {
  BLANK,
  TILES,
  SPRITES,
  DITHER,
  MEDIA,
  CONTROL,
}

export type LAYER_BLANK = {
  id: string
  type: LAYER_TYPE.BLANK
}

export type LAYER_TILES = {
  id: string
  type: LAYER_TYPE.TILES
  width: number
  height: number
  char: number[]
  color: number[]
  bg: number[]
  props: number[]
  /** Sim tick dirty cell indices for partial texture upload (render-only). */
  dirtycells?: number[]
}

export type LAYER_SPRITES = {
  id: string
  type: LAYER_TYPE.SPRITES
  sprites: SPRITE[]
}

export type LAYER_DITHER = {
  id: string
  type: LAYER_TYPE.DITHER
  width: number
  height: number
  alphas: number[]
}

export type LAYER_MEDIA = {
  id: string
  type: LAYER_TYPE.MEDIA
  mime: string
  media: string | number[]
}

export enum VIEWSCALE {
  FAR = 1,
  MID = 1.5,
  NEAR = 3,
}

export type LAYER_CONTROL = {
  id: string
  type: LAYER_TYPE.CONTROL
  focusx: number
  focusy: number
  focusid: string
  viewscale: VIEWSCALE
  graphics: string
  facing: number
}

export type LAYER =
  | LAYER_BLANK
  | LAYER_TILES
  | LAYER_SPRITES
  | LAYER_DITHER
  | LAYER_MEDIA
  | LAYER_CONTROL

function arrayof(size: number, fill: number): number[] {
  return new Array(size).fill(fill)
}

export function createtiles(
  player: string,
  index: number,
  width: number,
  height: number,
  bg = 0,
): LAYER_TILES {
  const size = width * height
  return {
    id: `t:${player}:${index}`,
    type: LAYER_TYPE.TILES,
    width,
    height,
    char: arrayof(size, 0),
    color: arrayof(size, 0),
    bg: arrayof(size, bg),
    props: arrayof(size, 0),
  }
}

export function createsprite(
  player: string,
  index: number,
  id: string,
  char = 1,
  color = 15,
): SPRITE {
  return {
    id: `s:${player}:${index}:${id}`,
    x: 0,
    y: 0,
    char,
    color,
    bg: COLOR.ONCLEAR,
    stat: 0,
  }
}

export function createsprites(player: string, index: number): LAYER_SPRITES {
  return {
    id: `${player}:${index}`,
    type: LAYER_TYPE.SPRITES,
    sprites: [],
  }
}

export function createdither(
  player: string,
  index: number,
  width: number,
  height: number,
  fill = 0,
): LAYER_DITHER {
  const size = width * height
  return {
    id: `d:${player}:${index}`,
    type: LAYER_TYPE.DITHER,
    width,
    height,
    alphas: arrayof(size, fill),
  }
}

export function createmedia(
  player: string,
  index: number,
  mime: string,
  media: string | number[],
): LAYER_MEDIA {
  return {
    id: `m:${player}:${index}`,
    type: LAYER_TYPE.MEDIA,
    mime,
    media,
  }
}

export function layersreadmedia(layers: LAYER[]): LAYER[] {
  return layers.filter((layer) => layer.type === LAYER_TYPE.MEDIA)
}

export function createcontrol(player: string, index: number): LAYER_CONTROL {
  return {
    id: `c:${player}:${index}`,
    type: LAYER_TYPE.CONTROL,
    focusx: 0,
    focusy: 0,
    focusid: player,
    viewscale: VIEWSCALE.MID,
    graphics: 'flat',
    facing: 0,
  }
}

export type GADGET_CONTROL = {
  width: number
  height: number
  focusx: number
  focusy: number
  viewscale: VIEWSCALE
  graphics: string
  facing: number
}

export function layersreadcontrol(layers: LAYER[]): GADGET_CONTROL {
  let width = 0
  let height = 0
  let focusx = BOARD_WIDTH * 0.5
  let focusy = BOARD_HEIGHT * 0.5
  let viewscale = VIEWSCALE.MID
  let graphics = 'flat'
  let facing = 0

  layers.forEach((layer) => {
    switch (layer.type) {
      case LAYER_TYPE.TILES:
        width = Math.max(width, layer.width)
        height = Math.max(height, layer.height)
        break
      case LAYER_TYPE.DITHER:
        width = Math.max(width, layer.width)
        height = Math.max(height, layer.height)
        break
      case LAYER_TYPE.CONTROL:
        focusx = layer.focusx
        focusy = layer.focusy
        viewscale = layer.viewscale
        graphics = layer.graphics
        facing = layer.facing
        break
    }
  })

  return { width, height, focusx, focusy, viewscale, graphics, facing }
}

/** Cached control from gadget patch; falls back to layer scan for legacy payloads. */
export function readgadgetcontrol(gadget: GADGET_STATE): GADGET_CONTROL {
  if (gadget.control) {
    return gadget.control
  }
  return layersreadcontrol(gadget.layers ?? [])
}

/** Recompute `gadget.control` from layers (main-thread patch path). See zss/perf/docs/render-gadget-optimizations.md */
export function attachcontroltogadget(gadget: GADGET_STATE): GADGET_STATE {
  return {
    ...gadget,
    control: layersreadcontrol(gadget.layers ?? []),
  }
}

export type PANEL_ITEM = WORD | WORD[]

export type UNOBSERVE_FUNC = () => void
export type PANEL_SHARED = Record<string, UNOBSERVE_FUNC>

/**
 * Modem / panel shared key. Chip is lowercased so worker `NAME(chip)` init
 * matches main-thread UI reads (`inspect:sid_AbC` vs `inspect:sid_abc`).
 */
export function paneladdress(chip: string, target: string) {
  return `${String(chip ?? '')
    .toLowerCase()
    .trim()}:${target}`
}

export type SYNTH_STATE = {
  voices: Record<string, Record<string, MAYBE<number | string>>>
  voicefx: Record<
    string,
    Record<string, Record<string, MAYBE<number | string>>>
  >
}

/**
 * Strip entry for the under-board ticker list: prefix, text, recency, and key.
 * `id` is the object id, or the board terrain index as a decimal string.
 * `prefix` is the speaker icon and name; `text` is the message alone.
 */
export type TICKER = {
  id: string
  prefix: string
  text: string
  tickertime: number
}

export type GADGET_STATE = {
  id: string
  board: string
  boardname: string
  /** Inspector writes this layer: the current board, its over, or its under. */
  editboard?: 'mid' | 'over' | 'under'
  /** Derived from layers on gadgetclient patch; avoids per-frame layer scan. */
  control?: GADGET_CONTROL
  exiteast: string
  exitwest: string
  exitnorth: string
  exitsouth: string
  exiteast2: string
  exitwest2: string
  exitnorth2: string
  exitsouth2: string
  exitne: string
  exitnw: string
  exitse: string
  exitsw: string
  over?: LAYER[]
  under?: LAYER[]
  layers?: LAYER[]
  tickers?: TICKER[]
  scrollname?: string
  scroll?: PANEL_ITEM[]
  sidebar?: PANEL_ITEM[]
  synthstate?: SYNTH_STATE
}

/** ZSS word lists and command-args signatures per driver (from vm). */
export type GADGET_ZSS_WORDS = {
  langcommands: Record<string, COMMAND_ARGS_SIGNATURE>
  clicommands: Record<string, COMMAND_ARGS_SIGNATURE>
  loadercommands: Record<string, COMMAND_ARGS_SIGNATURE>
  runtimecommands: Record<string, COMMAND_ARGS_SIGNATURE>
  flags: string[]
  statsboard: string[]
  statshelper: string[]
  statssender: string[]
  statsinteraction: string[]
  statsboolean: string[]
  statsconfig: string[]
  objects: string[]
  terrains: string[]
  boards: string[]
  palettes: string[]
  charsets: string[]
  loaders: string[]
  categories: string[]
  colors: string[]
  dirs: string[]
  dirmods: string[]
  exprs: string[]
  roles: string[]
  permissionconfigs: string[]
  players: string[]
  /** Loaded book names and ids for `#bookopen` / export. */
  books: string[]
  /** `:label` names collected from object/loader codepages (terminal zap/restore). */
  labels: string[]
  /** Lowercase command name → optional per-arg keyword lists / first-arg variants (from firmware). */
  commandargmeta: Record<string, COMMAND_ARG_AUTOCOMPLETE>
}

export const INPUT_ALT = 0x0001
export const INPUT_CTRL = 0x0010
export const INPUT_SHIFT = 0x0100

export enum INPUT {
  NONE,
  ALT,
  CTRL,
  SHIFT,
  MOVE_UP,
  MOVE_DOWN,
  MOVE_LEFT,
  MOVE_RIGHT,
  ACTION_OK,
  ACTION_CANCEL,
  ACTION_MENU,
  SHOOT_UP,
  SHOOT_DOWN,
  SHOOT_LEFT,
  SHOOT_RIGHT,
}
