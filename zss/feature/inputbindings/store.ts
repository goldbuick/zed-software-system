import { durableget, durableset } from 'zss/feature/durable'
import { defaultinputbindings } from 'zss/feature/inputbindings/defaults'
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
  type PAD_BUTTON_TARGET,
  type PAD_PROFILE,
  type PAD_STICKS,
  defaultpadsticks,
  ischromeactionid,
  isgameactionid,
  isremappablepadbutton,
  keysourcesequal,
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

function clonekeysource(source: KEY_SOURCE): KEY_SOURCE {
  return { ...source }
}

function clonepadtarget(target: PAD_BUTTON_TARGET): PAD_BUTTON_TARGET {
  if (target.kind === 'input') {
    return { kind: 'input', input: target.input }
  }
  return { kind: 'key', source: clonekeysource(target.source) }
}

function clonepadprofile(profile: PAD_PROFILE): PAD_PROFILE {
  const buttons: PAD_PROFILE['buttons'] = {}
  const keys = Object.keys(profile.buttons)
  for (let i = 0; i < keys.length; ++i) {
    const index = Number(keys[i])
    const target = profile.buttons[index]
    if (target && isremappablepadbutton(index)) {
      buttons[index] = clonepadtarget(target)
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
  return { version: 1, game, chrome, pad: clonepadprofile(src.pad) }
}

function iskeysource(raw: unknown): raw is KEY_SOURCE {
  if (!raw || typeof raw !== 'object') {
    return false
  }
  const o = raw as Record<string, unknown>
  if (o.kind !== 'key' || typeof o.code !== 'string') {
    return false
  }
  if (o.char !== undefined && typeof o.char !== 'string') {
    return false
  }
  return true
}

function ispadbutton(raw: unknown): raw is PAD_BUTTON_SOURCE {
  if (!raw || typeof raw !== 'object') {
    return false
  }
  const o = raw as Record<string, unknown>
  return o.kind === 'padbutton' && typeof o.index === 'number'
}

function clonevalidatedkey(source: KEY_SOURCE): KEY_SOURCE {
  return {
    kind: 'key',
    code: source.code,
    ...(source.char ? { char: source.char } : {}),
    ...(source.ctrl ? { ctrl: true } : {}),
    ...(source.alt ? { alt: true } : {}),
    ...(source.shift ? { shift: true } : {}),
  }
}

function validatepadtarget(raw: unknown): PAD_BUTTON_TARGET | undefined {
  if (!raw || typeof raw !== 'object') {
    return undefined
  }
  const o = raw as Record<string, unknown>
  if (
    o.kind === 'input' &&
    typeof o.input === 'string' &&
    isgameactionid(o.input)
  ) {
    return { kind: 'input', input: o.input }
  }
  if (o.kind === 'key' && iskeysource(o.source)) {
    return { kind: 'key', source: clonevalidatedkey(o.source) }
  }
  return undefined
}

function isoldactionpadbuttons(buttons: Record<string, unknown>): boolean {
  for (const id of GAME_ACTION_IDS) {
    if (buttons[id] !== undefined) {
      return true
    }
  }
  return false
}

function invertoldpadbuttons(
  buttons: Record<string, unknown>,
): PAD_PROFILE['buttons'] | undefined {
  const out: PAD_PROFILE['buttons'] = {}
  for (const id of GAME_ACTION_IDS) {
    const list = buttons[id]
    if (list === undefined) {
      continue
    }
    if (!Array.isArray(list)) {
      return undefined
    }
    for (let i = 0; i < list.length; ++i) {
      if (!ispadbutton(list[i])) {
        return undefined
      }
      const index = list[i].index
      if (!isremappablepadbutton(index)) {
        continue
      }
      out[index] = { kind: 'input', input: id }
    }
  }
  return out
}

/** Post-split default: A ok, B cancel, d-pad move, shoulders unbound. */
function ispostsplitpaddefault(buttons: PAD_PROFILE['buttons']): boolean {
  const expected: Record<number, GAME_ACTION_ID> = {
    0: 'ok',
    1: 'cancel',
    12: 'move_up',
    13: 'move_down',
    14: 'move_left',
    15: 'move_right',
  }
  const keys = Object.keys(buttons)
  if (keys.length !== 6) {
    return false
  }
  for (let i = 0; i < keys.length; ++i) {
    const index = Number(keys[i])
    const target = buttons[index]
    if (target?.kind !== 'input' || target.input !== expected[index]) {
      return false
    }
  }
  return true
}

function keylistsareequal(
  a: KEY_SOURCE[] | undefined,
  b: KEY_SOURCE[] | undefined,
): boolean {
  const left = a ?? []
  const right = b ?? []
  if (left.length !== right.length) {
    return false
  }
  for (let i = 0; i < left.length; ++i) {
    if (!keysourcesequal(left[i], right[i])) {
      return false
    }
  }
  return true
}

/** Previous factory chrome: / ? opened tape, 3 # opened # CLI. */
function isoldfactorychrome(c: Record<string, unknown>): boolean {
  const quickcli = validatekeylist(c.quickcli)
  const tapeopen = validatekeylist(c.tapeopen)
  const openhash = validatekeylist(c.openhash)
  if (!quickcli || !tapeopen || !openhash) {
    return false
  }
  return (
    keylistsareequal(quickcli, [{ kind: 'key', code: 'KeyC' }]) &&
    keylistsareequal(tapeopen, [
      { kind: 'key', code: '', char: '/' },
      { kind: 'key', code: '', char: '?' },
    ]) &&
    keylistsareequal(openhash, [
      { kind: 'key', code: '', char: '3' },
      { kind: 'key', code: '', char: '#' },
    ])
  )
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
      ...(raw[i].char ? { char: raw[i].char } : {}),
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
  const buttonsraw = o.buttons
  let buttons: PAD_PROFILE['buttons'] = {}
  if (buttonsraw && typeof buttonsraw === 'object') {
    const b = buttonsraw as Record<string, unknown>
    if (isoldactionpadbuttons(b)) {
      const inverted = invertoldpadbuttons(b)
      if (!inverted) {
        return undefined
      }
      buttons = inverted
    } else {
      const keys = Object.keys(b)
      for (let i = 0; i < keys.length; ++i) {
        const index = Number(keys[i])
        if (!Number.isInteger(index) || !isremappablepadbutton(index)) {
          return undefined
        }
        const target = validatepadtarget(b[keys[i]])
        if (!target) {
          return undefined
        }
        buttons[index] = target
      }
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
  if (isoldfactorychrome(c)) {
    for (const id of CHROME_ACTION_IDS) {
      chrome[id] = clonekeysources(defaults.chrome[id])
    }
  }
  // Saved per-Gamepad.id maps are ignored; missing `pad` uses defaults.
  let pad = clonepadprofile(defaults.pad)
  if (o.pad !== undefined) {
    const parsed = validatepadprofile(o.pad)
    if (!parsed) {
      return undefined
    }
    // Old flattened default left shoulders unbound; restore key targets.
    pad = ispostsplitpaddefault(parsed.buttons)
      ? clonepadprofile(defaults.pad)
      : parsed
    pad.sticks = parsed.sticks
  }
  return { version: 1, game, chrome, pad }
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

export function readpadprofile(): PAD_PROFILE {
  return state.pad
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

export function setpadbuttontarget(
  index: number,
  target: PAD_BUTTON_TARGET | undefined,
): void {
  if (!isremappablepadbutton(index)) {
    return
  }
  if (!target) {
    delete state.pad.buttons[index]
  } else {
    state.pad.buttons[index] = clonepadtarget(target)
  }
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
}

export function clearpadbutton(index: number): void {
  setpadbuttontarget(index, undefined)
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

export function replacegamekeys(
  action: GAME_ACTION_ID,
  sources: KEY_SOURCE[],
): void {
  state.game[action] = []
  for (let i = 0; i < sources.length; ++i) {
    addgamekeysources(action, sources[i])
  }
  if (sources.length === 0) {
    void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
  }
}

export function replacechromekeys(
  action: CHROME_ACTION_ID,
  sources: KEY_SOURCE[],
): void {
  state.chrome[action] = []
  for (let i = 0; i < sources.length; ++i) {
    addchromekeysource(action, sources[i])
  }
  if (sources.length === 0) {
    void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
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

export function setpadsticksswap(swapped: boolean): void {
  state.pad.sticks = swapped ? swappedpadsticks() : defaultpadsticks()
  void durableset(INPUT_BINDINGS_KEY, state).catch(() => {})
}

export function togglepadsticksswap(): boolean {
  const next = !sticksareswapped(state.pad.sticks)
  setpadsticksswap(next)
  return next
}

export function addbindforaction(
  action: ACTION_ID,
  source: KEY_SOURCE | PAD_BUTTON_SOURCE,
): BIND_MUTATE_RESULT {
  if (source.kind === 'key') {
    if (isgameactionid(action)) {
      return addgamekeysources(action, source)
    }
    if (ischromeactionid(action)) {
      return addchromekeysource(action, source)
    }
  }
  return { ok: false, message: 'invalid bind' }
}
