import { objectKeys } from 'ts-extras'
import { synthplay } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import type { MESSAGE } from 'zss/device/types'
import { DRIVER_TYPE } from 'zss/firmware/runner'
import { createchipid, ispid } from 'zss/mapping/guid'
import { randominteger } from 'zss/mapping/number'
import { TICK_FPS, rozztadvancecurrenttick } from 'zss/mapping/tick'
import {
  MAYBE,
  isarray,
  isnumber,
  ispresent,
  isstring,
} from 'zss/mapping/types'
import { maptostring } from 'zss/mapping/value'
import { registermemoryruncodepage } from 'zss/memory/runcodepagehook'
import { createos } from 'zss/os'
import { measurestage } from 'zss/perf/ticktimingstats'
import { perfmeasure } from 'zss/perf/ui'
import { READ_CONTEXT } from 'zss/words/reader'
import { NAME } from 'zss/words/types'

import { READ_LAYER, memoryreadelement } from './boardaccess'
import { memoryupdatedrawdirty } from './boarddrawdirty'
import {
  memorycodehasdrawdisplay,
  memoryelementdrawreadid,
} from './boarddrawqueue'
import { memoryensureboardready } from './boardlookup'
import { memoryreadelementkind, memoryreadelementstat } from './boards'
import { memorytickboard } from './boardtick'
import { memorymarkbookexportdirty } from './bookexportcache'
import {
  memoryclearflags,
  memoryreadcodepage,
  memoryreadflags,
} from './bookoperations'
import { memoryensuremainbook } from './books'
import { memoryreadcodepagestats } from './codepageoperations'
import {
  memoryloaderarg,
  memoryloaderreadcontextapply,
  memoryloaderreadcontextsave,
  memoryloaderrelease,
} from './loader'
import { memoryreadplayerboard } from './playermanagement'
import {
  memoryreadbooklist,
  memoryreadloaders,
  memoryreadmainbook,
  memoryreadoperator,
} from './session'
import {
  memorymergesynthvoice,
  memorymergesynthvoicefx,
  memoryreadsynthplay,
} from './synthstate'
import { BOARD, BOARD_ELEMENT, BOOK, CODE_PAGE_TYPE } from './types'
// manages chips
const os = createos()

export function memorychipispresent(id: string) {
  return os.ids().includes(id)
}

export function memoryhaltchip(id: string) {
  // stop chip execution
  os.halt(id)
  // ensure we clear flags
  const mem = createchipid(id)
  memoryclearflags(memoryreadmainbook(), mem)
}

/** Halt every running chip and clear chip flags on the opened book. */
export function memoryhaltallchips() {
  const ids = os.ids()
  for (let i = 0; i < ids.length; ++i) {
    memoryhaltchip(ids[i])
  }
}

export function memoryrestartallchipsandflags() {
  // stop all chips
  memoryhaltallchips()

  const books = memoryreadbooklist()
  for (let b = 0; b < books.length; ++b) {
    books[b].flags = {}
  }
}

export function memorymessagechip(message: MESSAGE) {
  os.message(message)
}

/** Compile and register an object chip without running it. */
export function memorybootobjectchip(element: BOARD_ELEMENT) {
  const id = element.id ?? ''
  if (!id || memorychipispresent(id)) {
    return
  }
  const kind = memoryreadelementkind(element)
  const code = `${kind?.code ?? ''}\n${element.code ?? ''}`
  const itemname = NAME(element.name ?? kind?.name ?? '')
  os.boot(id, DRIVER_TYPE.RUNTIME, itemname, code)
}

// CLI Operations

export function memoryrepeatclilast(player: string) {
  const flags = memoryreadflags(memoryreadmainbook(), player)
  // setup as array of invokes
  const maybecli = (flags.playbuffer = isstring(flags.playbuffer)
    ? flags.playbuffer
    : '')
  // run it
  if (maybecli) {
    memoryruncli(player, maybecli, false)
  }
}

