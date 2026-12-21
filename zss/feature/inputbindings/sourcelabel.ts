import { PAD_BUTTON_INDEX } from 'zss/feature/inputbindings/defaults'
import {
  type GAME_ACTION_ID,
  GAME_ACTION_TO_INPUT,
  type KEY_SOURCE,
  type PAD_BUTTON_SOURCE,
  type PAD_BUTTON_TARGET,
  isgameactionid,
} from 'zss/feature/inputbindings/schema'
import { INPUT } from 'zss/gadget/data/types'

const CODE_LABELS: Record<string, string> = {
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
  Enter: 'ENTER',
  Escape: 'ESC',
  Slash: '/',
  ControlLeft: 'L-CTRL',
  ControlRight: 'R-CTRL',
  Space: 'SPACE',
  Tab: 'TAB',
  Digit0: '0',
  Digit1: '1',
  Digit2: '2',
  Digit3: '3',
  Digit4: '4',
  Digit5: '5',
  Digit6: '6',
  Digit7: '7',
  Digit8: '8',
  Digit9: '9',
}

const LABEL_TO_CODE: Record<string, string> = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  enter: 'Enter',
  esc: 'Escape',
  escape: 'Escape',
  '/': 'Slash',
  'l-ctrl': 'ControlLeft',
  'r-ctrl': 'ControlRight',
  space: 'Space',
  tab: 'Tab',
}

export const REMAPPABLE_PAD_ROWS: { index: number; label: string }[] = [
  { index: PAD_BUTTON_INDEX.A, label: 'A' },
  { index: PAD_BUTTON_INDEX.B, label: 'B' },
  { index: PAD_BUTTON_INDEX.X, label: 'X' },
  { index: PAD_BUTTON_INDEX.Y, label: 'Y' },
  { index: PAD_BUTTON_INDEX.L1, label: 'L1' },
  { index: PAD_BUTTON_INDEX.R1, label: 'R1' },
  { index: PAD_BUTTON_INDEX.L2, label: 'L2' },
  { index: PAD_BUTTON_INDEX.R2, label: 'R2' },
  { index: PAD_BUTTON_INDEX.L3, label: 'L3' },
  { index: PAD_BUTTON_INDEX.R3, label: 'R3' },
  { index: PAD_BUTTON_INDEX.UP, label: 'D-UP' },
  { index: PAD_BUTTON_INDEX.DOWN, label: 'D-DOWN' },
  { index: PAD_BUTTON_INDEX.LEFT, label: 'D-LEFT' },
  { index: PAD_BUTTON_INDEX.RIGHT, label: 'D-RIGHT' },
]

const PAD_LABELS: Record<number, string> = {
  [PAD_BUTTON_INDEX.A]: 'A',
  [PAD_BUTTON_INDEX.B]: 'B',
  [PAD_BUTTON_INDEX.X]: 'X',
  [PAD_BUTTON_INDEX.Y]: 'Y',
  [PAD_BUTTON_INDEX.L1]: 'L1',
  [PAD_BUTTON_INDEX.R1]: 'R1',
  [PAD_BUTTON_INDEX.L2]: 'L2',
  [PAD_BUTTON_INDEX.R2]: 'R2',
  [PAD_BUTTON_INDEX.L3]: 'L3',
  [PAD_BUTTON_INDEX.R3]: 'R3',
  [PAD_BUTTON_INDEX.UP]: 'D-UP',
  [PAD_BUTTON_INDEX.DOWN]: 'D-DOWN',
  [PAD_BUTTON_INDEX.LEFT]: 'D-LEFT',
  [PAD_BUTTON_INDEX.RIGHT]: 'D-RIGHT',
}

const PAD_LABEL_TO_INDEX: Record<string, number> = {
  a: PAD_BUTTON_INDEX.A,
  b: PAD_BUTTON_INDEX.B,
  x: PAD_BUTTON_INDEX.X,
  y: PAD_BUTTON_INDEX.Y,
  l1: PAD_BUTTON_INDEX.L1,
  r1: PAD_BUTTON_INDEX.R1,
  l2: PAD_BUTTON_INDEX.L2,
  r2: PAD_BUTTON_INDEX.R2,
  l3: PAD_BUTTON_INDEX.L3,
  r3: PAD_BUTTON_INDEX.R3,
  'd-up': PAD_BUTTON_INDEX.UP,
  'd-down': PAD_BUTTON_INDEX.DOWN,
  'd-left': PAD_BUTTON_INDEX.LEFT,
  'd-right': PAD_BUTTON_INDEX.RIGHT,
}

