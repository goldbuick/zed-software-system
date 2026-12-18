import { apierror, apilog } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { getclimode } from 'zss/feature/detect'
import { shuffle, unique } from 'zss/mapping/array'
import { createtrackingid, ispid } from 'zss/mapping/guid'
import {
  MAYBE,
  isarray,
  isnumber,
  ispresent,
  isstring,
} from 'zss/mapping/types'
import { maptonumber } from 'zss/mapping/value'
import { COLLISION, PT } from 'zss/words/types'

import { READ_LAYER, memoryreadelement } from './boardaccess'
import { memoryboardelementisobject } from './boardelement'
import {
  memorycreateboardobjectfromkind,
  memorydeleteboardobject,
  memoryunlinkboardobject,
} from './boardlifecycle'
import {
  memorydeleteboardobjectnamedlookup,
  memoryensureboardready,
  memorywriteboardnamed,
} from './boardlookup'
import {
  memorycheckblockedboardobject,
  memorymoveobject,
} from './boardmovement'
import {
  memorycheckelementpushable,
  memoryreadboardbyaddress,
  memoryreadelementstat,
  memoryreadoverboard,
  memoryreadunderboard,
} from './boards'
import { memoryupdateboardvisuals } from './boardvisuals'
import {
  memoryclearflags,
  memorylistcodepage,
  memoryreadcodepage,
  memoryreadflag,
  memoryreadflags,
  memorywriteflag,
} from './bookoperations'
import { memoryreadcodepagedata } from './codepageoperations'
import { memorysendtoelement } from './gamesend'
import { memoryhaltchip } from './runtime'
import {
  memoryisoperator,
  memoryreadbookbyaddress,
  memoryreadbooklist,
  memoryreadmainbook,
  memorywritemainbook,
} from './session'
import {
  BOARD,
  BOARD_HEIGHT,
  BOARD_WIDTH,
  BOOK,
  BOOK_FLAGS,
  CODE_PAGE_TYPE,
  MEMORY_LABEL,
} from './types'
// Player Management Functions

/** Read-only: boards where objects[player] exists (orphan evidence). */
export function memorydebugcountplayerboards(player: string): {
  count: number
  boardids: string[]
  flagsboard: string
} {
  const mainbook = memoryreadmainbook()
  const flagvalue = memoryreadflag(mainbook, player, 'board')
  const flagsboard = isstring(flagvalue) ? flagvalue : ''
  const boardids: string[] = []
  // Match memoryreadboardbyaddress: walk every loaded book, not only main.
  const pages = memorylistcodepage(memoryreadbooklist(), {
    type: CODE_PAGE_TYPE.BOARD,
  })
  for (let i = 0; i < pages.length; ++i) {
    const board = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(pages[i])
    if (ispresent(board?.objects[player])) {
      boardids.push(board.id)
    }
  }
  return { count: boardids.length, boardids, flagsboard }
}

/** Remove player object from every board (optional keepboardid). */
export function memorypurgeplayerboardcopies(
  player: string,
  keepboardid?: string,
) {
  // Match memoryreadboardbyaddress: walk every loaded book, not only main.
  const pages = memorylistcodepage(memoryreadbooklist(), {
    type: CODE_PAGE_TYPE.BOARD,
  })
  for (let i = 0; i < pages.length; ++i) {
    const board = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(pages[i])
    if (!ispresent(board) || board.id === keepboardid) {
      continue
    }
    if (!ispresent(board.objects[player])) {
      continue
    }
    memorydeleteboardobjectnamedlookup(
      board,
      memoryreadelement(board, player, READ_LAYER.OBJECT),
    )
    memorydeleteboardobject(board, player)
  }
}

export function memoryislocalplayerid(player: string) {
  return player.includes('local')
}

export function memoryprimaryplayerid(player: string) {
  const idx = player.indexOf('local')
  return idx > 0 ? player.slice(0, idx) : player
}

