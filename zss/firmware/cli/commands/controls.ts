import { apilog } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { memorycontrolsmenu } from 'zss/feature/inputbindings/controlsmenu'
import {
  CHROME_ACTION_IDS,
  GAME_ACTION_IDS,
  isactionid,
  ischromeactionid,
  isgameactionid,
} from 'zss/feature/inputbindings/schema'
import {
  REMAPPABLE_PAD_ROWS,
  parsepadbuttontarget,
  parsetypedkeytoken,
  parsetypedpadtoken,
} from 'zss/feature/inputbindings/sourcelabel'
import {
  addbindforaction,
  clearpadbutton,
  resetinputbindings,
  setpadbuttontarget,
  setpadsticksswap,
  unbindchromeaction,
  unbindchromekeysource,
  unbindgameaction,
  unbindgamekeysource,
} from 'zss/feature/inputbindings/store'
import { FIRMWARE } from 'zss/firmware'
import { READ_CONTEXT, readargs } from 'zss/words/reader'
import { ARG_TYPE, NAME, WORD, WORD_RESULT } from 'zss/words/types'

const ACTION_KEYWORDS = [...GAME_ACTION_IDS, ...CHROME_ACTION_IDS]
const PAD_KEYWORDS = REMAPPABLE_PAD_ROWS.map((row) => row.label.toLowerCase())

const CONTROLS_USAGE =
  'usage: #controls | #controls bind <action> c | # | 3 | #controls bind A MOVE_LEFT | #controls bind A q | #controls bind sticks:swap | #controls bind reset | #controls unbind <action|button>'

function handlesticksbind(player: string, sourcename: string): boolean {
  if (sourcename === 'sticks:swap' || sourcename === 'sticks:default') {
    setpadsticksswap(sourcename === 'sticks:swap')
    apilog(
      SOFTWARE,
      player,
      sourcename === 'sticks:swap'
        ? 'pad sticks swapped'
        : 'pad sticks default',
    )
    return true
  }
  return false
}

function handlecontrolsbind(
  player: string,
  words: WORD[],
  start: number,
): WORD_RESULT {
  const [first, ii] = readargs(words, start, [ARG_TYPE.NAME])
  const op = NAME(first)
  if (op === 'reset') {
    resetinputbindings()
    apilog(SOFTWARE, player, 'input bindings reset to defaults')
    return 0
  }
  if (handlesticksbind(player, op)) {
    return 0
  }

  const padbtn = parsetypedpadtoken(op)
  if (padbtn) {
    const [targetraw] = readargs(words, ii, [ARG_TYPE.NAME])
    const targettext = `${targetraw}`
    const target = parsepadbuttontarget(targettext)
    if (!target) {
      apilog(SOFTWARE, player, CONTROLS_USAGE)
      return 0
    }
    setpadbuttontarget(padbtn.index, target)
    apilog(SOFTWARE, player, `bound ${op}`)
    return 0
  }

  if (!isactionid(op)) {
    apilog(SOFTWARE, player, `unknown action ${op}`)
    return 0
  }
  const [sourceraw] = readargs(words, ii, [ARG_TYPE.NAME])
  const sourcetext = `${sourceraw}`
  const sourcename = NAME(sourcetext)

  if (handlesticksbind(player, sourcename)) {
    return 0
  }

  const key = parsetypedkeytoken(sourcetext)
  if (key) {
    const result = addbindforaction(op, key)
    apilog(
      SOFTWARE,
      player,
      result.movedfrom
        ? `bound ${op} (moved from ${result.movedfrom})`
        : `bound ${op}`,
    )
    return 0
  }

  apilog(SOFTWARE, player, CONTROLS_USAGE)
  return 0
}

function handlecontrolsunbind(
  player: string,
  words: WORD[],
  start: number,
): WORD_RESULT {
  const [actionraw, ii] = readargs(words, start, [ARG_TYPE.NAME])
  const action = NAME(actionraw)
  const padbtn = parsetypedpadtoken(action)
  if (padbtn) {
    clearpadbutton(padbtn.index)
    apilog(SOFTWARE, player, `cleared ${action}`)
    return 0
  }
  if (!isactionid(action)) {
    apilog(SOFTWARE, player, `unknown action ${action}`)
    return 0
  }
  if (words.length <= ii) {
    if (isgameactionid(action)) {
      unbindgameaction(action)
    } else if (ischromeactionid(action)) {
      unbindchromeaction(action)
    }
    apilog(SOFTWARE, player, `cleared ${action}`)
    return 0
  }
  const [sourceraw] = readargs(words, ii, [ARG_TYPE.NAME])
  const sourcetext = `${sourceraw}`
  const key = parsetypedkeytoken(sourcetext)
  if (key) {
    if (isgameactionid(action)) {
      unbindgamekeysource(action, key)
    } else if (ischromeactionid(action)) {
      unbindchromekeysource(action, key)
    }
    apilog(SOFTWARE, player, `removed key from ${action}`)
    return 0
  }
  apilog(SOFTWARE, player, `unbound ${action}`)
  return 0
}

export function registercontrolscommands(fw: FIRMWARE): FIRMWARE {
  return fw.command(
    'controls',
    [
      ARG_TYPE.MAYBE_NAME,
      ARG_TYPE.ANY,
      'input bindings scroll, or bind / unbind (also linked from #admin)',
    ],
    (_, words) => {
      const player = READ_CONTEXT.elementfocus
      const [first, ii] = readargs(words, 0, [ARG_TYPE.MAYBE_NAME])
      if (!first) {
        memorycontrolsmenu(player)
        return 0
      }
      const cmd = NAME(`${first}`)
      if (cmd === 'bind') {
        return handlecontrolsbind(player, words, ii)
      }
      if (cmd === 'unbind') {
        return handlecontrolsunbind(player, words, ii)
      }
      apilog(SOFTWARE, player, CONTROLS_USAGE)
      return 0
    },
    {
      byposition: [
        ['bind', 'unbind'],
        [
          ...ACTION_KEYWORDS,
          ...PAD_KEYWORDS,
          'reset',
          'sticks:swap',
          'sticks:default',
        ],
      ],
    },
  )
}
