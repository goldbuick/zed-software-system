import { apilog } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { listconnectedpads } from 'zss/feature/inputbindings/connectedpads'
import { memorycontrolsmenu } from 'zss/feature/inputbindings/controlsmenu'
import {
  CHROME_ACTION_IDS,
  GAME_ACTION_IDS,
  isactionid,
  ischromeactionid,
  isgameactionid,
} from 'zss/feature/inputbindings/schema'
import {
  parsekeysource,
  parsepadbutton,
} from 'zss/feature/inputbindings/sourcelabel'
import {
  addbindforaction,
  ensurepadprofile,
  resetinputbindings,
  setpadsticksswap,
  unbindchromeaction,
  unbindchromekeysource,
  unbindgameaction,
  unbindgamekeysource,
  unbindpadbuttonsource,
} from 'zss/feature/inputbindings/store'
import { FIRMWARE } from 'zss/firmware'
import { READ_CONTEXT, readargs } from 'zss/words/reader'
import { ARG_TYPE, NAME, WORD, WORD_RESULT } from 'zss/words/types'

const ACTION_KEYWORDS = [...GAME_ACTION_IDS, ...CHROME_ACTION_IDS]

const CONTROLS_USAGE =
  'usage: #controls | #controls bind <action> key:KeyC | pad:0 | pad:<id>:0 | sticks:swap | #controls bind reset | #controls unbind <action> [source]'

function firstpadid(): string | undefined {
  return listconnectedpads()[0]?.id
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
  if (!isactionid(op)) {
    apilog(SOFTWARE, player, `unknown action ${op}`)
    return 0
  }
  const [sourceraw] = readargs(words, ii, [ARG_TYPE.NAME])
  const sourcetext = `${sourceraw}`
  const sourcename = NAME(sourcetext)

  if (sourcename === 'sticks:swap' || sourcename === 'sticks:default') {
    const padid = firstpadid()
    if (!padid) {
      apilog(SOFTWARE, player, 'no gamepad connected')
      return 0
    }
    ensurepadprofile(padid)
    setpadsticksswap(padid, sourcename === 'sticks:swap')
    apilog(
      SOFTWARE,
      player,
      sourcename === 'sticks:swap'
        ? 'pad sticks swapped'
        : 'pad sticks default',
    )
    return 0
  }

  const key = parsekeysource(sourcetext)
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

  const padwithid = /^pad:(.+):(\d+)$/i.exec(sourcetext)
  if (padwithid && isgameactionid(op)) {
    const result = addbindforaction(
      op,
      { kind: 'padbutton', index: Number(padwithid[2]) },
      padwithid[1],
    )
    apilog(SOFTWARE, player, result.ok ? `bound ${op}` : result.message)
    return 0
  }

  const padbtn = parsepadbutton(sourcetext)
  if (padbtn && isgameactionid(op)) {
    const padid = firstpadid()
    if (!padid) {
      apilog(SOFTWARE, player, 'no gamepad connected')
      return 0
    }
    const result = addbindforaction(op, padbtn, padid)
    apilog(SOFTWARE, player, result.ok ? `bound ${op}` : result.message)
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
  const key = parsekeysource(sourcetext)
  if (key) {
    if (isgameactionid(action)) {
      unbindgamekeysource(action, key)
    } else if (ischromeactionid(action)) {
      unbindchromekeysource(action, key)
    }
    apilog(SOFTWARE, player, `removed key from ${action}`)
    return 0
  }
  const padwithid = /^pad:(.+):(\d+)$/i.exec(sourcetext)
  if (padwithid && isgameactionid(action)) {
    unbindpadbuttonsource(padwithid[1], action, {
      kind: 'padbutton',
      index: Number(padwithid[2]),
    })
    apilog(SOFTWARE, player, `removed pad from ${action}`)
    return 0
  }
  const padbtn = parsepadbutton(sourcetext)
  if (padbtn && isgameactionid(action)) {
    const padid = firstpadid()
    if (padid) {
      unbindpadbuttonsource(padid, action, padbtn)
    }
    apilog(SOFTWARE, player, `removed pad from ${action}`)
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
        [...ACTION_KEYWORDS, 'reset'],
      ],
    },
  )
}