export function memorylistlocalplayersfor(primary: string): string[] {
  const mainbook = memoryreadmainbook()
  return (mainbook?.activelist ?? []).filter(
    (id) => id !== primary && id.startsWith(primary) && id.includes('local'),
  )
}

/** Teleport host-family locals onto primary's board/dest (same cell). */
export function memoryyanklocalplayerstoboard(
  book: MAYBE<BOOK>,
  primary: string,
  board: string,
  dest: PT,
) {
  const locals = memorylistlocalplayersfor(primary)
  for (let i = 0; i < locals.length; ++i) {
    memorymoveplayertoboard(book, locals[i], board, dest)
  }
}

export function memorymoveplayertoboard(
  book: MAYBE<BOOK>,
  player: string,
  board: string,
  dest: PT,
  pushdir?: PT,
) {
  // current board
  const currentboard = memoryreadplayerboard(player)
  if (!ispresent(book) || !ispresent(currentboard)) {
    return false
  }

  // ensure named index exists for the current board
  memoryensureboardready(currentboard)

  // player element
  const element = memoryreadelement(currentboard, player, READ_LAYER.OBJECT)
  if (!memoryboardelementisobject(element)) {
    return false
  }
  if (!element?.id) {
    return false
  }

  // dest board
  const destboard = memoryreadboardbyaddress(board)
  if (!ispresent(destboard)) {
    return false
  }

  // Locals cannot leave the primary's board on their own.
  if (memoryislocalplayerid(player)) {
    const primary = memoryprimaryplayerid(player)
    const primaryboard = memoryreadplayerboard(primary)
    if (!ispresent(primaryboard) || destboard.id !== primaryboard.id) {
      return false
    }
  }

  // make sure named index is created
  memoryensureboardready(destboard)

  // locals for nested place — TS does not keep outer narrowing in closures
  const fromboard = currentboard
  const toboard = destboard
  const playerelement = element
  const playerid = element.id
  const mainbook = book

  function placeplayerondest() {
    // unlink from current board; keep runtime (category / kinddata) for dest
    memoryunlinkboardobject(fromboard, playerid)

    // add to dest board
    playerelement.x = dest.x
    playerelement.y = dest.y
    toboard.objects[playerid] = playerelement

    // add to dest board named index
    memorywriteboardnamed(toboard, playerelement)

    // updating tracking
    memorywriteflag(mainbook, player, 'enterx', dest.x)
    memorywriteflag(mainbook, player, 'entery', dest.y)
    memorywritebookplayerboard(mainbook, player, toboard.id)
  }

  function yanklocalsifprimary() {
    if (!memoryislocalplayerid(player)) {
      memoryyanklocalplayerstoboard(mainbook, player, toboard.id, dest)
    }
  }

  // Teleport (#goto / passage / #boardopen): always place; no push, no touch.
  if (!ispresent(pushdir)) {
    placeplayerondest()
    yanklocalsifprimary()
    return true
  }

  // Edge entry: push along pushdir, refuse if still blocked, arrival touch.
  let maybeblocked = memorycheckblockedboardobject(
    destboard,
    COLLISION.ISWALK,
    dest,
    true,
  )
  const objecttarget = memoryboardelementisobject(maybeblocked)
    ? maybeblocked
    : undefined
  const terraintarget =
    ispresent(maybeblocked) &&
    !memoryboardelementisobject(maybeblocked) &&
    maybeblocked.kind !== 'edge'
      ? maybeblocked
      : undefined
  const isitem = !!memoryreadelementstat(objecttarget ?? terraintarget, 'item')

  // push pushable non-item objects along the entry direction
  if (ispresent(objecttarget) && !isitem) {
    const pusherpt = {
      x: dest.x - pushdir.x,
      y: dest.y - pushdir.y,
    }
    if (memorycheckelementpushable(pusherpt, objecttarget)) {
      memorymoveobject(book, destboard, objecttarget, {
        x: dest.x + pushdir.x,
        y: dest.y + pushdir.y,
      })
      maybeblocked = memorycheckblockedboardobject(
        destboard,
        COLLISION.ISWALK,
        dest,
        true,
      )
    }
  }

  // :touch is sync (may #die); recheck before place.
  // Pass destboard: edge walks still have READ_CONTEXT.board = source.
  if (ispresent(terraintarget)) {
    memorysendtoelement(element, terraintarget, 'touch', toboard)
    maybeblocked = memorycheckblockedboardobject(
      destboard,
      COLLISION.ISWALK,
      dest,
      true,
    )
  }
  if (ispresent(objecttarget)) {
    memorysendtoelement(element, objecttarget, 'touch', toboard)
    maybeblocked = memorycheckblockedboardobject(
      destboard,
      COLLISION.ISWALK,
      dest,
      true,
    )
  }

  // Place only when dest is free (key/door/forest cleared via #die).
  const blocked = ispresent(maybeblocked)
  if (!blocked) {
    placeplayerondest()
    yanklocalsifprimary()
    const destterrain = memoryreadelement(destboard, dest, READ_LAYER.TERRAIN)
    if (ispresent(destterrain)) {
      memorysendtoelement(
        element,
        { ...destterrain, x: dest.x, y: dest.y },
        'touch',
        toboard,
      )
    }
  }
  return !blocked
}