const APPLY_SYNTH_RATE = Math.round(1.5 * TICK_FPS)

export function memorytickloaders() {
  const mainbook = memoryreadmainbook()
  if (!ispresent(mainbook)) {
    return
  }

  // inc timestamp
  ++mainbook.timestamp

  // run the loaders
  perfmeasure('memorytick:loaders', () =>
    measurestage('tick:loaders', () => {
      const loaders = memoryreadloaders()
      const loaderids = Object.keys(loaders)
      for (let li = 0; li < loaderids.length; ++li) {
        const id = loaderids[li]
        const code = loaders[id]
        // cache context
        const OLD_CONTEXT: typeof READ_CONTEXT = { ...READ_CONTEXT }

        // write context: tick-owned fields + restored loader targeting
        READ_CONTEXT.timestamp = mainbook.timestamp
        READ_CONTEXT.book = mainbook
        READ_CONTEXT.statindex = -1
        memoryloaderreadcontextapply(id)

        // set chip
        const maybearg = memoryloaderarg(id)
        if (ispresent(maybearg)) {
          os.arg(id, maybearg)
        }

        // run code
        os.tick(id, DRIVER_TYPE.LOADER, 1, 'loader', code)

        memoryloaderreadcontextsave(id)

        // teardown on ended
        if (os.isended(id)) {
          memoryhaltchip(id)
          delete loaders[id]
          memoryloaderrelease(id)
        }

        // restore context
        objectKeys(OLD_CONTEXT).forEach((key) => {
          // @ts-expect-error dont bother me
          READ_CONTEXT[key] = OLD_CONTEXT[key]
        })
      }
    }),
  )
}

export function memorytickmain(
  timestamp: number,
  boards: BOARD[],
  playeronly = false,
) {
  const mainbook = memoryreadmainbook()
  if (!ispresent(mainbook)) {
    return
  }

  // track tick
  READ_CONTEXT.timestamp = mainbook.timestamp = timestamp

  // run the given boards
  perfmeasure('memorytick:boards', () =>
    measurestage('tick:boards', () => {
      // update boards / build code / run chips
      // const boards = memoryreadbookplayerboards(mainbook)
      for (let b = 0; b < boards.length; ++b) {
        const board = boards[b]

        // ensure named/kind without per-tick wipe
        memoryensureboardready(board)
        if (timestamp % APPLY_SYNTH_RATE === 0) {
          memoryapplyboardsynthstats(board)
        }

        const drawallowforqueue = board.drawneedfull
          ? undefined
          : board.drawallowids
        const rundraw =
          drawallowforqueue === undefined || drawallowforqueue.size > 0
        const run = memorytickboard(
          board,
          timestamp,
          rundraw,
          drawallowforqueue,
        )

        // draw pass
        if (rundraw) {
          for (let i = 0; i < run.length; ++i) {
            const { type, code, object, terrain, pass, label, id } = run[i]
            if (type !== CODE_PAGE_TYPE.ERROR && pass === 'draw') {
              memorytickonce(
                mainbook,
                board,
                object ?? terrain,
                code,
                id,
                label ?? '',
              )
            }
          }
        }

        // update pass
        if (!isnumber(board.currenttick)) {
          board.currenttick = randominteger(0, 99)
        }
        const currenttick = board.currenttick
        let statindex = 0
        for (let i = 0; i < run.length; ++i) {
          const { id, type, code, object, pass } = run[i]
          if (pass === 'draw') {
            continue
          }
          if (type === CODE_PAGE_TYPE.ERROR) {
            // handle dead code
            memoryhaltchip(id)
            // in dev, we only run player objects
          } else {
            const index = statindex
            statindex += 1
            if (!playeronly || ispid(object?.id ?? '')) {
              memorytickobject(mainbook, board, object, code, index)
            }
          }
        }
        board.currenttick = rozztadvancecurrenttick(currenttick)

        // process synth play queue
        const queue = memoryreadsynthplay(board.id)
        if (queue.length > 0) {
          const [play, endtime] = queue[0]
          const dec = endtime - 1
          if (play) {
            // dispatch play on board tick (ZZT-style queue)
            synthplay(SOFTWARE, '', board.id, play)
          }
          if (dec > 0) {
            queue[0] = ['', dec]
          } else {
            queue.shift()
          }
        }

        // mid-tick creates (:drawdisplay) before dirty / gadget paint
        memorydraindrawpending(mainbook, board)

        measurestage('tick:drawdirty', () =>
          memoryupdatedrawdirty(board, timestamp),
        )
      }
      // Board state mutates during tick; invalidate autosave wire cache for main.
      memorymarkbookexportdirty(mainbook)
    }),
  )
}

