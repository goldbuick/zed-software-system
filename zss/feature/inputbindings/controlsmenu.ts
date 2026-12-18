import {
  arminputcapture,
  clearinputcapture,
  readinputcapture,
} from 'zss/feature/inputbindings/capture'
import {
  listconnectedpads,
  truncategamepadid,
} from 'zss/feature/inputbindings/connectedpads'
import {
  type ACTION_ID,
  type CHROME_ACTION_ID,
  CHROME_ACTION_IDS,
  CHROME_ACTION_LABELS,
  type GAME_ACTION_ID,
  GAME_ACTION_IDS,
  GAME_ACTION_LABELS,
  sticksareswapped,
} from 'zss/feature/inputbindings/schema'
import {
  labelkeysources,
  labelpadbuttons,
  parsekeysource,
  serializekeysource,
  serializepadbutton,
} from 'zss/feature/inputbindings/sourcelabel'
import {
  readinputbindings,
  readpadprofile,
  resetinputbindings,
  togglepadsticksswap,
  unbindchromeaction,
  unbindchromekeysource,
  unbindgameaction,
  unbindgamekeysource,
  unbindpadaction,
  unbindpadbuttonsource,
} from 'zss/feature/inputbindings/store'
import { DIVIDER, zsstexttape, zsszedlinklinechip } from 'zss/feature/zsstextui'
import { scrollwritelines } from 'zss/gadget/data/scrollwritelines'
import { escapedoublequoted } from 'zss/mapping/string'

function quotescrollarg(s: string): string {
  return `"${escapedoublequoted(s)}"`
}

let selectedpadid = ''

export function writecontrolsselectedpadid(id: string): void {
  selectedpadid = id
}

function ensureselectedpad(): string {
  const connected = listconnectedpads()
  if (selectedpadid) {
    const still = connected.some((p) => p.id === selectedpadid)
    if (still) {
      return selectedpadid
    }
  }
  if (connected.length > 0) {
    selectedpadid = connected[0].id
    return selectedpadid
  }
  selectedpadid = ''
  return ''
}

function unquote(text: string): string {
  const t = text.trim()
  if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    return t.slice(1, -1)
  }
  return t
}

export function memorycontrolsmenu(player: string): void {
  const bindings = readinputbindings()
  const rows: string[] = []
  const capture = readinputcapture()

  rows.push('input bindings')
  rows.push(DIVIDER)
  if (capture) {
    rows.push(
      `$yellow capturing ${capture.action} -- press a key or pad button, esc to cancel`,
    )
    // `next` immediately after the op keeps the scroll open (LinkHyperlink).
    rows.push(
      zsszedlinklinechip('inputbind', 'cancel next', 'cancel capture'),
    )
    rows.push('')
  }

  rows.push('keyboard / game')
  rows.push(DIVIDER)
  for (const id of GAME_ACTION_IDS) {
    const label = GAME_ACTION_LABELS[id]
    const sources = labelkeysources(bindings.game[id])
    rows.push(`$white${label} $grey${sources}`)
    rows.push(
      zsszedlinklinechip('inputbind', `capture next ${id}`, `  add bind`),
    )
    rows.push(
      zsszedlinklinechip('inputbind', `clear next ${id}`, `  clear all`),
    )
    const list = bindings.game[id] ?? []
    for (let i = 0; i < list.length; ++i) {
      const src = list[i]
      const token = quotescrollarg(serializekeysource(src))
      rows.push(
        zsszedlinklinechip(
          'inputbind',
          `rmkey next ${id} ${token}`,
          `  - remove ${serializekeysource(src)}`,
        ),
      )
    }
  }

  rows.push('')
  rows.push('chrome')
  rows.push(DIVIDER)
  for (const id of CHROME_ACTION_IDS) {
    const label = CHROME_ACTION_LABELS[id]
    const sources = labelkeysources(bindings.chrome[id])
    rows.push(`$white${label} $grey${sources}`)
    rows.push(
      zsszedlinklinechip('inputbind', `capture next ${id}`, `  add bind`),
    )
    rows.push(
      zsszedlinklinechip('inputbind', `clear next ${id}`, `  clear all`),
    )
    const list = bindings.chrome[id] ?? []
    for (let i = 0; i < list.length; ++i) {
      const src = list[i]
      const token = quotescrollarg(serializekeysource(src))
      rows.push(
        zsszedlinklinechip(
          'inputbind',
          `rmkey next ${id} ${token}`,
          `  - remove ${serializekeysource(src)}`,
        ),
      )
    }
  }

  rows.push('')
  rows.push('gamepad')
  rows.push(DIVIDER)
  const connected = listconnectedpads()
  if (connected.length === 0) {
    rows.push('$grey no gamepad connected')
  } else {
    const padid = ensureselectedpad()
    for (let i = 0; i < connected.length; ++i) {
      const pad = connected[i]
      const mark = pad.id === padid ? '$green*' : '$grey '
      const short = truncategamepadid(pad.id)
      rows.push(
        zsszedlinklinechip(
          'inputbind',
          `selectpad next ${quotescrollarg(pad.id)}`,
          `${mark} pad ${pad.index}: ${short}`,
        ),
      )
    }
    if (padid) {
      const profile = readpadprofile(padid)
      const swapped = sticksareswapped(profile.sticks)
      rows.push(
        zsszedlinklinechip(
          'inputbind',
          `stickswap next ${quotescrollarg(padid)}`,
          `sticks: ${swapped ? 'swapped (L=shoot R=move)' : 'default (L=move R=shoot)'}`,
        ),
      )
      for (const id of GAME_ACTION_IDS) {
        const label = GAME_ACTION_LABELS[id]
        const sources = labelpadbuttons(profile.buttons[id])
        rows.push(`$white${label} $grey${sources}`)
        rows.push(
          zsszedlinklinechip(
            'inputbind',
            `capturepad next ${id} ${quotescrollarg(padid)}`,
            `  add bind`,
          ),
        )
        rows.push(
          zsszedlinklinechip(
            'inputbind',
            `clearpad next ${id} ${quotescrollarg(padid)}`,
            `  clear all`,
          ),
        )
        const list = profile.buttons[id] ?? []
        for (let i = 0; i < list.length; ++i) {
          const src = list[i]
          rows.push(
            zsszedlinklinechip(
              'inputbind',
              `rmpad next ${id} ${quotescrollarg(padid)} ${src.index}`,
              `  - remove ${serializepadbutton(src)}`,
            ),
          )
        }
      }
    }
  }

  rows.push('')
  rows.push('reset')
  rows.push(DIVIDER)
  rows.push(
    zsszedlinklinechip('inputbind', 'reset next', 'restore default bindings'),
  )

  scrollwritelines(player, 'controls', zsstexttape(...rows), 'inputbind')
}

