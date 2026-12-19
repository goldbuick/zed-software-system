import { durableget, durableset } from 'zss/feature/durable'
import {
  defaultinputbindings,
  defaultpadprofile,
} from 'zss/feature/inputbindings/defaults'
import {
  type ACTION_ID,
  type CHROME_ACTION_ID,
  CHROME_ACTION_IDS,
  type GAME_ACTION_ID,
  GAME_ACTION_IDS,
  INPUT_BINDINGS_KEY,
  type INPUT_BINDINGS_STATE,
  type KEY_SOURCE,
  type PAD_BUTTON_SOURCE,
  type PAD_PROFILE,
  type PAD_STICKS,
  defaultpadsticks,
  ischromeactionid,
  isgameactionid,
  keysourcesequal,
  padbuttonsequal,
  sticksareswapped,
  swappedpadsticks,
} from 'zss/feature/inputbindings/schema'

let state: INPUT_BINDINGS_STATE = defaultinputbindings()
let hydratewarned = false

export type BIND_MUTATE_RESULT = {
  ok: boolean
  movedfrom?: ACTION_ID
  message: string
}

function clonekeysources(list: KEY_SOURCE[] | undefined): KEY_SOURCE[] {
  if (!list) {
    return []
  }
  return list.map((s) => ({ ...s }))
}

function clonepadbuttons(
  list: PAD_BUTTON_SOURCE[] | undefined,
): PAD_BUTTON_SOURCE[] {
  if (!list) {
    return []
  }
  return list.map((s) => ({ ...s }))
}

function clonepadprofile(profile: PAD_PROFILE): PAD_PROFILE {
  const buttons: PAD_PROFILE['buttons'] = {}
  for (const id of GAME_ACTION_IDS) {
    const list = profile.buttons[id]
    if (list && list.length > 0) {
      buttons[id] = clonepadbuttons(list)
    }
  }
  return {
    buttons,
    sticks: { ...profile.sticks },
  }
}

export function cloneinputbindings(
  src: INPUT_BINDINGS_STATE,
): INPUT_BINDINGS_STATE {
  const game: INPUT_BINDINGS_STATE['game'] = {}
  for (const id of GAME_ACTION_IDS) {
    game[id] = clonekeysources(src.game[id])
  }
  const chrome: INPUT_BINDINGS_STATE['chrome'] = {}
  for (const id of CHROME_ACTION_IDS) {
    chrome[id] = clonekeysources(src.chrome[id])
  }
  const pads: Record<string, PAD_PROFILE> = {}
  const padids = Object.keys(src.pads)
  for (let i = 0; i < padids.length; ++i) {
    const padid = padids[i]
    pads[padid] = clonepadprofile(src.pads[padid])
  }
  return { version: 1, game, chrome, pads }
}

function iskeysource(raw: unknown): raw is KEY_SOURCE {
  if (!raw || typeof raw !== 'object') {
    return false
  }
  const o = raw as Record<string, unknown>
  return o.kind === 'key' && typeof o.code === 'string'
}

function ispadbutton(raw: unknown): raw is PAD_BUTTON_SOURCE {
  if (!raw || typeof raw !== 'object') {
    return false
  }
  const o = raw as Record<string, unknown>
  return o.kind === 'padbutton' && typeof o.index === 'number'
}

function validatekeylist(raw: unknown): KEY_SOURCE[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined
  }
  const out: KEY_SOURCE[] = []
  for (let i = 0; i < raw.length; ++i) {
    if (!iskeysource(raw[i])) {
      return undefined
    }
    out.push({
      kind: 'key',
      code: raw[i].code,
      ...(raw[i].ctrl ? { ctrl: true } : {}),
      ...(raw[i].alt ? { alt: true } : {}),
      ...(raw[i].shift ? { shift: true } : {}),
    })
  }
  return out
}

function validatepadprofile(raw: unknown): PAD_PROFILE | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined
  }
  const o = raw as Record<string, unknown>
  const sticksraw = o.sticks
  let sticks: PAD_STICKS = defaultpadsticks()
  if (sticksraw && typeof sticksraw === 'object') {
    const s = sticksraw as Record<string, unknown>
    if (
      (s.left === 'move' || s.left === 'shoot') &&
      (s.right === 'move' || s.right === 'shoot') &&
      s.left !== s.right
    ) {
      sticks = { left: s.left, right: s.right }
    } else {
      return undefined
    }
  }
  const buttons: PAD_PROFILE['buttons'] = {}
  const buttonsraw = o.buttons
  if (buttonsraw && typeof buttonsraw === 'object') {
    const b = buttonsraw as Record<string, unknown>
    for (const id of GAME_ACTION_IDS) {
      const list = b[id]
      if (list === undefined) {
        continue
      }
      if (!Array.isArray(list)) {
        return undefined
      }
      const parsed: PAD_BUTTON_SOURCE[] = []
      for (let i = 0; i < list.length; ++i) {
        if (!ispadbutton(list[i])) {
          return undefined
        }
        parsed.push({ kind: 'padbutton', index: list[i].index })
      }
      buttons[id] = parsed
    }
  }
  return { buttons, sticks }
}

