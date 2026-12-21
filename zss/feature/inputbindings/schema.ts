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
  'ok',
  'cancel',
] as const

export type GAME_ACTION_ID = (typeof GAME_ACTION_IDS)[number]

export const CHROME_ACTION_IDS = ['quickcli', 'tapeopen', 'openhash'] as const

export type CHROME_ACTION_ID = (typeof CHROME_ACTION_IDS)[number]

export type ACTION_ID = GAME_ACTION_ID | CHROME_ACTION_ID

export type KEY_SOURCE = {
  kind: 'key'
  /** Physical `event.code`. Empty when the bind is character-only (`char`). */
  code: string
  /** Produced `event.key` (e.g. `#`). When set, match uses this instead of `code`. */
  char?: string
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

/** One remappable pad button maps to a game action or a keyboard event. */
export type PAD_BUTTON_TARGET =
  | { kind: 'input'; input: GAME_ACTION_ID }
  | { kind: 'key'; source: KEY_SOURCE }

export type PAD_PROFILE = {
  buttons: Partial<Record<number, PAD_BUTTON_TARGET>>
  sticks: PAD_STICKS
}

/** Standard remappable button indices. Select (8) and Menu (9) stay fixed. */
export const REMAPPABLE_PAD_BUTTONS = [
  0, 1, 2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15,
] as const

export function isremappablepadbutton(index: number): boolean {
  return (REMAPPABLE_PAD_BUTTONS as readonly number[]).includes(index)
}

export type INPUT_BINDINGS_STATE = {
  version: 1
  /** Keyboard sources for game actions (multi-bind lists). */
  game: Partial<Record<GAME_ACTION_ID, KEY_SOURCE[]>>
  /** Keyboard sources for chrome actions. */
  chrome: Partial<Record<CHROME_ACTION_ID, KEY_SOURCE[]>>
  /** Shared pad button map + stick roles for every controller. */
  pad: PAD_PROFILE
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
  ok: INPUT.ACTION_OK,
  cancel: INPUT.ACTION_CANCEL,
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
  ok: 'ok / accept',
  cancel: 'cancel / close',
}

export const CHROME_ACTION_LABELS: Record<CHROME_ACTION_ID, string> = {
  quickcli: 'open chat',
  tapeopen: 'open terminal',
  openhash: 'open # command',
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
function modsrequiredok(
  a: KEY_SOURCE,
  mods: { ctrl: boolean; alt: boolean; shift: boolean },
): boolean {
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

function modsexactok(
  a: KEY_SOURCE,
  mods: { ctrl: boolean; alt: boolean; shift: boolean },
): boolean {
  return (
    !!a.ctrl === mods.ctrl && !!a.alt === mods.alt && !!a.shift === mods.shift
  )
}

/**
 * Exact mod match by default. With `ignoreextramods`, binding-required mods must
 * be present but extra event mods are OK — used for move_* so Alt/Cmd+Arrow still
 * emit MOVE_* (terminal / editor treat ALT and CTRL as orthogonal signals).
 * Character binds (`char`) match `event.key` and only require listed mods
 * (Shift that produced `#` is not stored on the bind).
 */
export function keysourcematch(
  a: KEY_SOURCE,
  code: string,
  mods: { ctrl: boolean; alt: boolean; shift: boolean },
  ignoreextramods = false,
  key = '',
): boolean {
  if (a.char) {
    if (!key || a.char !== key) {
      return false
    }
    return modsrequiredok(a, mods)
  }
  if (a.code !== code) {
    return false
  }
  if (ignoreextramods) {
    return modsrequiredok(a, mods)
  }
  return modsexactok(a, mods)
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
  const achar = a.char ?? ''
  const bchar = b.char ?? ''
  if (achar || bchar) {
    if (achar !== bchar) {
      return false
    }
  } else if (a.code !== b.code) {
    return false
  }
  return !!a.ctrl === !!b.ctrl && !!a.alt === !!b.alt && !!a.shift === !!b.shift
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
