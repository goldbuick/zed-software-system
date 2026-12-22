import {
  CHROME_ACTION_IDS,
  CHROME_ACTION_LABELS,
  GAME_ACTION_IDS,
  GAME_ACTION_LABELS,
  ischromeactionid,
  isgameactionid,
  sticksareswapped,
} from 'zss/feature/inputbindings/schema'
import {
  REMAPPABLE_PAD_ROWS,
  labelkeysources,
  labelpadbuttontarget,
  parsepadbuttontarget,
  parsetypedkeylist,
  parsetypedpadtoken,
} from 'zss/feature/inputbindings/sourcelabel'
import {
  readinputbindings,
  readpadprofile,
  replacechromekeys,
  replacegamekeys,
  resetinputbindings,
  setpadbuttontarget,
  setpadsticksswap,
} from 'zss/feature/inputbindings/store'
import { DIVIDER, zsstexttape, zsszedlinklinechip } from 'zss/feature/zsstextui'
import { registerhyperlinksharedbridge } from 'zss/gadget/data/api'
import { scrollwritelines } from 'zss/gadget/data/scrollwritelines'

function readbindtext(target: string): string {
  const bindings = readinputbindings()
  if (target.startsWith('game_')) {
    const id = target.slice('game_'.length)
    if (isgameactionid(id)) {
      return labelkeysources(bindings.game[id])
    }
    return ''
  }
  if (target.startsWith('chrome_')) {
    const id = target.slice('chrome_'.length)
    if (ischromeactionid(id)) {
      return labelkeysources(bindings.chrome[id])
    }
    return ''
  }
  if (target.startsWith('pad_')) {
    const btn = parsetypedpadtoken(target.slice('pad_'.length))
    if (!btn) {
      return ''
    }
    return labelpadbuttontarget(readpadprofile().buttons[btn.index])
  }
  return ''
}

function writebindtext(target: string, value: string): void {
  if (target.startsWith('game_')) {
    const id = target.slice('game_'.length)
    if (!isgameactionid(id)) {
      return
    }
    const list = parsetypedkeylist(value)
    if (!list) {
      return
    }
    replacegamekeys(id, list)
    return
  }
  if (target.startsWith('chrome_')) {
    const id = target.slice('chrome_'.length)
    if (!ischromeactionid(id)) {
      return
    }
    const list = parsetypedkeylist(value)
    if (!list) {
      return
    }
    replacechromekeys(id, list)
    return
  }
  if (target.startsWith('pad_')) {
    const btn = parsetypedpadtoken(target.slice('pad_'.length))
    if (!btn) {
      return
    }
    if (value.trim().length === 0) {
      setpadbuttontarget(btn.index, undefined)
      return
    }
    const parsed = parsepadbuttontarget(value)
    if (!parsed) {
      return
    }
    setpadbuttontarget(btn.index, parsed)
  }
}

/** Defer bridge register: top-level call cycles firmware/cli -> api -> words -> memory. */
let inputbindbridgesready = false

function ensureinputbindbridges(): void {
  if (inputbindbridgesready) {
    return
  }
  inputbindbridgesready = true
  registerhyperlinksharedbridge(
    'inputbind',
    'text',
    (_typ, target) => readbindtext(target),
    (_typ, target, value) => {
      if (typeof value === 'string' || typeof value === 'number') {
        writebindtext(target, `${value}`)
      }
    },
  )
  registerhyperlinksharedbridge(
    'inputbind',
    'select',
    (_typ, target) => {
      if (target !== 'sticks') {
        return 0
      }
      return sticksareswapped(readpadprofile().sticks) ? 1 : 0
    },
    (_typ, target, val) => {
      if (target !== 'sticks') {
        return
      }
      setpadsticksswap(Number(val) === 1)
    },
  )
}

export function memorycontrolsmenu(player: string): void {
  ensureinputbindbridges()
  const rows: string[] = []

  rows.push('input bindings')
  rows.push(DIVIDER)
  rows.push('$grey type a comma list')
  rows.push('$grey empty clears the action')
  rows.push('$grey example: / , ?')
  rows.push('')
  rows.push('$grey keys: A-Z 0-9')
  rows.push('$grey # @ / ? and other chars')
  rows.push('$grey UP DOWN LEFT RIGHT')
  rows.push('$grey ENTER ESC SPACE TAB')
  rows.push('$grey L-CTRL R-CTRL')
  rows.push('$grey mods: CTRL+C ALT+UP')
  rows.push('')

  rows.push('keyboard / game')
  rows.push(DIVIDER)
  for (const id of GAME_ACTION_IDS) {
    const label = GAME_ACTION_LABELS[id]
    rows.push(zsszedlinklinechip('inputbind', `game_${id} text`, label))
  }

  rows.push('')
  rows.push('chrome')
  rows.push(DIVIDER)
  for (const id of CHROME_ACTION_IDS) {
    const label = CHROME_ACTION_LABELS[id]
    rows.push(zsszedlinklinechip('inputbind', `chrome_${id} text`, label))
  }

  rows.push('')
  rows.push('gamepad')
  rows.push(DIVIDER)
  rows.push('$grey one INPUT or key per button')
  rows.push('$grey empty clears the button')
  rows.push('$grey inputs: MOVE_LEFT ACTION_OK')
  rows.push('$grey keys: Z Q ENTER L-CTRL')
  rows.push('')
  rows.push(
    zsszedlinklinechip(
      'inputbind',
      'sticks select default 0 swapped 1',
      'stick layout',
    ),
  )
  for (let i = 0; i < REMAPPABLE_PAD_ROWS.length; ++i) {
    const row = REMAPPABLE_PAD_ROWS[i]
    rows.push(
      zsszedlinklinechip(
        'inputbind',
        `pad_${row.label.toLowerCase()} text`,
        row.label,
      ),
    )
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
export function handleinputbindcommand(player: string, op: string): void {
  ensureinputbindbridges()
  switch (op.trim()) {
    case 'reset':
      resetinputbindings()
      memorycontrolsmenu(player)
      return
    default:
      memorycontrolsmenu(player)
  }
}