function bookplayerreadboardids(book: MAYBE<BOOK>) {
  const activelist = book?.activelist ?? []
  const boardids = activelist.map((player) => {
    const value = memoryreadflag(book, player, 'board')
    return isstring(value) ? value : ''
  })
  return unique(boardids)
}

export function memoryreadbookplayeractive(book: MAYBE<BOOK>, player: string) {
  return book?.activelist.includes(player) ?? false
}

export function memoryreadbookplayerboards(book: MAYBE<BOOK>) {
  const ids = bookplayerreadboardids(book)
  const addedids = new Set<string>()
  const mainboards: BOARD[] = []
  for (let i = 0; i < ids.length; ++i) {
    const board = memoryreadboardbyaddress(ids[i])
    // only process once
    if (ispresent(board) && !addedids.has(board.id)) {
      // update resolve caches
      memoryupdateboardvisuals(board)

      // see if we have an over board
      // it runs first
      const over = memoryreadboardbyaddress(board.overboard ?? '')
      if (ispresent(over)) {
        // only add once
        if (!addedids.has(over.id)) {
          mainboards.push(over)
        }
      }

      // followed by the mainboard
      mainboards.push(board)
    }
  }
  return mainboards
}

export function memorywritebookplayerboard(
  book: MAYBE<BOOK>,
  player: string,
  board: string,
) {
  if (!ispresent(book)) {
    return
  }
  // write board flag
  memorywriteflag(book, player, 'board', board)

  // determine if player is on a board
  const maybeboard = memoryreadboardbyaddress(board)
  if (ispresent(maybeboard)) {
    // ensure player is listed as active
    if (!book.activelist.includes(player)) {
      book.activelist.push(player)
    }
  } else {
    // ensure player is not listed as active
    book.activelist = book.activelist.filter((id) => id !== player)
  }
}

