import { PAD_BUTTON_INDEX } from 'zss/feature/inputbindings/defaults'
import type {
  KEY_SOURCE,
  PAD_BUTTON_SOURCE,
} from 'zss/feature/inputbindings/schema'

const CODE_LABELS: Record<string, string> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'enter',
  Escape: 'esc',
  Slash: '/',
  ControlLeft: 'L-ctrl',
  ControlRight: 'R-ctrl',
  Space: 'space',
  Tab: 'tab',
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

const PAD_LABELS: Record<number, string> = {
  [PAD_BUTTON_INDEX.A]: 'A',
  [PAD_BUTTON_INDEX.B]: 'B',
  [PAD_BUTTON_INDEX.X]: 'X',
  [PAD_BUTTON_INDEX.Y]: 'Y',
  [PAD_BUTTON_INDEX.L1]: 'L1',
  [PAD_BUTTON_INDEX.R1]: 'R1',
  [PAD_BUTTON_INDEX.L2]: 'L2',
  [PAD_BUTTON_INDEX.R2]: 'R2',
  [PAD_BUTTON_INDEX.UP]: 'D-up',
  [PAD_BUTTON_INDEX.DOWN]: 'D-down',
  [PAD_BUTTON_INDEX.LEFT]: 'D-left',
  [PAD_BUTTON_INDEX.RIGHT]: 'D-right',
}

function codelabel(code: string): string {
  if (CODE_LABELS[code]) {
    return CODE_LABELS[code]
  }
  if (code.startsWith('Key') && code.length === 4) {
    return code.slice(3).toLowerCase()
  }
  return code
}

export function labelkeysource(source: KEY_SOURCE): string {
  const parts: string[] = []
  if (source.ctrl) {
    parts.push('ctrl')
  }
  if (source.alt) {
    parts.push('alt')
  }
  if (source.shift) {
    parts.push('shift')
  }
  parts.push(codelabel(source.code))
  return parts.join('+')
}

export function labelpadbutton(source: PAD_BUTTON_SOURCE): string {
  return PAD_LABELS[source.index] ?? `btn${source.index}`
}

export function labelkeysources(list: KEY_SOURCE[] | undefined): string {
  if (!list || list.length === 0) {
    return '(none)'
  }
  return list.map(labelkeysource).join(', ')
}

export function labelpadbuttons(list: PAD_BUTTON_SOURCE[] | undefined): string {
  if (!list || list.length === 0) {
    return '(none)'
  }
  return list.map(labelpadbutton).join(', ')
}

export function serializekeysource(source: KEY_SOURCE): string {
  const mods: string[] = []
  if (source.ctrl) {
    mods.push('ctrl')
  }
  if (source.alt) {
    mods.push('alt')
  }
  if (source.shift) {
    mods.push('shift')
  }
  const prefix = mods.length > 0 ? `${mods.join('+')}+` : ''
  return `key:${prefix}${source.code}`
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
