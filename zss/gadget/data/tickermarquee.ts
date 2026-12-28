import {
  createwritetextcontext,
  tokenizeandwritetextformat,
} from 'zss/words/textformat'
import { COLOR } from 'zss/words/types'

export const TICKER_MIN_LIFETIME_MS = 5000
export const TICKER_START_HOLD_MS = 1000
export const TICKER_END_HOLD_MS = 1500
/** Steady scroll speed in columns per second. */
export const TICKER_SCROLL_SPEED = 12
/** Message area assumed for the shared lifetime, independent of any screen. */
export const TICKER_REFERENCE_COLS = 30
/** Below this many message columns the whole line scrolls together. */
export const TICKER_MIN_MESSAGE_COLS = 12

const TTS_HOLD_MAX_MS = 500
const TTS_HOLD_RATIO = 0.1
const NEWLINES = /\r\n|\r|\n/g

/** Flatten a ticker string onto one row. */
export function tickerline(text: string): string {
  return text.replace(NEWLINES, ' ')
}

/** Rendered columns of a ticker string, excluding formatting codes. */
export function tickermeasure(text: string): number {
  const context = createwritetextcontext(1, 1, COLOR.WHITE, COLOR.BLACK)
  context.measureonly = true
  context.disablewrap = true
  tokenizeandwritetextformat(tickerline(text), context, false)
  return context.x
}

function steadyscrollms(overflow: number): number {
  return (overflow / TICKER_SCROLL_SPEED) * 1000
}

/** On-screen time for a board ticker whose message is `messagewidth` columns. */
export function tickerlifetime(messagewidth: number): number {
  const overflow = Math.max(0, messagewidth - TICKER_REFERENCE_COLS)
  return Math.max(
    TICKER_MIN_LIFETIME_MS,
    TICKER_START_HOLD_MS + steadyscrollms(overflow) + TICKER_END_HOLD_MS,
  )
}

function scrolloffset(
  overflow: number,
  elapsedms: number,
  startms: number,
  scrollms: number,
): number {
  if (overflow <= 0 || elapsedms <= startms) {
    return 0
  }
  if (scrollms <= 0) {
    return overflow
  }
  return Math.min(
    overflow,
    Math.floor(((elapsedms - startms) / scrollms) * overflow),
  )
}

/** Board ticker scroll position; speeds up only when needed to fit `lifetimems`. */
export function tickeroffset(
  overflow: number,
  elapsedms: number,
  lifetimems: number,
): number {
  const available = lifetimems - TICKER_START_HOLD_MS - TICKER_END_HOLD_MS
  return scrolloffset(
    overflow,
    elapsedms,
    TICKER_START_HOLD_MS,
    Math.min(steadyscrollms(overflow), available),
  )
}

/** TTS ticker scroll position spread across the audio duration. */
export function ttstickeroffset(
  overflow: number,
  elapsedms: number,
  durationms: number,
): number {
  const hold = Math.min(TTS_HOLD_MAX_MS, durationms * TTS_HOLD_RATIO)
  return scrolloffset(overflow, elapsedms, hold, durationms - hold * 2)
}

export type TICKER_ROW_LAYOUT = {
  /** Column where the scrolling region starts. */
  leftcol: number
  overflow: number
}

export function tickerrowlayout(
  prefixwidth: number,
  messagewidth: number,
  width: number,
): TICKER_ROW_LAYOUT {
  const total = prefixwidth + messagewidth
  if (total <= width) {
    return { leftcol: prefixwidth, overflow: 0 }
  }
  if (width - prefixwidth < TICKER_MIN_MESSAGE_COLS) {
    return { leftcol: 0, overflow: total - width }
  }
  return { leftcol: prefixwidth, overflow: total - width }
}