export function memoryloginplayer(
  player: string,
  stickyflags: BOOK_FLAGS,
): boolean {
  if (!isstring(player) || !player) {
    return apierror(
      SOFTWARE,
      player,
      'login',
      `failed for playerid ==>${player}<==`,
    )
  }

  const mainbook = memoryreadmainbook()
  if (!ispresent(mainbook)) {
    return apierror(
      SOFTWARE,
      player,
      'login:main',
      `login failed to find book 'main'`,
      'login',
      `failed for playerid ==>${player}<==`,
    )
  }

  // if we have a current board, and a player on said board
  let currentboard = memoryreadplayerboard(player)
  if (ispresent(currentboard?.objects[player])) {
    const flags = memoryreadflags(mainbook, player)
    Object.assign(flags, stickyflags)
    // Ensure activelist + board flag even when the object already exists
    // (stale dest-book visits used to early-return without activelist → void gadget).
    memorywritebookplayerboard(mainbook, player, currentboard.id)
    return true
  }

  // Locals join on the primary's board/PT when the primary is already placed.
  let forcedpx: number | undefined
  let forcedpy: number | undefined
  if (memoryislocalplayerid(player) && !ispresent(currentboard)) {
    const primary = memoryprimaryplayerid(player)
    const primaryboard = memoryreadplayerboard(primary)
    if (ispresent(primaryboard)) {
      currentboard = primaryboard
      const primaryobj = memoryreadelement(
        primaryboard,
        primary,
        READ_LAYER.OBJECT,
      )
      if (
        ispresent(primaryobj) &&
        isnumber(primaryobj.x) &&
        isnumber(primaryobj.y)
      ) {
        forcedpx = primaryobj.x
        forcedpy = primaryobj.y
      } else {
        const flags = memoryreadflags(mainbook, primary)
        if (isnumber(flags.enterx) && isnumber(flags.entery)) {
          forcedpx = flags.enterx
          forcedpy = flags.entery
        }
      }
    }
  }

  // place on opened book's title, else any title board across loaded books
  if (!ispresent(currentboard)) {
    const titlepage =
      memoryreadcodepage(mainbook, MEMORY_LABEL.TITLE, CODE_PAGE_TYPE.BOARD) ??
      memoryreadcodepage(
        memoryreadbooklist(),
        MEMORY_LABEL.TITLE,
        CODE_PAGE_TYPE.BOARD,
      )
    currentboard = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(titlepage)
  }

  // unable to find board
  if (!ispresent(currentboard)) {
    return apierror(
      SOFTWARE,
      player,
      'login:title',
      `login failed to find board with '${MEMORY_LABEL.TITLE}' stat`,
    )
  }

  // player kind: opened book first, else any loaded book
  const playerkind =
    memoryreadcodepage(mainbook, MEMORY_LABEL.PLAYER, CODE_PAGE_TYPE.OBJECT) ??
    memoryreadcodepage(
      memoryreadbooklist(),
      MEMORY_LABEL.PLAYER,
      CODE_PAGE_TYPE.OBJECT,
    )
  if (!ispresent(playerkind)) {
    return apierror(
      SOFTWARE,
      player,
      'login:player',
      `login failed to find object type '${MEMORY_LABEL.PLAYER}'`,
    )
  }

  // plotting a new player
  memoryensureboardready(currentboard)
  const isheadlessop = getclimode() && memoryisoperator(player)
  const startx = currentboard.startx ?? 0
  const starty = currentboard.starty ?? 0
  const px = isheadlessop
    ? -100000
    : isnumber(forcedpx)
      ? forcedpx
      : isnumber(startx)
        ? startx
        : Math.round(BOARD_WIDTH * 0.5)
  const py = isheadlessop
    ? -100000
    : isnumber(forcedpy)
      ? forcedpy
      : isnumber(starty)
        ? starty
        : Math.round(BOARD_HEIGHT * 0.5)
  const obj = memorycreateboardobjectfromkind(
    currentboard,
    {
      x: px,
      y: py,
    },
    MEMORY_LABEL.PLAYER,
    player,
  )
  if (ispresent(obj?.id)) {
    // all players self-aggro
    obj.player = player

    // setup flags
    const flags = memoryreadflags(mainbook, player)
    // assign stick flags
    Object.assign(flags, stickyflags)
    // good values
    flags.enterx = px
    flags.entery = py
    flags.deaths = flags.deaths ?? 0
    flags.highscore = flags.highscore ?? 0

    // track current board
    memorywritebookplayerboard(mainbook, player, currentboard.id)
    return true
  }

  return false
}

