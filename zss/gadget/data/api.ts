import { CHIP } from 'zss/chip'
import {
  modemobservevaluenumber,
  modemobservevaluestring,
  modemwriteinitnumber,
  modemwriteinitstring,
  modemwritevaluenumber,
  modemwritevaluestring,
} from 'zss/device/modem'
import { createsid } from 'zss/mapping/guid'
import { MAYBE, isnumber, ispresent, isstring, noop } from 'zss/mapping/types'
import { maptostring } from 'zss/mapping/value'
import { READ_CONTEXT } from 'zss/words/reader'
import { hascenter } from 'zss/words/textformat'
import { NAME, WORD } from 'zss/words/types'

import { GADGET_STATE, PANEL_ITEM, PANEL_SHARED, paneladdress } from './types'

const panelqueue: Record<string, PANEL_ITEM[]> = {}
const panelshared: Record<string, PANEL_SHARED> = {}

type HYPERLINK_SHARED_BRIDGE = {
  get: (type: string, name: string) => WORD
  set: (type: string, name: string, value: WORD) => void
}

const hyperlinksharedbridges: Record<
  string,
  Record<string, HYPERLINK_SHARED_BRIDGE>
> = {}

const terminalhyperlinksharedbridges: Record<
  string,
  Record<string, HYPERLINK_SHARED_BRIDGE>
> = {}

export function registerhyperlinksharedcleanup() {
  const keys = Object.keys(hyperlinksharedbridges)
  for (const key of keys) {
    switch (key) {
      case 'admin':
      case 'batch':
      case 'remix':
      case 'findany':
      case 'zipfilelist':
      case 'inputbind':
        break
      default:
        // detach modem observers before dropping bridges so a late observe
        // cannot set() against a newly selected inspect element
        clearpanelsharedchip(key)
        delete hyperlinksharedbridges[key]
        break
    }
  }
}

export function registerhyperlinksharedbridge(
  chip: string,
  type: string,
  get: (type: string, name: string) => WORD,
  set: (type: string, name: string, value: WORD) => void,
): void {
  const c = NAME(chip)
  const t = NAME(type)
  hyperlinksharedbridges[c] ??= {}
  hyperlinksharedbridges[c][t] = { get, set }
}

/**
 * Terminal tape bridge: same shape as `registerhyperlinksharedbridge`. Lookup merges
 * with scroll bridges — **scroll wins** when both define the same `(chip, type)`;
 * terminal registration only fills gaps.
 */
export function registerterminalhyperlinksharedbridge(
  chip: string,
  type: string,
  get: (type: string, name: string) => WORD,
  set: (type: string, name: string, value: WORD) => void,
): void {
  const c = NAME(chip)
  const t = NAME(type)
  terminalhyperlinksharedbridges[c] ??= {}
  terminalhyperlinksharedbridges[c][t] = { get, set }
}

export function resolvehyperlinksharedbridge(
  chip: string,
  type: string,
): HYPERLINK_SHARED_BRIDGE | undefined {
  const c = NAME(chip)
  const t = NAME(type)
  return (
    hyperlinksharedbridges[c]?.[t] ?? terminalhyperlinksharedbridges[c]?.[t]
  )
}

/**
 * Tape hyperlinks that bind shared modem state should use a prefix of the form
 * `chip:target` where `target` does not contain `:`. Matches `paneladdress(chip, target)`.
 */
export function parseterminalmodemprefix(
  prefix: string,
): { chip: string; target: string } | undefined {
  const idx = prefix.indexOf(':')
  if (idx <= 0) {
    return undefined
  }
  if (prefix.includes(':', idx + 1)) {
    return undefined
  }
  const chip = prefix.slice(0, idx).trim()
  const target = prefix.slice(idx + 1).trim()
  if (!chip.length || !target.length) {
    return undefined
  }
  return { chip: NAME(chip), target }
}