const DRAW_LABEL = 'drawdisplay'

export function memorydraindrawpending(book: MAYBE<BOOK>, board: MAYBE<BOARD>) {
  if (
    !ispresent(book) ||
    !ispresent(board) ||
    !ispresent(board.drawpendingids)
  ) {
    return
  }
  const pending = board.drawpendingids
  delete board.drawpendingids
  for (const readid of pending) {
    const object = board.objects[readid]
    let element: MAYBE<BOARD_ELEMENT> = object
    if (!ispresent(element)) {
      const maybeidx = Number(readid)
      if (
        Number.isInteger(maybeidx) &&
        maybeidx >= 0 &&
        maybeidx < board.terrain.length
      ) {
        element = board.terrain[maybeidx]
      }
    }
    if (!ispresent(element)) {
      continue
    }
    const kind = memoryreadelementkind(element)
    const code = `${kind?.code ?? ''}\n${element.code ?? ''}`
    if (!code || !memorycodehasdrawdisplay(code)) {
      continue
    }
    const id = memoryelementdrawreadid(element)
    memorytickonce(book, board, element, code, `${id}_draw`, DRAW_LABEL)
  }
}

export function memorytickobject(
  book: MAYBE<BOOK>,
  board: MAYBE<BOARD>,
  object: MAYBE<BOARD_ELEMENT>,
  code: string,
  statindex = 0,
) {
  if (!ispresent(book) || !ispresent(board) || !ispresent(object)) {
    return
  }

  // cache context
  const OLD_CONTEXT: typeof READ_CONTEXT = { ...READ_CONTEXT }

  // write context
  READ_CONTEXT.book = book
  READ_CONTEXT.board = board
  READ_CONTEXT.element = object
  READ_CONTEXT.timestamp = book.timestamp

  READ_CONTEXT.elementid = object.id ?? ''
  READ_CONTEXT.elementisplayer = ispid(READ_CONTEXT.elementid)
  READ_CONTEXT.currenttick = isnumber(board.currenttick) ? board.currenttick : 0
  READ_CONTEXT.statindex = statindex

  const playerfromelement = READ_CONTEXT.element.player ?? memoryreadoperator()
  READ_CONTEXT.elementfocus = READ_CONTEXT.elementisplayer
    ? READ_CONTEXT.elementid
    : playerfromelement

  // read cycle
  const cycle = memoryreadelementstat(object, 'cycle')

  // run chip code
  const id = object.id ?? ''
  const itemname = NAME(object.name ?? object.kinddata?.name ?? '')
  os.tick(id, DRIVER_TYPE.RUNTIME, cycle, itemname, code)

  // clear ticker
  if (isnumber(object?.tickertime)) {
    // clear ticker text after X number of ticks
    if (READ_CONTEXT.timestamp - object.tickertime > TICK_FPS * 5) {
      object.tickertime = 0
      object.tickertext = ''
    }
  }

  // clear used input
  if (READ_CONTEXT.elementisplayer) {
    const flags = memoryreadflags(READ_CONTEXT.book, READ_CONTEXT.elementid)
    if (isnumber(flags.inputcurrent)) {
      flags.inputcurrent = 0
    }
  }

  // restore context
  objectKeys(OLD_CONTEXT).forEach((key) => {
    // @ts-expect-error dont bother me
    READ_CONTEXT[key] = OLD_CONTEXT[key]
  })
}