export function memoryswitchopenedbook(destaddress: string): boolean {
  // check if we are actually switching books
  const current = memoryreadmainbook()
  const dest = memoryreadbookbyaddress(destaddress)
  if (!ispresent(dest) || current?.id === dest.id) {
    return false
  }

  // switch to dest book
  memorywritemainbook(dest.id)
  return true
}

/** After trashing the opened book, open another loaded book or leave main empty. */
export function memoryreopenaftertrash() {
  const remaining = memoryreadbooklist()
  if (remaining.length === 0) {
    memorywritemainbook('')
    return undefined
  }
  const next = remaining[0]
  memorywritemainbook(next.id)
  return next
}

export function memorylogoutplayer(player: string) {
  const mainbook = memoryreadmainbook()
  if (!ispresent(mainbook)) {
    return
  }

  const removelist: string[] = []
  for (let i = 0; i < mainbook.activelist.length; ++i) {
    const mayberemove = mainbook.activelist[i]
    // this is a hack to ensure we drop local players from the active list
    if (mayberemove.startsWith(player)) {
      removelist.push(mayberemove)
    }
  }
  // Always process this pid even when activelist / flags.board are already empty
  if (!removelist.includes(player)) {
    removelist.push(player)
  }

  for (let i = 0; i < removelist.length; ++i) {
    const remove = removelist[i]

    // get current flags
    const flags = memoryreadflags(mainbook, remove)

    // capture carry-over values
    const saveflags: Record<string, any> = {}
    // we track deaths & highscore
    saveflags.deaths = maptonumber(flags.deaths, 0) + 1
    saveflags.highscore = Math.max(
      maptonumber(flags.score, 0),
      maptonumber(flags.highscore, 0),
    )

    // clear from active list
    memorywritebookplayerboard(mainbook, remove, '')

    // clear every board copy (not only flags.board)
    memorypurgeplayerboardcopies(remove)

    // halt chip
    memoryhaltchip(remove)

    // clear memory
    memoryclearflags(mainbook, remove)

    // set carry-over values
    const newflags = memoryreadflags(mainbook, remove)
    Object.assign(newflags, saveflags)
  }
}

export function memoryscanplayers(players: Record<string, number>) {
  const mainbook = memoryreadmainbook()

  // ensure we're tracking all ids listed in book
  const activelist = mainbook?.activelist ?? []
  for (let i = 0; i < activelist.length; ++i) {
    const objectid = activelist[i]
    if (!ispresent(players[objectid])) {
      players[objectid] = 0
    }
  }

  // ensure we're tracking any orphaned player elements
  const boards = memoryreadbookplayerboards(mainbook)
  for (let i = 0; i < boards.length; ++i) {
    const board = boards[i]
    const objects = Object.keys(board.objects)
    for (let o = 0; o < objects.length; ++o) {
      const object = board.objects[objects[o]]
      const objectid = object.id
      if (ispid(objectid)) {
        // ensure marked location
        memorywritebookplayerboard(mainbook, objectid, board.id)
        // ensure tracking
        if (!ispresent(players[objectid])) {
          players[objectid] = 0
        }
      }
    }
  }
}

export function memoryreadplayeractive(player: string) {
  const mainbook = memoryreadmainbook()
  const isactive = memoryreadbookplayeractive(mainbook, player)
  const board = memoryreadplayerboard(player)
  const playerelement = memoryreadelement(board, player, READ_LAYER.OBJECT)
  return isactive && ispresent(playerelement)
}

export function memoryreadplayerboard(player: string) {
  const mainbook = memoryreadmainbook()
  const address = memoryreadflag(mainbook, player, 'board') as string
  const codepage = memoryreadcodepage(
    memoryreadbooklist(),
    address,
    CODE_PAGE_TYPE.BOARD,
  )
  return memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(codepage)
}

export type GADGET_EDIT_BOARD = 'mid' | 'over' | 'under'

export function memoryreadeditboard(player: string): GADGET_EDIT_BOARD {
  const value = memoryreadflag(memoryreadmainbook(), player, 'editboard')
  if (value === 'over' || value === 'under') {
    return value
  }
  return 'mid'
}

