import {
  type CHROME_ACTION_ID,
  type GAME_ACTION_ID,
  GAME_ACTION_TO_INPUT,
  type KEY_SOURCE,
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
      if (keysourcematch(list[j], code, mods, ismovegameaction(id))) {
        return id
      }
    }
  }
  return undefined
}

export function resolvechromekey(
  code: string,
  mods: { ctrl: boolean; alt: boolean; shift: boolean },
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
      if (keysourcematch(list[j], code, mods)) {
        return id
      }
    }
  }
  return undefined
}

export function resolvegamekeytoinput(
  code: string,
  mods: { ctrl: boolean; alt: boolean; shift: boolean },
): INPUT | undefined {
  const action = resolvegamekey(code, mods)
  if (!action) {
    return undefined
  }
  return GAME_ACTION_TO_INPUT[action]
}

/** All game INPUT values that a key source list might hold for keyup (by code only). */
export function listgameinputsforcode(code: string): INPUT[] {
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
      if (list[j].code === code) {
        out.push(GAME_ACTION_TO_INPUT[id])
        break
      }
    }
  }
  return out
}

export function resolvepadbutton(
  padid: string,
  buttonindex: number,
): GAME_ACTION_ID | undefined {
  const profile = readpadprofile(padid)
  const ids = Object.keys(profile.buttons) as GAME_ACTION_ID[]
  for (let i = 0; i < ids.length; ++i) {
    const id = ids[i]
    const list = profile.buttons[id]
    if (!list) {
      continue
    }
    for (let j = 0; j < list.length; ++j) {
      if (list[j].index === buttonindex) {
        return id
      }
    }
  }
  return undefined
}

export function resolvepadbuttontoinput(
  padid: string,
  buttonindex: number,
): INPUT | undefined {
  const action = resolvepadbutton(padid, buttonindex)
  if (!action) {
    return undefined
  }
  return GAME_ACTION_TO_INPUT[action]
}

export function readpadstickroles(padid: string): {
  left: 'move' | 'shoot'
  right: 'move' | 'shoot'
} {
  return readpadprofile(padid).sticks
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