function codelabel(code: string): string {
  if (CODE_LABELS[code]) {
    return CODE_LABELS[code]
  }
  if (code.startsWith('Key') && code.length === 4) {
    return code.slice(3).toUpperCase()
  }
  return code
}

function modprefix(source: KEY_SOURCE): string {
  const parts: string[] = []
  if (source.ctrl) {
    parts.push('CTRL')
  }
  if (source.alt) {
    parts.push('ALT')
  }
  if (source.shift) {
    parts.push('SHIFT')
  }
  return parts.length > 0 ? `${parts.join('+')}+` : ''
}

export function labelkeysource(source: KEY_SOURCE): string {
  const keypart = source.char ?? codelabel(source.code)
  return `${modprefix(source)}${keypart}`
}

export function labelpadbutton(source: PAD_BUTTON_SOURCE): string {
  return PAD_LABELS[source.index] ?? `BTN${source.index}`
}

export function labelkeysources(list: KEY_SOURCE[] | undefined): string {
  if (!list || list.length === 0) {
    return ''
  }
  return list.map(labelkeysource).join(', ')
}

export function labelpadbuttons(list: PAD_BUTTON_SOURCE[] | undefined): string {
  if (!list || list.length === 0) {
    return ''
  }
  return list.map(labelpadbutton).join(', ')
}

export function labelpadbuttontarget(
  target: PAD_BUTTON_TARGET | undefined,
): string {
  if (!target) {
    return ''
  }
  if (target.kind === 'input') {
    return INPUT[GAME_ACTION_TO_INPUT[target.input]]
  }
  return labelkeysource(target.source)
}

function gameactionfrominputtoken(raw: string): GAME_ACTION_ID | undefined {
  const lower = raw.trim().toLowerCase()
  if (lower === 'action_ok' || lower === 'ok') {
    return 'ok'
  }
  if (lower === 'action_cancel' || lower === 'cancel') {
    return 'cancel'
  }
  if (isgameactionid(lower)) {
    return lower
  }
  return undefined
}

/** Parse one pad-row target: INPUT name first, else one keyboard token. */
export function parsepadbuttontarget(
  raw: string,
): PAD_BUTTON_TARGET | undefined {
  const text = raw.trim()
  if (!text) {
    return undefined
  }
  const action = gameactionfrominputtoken(text)
  if (action) {
    return { kind: 'input', input: action }
  }
  const source = parsetypedkeytoken(text)
  if (!source) {
    return undefined
  }
  return { kind: 'key', source }
}

export function serializekeysource(source: KEY_SOURCE): string {
  if (source.char) {
    return `${modprefix(source)}${source.char}`
  }
  return `key:${modprefix(source)}${source.code}`
}

export function parsekeysource(raw: string): KEY_SOURCE | undefined {
  const text = raw.trim()
  if (!text.toLowerCase().startsWith('key:')) {
    return undefined
  }
  const body = text.slice(4)
  const parts = body.split('+')
  if (parts.length === 0) {
    return undefined
  }
  const code = parts[parts.length - 1]
  if (!code) {
    return undefined
  }
  const mods = new Set(parts.slice(0, -1).map((p) => p.toLowerCase()))
  return {
    kind: 'key',
    code,
    ...(mods.has('ctrl') ? { ctrl: true } : {}),
    ...(mods.has('alt') ? { alt: true } : {}),
    ...(mods.has('shift') ? { shift: true } : {}),
  }
}

function parsemods(
  parts: string[],
): { ctrl?: boolean; alt?: boolean; shift?: boolean; key: string } | undefined {
  if (parts.length === 0) {
    return undefined
  }
  const key = parts[parts.length - 1]
  if (!key) {
    return undefined
  }
  const mods = new Set(parts.slice(0, -1).map((p) => p.toLowerCase()))
  for (const m of mods) {
    if (m !== 'ctrl' && m !== 'alt' && m !== 'shift') {
      return undefined
    }
  }
  return {
    key,
    ...(mods.has('ctrl') ? { ctrl: true } : {}),
    ...(mods.has('alt') ? { alt: true } : {}),
    ...(mods.has('shift') ? { shift: true } : {}),
  }
}