export function memoryreadgadgetboard(player: string) {
  const playerboard = memoryreadplayerboard(player)
  const editboard = memoryreadeditboard(player)
  if (editboard === 'over') {
    return memoryreadoverboard(playerboard)
  }
  if (editboard === 'under') {
    return memoryreadunderboard(playerboard)
  }
  return playerboard
}

export function memorywritegadgetboard(
  player: string,
  layer: GADGET_EDIT_BOARD,
): boolean {
  const playerboard = memoryreadplayerboard(player)
  if (layer === 'over' && !ispresent(memoryreadoverboard(playerboard))) {
    apilog(SOFTWARE, player, 'this board has no over board')
    return false
  }
  if (layer === 'under' && !ispresent(memoryreadunderboard(playerboard))) {
    apilog(SOFTWARE, player, 'this board has no under board')
    return false
  }
  memorywriteflag(memoryreadmainbook(), player, 'editboard', layer)
  const board = memoryreadgadgetboard(player)
  const name = board?.name ?? ''
  if (layer === 'over') {
    apilog(SOFTWARE, player, `editing over $26 ${name}`)
  } else if (layer === 'under') {
    apilog(SOFTWARE, player, `editing under $26 ${name}`)
  } else {
    apilog(SOFTWARE, player, `editing board $26 ${name}`)
  }
  return true
}

export function memorycycleditboard(player: string) {
  const playerboard = memoryreadplayerboard(player)
  const order: GADGET_EDIT_BOARD[] = ['mid']
  if (ispresent(memoryreadoverboard(playerboard))) {
    order.push('over')
  }
  if (ispresent(memoryreadunderboard(playerboard))) {
    order.push('under')
  }
  const current = memoryreadeditboard(player)
  const idx = order.indexOf(current)
  const next = order[(idx < 0 ? 0 : idx + 1) % order.length]
  memorywritegadgetboard(player, next)
}

const WITHPLAYERBOARD_TRACKING = 'withplayerboard'
const TRACKING_IDS_KEY = 'ids'

function memorylistactiveplayerids(): string[] {
  const mainbook = memoryreadmainbook()
  const activelist = mainbook?.activelist ?? []
  const out: string[] = []
  for (let i = 0; i < activelist.length; ++i) {
    const player = activelist[i]
    if (memoryreadplayeractive(player)) {
      out.push(player)
    }
  }
  return out
}

/**
 * Next board for an active player, cycling each player once via
 * `withplayerboard_tracking.ids` shuffle queue (same pattern as @pick shuffle).
 */
export function memorypicknextactiveplayerboard(): MAYBE<BOARD> {
  const mainbook = memoryreadmainbook()
  if (!ispresent(mainbook)) {
    return undefined
  }
  const trackingflags = memoryreadflags(
    mainbook,
    createtrackingid(WITHPLAYERBOARD_TRACKING),
  )
  let reshuffled = false
  for (;;) {
    let sourceids = trackingflags[TRACKING_IDS_KEY]
    if (!isarray(sourceids) || sourceids.length === 0) {
      if (reshuffled) {
        delete trackingflags[TRACKING_IDS_KEY]
        return undefined
      }
      const actives = memorylistactiveplayerids()
      if (actives.length === 0) {
        delete trackingflags[TRACKING_IDS_KEY]
        return undefined
      }
      trackingflags[TRACKING_IDS_KEY] = shuffle(actives)
      sourceids = trackingflags[TRACKING_IDS_KEY]
      reshuffled = true
    }
    const queue = sourceids as string[]
    const first = queue.shift()
    if (queue.length === 0) {
      delete trackingflags[TRACKING_IDS_KEY]
    }
    if (!isstring(first) || !memoryreadplayeractive(first)) {
      continue
    }
    const board = memoryreadplayerboard(first)
    if (!ispresent(board)) {
      continue
    }
    return board
  }
}