export function validateinputbindings(
  raw: unknown,
): INPUT_BINDINGS_STATE | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined
  }
  const o = raw as Record<string, unknown>
  if (o.version !== 1) {
    return undefined
  }
  const defaults = defaultinputbindings()
  const game: INPUT_BINDINGS_STATE['game'] = {}
  const gameraw = o.game
  if (!gameraw || typeof gameraw !== 'object') {
    return undefined
  }
  const g = gameraw as Record<string, unknown>
  for (const id of GAME_ACTION_IDS) {
    if (g[id] === undefined) {
      game[id] = clonekeysources(defaults.game[id])
      continue
    }
    const list = validatekeylist(g[id])
    if (list === undefined) {
      return undefined
    }
    game[id] = list
  }
  const chrome: INPUT_BINDINGS_STATE['chrome'] = {}
  const chromeraw = o.chrome
  if (!chromeraw || typeof chromeraw !== 'object') {
    return undefined
  }
  const c = chromeraw as Record<string, unknown>
  for (const id of CHROME_ACTION_IDS) {
    if (c[id] === undefined) {
      chrome[id] = clonekeysources(defaults.chrome[id])
      continue
    }
    const list = validatekeylist(c[id])
    if (list === undefined) {
      return undefined
    }
    chrome[id] = list
  }
  const pads: Record<string, PAD_PROFILE> = {}
  const padsraw = o.pads
  if (padsraw && typeof padsraw === 'object') {
    const p = padsraw as Record<string, unknown>
    const ids = Object.keys(p)
    for (let i = 0; i < ids.length; ++i) {
      const padid = ids[i]
      const profile = validatepadprofile(p[padid])
      if (!profile) {
        return undefined
      }
      pads[padid] = profile
    }
  }
  return { version: 1, game, chrome, pads }
}

export function readinputbindings(): INPUT_BINDINGS_STATE {
  return state
}

export function writeinputbindings(next: INPUT_BINDINGS_STATE): void {
  state = cloneinputbindings(next)
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
}

export async function persistinputbindings(): Promise<void> {
  await durableset(INPUT_BINDINGS_KEY, state)
}

export async function hydrateinputbindings(): Promise<{
  ok: boolean
  useddefaults: boolean
}> {
  const stored = await durableget<unknown>(INPUT_BINDINGS_KEY)
  if (stored === undefined || stored === null) {
    state = defaultinputbindings()
    return { ok: true, useddefaults: false }
  }
  const parsed = validateinputbindings(stored)
  if (!parsed) {
    state = defaultinputbindings()
    return { ok: false, useddefaults: true }
  }
  state = parsed
  return { ok: true, useddefaults: false }
}

export function resetinputbindings(): void {
  state = defaultinputbindings()
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
}

export function takehydratewarnflag(): boolean {
  if (hydratewarned) {
    return false
  }
  hydratewarned = true
  return true
}

export function ensurepadprofile(padid: string): PAD_PROFILE {
  if (!state.pads[padid]) {
    state.pads[padid] = defaultpadprofile()
    void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
  }
  return state.pads[padid]
}

export function readpadprofile(padid: string): PAD_PROFILE {
  return state.pads[padid] ?? defaultpadprofile()
}

function removegamekey(source: KEY_SOURCE): ACTION_ID | undefined {
  for (const id of GAME_ACTION_IDS) {
    const list = state.game[id]
    if (!list) {
      continue
    }
    const idx = list.findIndex((s) => keysourcesequal(s, source))
    if (idx >= 0) {
      list.splice(idx, 1)
      return id
    }
  }
  return undefined
}

function removechromekey(source: KEY_SOURCE): ACTION_ID | undefined {
  for (const id of CHROME_ACTION_IDS) {
    const list = state.chrome[id]
    if (!list) {
      continue
    }
    const idx = list.findIndex((s) => keysourcesequal(s, source))
    if (idx >= 0) {
      list.splice(idx, 1)
      return id
    }
  }
  return undefined
}