/** Parse a typed keyboard token (`3`, `#`, `C`, `CTRL+C`, `UP`, `key:KeyC`). Case-insensitive for named keys and mods. */
export function parsetypedkeytoken(raw: string): KEY_SOURCE | undefined {
  const fromcode = parsekeysource(raw)
  if (fromcode) {
    return fromcode
  }
  const text = raw.trim()
  if (!text) {
    return undefined
  }
  const parsed = parsemods(text.split('+'))
  if (!parsed) {
    return undefined
  }
  const token = parsed.key
  const named = LABEL_TO_CODE[token.toLowerCase()]
  if (named) {
    return {
      kind: 'key',
      code: named,
      ...(parsed.ctrl ? { ctrl: true } : {}),
      ...(parsed.alt ? { alt: true } : {}),
      ...(parsed.shift ? { shift: true } : {}),
    }
  }
  if (/^[a-zA-Z]$/.test(token)) {
    return {
      kind: 'key',
      code: `Key${token.toUpperCase()}`,
      ...(parsed.ctrl ? { ctrl: true } : {}),
      ...(parsed.alt ? { alt: true } : {}),
      ...(parsed.shift ? { shift: true } : {}),
    }
  }
  if (/^[0-9]$/.test(token) && parsed.shift) {
    return {
      kind: 'key',
      code: `Digit${token}`,
      shift: true,
      ...(parsed.ctrl ? { ctrl: true } : {}),
      ...(parsed.alt ? { alt: true } : {}),
    }
  }
  if (token.length === 1) {
    return {
      kind: 'key',
      code: '',
      char: token,
      ...(parsed.ctrl ? { ctrl: true } : {}),
      ...(parsed.alt ? { alt: true } : {}),
      ...(parsed.shift ? { shift: true } : {}),
    }
  }
  if (
    token.startsWith('Digit') ||
    token.startsWith('Key') ||
    token.length > 1
  ) {
    return {
      kind: 'key',
      code: token,
      ...(parsed.ctrl ? { ctrl: true } : {}),
      ...(parsed.alt ? { alt: true } : {}),
      ...(parsed.shift ? { shift: true } : {}),
    }
  }
  return undefined
}

function splittypedlist(raw: string): string[] | undefined {
  const text = raw.trim()
  if (text.length === 0) {
    return []
  }
  const parts = text.split(',')
  const out: string[] = []
  for (let i = 0; i < parts.length; ++i) {
    const token = parts[i].trim()
    if (!token) {
      return undefined
    }
    out.push(token)
  }
  return out
}

/** Parse a comma-separated keyboard bind list. Empty string clears. Incomplete lists return undefined. */
export function parsetypedkeylist(raw: string): KEY_SOURCE[] | undefined {
  const tokens = splittypedlist(raw)
  if (!tokens) {
    return undefined
  }
  const out: KEY_SOURCE[] = []
  for (let i = 0; i < tokens.length; ++i) {
    const src = parsetypedkeytoken(tokens[i])
    if (!src) {
      return undefined
    }
    out.push(src)
  }
  return out
}

export function serializepadbutton(source: PAD_BUTTON_SOURCE): string {
  return `pad:${source.index}`
}

export function parsepadbutton(raw: string): PAD_BUTTON_SOURCE | undefined {
  const text = raw.trim().toLowerCase()
  if (!text.startsWith('pad:')) {
    return undefined
  }
  const n = Number(text.slice(4))
  if (!Number.isFinite(n)) {
    return undefined
  }
  return { kind: 'padbutton', index: n }
}

/** Parse a typed pad token (`A`, `L1`, `D-UP`, `BTN0`, `pad:0`). Case-insensitive for named buttons. */
export function parsetypedpadtoken(raw: string): PAD_BUTTON_SOURCE | undefined {
  const frompad = parsepadbutton(raw)
  if (frompad) {
    return frompad
  }
  const text = raw.trim()
  if (!text) {
    return undefined
  }
  const lower = text.toLowerCase()
  if (PAD_LABEL_TO_INDEX[lower] !== undefined) {
    return { kind: 'padbutton', index: PAD_LABEL_TO_INDEX[lower] }
  }
  const btn = /^btn(\d+)$/i.exec(text)
  if (btn) {
    return { kind: 'padbutton', index: Number(btn[1]) }
  }
  return undefined
}

export function parsetypedpadlist(
  raw: string,
): PAD_BUTTON_SOURCE[] | undefined {
  const tokens = splittypedlist(raw)
  if (!tokens) {
    return undefined
  }
  const out: PAD_BUTTON_SOURCE[] = []
  for (let i = 0; i < tokens.length; ++i) {
    const src = parsetypedpadtoken(tokens[i])
    if (!src) {
      return undefined
    }
    out.push(src)
  }
  return out
}
