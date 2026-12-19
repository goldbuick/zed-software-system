import {
  type CHROME_ACTION_ID,
  type GAME_ACTION_ID,
  type INPUT_BINDINGS_STATE,
  type KEY_SOURCE,
  type PAD_BUTTON_SOURCE,
  type PAD_PROFILE,
  defaultpadsticks,
} from 'zss/feature/inputbindings/schema'

function key(
  code: string,
  mods?: Partial<Omit<KEY_SOURCE, 'kind' | 'code'>>,
): KEY_SOURCE {
  return {
    kind: 'key',
    code,
    ...(mods?.ctrl ? { ctrl: true } : {}),
    ...(mods?.alt ? { alt: true } : {}),
    ...(mods?.shift ? { shift: true } : {}),
  }
}

function pad(index: number): PAD_BUTTON_SOURCE {
  return { kind: 'padbutton', index }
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
    button_a: [key('KeyZ')],
    button_b: [key('KeyX')],
    button_x: [key('KeyC')],
    button_y: [key('KeyV')],
    button_l1: [key('KeyQ')],
    button_r1: [key('KeyE')],
    button_l2: [key('ControlLeft')],
    button_r2: [key('ControlRight')],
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
    tapeopen: [key('Slash'), key('Slash', { shift: true })],
    openat: [key('Digit2', { shift: true }), key('Digit2')],
    openhash: [key('Digit3', { shift: true }), key('Digit3')],
  }
}

/**
 * Digits with shift produce @/# on US layout; store both Digit2+shift and the
 * bare Digit2 so either path matches (framed used key `@`/`#`/`2`/`3`).
 * Slash+shift covers Shift+? on US for tapeopen.
 */
export function defaultpadbuttons(): Record<
  GAME_ACTION_ID,
  PAD_BUTTON_SOURCE[]
> {
  return {
    move_up: [pad(PAD_BUTTON_INDEX.UP)],
    move_down: [pad(PAD_BUTTON_INDEX.DOWN)],
    move_left: [pad(PAD_BUTTON_INDEX.LEFT)],
    move_right: [pad(PAD_BUTTON_INDEX.RIGHT)],
    shoot_up: [],
    shoot_down: [],
    shoot_left: [],
    shoot_right: [],
    button_a: [pad(PAD_BUTTON_INDEX.A)],
    button_b: [pad(PAD_BUTTON_INDEX.B)],
    button_x: [pad(PAD_BUTTON_INDEX.X)],
    button_y: [pad(PAD_BUTTON_INDEX.Y)],
    button_l1: [pad(PAD_BUTTON_INDEX.L1)],
    button_r1: [pad(PAD_BUTTON_INDEX.R1)],
    button_l2: [pad(PAD_BUTTON_INDEX.L2)],
    button_r2: [pad(PAD_BUTTON_INDEX.R2)],
    ok: [],
    cancel: [],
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
    pads: {},
  }
}