function removepadbutton(
  padid: string,
  source: PAD_BUTTON_SOURCE,
): GAME_ACTION_ID | undefined {
  const profile = ensurepadprofile(padid)
  for (const id of GAME_ACTION_IDS) {
    const list = profile.buttons[id]
    if (!list) {
      continue
    }
    const idx = list.findIndex((s) => padbuttonsequal(s, source))
    if (idx >= 0) {
      list.splice(idx, 1)
      return id
    }
  }
  return undefined
}

export function addgamekeysources(
  action: GAME_ACTION_ID,
  source: KEY_SOURCE,
): BIND_MUTATE_RESULT {
  const movedfrom = removegamekey(source)
  const list = state.game[action] ?? (state.game[action] = [])
  if (list.some((s) => keysourcesequal(s, source))) {
    return { ok: true, message: 'already bound' }
  }
  list.push({ ...source })
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
  return {
    ok: true,
    movedfrom,
    message: movedfrom ? `moved from ${movedfrom}` : 'bound',
  }
}

export function addchromekeysource(
  action: CHROME_ACTION_ID,
  source: KEY_SOURCE,
): BIND_MUTATE_RESULT {
  const movedfrom = removechromekey(source)
  const list = state.chrome[action] ?? (state.chrome[action] = [])
  if (list.some((s) => keysourcesequal(s, source))) {
    return { ok: true, message: 'already bound' }
  }
  list.push({ ...source })
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
  return {
    ok: true,
    movedfrom,
    message: movedfrom ? `moved from ${movedfrom}` : 'bound',
  }
}

export function addpadbuttonsource(
  padid: string,
  action: GAME_ACTION_ID,
  source: PAD_BUTTON_SOURCE,
): BIND_MUTATE_RESULT {
  const movedfrom = removepadbutton(padid, source)
  const profile = ensurepadprofile(padid)
  const list = profile.buttons[action] ?? (profile.buttons[action] = [])
  if (list.some((s) => padbuttonsequal(s, source))) {
    return { ok: true, message: 'already bound' }
  }
  list.push({ ...source })
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
  return {
    ok: true,
    movedfrom,
    message: movedfrom ? `moved from ${movedfrom}` : 'bound',
  }
}

export function unbindgameaction(action: GAME_ACTION_ID): void {
  state.game[action] = []
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
}

export function unbindchromeaction(action: CHROME_ACTION_ID): void {
  state.chrome[action] = []
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
}

export function unbindgamekeysource(
  action: GAME_ACTION_ID,
  source: KEY_SOURCE,
): boolean {
  const list = state.game[action]
  if (!list) {
    return false
  }
  const idx = list.findIndex((s) => keysourcesequal(s, source))
  if (idx < 0) {
    return false
  }
  list.splice(idx, 1)
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
  return true
}

export function unbindchromekeysource(
  action: CHROME_ACTION_ID,
  source: KEY_SOURCE,
): boolean {
  const list = state.chrome[action]
  if (!list) {
    return false
  }
  const idx = list.findIndex((s) => keysourcesequal(s, source))
  if (idx < 0) {
    return false
  }
  list.splice(idx, 1)
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
  return true
}

export function unbindpadbuttonsource(
  padid: string,
  action: GAME_ACTION_ID,
  source: PAD_BUTTON_SOURCE,
): boolean {
  const profile = state.pads[padid]
  if (!profile) {
    return false
  }
  const list = profile.buttons[action]
  if (!list) {
    return false
  }
  const idx = list.findIndex((s) => padbuttonsequal(s, source))
  if (idx < 0) {
    return false
  }
  list.splice(idx, 1)
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
  return true
}

export function unbindpadaction(padid: string, action: GAME_ACTION_ID): void {
  const profile = ensurepadprofile(padid)
  profile.buttons[action] = []
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
}

export function setpadsticksswap(padid: string, swapped: boolean): void {
  const profile = ensurepadprofile(padid)
  profile.sticks = swapped ? swappedpadsticks() : defaultpadsticks()
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
}

export function togglepadsticksswap(padid: string): boolean {
  const profile = ensurepadprofile(padid)
  const next = !sticksareswapped(profile.sticks)
  setpadsticksswap(padid, next)
  return next
}

export function addbindforaction(
  action: ACTION_ID,
  source: KEY_SOURCE | PAD_BUTTON_SOURCE,
  padid?: string,
): BIND_MUTATE_RESULT {
  if (source.kind === 'key') {
    if (isgameactionid(action)) {
      return addgamekeysources(action, source)
    }
    if (ischromeactionid(action)) {
      return addchromekeysource(action, source)
    }
  }
  if (source.kind === 'padbutton' && isgameactionid(action) && padid) {
    return addpadbuttonsource(padid, action, source)
  }
  return { ok: false, message: 'invalid bind' }
}