type READ_CONTEXT_SNAPSHOT = {
  board: typeof READ_CONTEXT.board
  element: typeof READ_CONTEXT.element
  elementfocus: typeof READ_CONTEXT.elementfocus
}

export function applyhyperlinksharedmodemsync(
  chip: string,
  type: string,
  target: string,
  getforchip: (type: string, name: string) => WORD,
  setforchip: (type: string, name: string, value: WORD) => void,
  readcontextcache: READ_CONTEXT_SNAPSHOT,
): void {
  const typ = NAME(type) as keyof typeof HYPERLINK_WITH_SHARED_DEFAULTS
  if (!HYPERLINK_WITH_SHARED.has(typ)) {
    return
  }

  const chipname = NAME(chip)

  // replace only this chip+target (admin scroll has many select rows)
  panelshared[chipname]?.[target]?.()
  delete panelshared[chipname]?.[target]

  // observe handler
  function setvalue<T extends number | string>(targ: string, value: T) {
    if (ispresent(value) && value !== getforchip(typ, targ)) {
      READ_CONTEXT.board = readcontextcache.board
      READ_CONTEXT.element = readcontextcache.element
      READ_CONTEXT.elementfocus = readcontextcache.elementfocus
      setforchip(typ, targ, value)
    }
  }

  panelshared[chipname] ??= {}
  const current = getforchip(typ, target) ?? HYPERLINK_WITH_SHARED_DEFAULTS[typ]

  // bail if already created
  if (panelshared[chipname][target] !== undefined) {
    return
  }

  const address = paneladdress(chipname, target)
  if (HYPERLINK_WITH_SHARED_TEXT.has(typ)) {
    // Always init a Y.Text — non-string get() (e.g. default 0) must not skip
    // init or LinkText never becomes editable.
    modemwriteinitstring(address, maptostring(current))
    panelshared[chipname][target] = modemobservevaluestring(
      address,
      (value) => {
        setvalue<string>(target, value)
      },
    )
  } else {
    if (isnumber(current)) {
      modemwriteinitnumber(address, current)
    }
    panelshared[chipname][target] = modemobservevaluenumber(
      address,
      (value) => {
        setvalue<number>(target, value)
      },
    )
  }
}

export function clearpanelsharedsync(chip: string, target: string): void {
  const chipname = NAME(chip)
  panelshared[chipname]?.[target]?.()
  delete panelshared[chipname]?.[target]
}

export function clearpanelsharedchip(chip: string): void {
  const chipname = NAME(chip)
  const shared = panelshared[chipname]
  if (!shared) {
    return
  }
  const targets = Object.keys(shared)
  for (let i = 0; i < targets.length; ++i) {
    shared[targets[i]]?.()
  }
  delete panelshared[chipname]
}

export function initstate(): GADGET_STATE {
  return {
    id: createsid(),
    board: '',
    boardname: '',
    layers: [],
    scroll: [],
    sidebar: [],
    exiteast: '',
    exitwest: '',
    exitnorth: '',
    exitsouth: '',
    exiteast2: '',
    exitwest2: '',
    exitnorth2: '',
    exitsouth2: '',
    exitne: '',
    exitnw: '',
    exitse: '',
    exitsw: '',
  }
}

const HYPERLINK_WITH_SHARED = new Set([
  'rn',
  'range',
  'sl',
  'select',
  'nm',
  'number',
  'tx',
  'text',
  'dir',
  'zssedit',
  'charedit',
  'coloredit',
  'bgedit',
])

const HYPERLINK_WITH_SHARED_TEXT = new Set(['tx', 'text', 'dir'])

const HYPERLINK_WITH_SHARED_DEFAULTS = {
  rn: 1,
  range: 1,
  sl: 0,
  select: 0,
  nm: 0,
  number: 0,
  tx: '',
  text: '',
  dir: 'idle',
  zssedit: '',
  charedit: 0,
  coloredit: 0,
  bgedit: 0,
}