/** Parse scroll chip commands for the controls menu. */
export function handleinputbindcommand(
  player: string,
  op: string,
  args: string[] = [],
): void {
  switch (op.trim()) {
    case 'cancel':
      clearinputcapture()
      memorycontrolsmenu(player)
      return
    case 'capture': {
      const action = args[0] as ACTION_ID
      if (action) {
        arminputcapture(action, player)
        memorycontrolsmenu(player)
      }
      return
    }
    case 'capturepad': {
      const action = args[0] as GAME_ACTION_ID
      const padid = unquote(args.slice(1).join(' '))
      if (action && padid) {
        arminputcapture(action, player, padid)
        memorycontrolsmenu(player)
      }
      return
    }
    case 'clear': {
      const action = args[0]
      if (action && (GAME_ACTION_IDS as readonly string[]).includes(action)) {
        unbindgameaction(action as GAME_ACTION_ID)
      } else if (
        action &&
        (CHROME_ACTION_IDS as readonly string[]).includes(action)
      ) {
        unbindchromeaction(action as CHROME_ACTION_ID)
      }
      memorycontrolsmenu(player)
      return
    }
    case 'clearpad': {
      const action = args[0] as GAME_ACTION_ID
      const padid = unquote(args.slice(1).join(' '))
      if (action && padid) {
        unbindpadaction(padid, action)
      }
      memorycontrolsmenu(player)
      return
    }
    case 'rmkey': {
      const action = args[0]
      const raw = unquote(args.slice(1).join(' '))
      const source = parsekeysource(raw)
      if (source && action) {
        if ((GAME_ACTION_IDS as readonly string[]).includes(action)) {
          unbindgamekeysource(action as GAME_ACTION_ID, source)
        } else if ((CHROME_ACTION_IDS as readonly string[]).includes(action)) {
          unbindchromekeysource(action as CHROME_ACTION_ID, source)
        }
      }
      memorycontrolsmenu(player)
      return
    }
    case 'rmpad': {
      const action = args[0] as GAME_ACTION_ID
      const padid = unquote(args[1] ?? '')
      const index = Number(args[2])
      if (action && padid && Number.isFinite(index)) {
        unbindpadbuttonsource(padid, action, {
          kind: 'padbutton',
          index,
        })
      }
      memorycontrolsmenu(player)
      return
    }
    case 'selectpad': {
      writecontrolsselectedpadid(unquote(args.join(' ')))
      memorycontrolsmenu(player)
      return
    }
    case 'stickswap': {
      const padid = unquote(args.join(' '))
      if (padid) {
        togglepadsticksswap(padid)
      }
      memorycontrolsmenu(player)
      return
    }
    case 'reset':
      clearinputcapture()
      resetinputbindings()
      memorycontrolsmenu(player)
      return
    default:
      memorycontrolsmenu(player)
  }
}