export function memorytickonce(
  book: MAYBE<BOOK>,
  board: MAYBE<BOARD>,
  element: MAYBE<BOARD_ELEMENT>,
  code: string,
  id: string,
  label: string,
  meta?: { sender?: string; player?: string },
) {
  if (!ispresent(book) || !ispresent(board) || !ispresent(element)) {
    return
  }

  const OLD_CONTEXT: typeof READ_CONTEXT = { ...READ_CONTEXT }
  READ_CONTEXT.book = book
  READ_CONTEXT.board = board
  READ_CONTEXT.element = element
  READ_CONTEXT.timestamp = book.timestamp
  // Terrain once-shots use board-index ids so #change self / gadget queues can key the cell
  READ_CONTEXT.elementid = element.id ?? memoryelementdrawreadid(element)
  READ_CONTEXT.elementisplayer = ispid(element.id ?? '')
  const playerfromelement = READ_CONTEXT.element.player ?? memoryreadoperator()
  const playerfrommeta = isstring(meta?.player) ? meta.player : ''
  READ_CONTEXT.elementfocus = playerfrommeta
    ? playerfrommeta
    : READ_CONTEXT.elementisplayer
      ? (element.id ?? '')
      : playerfromelement

  const itemname = NAME(element.name ?? element.kinddata?.name ?? '')
  os.once(id, DRIVER_TYPE.RUNTIME, itemname, code, label, meta)

  objectKeys(OLD_CONTEXT).forEach((key) => {
    // @ts-expect-error dont bother me
    READ_CONTEXT[key] = OLD_CONTEXT[key]
  })
}

export function memoryruncli(player: string, cli: string, tracking = true) {
  const mainbook = memoryensuremainbook()
  if (!ispresent(mainbook)) {
    return
  }

  const OLD_CONTEXT: typeof READ_CONTEXT = { ...READ_CONTEXT }

  // player id + unique id fo run
  const id = `${player}_cli`

  // write context
  READ_CONTEXT.timestamp = mainbook.timestamp
  READ_CONTEXT.book = mainbook
  READ_CONTEXT.board = memoryreadplayerboard(player)
  READ_CONTEXT.element = memoryreadelement(
    READ_CONTEXT.board,
    player,
    READ_LAYER.OBJECT,
  )
  READ_CONTEXT.elementid = READ_CONTEXT.element?.id ?? ''
  READ_CONTEXT.elementisplayer = true
  READ_CONTEXT.elementfocus = READ_CONTEXT.elementid || player

  // ensure named index is created for the current board
  memoryensureboardready(READ_CONTEXT.board)

  // invoke once
  os.once(id, DRIVER_TYPE.CLI, 'cli', cli, '')

  // track invoke
  if (tracking) {
    const flags = memoryreadflags(memoryreadmainbook(), player)
    // track value of invoke
    flags.playbuffer = cli
  }

  objectKeys(OLD_CONTEXT).forEach((key) => {
    // @ts-expect-error dont bother me
    READ_CONTEXT[key] = OLD_CONTEXT[key]
  })
}

export function memoryruncodepage(address: string, label: string) {
  runmemorycodepage(address, label)
}

