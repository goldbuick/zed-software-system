import {
  tickerlifetime,
  tickerline,
  tickermeasure,
  tickeroffset,
  tickerrowlayout,
  ttstickeroffset,
} from 'zss/gadget/data/tickermarquee'
import type { TICKER } from 'zss/gadget/data/types'
import { MAYBE, isnumber, ispresent } from 'zss/mapping/types'
import {
  WRITE_TEXT_CONTEXT,
  tokenizeandwritetextformat,
  writetextreset,
} from 'zss/words/textformat'

export type TICKER_ROW = {
  id: string
  prefix: string
  text: string
  prefixwidth: number
  messagewidth: number
  leftcol: number
  overflow: number
  offset: number
  startms: number
  durationms: number
  /** TTS audio end; identifies one spoken utterance. */
  ttsuntil: MAYBE<number>
}

/**
 * Build visible rows newest-first. A row keeps its scroll start while the
 * same message stays on screen; each TTS utterance starts fresh.
 */
export function updatetickerrows(
  previous: TICKER_ROW[],
  strip: TICKER[],
  width: number,
  height: number,
  nowms: number,
  readttsuntil: (ticker: TICKER) => MAYBE<number>,
): TICKER_ROW[] {
  const before = new Map(previous.map((row) => [row.id, row]))
  const rows: TICKER_ROW[] = []
  for (let i = 0; i < strip.length && i < height; ++i) {
    const ticker = strip[i]
    const prefix = tickerline(ticker.prefix)
    const text = tickerline(ticker.text)
    const ttsuntil = readttsuntil(ticker)
    const prior = before.get(ticker.id)
    const kept = ispresent(prior) && prior.text === text ? prior : undefined

    const prefixwidth =
      ispresent(kept) && kept.prefix === prefix
        ? kept.prefixwidth
        : tickermeasure(prefix)
    const messagewidth = ispresent(kept)
      ? kept.messagewidth
      : tickermeasure(text)
    const { leftcol, overflow } = tickerrowlayout(
      prefixwidth,
      messagewidth,
      width,
    )
    const istts = isnumber(ttsuntil)
    const row: TICKER_ROW = {
      id: ticker.id,
      prefix,
      text,
      prefixwidth,
      messagewidth,
      leftcol,
      overflow,
      offset: 0,
      startms: istts
        ? ticker.tickertime
        : ispresent(kept) && !isnumber(kept.ttsuntil)
          ? kept.startms
          : nowms,
      durationms: istts
        ? ttsuntil - ticker.tickertime
        : tickerlifetime(messagewidth),
      ttsuntil,
    }
    row.offset = readrowoffset(row, nowms)
    rows.push(row)
  }
  return rows
}

function readrowoffset(row: TICKER_ROW, nowms: number): number {
  const elapsed = nowms - row.startms
  return isnumber(row.ttsuntil)
    ? ttstickeroffset(row.overflow, elapsed, row.durationms)
    : tickeroffset(row.overflow, elapsed, row.durationms)
}

/** Advance scroll offsets; true when any row moved. */
export function steptickerrows(rows: TICKER_ROW[], nowms: number): boolean {
  let moved = false
  for (let i = 0; i < rows.length; ++i) {
    const row = rows[i]
    if (row.offset === row.overflow) {
      continue
    }
    const offset = readrowoffset(row, nowms)
    if (offset !== row.offset) {
      row.offset = offset
      moved = true
    }
  }
  return moved
}

/** Paint rows from the bottom up, newest first. */
export function writetickerrows(
  context: WRITE_TEXT_CONTEXT,
  rows: TICKER_ROW[],
): void {
  context.disablewrap = true
  for (let i = 0; i < rows.length; ++i) {
    const row = rows[i]
    const y = context.height - 1 - i
    if (y < 0) {
      break
    }
    writetextreset(context)
    context.y = y
    if (row.leftcol === 0) {
      context.x = -row.offset
      tokenizeandwritetextformat(row.prefix, context, false)
      tokenizeandwritetextformat(row.text, context, false)
      continue
    }
    context.x = 0
    tokenizeandwritetextformat(row.prefix, context, false)
    context.active.leftedge = row.leftcol
    context.x = row.leftcol - row.offset
    tokenizeandwritetextformat(row.text, context, false)
  }
}
