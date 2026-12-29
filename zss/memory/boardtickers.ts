import {
  TICKER_MIN_LIFETIME_MS,
  tickerlifetime,
  tickermeasure,
} from 'zss/gadget/data/tickermarquee'
import { indextopt } from 'zss/mapping/2d'
import { TICK_FPS } from 'zss/mapping/tick'
import { MAYBE, isnumber, ispresent, isstring } from 'zss/mapping/types'

import { memoryreadidorindex } from './boardaccess'
import { memoryboardelementisobject } from './boardelement'
import { BOARD, BOARD_ELEMENT, BOARD_TICKER, BOARD_WIDTH } from './types'

export type BOARD_TICKER_DISPLAY = {
  name?: string
  kind?: string
  char?: number
  color?: number
  bg?: number
}

/** Ticker strip key: object id, or board terrain index as decimal string. */
export function memorytickerelementkey(
  element: BOARD_ELEMENT,
  slotindex?: number,
): MAYBE<string> {
  if (isstring(element.id) && element.id.length > 0) {
    return element.id
  }
  // Objects without id cannot key a ticker
  if (memoryboardelementisobject(element)) {
    return undefined
  }
  // Terrain: pin x/y from array slot so memoryreadidorindex matches the cell
  if (!ispresent(element.x) || !ispresent(element.y)) {
    if (!isnumber(slotindex) || slotindex < 0) {
      return undefined
    }
    const pt = indextopt(slotindex, BOARD_WIDTH)
    element.x = pt.x
    element.y = pt.y
  }
  return `${memoryreadidorindex(element)}`
}

export function memorysetticker(
  board: MAYBE<BOARD>,
  key: string,
  text: string,
  tickertime: number,
  display?: BOARD_TICKER_DISPLAY,
): void {
  if (!ispresent(board) || !isstring(key) || !key.length) {
    return
  }
  if (!text.length) {
    memoryclearticker(board, key)
    return
  }
  if (!ispresent(board.tickers)) {
    board.tickers = {}
  }
  const entry: BOARD_TICKER = {
    text,
    tickertime,
  }
  if (ispresent(display)) {
    if (ispresent(display.name)) {
      entry.name = display.name
    }
    if (ispresent(display.kind)) {
      entry.kind = display.kind
    }
    if (ispresent(display.char)) {
      entry.char = display.char
    }
    if (ispresent(display.color)) {
      entry.color = display.color
    }
    if (ispresent(display.bg)) {
      entry.bg = display.bg
    }
  }
  board.tickers[key] = entry
}

export function memoryclearticker(board: MAYBE<BOARD>, key: string): void {
  if (!ispresent(board?.tickers) || !isstring(key) || !key.length) {
    return
  }
  delete board.tickers[key]
}

const TICKER_MIN_TICKS = (TICKER_MIN_LIFETIME_MS / 1000) * TICK_FPS
const tickerlifetimes = new WeakMap<BOARD_TICKER, number>()

function readtickerlifetimeticks(entry: BOARD_TICKER): number {
  const cached = tickerlifetimes.get(entry)
  if (isnumber(cached)) {
    return cached
  }
  const ticks = (tickerlifetime(tickermeasure(entry.text)) / 1000) * TICK_FPS
  tickerlifetimes.set(entry, ticks)
  return ticks
}

export function memoryexpireboardtickers(
  board: MAYBE<BOARD>,
  now: number,
): void {
  if (!ispresent(board?.tickers) || !isnumber(now)) {
    return
  }
  const keys = Object.keys(board.tickers)
  for (let i = 0; i < keys.length; ++i) {
    const key = keys[i]
    const entry = board.tickers[key]
    if (
      !ispresent(entry) ||
      !isstring(entry.text) ||
      !entry.text.length ||
      !isnumber(entry.tickertime) ||
      (now - entry.tickertime > TICKER_MIN_TICKS &&
        now - entry.tickertime > readtickerlifetimeticks(entry))
    ) {
      delete board.tickers[key]
    }
  }
}

export function memorysettickerfromelement(
  board: MAYBE<BOARD>,
  element: MAYBE<BOARD_ELEMENT>,
  text: string,
  tickertime: number,
): void {
  if (!ispresent(board) || !ispresent(element)) {
    return
  }
  const key = memorytickerelementkey(element)
  if (!isstring(key)) {
    return
  }
  memorysetticker(board, key, text, tickertime, {
    name: element.name ?? element.kinddata?.name ?? element.kind,
    kind: element.kind,
    char: element.char ?? element.kinddata?.char,
    color: element.color ?? element.kinddata?.color,
    bg: element.bg ?? element.kinddata?.bg,
  })
}