function runmemorycodepage(address: string, label: string) {
  // we assume READ_CONTEXT is setup correctly when this is run
  const mainbook = memoryensuremainbook()
  const codepage = memoryreadcodepage(mainbook, address)
  if (!ispresent(mainbook) || !ispresent(codepage)) {
    return
  }

  // cache context
  const OLD_CONTEXT: typeof READ_CONTEXT = { ...READ_CONTEXT }

  const id = `${address}_run`
  const itemname =
    READ_CONTEXT.element?.name ?? READ_CONTEXT.element?.kinddata?.name ?? ''
  const itemcode = codepage?.code ?? ''

  // set arg to value on chip with id = id
  os.once(id, DRIVER_TYPE.RUNTIME, NAME(itemname), itemcode, label)

  // restore context
  objectKeys(OLD_CONTEXT).forEach((key) => {
    // @ts-expect-error dont bother me
    READ_CONTEXT[key] = OLD_CONTEXT[key]
  })
}

registermemoryruncodepage(runmemorycodepage)

export function memoryunlockscroll(id: string, player: string) {
  os.scrollunlock(id, player)
}

function maptonumberorstring(arg: any) {
  const str = maptostring(arg)
  const value = parseFloat(maptostring(arg))
  return isNaN(value) ? str : value
}

function memoryapplysynthvoice(
  board: string,
  idx: number,
  statvalues: string[],
) {
  for (let i = 0; i < statvalues.length; ++i) {
    const statvalue = statvalues[i]
    if (isstring(statvalue)) {
      const [config, ...values] = statvalue.split(' ')
      const parsedconfig = maptostring(config)
      const parsedvalues = maptonumberorstring(values.join(' '))
      memorymergesynthvoice(board, idx, parsedconfig, parsedvalues || undefined)
    }
  }
}

function memoryapplysynthvoicefx(
  board: string,
  idx: number,
  statname: string,
  statvalues: string[],
) {
  for (let i = 0; i < statvalues.length; ++i) {
    const statvalue = statvalues[i]
    if (isstring(statvalue)) {
      const [config, ...values] = statvalue.split(' ')
      const parsedconfig = maptonumberorstring(config)
      const parsedvalues = maptonumberorstring(values.join(' '))
      memorymergesynthvoicefx(
        board,
        idx,
        statname,
        parsedconfig,
        parsedvalues || undefined,
      )
    }
  }
}

export function memoryapplyboardsynthstats(board: MAYBE<BOARD>) {
  const codepage = memoryreadcodepage(
    memoryreadbooklist(),
    board?.id ?? '',
    CODE_PAGE_TYPE.BOARD,
  )
  if (!ispresent(codepage)) {
    return
  }

  const stats = memoryreadcodepagestats(codepage)
  const statnames = objectKeys(stats).filter((key) =>
    /^(synth\d?|autofilter\d?|autowah\d?|distortion\d?|echo\d?|fcrush\d?|reverb\d?|vibrato\d?)$/.test(
      key,
    ),
  )

  const boardid = board?.id ?? ''
  for (let i = 0; i < statnames.length; ++i) {
    const statname = NAME(statnames[i])
    const statvalues = (
      isarray(stats[statname]) ? stats[statname] : [stats[statname]]
    ) as string[]

    if (statname.startsWith('synth')) {
      const digit = statname.replace('synth', '')
      if (!digit) {
        // default to synth5
        for (let idx = 4; idx < 8; ++idx) {
          memoryapplysynthvoice(boardid, idx, statvalues)
        }
      } else {
        const idx = Number(digit)
        memoryapplysynthvoice(boardid, idx, statvalues)
      }
    } else {
      const fxnames = [
        'autofilter',
        'autowah',
        'distortion',
        'echo',
        'fcrush',
        'reverb',
        'vibrato',
      ]
      for (let i = 0; i < fxnames.length; ++i) {
        const fxname = fxnames[i]
        if (statname.startsWith(fxname)) {
          const digit = statname.replace(fxname, '')
          if (!digit) {
            memoryapplysynthvoicefx(boardid, 1, fxname, statvalues)
          } else {
            const idx = Number(digit)
            memoryapplysynthvoicefx(boardid, idx, fxname, statvalues)
          }
        }
      }
    }
  }
}
