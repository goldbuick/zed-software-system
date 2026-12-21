import {
  type CHROME_ACTION_ID,
  type GAME_ACTION_ID,
  GAME_ACTION_TO_INPUT,
  type KEY_SOURCE,
  type PAD_BUTTON_TARGET,
  ismovegameaction,
  keysourcematch,
} from 'zss/feature/inputbindings/schema'
import {
  readinputbindings,
  readpadprofile,
} from 'zss/feature/inputbindings/store'
import { INPUT } from 'zss/gadget/data/types'

export function resolvegamekey(
  code: string,
  mods: { ctrl: boolean; alt: boolean; shift: boolean },
  key = '',
): GAME_ACTION_ID | undefined {
  const { game } = readinputbindings()
  const ids = Object.keys(game) as GAME_ACTION_ID[]
  for (let i = 0; i < ids.length; ++i) {
    const id = ids[i]
    const list = game[id]
    if (!list) {
      continue
    }
    for (let j = 0; j < list.length; ++j) {
      // Move ignores extra Alt/Ctrl/Shift so terminal Cmd/Alt+Arrow still fires.
      if (keysourcematch(list[j], code, mods, ismovegameaction(id), key)) {
        return id
      }
    }
  }
  return undefined
}

export function resolvechromekey(
  code: string,
  mods: { ctrl: boolean; alt: boolean; shift: boolean },
  key = '',
): CHROME_ACTION_ID | undefined {
  const { chrome } = readinputbindings()
  const ids = Object.keys(chrome) as CHROME_ACTION_ID[]
  for (let i = 0; i < ids.length; ++i) {
    const id = ids[i]
    const list = chrome[id]
    if (!list) {
      continue
    }
    for (let j = 0; j < list.length; ++j) {
      if (keysourcematch(list[j], code, mods, false, key)) {
        return id
      }
    }
  }
  return undefined
}

export function resolvegamekeytoinput(
  code: string,
  mods: { ctrl: boolean; alt: boolean; shift: boolean },
  key = '',
): INPUT | undefined {
  const action = resolvegamekey(code, mods, key)
  if (!action) {
    return undefined
  }
  return GAME_ACTION_TO_INPUT[action]
}

/** All game INPUT values that a key source list might hold for keyup (code or char). */
export function listgameinputsforcode(code: string, key = ''): INPUT[] {
  const { game } = readinputbindings()
  const out: INPUT[] = []
  const ids = Object.keys(game) as GAME_ACTION_ID[]
  for (let i = 0; i < ids.length; ++i) {
    const id = ids[i]
    const list = game[id]
    if (!list) {
      continue
    }
    for (let j = 0; j < list.length; ++j) {
      const src = list[j]
      if (src.char) {
        if (key && src.char === key) {
          out.push(GAME_ACTION_TO_INPUT[id])
          break
        }
        continue
      }
      if (src.code === code) {
        out.push(GAME_ACTION_TO_INPUT[id])
        break
      }
    }
  }
  return out
}

export function resolvepadbutton(
  buttonindex: number,
): PAD_BUTTON_TARGET | undefined {
  return readpadprofile().buttons[buttonindex]
}

export function resolvepadbuttontoinput(
  buttonindex: number,
): INPUT | undefined {
  const target = resolvepadbutton(buttonindex)
  if (target?.kind !== 'input') {
    return undefined
  }
  return GAME_ACTION_TO_INPUT[target.input]
}

/** Event key/code/mods for a stored keyboard target. */
export function keyeventfieldsfromsource(source: KEY_SOURCE): {
  key: string
  code: string
  ctrl: boolean
  alt: boolean
  shift: boolean
} {
  return {
    key: keynamefromsource(source),
    code: source.code,
    ctrl: !!source.ctrl,
    alt: !!source.alt,
    shift: !!source.shift,
  }
}

function keynamefromsource(source: KEY_SOURCE): string {
  if (source.char) {
    return source.char
  }
  switch (source.code) {
    case 'ControlLeft':
    case 'ControlRight':
      return 'Control'
    case 'Space':
      return ' '
    case 'Slash':
      return '/'
    default:
      if (source.code.startsWith('Key') && source.code.length === 4) {
        return source.code.slice(3).toLowerCase()
      }
      if (source.code.startsWith('Digit') && source.code.length === 6) {
        return source.code.slice(5)
      }
      return source.code
  }
}

/** Local pads resolve a key target through game keyboard binds only. */
export function resolvepadkeytoinput(source: KEY_SOURCE): INPUT | undefined {
  const fields = keyeventfieldsfromsource(source)
  return resolvegamekeytoinput(
    fields.code,
    { ctrl: fields.ctrl, alt: fields.alt, shift: fields.shift },
    fields.key,
  )
}

export function readpadstickroles(): {
  left: 'move' | 'shoot'
  right: 'move' | 'shoot'
} {
  return readpadprofile().sticks
}

export function keysourcefromevent(event: KeyboardEvent): KEY_SOURCE {
  const mods = {
    ctrl: event.ctrlKey || event.metaKey,
    alt: event.altKey,
    shift: event.shiftKey,
  }
  // Physical Control keys are stored without ctrl mod (they ARE the L2/R2 binds).
  if (event.code === 'ControlLeft' || event.code === 'ControlRight') {
    return { kind: 'key', code: event.code }
  }
  return {
    kind: 'key',
    code: event.code,
    ...(mods.ctrl ? { ctrl: true } : {}),
    ...(mods.alt ? { alt: true } : {}),
    ...(mods.shift ? { shift: true } : {}),
  }
}

export function ispuremodifierevent(event: KeyboardEvent): boolean {
  switch (event.code) {
    case 'ShiftLeft':
    case 'ShiftRight':
    case 'AltLeft':
    case 'AltRight':
    case 'MetaLeft':
    case 'MetaRight':
      return true
    default:
      return false
  }
}
