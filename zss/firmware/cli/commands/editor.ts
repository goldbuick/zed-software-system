import {
  apilog,
  registerfindany,
  registerinspector,
  registerperfmonitor,
} from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { FIRMWARE } from 'zss/firmware'
import { EDITBOARD_LAYER_KEYWORDS } from 'zss/firmware/autocompleteconstants'
import { isarray, isstring } from 'zss/mapping/types'
import {
  memorycycleditboard,
  memorywritegadgetboard,
} from 'zss/memory/playermanagement'
import { ispt } from 'zss/words/dir'
import { READ_CONTEXT, readargs } from 'zss/words/reader'
import { ARG_TYPE, NAME } from 'zss/words/types'

export function registereditorcommands(fw: FIRMWARE): FIRMWARE {
  return fw
    .command('gadget', ['built-in inspector'], () => {
      registerinspector(SOFTWARE, READ_CONTEXT.elementfocus, undefined)
      return 0
    })
    .command(
      'editboard',
      [ARG_TYPE.MAYBE_NAME, 'mid, over, or under'],
      (_, words) => {
        const player = READ_CONTEXT.elementfocus
        const [layer] = readargs(words, 0, [ARG_TYPE.MAYBE_NAME])
        if (!isstring(layer) || layer.length === 0) {
          memorycycleditboard(player)
          return 0
        }
        const name = NAME(layer)
        if (name === 'mid' || name === 'over' || name === 'under') {
          memorywritegadgetboard(player, name)
          return 0
        }
        apilog(SOFTWARE, player, 'editboard is mid, over, or under')
        return 0
      },
      { byposition: [[...EDITBOARD_LAYER_KEYWORDS]] },
    )
    .command('perf', ['performance monitor overlay'], () => {
      registerperfmonitor(SOFTWARE, READ_CONTEXT.elementfocus, undefined)
      return 0
    })
    .command(
      'findany',
      [ARG_TYPE.ANY, 'matched elements'],
      (_, words) => {
        const [maybeselection] = readargs(words, 0, [ARG_TYPE.ANY])
        if (isarray(maybeselection)) {
          const pts = maybeselection.filter(ispt)
          registerfindany(SOFTWARE, READ_CONTEXT.elementfocus, pts)
        } else {
          registerfindany(SOFTWARE, READ_CONTEXT.elementfocus, [])
        }
        return 0
      },
      { lists: ['kinds'] },
    )
}
