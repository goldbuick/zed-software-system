import {
  type CHROME_ACTION_ID,
  type GAME_ACTION_ID,
  type INPUT_BINDINGS_STATE,
  type KEY_SOURCE,
  type PAD_BUTTON_TARGET,
  type PAD_PROFILE,
  defaultpadsticks,
} from 'zss/feature/inputbindings/schema'

function key(
  code: string,
  mods?: Partial<Omit<KEY_SOURCE, 'kind' | 'code' | 'char'>>,
): KEY_SOURCE {
  return {
    kind: 'key',
    code,
    ...(mods?.ctrl ? { ctrl: true } : {}),
    ...(mods?.alt ? { alt: true } : {}),
    ...(mods?.shift ? { shift: true } : {}),
  }
}

function charkey(
  char: string,
  mods?: Partial<Omit<KEY_SOURCE, 'kind' | 'code' | 'char'>>,
): KEY_SOURCE {
  return {
    kind: 'key',
    code: '',
    char,
    ...(mods?.ctrl ? { ctrl: true } : {}),
    ...(mods?.alt ? { alt: true } : {}),
    ...(mods?.shift ? { shift: true } : {}),
  }
}

function padinput(input: GAME_ACTION_ID): PAD_BUTTON_TARGET {
  return { kind: 'input', input }
}

function padkey(code: string): PAD_BUTTON_TARGET {
  return { kind: 'key', source: key(code) }
}

/** Standard gamepad button indices (matches userinput.tsx). */
export const PAD_BUTTON_INDEX = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  L1: 4,
  R1: 5,
  L2: 6,
  R2: 7,
  SELECT: 8,
  MENU: 9,
  L3: 10,
  R3: 11,
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
} as const

export function defaultgamekeyboard(): Record<GAME_ACTION_ID, KEY_SOURCE[]> {
  return {
    move_up: [key('ArrowUp')],
    move_down: [key('ArrowDown')],
    move_left: [key('ArrowLeft')],
    move_right: [key('ArrowRight')],
    shoot_up: [key('KeyW')],
    shoot_down: [key('KeyS')],
    shoot_left: [key('KeyA')],
    shoot_right: [key('KeyD')],
    ok: [key('Enter')],
    cancel: [key('Escape')],
  }
}

export function defaultchromekeyboard(): Record<
  CHROME_ACTION_ID,
  KEY_SOURCE[]
> {
  return {
    quickcli: [key('KeyC')],
    tapeopen: [charkey('/'), charkey('?')],
    openhash: [charkey('3'), charkey('#')],
  }
}

export function defaultpadbuttons(): Partial<
  Record<number, PAD_BUTTON_TARGET>
> {
  return {
    [PAD_BUTTON_INDEX.A]: padinput('ok'),
    [PAD_BUTTON_INDEX.B]: padinput('cancel'),
    [PAD_BUTTON_INDEX.X]: padkey('KeyZ'),
    [PAD_BUTTON_INDEX.Y]: padkey('KeyX'),
    [PAD_BUTTON_INDEX.L1]: padkey('KeyQ'),
    [PAD_BUTTON_INDEX.R1]: padkey('KeyE'),
    [PAD_BUTTON_INDEX.L2]: padkey('ControlLeft'),
    [PAD_BUTTON_INDEX.R2]: padkey('ControlRight'),
    [PAD_BUTTON_INDEX.UP]: padinput('move_up'),
    [PAD_BUTTON_INDEX.DOWN]: padinput('move_down'),
    [PAD_BUTTON_INDEX.LEFT]: padinput('move_left'),
    [PAD_BUTTON_INDEX.RIGHT]: padinput('move_right'),
  }
}

export function defaultpadprofile(): PAD_PROFILE {
  return {
    buttons: defaultpadbuttons(),
    sticks: defaultpadsticks(),
  }
}

export function defaultinputbindings(): INPUT_BINDINGS_STATE {
  return {
    version: 1,
    game: defaultgamekeyboard(),
    chrome: defaultchromekeyboard(),
    pad: defaultpadprofile(),
  }
}
