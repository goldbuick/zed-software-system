import { INPUT } from 'zss/gadget/data/types'

/** Remappable game actions (Select and Menu stay fixed outside this table). */
export const GAME_ACTION_IDS = [
  'move_up',
  'move_down',
  'move_left',
  'move_right',
  'shoot_up',
  'shoot_down',
  'shoot_left',
  'shoot_right',
  'button_a',
  'button_b',
  'button_x',
  'button_y',
  'button_l1',
  'button_l2',
  'button_r1',
  'button_r2',
  'ok',
  'cancel',
] as const

export type GAME_ACTION_ID = (typeof GAME_ACTION_IDS)[number]

export const CHROME_ACTION_IDS = [
  'quickcli',
  'tapeopen',
  'openat',
  'openhash',
] as const

export type CHROME_ACTION_ID = (typeof CHROME_ACTION_IDS)[number]

export type ACTION_ID = GAME_ACTION_ID | CHROME_ACTION_ID

export type KEY_SOURCE = {
  kind: 'key'
  code: string
  ctrl?: boolean
  alt?: boolean
  shift?: boolean
}

export type PAD_BUTTON_SOURCE = {
  kind: 'padbutton'
  index: number
}

export type BIND_SOURCE = KEY_SOURCE | PAD_BUTTON_SOURCE

export type STICK_ROLE = 'move' | 'shoot'

export type PAD_STICKS = {
  left: STICK_ROLE
  right: STICK_ROLE
}

export type PAD_PROFILE = {
  buttons: Partial<Record<GAME_ACTION_ID, PAD_BUTTON_SOURCE[]>>
  sticks: PAD_STICKS
}

export type INPUT_BINDINGS_STATE = {
  version: 1
  /** Keyboard sources for game actions (multi-bind lists). */
  game: Partial<Record<GAME_ACTION_ID, KEY_SOURCE[]>>
  /** Keyboard sources for chrome actions. */
  chrome: Partial<Record<CHROME_ACTION_ID, KEY_SOURCE[]>>
  /** Per Gamepad.id pad button maps + stick roles. */
  pads: Record<string, PAD_PROFILE>
}

export const INPUT_BINDINGS_KEY = 'inputbindings'

export const GAME_ACTION_TO_INPUT: Record<GAME_ACTION_ID, INPUT> = {
  move_up: INPUT.MOVE_UP,
  move_down: INPUT.MOVE_DOWN,
  move_left: INPUT.MOVE_LEFT,
  move_right: INPUT.MOVE_RIGHT,
  shoot_up: INPUT.SHOOT_UP,
  shoot_down: INPUT.SHOOT_DOWN,
  shoot_left: INPUT.SHOOT_LEFT,
  shoot_right: INPUT.SHOOT_RIGHT,
  button_a: INPUT.BUTTON_A,
  button_b: INPUT.BUTTON_B,
  button_x: INPUT.BUTTON_X,
  button_y: INPUT.BUTTON_Y,
  button_l1: INPUT.BUTTON_L1,
  button_l2: INPUT.BUTTON_L2,
  button_r1: INPUT.BUTTON_R1,
  button_r2: INPUT.BUTTON_R2,
  ok: INPUT.OK_BUTTON,
  cancel: INPUT.CANCEL_BUTTON,
}

export const INPUT_TO_GAME_ACTION = new Map<INPUT, GAME_ACTION_ID>(
  (Object.keys(GAME_ACTION_TO_INPUT) as GAME_ACTION_ID[]).map((id) => [
    GAME_ACTION_TO_INPUT[id],
    id,
  ]),
)

export const GAME_ACTION_LABELS: Record<GAME_ACTION_ID, string> = {
  move_up: 'move up',
  move_down: 'move down',
  move_left: 'move left',
  move_right: 'move right',
  shoot_up: 'shoot up',
  shoot_down: 'shoot down',
  shoot_left: 'shoot left',
  shoot_right: 'shoot right',
  button_a: 'button A',
  button_b: 'button B',
  button_x: 'button X',
  button_y: 'button Y',
  button_l1: 'button L1',
  button_l2: 'button L2',
  button_r1: 'button R1',
  button_r2: 'button R2',
  ok: 'ok / accept',
  cancel: 'cancel / close',
}

export const CHROME_ACTION_LABELS: Record<CHROME_ACTION_ID, string> = {
  quickcli: 'quick CLI',
  tapeopen: 'open tape',
  openat: 'open @ menu',
  openhash: 'open # CLI',
}

export function isgameactionid(value: string): value is GAME_ACTION_ID {
  return (GAME_ACTION_IDS as readonly string[]).includes(value)
}

export function ischromeactionid(value: string): value is CHROME_ACTION_ID {
  return (CHROME_ACTION_IDS as readonly string[]).includes(value)
}

export function isactionid(value: string): value is ACTION_ID {
  return isgameactionid(value) || ischromeactionid(value)
}

/**
 * Exact mod match by default. With `ignoreextramods`, binding-required mods must
 * be present but extra event mods are OK — used for move_* so Alt/Cmd+Arrow still
 * emit MOVE_* (terminal / editor treat ALT and CTRL as orthogonal signals).
 */
export function keysourcematch(
  a: KEY_SOURCE,
  code: string,
  mods: { ctrl: boolean; alt: boolean; shift: boolean },
  ignoreextramods = false,
): boolean {
  if (a.code !== code) {
    return false
  }
  if (ignoreextramods) {
    if (a.ctrl && !mods.ctrl) {
      return false
    }
    if (a.alt && !mods.alt) {
      return false
    }
    if (a.shift && !mods.shift) {
      return false
    }
    return true
  }
  return (
    !!a.ctrl === mods.ctrl && !!a.alt === mods.alt && !!a.shift === mods.shift
  )
}

export function ismovegameaction(id: GAME_ACTION_ID): boolean {
  return (
    id === 'move_up' ||
    id === 'move_down' ||
    id === 'move_left' ||
    id === 'move_right'
  )
}

export function keysourcesequal(a: KEY_SOURCE, b: KEY_SOURCE): boolean {
  return (
    a.code === b.code &&
    !!a.ctrl === !!b.ctrl &&
    !!a.alt === !!b.alt &&
    !!a.shift === !!b.shift
  )
}

export function padbuttonsequal(
  a: PAD_BUTTON_SOURCE,
  b: PAD_BUTTON_SOURCE,
): boolean {
  return a.index === b.index
}

export function defaultpadsticks(): PAD_STICKS {
  return { left: 'move', right: 'shoot' }
}

export function swappedpadsticks(): PAD_STICKS {
  return { left: 'shoot', right: 'move' }
}

export function sticksareswapped(sticks: PAD_STICKS): boolean {
  return sticks.left === 'shoot' && sticks.right === 'move'
}