type GADGET_STATE_PROVIDER = (player: string) => GADGET_STATE

const tempgadgetstate: Record<string, GADGET_STATE> = {}
let GADGET_PROVIDER = (player: string) => {
  let value = tempgadgetstate[player]
  if (!ispresent(value)) {
    tempgadgetstate[player] = value = initstate()
  }
  return value
}

export function gadgetstateprovider(provider: GADGET_STATE_PROVIDER) {
  GADGET_PROVIDER = provider
}

export function gadgetstate(element: string) {
  return GADGET_PROVIDER(element)
}

function gadgetreadqueue(element: string) {
  if (!ispresent(panelqueue[element])) {
    panelqueue[element] = []
  }
  return panelqueue[element]
}

export function gadgetclearscroll(element: string) {
  const shared = gadgetstate(element)
  shared.scrollname = ''
  shared.scroll = []
}

export function gadgetcheckset(chip: CHIP, name: string, value: WORD) {
  // we watch for sets that match the shared state
  Object.values(panelshared).forEach((state) => {
    // we care about this value
    if (state[name] !== undefined) {
      const address = paneladdress(chip.id(), name)
      if (isnumber(value)) {
        modemwritevaluenumber(address, value)
      }
      if (isstring(value)) {
        modemwritevaluestring(address, value)
      }
    }
  })
}

export function gadgetcheckqueue(element: string) {
  const queue = gadgetreadqueue(element)
  panelqueue[element] = []
  return queue
}

export function gadgetaddcenterpadding(queue: PANEL_ITEM[]) {
  const items: PANEL_ITEM[] = []

  let lasthadcenter: MAYBE<boolean>
  for (let i = 0; i < queue.length; ++i) {
    const item = queue[i]
    const itemhascenter = isstring(item) && ispresent(hascenter(item))
    if (ispresent(lasthadcenter) && lasthadcenter !== itemhascenter) {
      items.push(' ')
    }
    items.push(item)
    lasthadcenter = itemhascenter
  }

  return items
}

export function gadgettext(element: string, text: string) {
  gadgetreadqueue(element).push(text)
}

export function gadgethyperlink(
  player: string,
  chip: string,
  label: string,
  words: WORD[],
  get: (type: string, name: string) => WORD = () => 0,
  set: (type: string, name: string, value: WORD) => void = noop,
) {
  // pad target-less hyperlinks
  const targetcheck = NAME(maptostring(words[0]))
  switch (targetcheck) {
    case 'copyit':
    case 'openit':
    case 'viewit':
    case 'runit':
      words.unshift('istargetless')
      break
  }

  // PANEL_ITEM keeps the chip verbatim: sendmessage round-trips it back to the
  // sim, where `inspect:<sid>` chips are looked up against case-sensitive ids.
  // Modem / shared keys normalize on their own (paneladdress, NAME(chip)).

  // package into a panel item
  const hyperlink: WORD[] = [chip, label, ...words]
  // chip, label, target, [type], [...args]

  // type of target value to track
  const type = NAME(
    `${hyperlink[3] as string}`,
  ) as keyof typeof HYPERLINK_WITH_SHARED_DEFAULTS

  const bridge = resolvehyperlinksharedbridge(chip, type)
  const getforchip = bridge?.get ?? get
  const setforchip = bridge?.set ?? set

  const cache: READ_CONTEXT_SNAPSHOT = {
    board: READ_CONTEXT.board,
    element: READ_CONTEXT.element,
    elementfocus: READ_CONTEXT.elementfocus,
  }

  if (HYPERLINK_WITH_SHARED.has(type)) {
    const target = `${hyperlink[2] as string}`
    applyhyperlinksharedmodemsync(
      chip,
      type,
      target,
      getforchip,
      setforchip,
      cache,
    )
  }

  // add content
  gadgetreadqueue(player).push(hyperlink)
}
