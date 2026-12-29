import {
  TICKER_END_HOLD_MS,
  TICKER_MIN_LIFETIME_MS,
  TICKER_START_HOLD_MS,
  tickerlifetime,
  tickerline,
  tickermeasure,
  tickeroffset,
  tickerrowlayout,
  ttstickeroffset,
} from 'zss/gadget/data/tickermarquee'
import type { TICKER } from 'zss/gadget/data/types'
import {
  TICKER_ROW,
  steptickerrows,
  updatetickerrows,
  writetickerrows,
} from 'zss/screens/screenui/tickerrows'
import { createwritetextcontext } from 'zss/words/textformat'
import { COLOR } from 'zss/words/types'

const PREFIX = '$CYANab:$WHITE '
const LONG = 'abcdefghijklmnopqrstuvwxyz0123456789'

function ticker(text: string, tickertime = 1, prefix = PREFIX): TICKER {
  return { id: 'one', prefix, text, tickertime }
}

const notts = () => undefined

function paint(rows: TICKER_ROW[], width: number) {
  const context = createwritetextcontext(width, 1, COLOR.WHITE, COLOR.BLACK)
  writetickerrows(context, rows)
  return context
}

describe('tickermarquee timing', () => {
  it('measures rendered columns without formatting codes', () => {
    expect(tickermeasure(PREFIX)).toBe(4)
    expect(tickermeasure('$32hello')).toBe(6)
    expect(tickerline('a\nb\r\nc')).toBe('a b c')
    expect(tickermeasure('a\nb')).toBe(3)
  })

  it('extends lifetime for long messages', () => {
    expect(tickerlifetime(10)).toBe(TICKER_MIN_LIFETIME_MS)
    expect(tickerlifetime(60)).toBe(TICKER_MIN_LIFETIME_MS)
    expect(tickerlifetime(300)).toBe(25000)
  })

  it('holds, scrolls at 12 columns per second, and stops at the end', () => {
    const lifetime = tickerlifetime(150)
    expect(tickeroffset(120, TICKER_START_HOLD_MS, lifetime)).toBe(0)
    expect(tickeroffset(120, TICKER_START_HOLD_MS + 1000, lifetime)).toBe(12)
    expect(tickeroffset(120, lifetime - TICKER_END_HOLD_MS, lifetime)).toBe(120)
    expect(tickeroffset(24, 6000, lifetime)).toBe(24)
    expect(tickeroffset(0, 3000, lifetime)).toBe(0)
  })

  it('speeds up when the screen is narrower than the reference', () => {
    const lifetime = TICKER_MIN_LIFETIME_MS
    expect(tickeroffset(50, lifetime - TICKER_END_HOLD_MS, lifetime)).toBe(50)
  })

  it('spreads TTS scrolling across the audio', () => {
    expect(ttstickeroffset(100, 400, 10000)).toBe(0)
    expect(ttstickeroffset(100, 5000, 10000)).toBe(50)
    expect(ttstickeroffset(100, 9500, 10000)).toBe(100)
  })

  it('pins the prefix unless the message area is too small', () => {
    expect(tickerrowlayout(4, 10, 40)).toEqual({ leftcol: 4, overflow: 0 })
    expect(tickerrowlayout(4, 50, 40)).toEqual({ leftcol: 4, overflow: 14 })
    expect(tickerrowlayout(10, 50, 20)).toEqual({ leftcol: 0, overflow: 40 })
  })
})

describe('tickerrows', () => {
  it('scrolls the message beside a pinned prefix and keeps colors', () => {
    const text = `$RED${LONG}`
    let rows = updatetickerrows([], [ticker(text)], 20, 5, 0, notts)
    expect(paint(rows, 20).char.join('')).toBe(`ab: ${LONG.slice(0, 16)}`)

    rows = updatetickerrows(rows, [ticker(text)], 20, 5, 100000, notts)
    const context = paint(rows, 20)
    expect(context.char.join('')).toBe(`ab: ${LONG.slice(-16)}`)
    expect(context.color[4]).toBe(COLOR.RED)
  })

  it('scrolls the whole line on a tiny frame', () => {
    const rows = updatetickerrows([], [ticker(LONG)], 14, 5, 0, notts)
    expect(steptickerrows(rows, 100000)).toBe(true)
    expect(steptickerrows(rows, 100001)).toBe(false)
    expect(paint(rows, 14).char.join('')).toBe(LONG.slice(-14))
  })

  it('continues a repeated message and restarts a new one', () => {
    const first = updatetickerrows([], [ticker(LONG)], 20, 5, 0, notts)
    const again = updatetickerrows(
      first,
      [ticker(LONG, 2, '$GREENab:$WHITE ')],
      20,
      5,
      2000,
      notts,
    )
    expect(again[0].startms).toBe(0)
    expect(again[0].offset).toBeGreaterThan(0)

    const next = updatetickerrows(
      again,
      [ticker(`${LONG}!`, 3)],
      20,
      5,
      3000,
      notts,
    )
    expect(next[0].startms).toBe(3000)
    expect(next[0].offset).toBe(0)
  })

  it('paces TTS rows from the audio window', () => {
    const rows = updatetickerrows(
      [],
      [ticker(LONG, 1000)],
      20,
      5,
      6000,
      () => 11000,
    )
    expect(rows[0].durationms).toBe(10000)
    expect(rows[0].offset).toBe(10)
  })

  it('flattens newlines onto one row', () => {
    const rows = updatetickerrows([], [ticker('a\nb')], 20, 5, 0, notts)
    expect(paint(rows, 20).char.join('')).toBe('ab: a b')
  })
})
