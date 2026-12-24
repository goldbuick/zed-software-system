import { IToken, Lexer, createToken, createTokenInstance } from 'chevrotain'
import { LANG_DEV } from 'zss/config'
import { graphemes } from 'zss/mapping/grapheme'
import { MAYBE, ispresent } from 'zss/mapping/types'
import { colortobg, colortofg } from 'zss/words/color'
import { colorconsts } from 'zss/words/colorconsts'
import { COLOR } from 'zss/words/types'

import { metakey } from './system'

export const Whitespace = createToken({
  name: 'Whitespace',
  pattern: / +/,
})

export const WhitespaceSkipped = createToken({
  name: 'WhitespaceSkipped',
  pattern: / +/,
  group: Lexer.SKIPPED,
})

export const Newline = createToken({
  name: 'Newline',
  line_breaks: true,
  start_chars_hint: ['\n', '\r'],
  pattern: /\n|\r\n?/,
})

export const StringLiteral = createToken({
  name: 'StringLiteral',
  pattern: /[^ $;\r\n]+/u,
  // no start_chars_hint so Unicode-initial segments (e.g. ∯) are matched
})

export const StringLiteralDouble = createToken({
  name: 'StringLiteralDouble',
  pattern: /"(?:[^\\"]|\\(?:[^\n\r]|u[0-9a-fA-F]{4}|u\{[0-9a-fA-F]{1,6}\}))*"/u,
})

export const EscapedDollar = createToken({
  name: 'EscapedDollar',
  pattern: '$$',
  start_chars_hint: ['$'],
})

/** `${name}` — brace-delimited flag; `}` closes so a literal suffix can follow (`${color}key`). */
export const BraceFlag = createToken({
  name: 'BraceFlag',
  pattern: /\$\{[^-0-9"!;@#/?\s]+[^-"!;@#/?\s{}]*\}/,
  start_chars_hint: ['$'],
})

export const MaybeFlag = createToken({
  name: 'MaybeFlag',
  pattern: /\$[^-0-9"!;@#/?\s]+[^-"!;@#/?\s]*/,
  start_chars_hint: ['$'],
})

/** Flag name from a BraceFlag (`${color}`) or MaybeFlag (`$color`) token. */
export function flagnamefromtoken(token: IToken): MAYBE<string> {
  if (token.tokenType === BraceFlag) {
    return token.image.slice(2, -1)
  }
  if (token.tokenType === MaybeFlag) {
    return token.image.substring(1)
  }
  return undefined
}

export const Center = createToken({
  name: 'Center',
  pattern: /\$CENTER/i,
  start_chars_hint: ['$'],
})

export const Ticker = createToken({
  name: 'Ticker',
  pattern: /\$TICKER/i,
  start_chars_hint: ['$'],
})

export const Toast = createToken({
  name: 'Toast',
  pattern: /\$TOAST/i,
  start_chars_hint: ['$'],
})

export const Bonk = createToken({
  name: 'Bonk',
  pattern: /\$BONK/i,
  start_chars_hint: ['$'],
})

export const Zap = createToken({
  name: 'Zap',
  pattern: /\$ZAP/i,
  start_chars_hint: ['$'],
})

export const Fadeout = createToken({
  name: 'Fadeout',
  pattern: /\$FADEOUT/i,
  start_chars_hint: ['$'],
})

export const Fadein = createToken({
  name: 'Fadein',
  pattern: /\$FADEIN/i,
  start_chars_hint: ['$'],
})

export const Wipeout = createToken({
  name: 'Wipeout',
  pattern: /\$WIPEOUT/i,
  start_chars_hint: ['$'],
})

export const Wipein = createToken({
  name: 'Wipein',
  pattern: /\$WIPEIN/i,
  start_chars_hint: ['$'],
})

export const Irisout = createToken({
  name: 'Irisout',
  pattern: /\$IRISOUT/i,
  start_chars_hint: ['$'],
})

export const Irisin = createToken({
  name: 'Irisin',
  pattern: /\$IRISIN/i,
  start_chars_hint: ['$'],
})

export const Shake = createToken({
  name: 'Shake',
  pattern: /\$SHAKE/i,
  start_chars_hint: ['$'],
})

export const Flash = createToken({
  name: 'Flash',
  pattern: /\$FLASH/i,
  start_chars_hint: ['$'],
})

export const Rumble = createToken({
  name: 'Rumble',
  pattern: /\$RUMBLE/i,
  start_chars_hint: ['$'],
})

export const MetaKey = createToken({
  name: 'MetaKey',
  pattern: /\$META/i,
  start_chars_hint: ['$'],
})

export const NumberLiteral = createToken({
  name: 'NumberLiteral',
  pattern: /\$-?(\d*\.)?\d+([eE][+-]?\d+)?[jJ]?[lL]?\+?/,
})

export const HyperLinkText = createToken({
  name: 'HyperLinkText',
  pattern: /;[^;\r\n]*/,
  start_chars_hint: [';'],
})

function createWordToken(word: string, name = '') {
  return createToken({
    name: name || word,
    pattern: new RegExp(word.toLowerCase(), 'i'),
  })
}

const colors = Object.keys(colorconsts)
const allcolors = colors.map((name) => createWordToken(`\\$(${name})`, name))

export const allTokens = [
  Whitespace,
  Newline,
  ...allcolors,
  StringLiteralDouble,
  StringLiteral,
  NumberLiteral,
  EscapedDollar,
  HyperLinkText,
  Center,
  Ticker,
  Toast,
  Bonk,
  Zap,
  Fadeout,
  Fadein,
  Wipeout,
  Wipein,
  Irisout,
  Irisin,
  Shake,
  Flash,
  Rumble,
  MetaKey,
  BraceFlag,
  MaybeFlag,
]

const scriptLexer = new Lexer(allTokens, {
  skipValidations: !LANG_DEV,
  ensureOptimizations: LANG_DEV,
})

const scriptLexerNoWhitespace = new Lexer(
  [
    WhitespaceSkipped,
    Newline,
    ...allcolors,
    StringLiteralDouble,
    StringLiteral,
    NumberLiteral,
    EscapedDollar,
    HyperLinkText,
    Center,
    Ticker,
    Toast,
    Bonk,
    Zap,
    Fadeout,
    Fadein,
    Wipeout,
    Wipein,
    Irisout,
    Irisin,
    Shake,
    Flash,
    Rumble,
    MetaKey,
    BraceFlag,
    MaybeFlag,
  ],
  {
    skipValidations: !LANG_DEV,
    ensureOptimizations: LANG_DEV,
  },
)

const CENTER_LINE = /\$CENTER/i
const TICKER_LINE = /\$TICKER/i
const TOAST_LINE = /\$TOAST/i
const BONK_LINE = /\$BONK/i
const ZAP_LINE = /\$ZAP/i
const FADEOUT_LINE = /\$FADEOUT/i
const FADEIN_LINE = /\$FADEIN/i
const WIPEOUT_LINE = /\$WIPEOUT/i
const WIPEIN_LINE = /\$WIPEIN/i
const IRISOUT_LINE = /\$IRISOUT/i
const IRISIN_LINE = /\$IRISIN/i
const SHAKE_LINE = /\$SHAKE/i
const FLASH_LINE = /\$FLASH/i
const RUMBLE_LINE = /\$RUMBLE/i

export function hascenter(text: string): MAYBE<string> {
  if (CENTER_LINE.test(text)) {
    return text.replace(CENTER_LINE, '')
  }
  return undefined
}

export function hasticker(text: string): MAYBE<string> {
  if (TICKER_LINE.test(text)) {
    return text.replace(TICKER_LINE, '').trim()
  }
  return undefined
}

export function hastoast(text: string): MAYBE<string> {
  if (TOAST_LINE.test(text)) {
    return text.replace(TOAST_LINE, '').trim()
  }
  return undefined
}

export function hasbonk(text: string): boolean {
  return BONK_LINE.test(text)
}

export function stripbonk(text: string): string {
  return text.replace(BONK_LINE, '').trim()
}

export function haszap(text: string): boolean {
  return ZAP_LINE.test(text)
}

export function stripzap(text: string): string {
  return text.replace(ZAP_LINE, '').trim()
}

export function hasfadeout(text: string): boolean {
  return FADEOUT_LINE.test(text)
}

export function stripfadeout(text: string): string {
  return text.replace(FADEOUT_LINE, '').trim()
}

export function hasfadein(text: string): boolean {
  return FADEIN_LINE.test(text)
}

export function stripfadein(text: string): string {
  return text.replace(FADEIN_LINE, '').trim()
}

export function haswipeout(text: string): boolean {
  return WIPEOUT_LINE.test(text)
}

export function stripwipeout(text: string): string {
  return text.replace(WIPEOUT_LINE, '').trim()
}

export function haswipein(text: string): boolean {
  return WIPEIN_LINE.test(text)
}

export function stripwipein(text: string): string {
  return text.replace(WIPEIN_LINE, '').trim()
}

export function hasirisout(text: string): boolean {
  return IRISOUT_LINE.test(text)
}

export function stripirisout(text: string): string {
  return text.replace(IRISOUT_LINE, '').trim()
}

export function hasirisin(text: string): boolean {
  return IRISIN_LINE.test(text)
}

export function stripirisin(text: string): string {
  return text.replace(IRISIN_LINE, '').trim()
}

export function hasshake(text: string): boolean {
  return SHAKE_LINE.test(text)
}

export function stripshake(text: string): string {
  return text.replace(SHAKE_LINE, '').trim()
}

export function hasflash(text: string): boolean {
  return FLASH_LINE.test(text)
}

export function stripflash(text: string): string {
  return text.replace(FLASH_LINE, '').trim()
}

export function hasrumble(text: string): boolean {
  return RUMBLE_LINE.test(text)
}

export function striprumble(text: string): string {
  return text.replace(RUMBLE_LINE, '').trim()
}

export function tokenize(text: string, noWhitespace = false) {
  if (noWhitespace) {
    return scriptLexerNoWhitespace.tokenize(text)
  }
  return scriptLexer.tokenize(text)
}

type WRITE_PEN_CONTEXT = {
  color: number
  bg: number
  topedge: number | undefined
  leftedge: number | undefined
  rightedge: number | undefined
  bottomedge: number | undefined
}

export type WRITE_TEXT_CONTEXT = {
  // control
  disablewrap: boolean
  measureonly: boolean
  measuredwidth: number
  writefullwidth: MAYBE<number>
  /**
   * Panel: pad each line to tile `width - 1` with the active pen; `writefullwidth` uses the same edge.
   * Gutter sync / panel end-pass was removed; `padlineright` only pads within a write.
   */
  padlineright: boolean
  /** When true, `tokenizeandwritetextformat` restores/saves `panelcarrycolor` / `panelcarrybg` across rows. */
  panelcarry: boolean
  /** End-of-row fg (after each `tokenizeandwritetextformat` when `panelcarry`). */
  panelcarrycolor?: number
  /** End-of-row bg (after each `tokenizeandwritetextformat` when `panelcarry`). */
  panelcarrybg?: number
  // cursor
  x: number
  y: number
  iseven: boolean
  // region
  width: number
  height: number
  // attr
  active: WRITE_PEN_CONTEXT
  // resets
  reset: WRITE_PEN_CONTEXT
  // output
  char: (string | number)[]
  color: number[]
  bg: number[]
  // flag as changed
  changed: () => void
}

export function createwritetextcontext(
  width: number,
  height: number,
  color: number,
  bg: number,
  topedge?: number,
  leftedge?: number,
  rightedge?: number,
  bottomedge?: number,
): WRITE_TEXT_CONTEXT {
  return {
    disablewrap: false,
    measureonly: false,
    measuredwidth: 0,
    writefullwidth: undefined,
    padlineright: false,
    panelcarry: false,
    x: 0,
    y: 0,
    iseven: true,
    active: {
      color: color,
      bg: bg,
      topedge,
      leftedge,
      rightedge,
      bottomedge,
    },
    reset: {
      color: color,
      bg: bg,
      topedge,
      leftedge,
      rightedge,
      bottomedge,
    },
    width,
    height,
    char: [],
    color: [],
    bg: [],
    changed() {},
  }
}

export function writetextreset(context: WRITE_TEXT_CONTEXT) {
  context.active = { ...context.reset }
}

function padlinerightwithactivepen(
  context: WRITE_TEXT_CONTEXT,
  fillcp: number,
) {
  if (!context.padlineright || context.measureonly === true) {
    return
  }
  const padrightedge = context.width - 1
  if (context.x > padrightedge) {
    return
  }
  const fill = padrightedge - context.x
  if (fill <= 0) {
    return
  }
  const pttrn = String.fromCodePoint(fillcp).repeat(fill)
  const i = context.x + context.y * context.width
  applycolortoindexes(
    i,
    i + fill,
    context.active.color,
    context.active.bg,
    context,
  )
  applystrtoindex(i, pttrn, context)
}

function writetextformat(tokens: IToken[], context: WRITE_TEXT_CONTEXT) {
  const starty = context.y

  function incCursor() {
    ++context.x
    const rightedge = context.active.rightedge ?? context.width - 1
    if (!context.disablewrap && context.x > rightedge) {
      context.x = context.active.leftedge ?? 0
      ++context.y
    }
    if (context.x > context.measuredwidth) {
      context.measuredwidth = context.x
    }
  }

  function isVisible() {
    return (
      context.x >= (context.active.leftedge ?? 0) &&
      context.x <= (context.active.rightedge ?? context.width - 1) &&
      context.y >= (context.active.topedge ?? 0) &&
      context.y <= (context.active.bottomedge ?? context.height - 1)
    )
  }

  function writeStr(str: string) {
    for (const segment of graphemes(str)) {
      if (context.measureonly !== true && isVisible()) {
        const i = context.x + context.y * context.width
        context.char[i] = segment
        if (context.active.color !== undefined) {
          context.color[i] = context.active.color
        }
        if (context.active.bg !== undefined) {
          context.bg[i] = context.active.bg
        }
      }
      incCursor()
    }
  }

  for (let i = 0; i < tokens.length; ++i) {
    const token = tokens[i]
    switch (token.tokenType) {
      case EscapedDollar:
        writeStr('$')
        break

      case NumberLiteral:
        if (context.measureonly !== true && isVisible()) {
          const i = context.x + context.y * context.width

          context.char[i] = parseFloat(token.image.replace('$', ''))
          if (context.active.color !== undefined) {
            context.color[i] = context.active.color
          }
          if (context.active.bg !== undefined) {
            context.bg[i] = context.active.bg
          }
        }
        incCursor()
        break

      case StringLiteralDouble:
        writeStr(
          token.image
            .substring(1, token.image.length - 1)
            .replaceAll('\\"', '"'),
        )
        break

      case Newline: {
        padlinerightwithactivepen(context, 0x20)
        context.x = context.active.leftedge ?? 0
        ++context.y
        break
      }

      case Zap:
      case Bonk:
      case Fadeout:
      case Fadein:
      case Wipeout:
      case Wipein:
      case Irisout:
      case Irisin:
      case Shake:
      case Flash:
      case Rumble:
      case Toast:
      case Ticker:
      case Center: {
        // skip
        break
      }

      case MetaKey: {
        writeStr(metakey)
        break
      }

      default: {
        const tokenname = token.tokenType.name as keyof typeof colorconsts
        const maybename = colorconsts[tokenname]
        const maybecolor = colortofg(COLOR[maybename])
        const maybebg = colortobg(COLOR[maybename])
        if (maybename === 'ONCLEAR') {
          // reset colors
          context.active.color = context.reset.color
          context.active.bg = context.reset.bg
        } else if (ispresent(maybecolor)) {
          // update fg color
          context.active.color = maybecolor
        } else if (ispresent(maybebg)) {
          // update bg color
          context.active.bg = maybebg
        } else {
          writeStr(token.image)
        }
        break
      }
    }
  }

  // track overall width
  if (context.x > context.measuredwidth) {
    context.measuredwidth = context.x + 1
  }

  const leftedge = context.active.leftedge ?? 0
  if (context.padlineright && (context.x > leftedge || context.y === starty)) {
    padlinerightwithactivepen(context, 0x20)
  }

  // fill line
  if (
    ispresent(context.writefullwidth) &&
    (context.x > leftedge || context.y === starty)
  ) {
    const wright =
      context.padlineright === true
        ? context.width - 1
        : (context.active.rightedge ?? context.width - 1)
    const fill = wright - context.x
    if (fill > 0) {
      writetextreset(context)
      const fillcp = context.writefullwidth ?? 0x20
      const pttrn = String.fromCodePoint(fillcp).repeat(fill)
      const i = context.x + context.y * context.width
      applycolortoindexes(
        i,
        i + fill,
        context.active.color,
        context.active.bg,
        context,
      )
      applystrtoindex(i, pttrn, context)
    }
  }
}

export function tokenizeandwritetextformat(
  text: string,
  context: WRITE_TEXT_CONTEXT,
  shouldreset: boolean,
) {
  const result = tokenize(text)
  if (!result.tokens) {
    return
  }

  if (context.panelcarry === true) {
    if (context.panelcarrycolor !== undefined) {
      context.active.color = context.panelcarrycolor
    }
    if (context.panelcarrybg !== undefined) {
      context.active.bg = context.panelcarrybg
    }
  }

  writetextformat(result.tokens, context)

  if (context.panelcarry === true) {
    context.panelcarrycolor = context.active.color
    context.panelcarrybg = context.active.bg
  }

  if (shouldreset) {
    writetextreset(context)
  }

  // yolo
  context.changed()
}

export function tokenizeandstriptextformat(text: string) {
  const result = tokenize(text)
  if (!result.tokens) {
    return ''
  }

  const plain = result.tokens
    .filter((token) => {
      switch (token.tokenType) {
        case Whitespace:
        case Newline:
        case StringLiteralDouble:
        case StringLiteral:
        case NumberLiteral:
        case EscapedDollar:
        case HyperLinkText:
        case BraceFlag:
        case MaybeFlag:
          return true
        default:
          // omit tokens that don't take up space
          return false
      }
    })
    .map((token) => token.image)
    .join('')

  return plain.trim().length === 0 ? '' : plain
}

export function tokenizeandmeasuretextformat(
  text: string,
  width: number,
  height: number,
): MAYBE<WRITE_TEXT_CONTEXT> {
  const result = tokenize(text)
  if (!result.tokens) {
    return undefined
  }

  const context = createwritetextcontext(
    width,
    height,
    COLOR.WHITE,
    COLOR.BLACK,
  )
  context.measureonly = true

  writetextformat(result.tokens, context)
  // min height is 1
  if (context.x > 0) {
    ++context.y
  }

  return context
}

export function applystrtoindex(
  p1: number,
  str: string,
  context: WRITE_TEXT_CONTEXT,
) {
  let i = p1
  for (const segment of graphemes(str)) {
    context.char[i] = segment
    i++
  }

  // yolo
  context.changed()
}

export function applycolortoindexes(
  p1: number,
  p2: number,
  color: number,
  bg: number,
  context: WRITE_TEXT_CONTEXT,
) {
  const left = Math.min(p1, p2)
  const right = Math.max(p1, p2)
  for (let i = left; i <= right; ++i) {
    context.color[i] = color
    context.bg[i] = bg
  }

  // yolo
  context.changed()
}

export function applybgtoindexes(
  p1: number,
  p2: number,
  bg: number,
  context: WRITE_TEXT_CONTEXT,
) {
  const left = Math.min(p1, p2)
  const right = Math.max(p1, p2)
  for (let i = left; i <= right; ++i) {
    context.bg[i] = bg
  }

  // yolo
  context.changed()
}

/**
 * Apply fg/bg on one screen row. `p1`/`p2` are columns relative to `startx`
 * (line start; may be negative when horizontally scrolled). Only cells whose
 * absolute X falls in `[leftclip, rightclip]` are painted.
 */
export function clippedapplycolortoindexes(
  rowindex: number,
  startx: number,
  leftclip: number,
  rightclip: number,
  p1: number,
  p2: number,
  color: number,
  bg: number,
  context: WRITE_TEXT_CONTEXT,
) {
  const absleft = startx + Math.min(p1, p2)
  const absright = startx + Math.max(p1, p2)
  const clippedleft = Math.max(leftclip, absleft)
  const clippedright = Math.min(rightclip, absright)
  if (clippedleft > clippedright) {
    return
  }
  applycolortoindexes(
    rowindex + clippedleft,
    rowindex + clippedright,
    color,
    bg,
    context,
  )
}

/** Same clipping rules as {@link clippedapplycolortoindexes}, bg only. */
export function clippedapplybgtoindexes(
  rowindex: number,
  startx: number,
  leftclip: number,
  rightclip: number,
  p1: number,
  p2: number,
  color: number,
  context: WRITE_TEXT_CONTEXT,
) {
  const absleft = startx + Math.min(p1, p2)
  const absright = startx + Math.max(p1, p2)
  const clippedleft = Math.max(leftclip, absleft)
  const clippedright = Math.min(rightclip, absright)
  if (clippedleft > clippedright) {
    return
  }
  applybgtoindexes(
    rowindex + clippedleft,
    rowindex + clippedright,
    color,
    context,
  )
}

export function writeplaintext(
  text: string,
  context: WRITE_TEXT_CONTEXT,
  shouldreset: boolean,
) {
  // create plaintext token
  const plaintext = createTokenInstance(StringLiteral, text, 0, 0, 0, 0, 0, 0)
  // render it
  writetextformat([plaintext], context)
  if (shouldreset) {
    writetextreset(context)
  }

  // yolo
  context.changed()
}

export function textformatreadedges(context: WRITE_TEXT_CONTEXT) {
  const left = context.reset.leftedge ?? 0
  const right = context.reset.rightedge ?? context.width - 1
  const top = context.reset.topedge ?? 0
  const bottom = context.reset.bottomedge ?? context.height - 1
  const width = right - left + 1
  const height = bottom - top + 1
  return { left, right, top, bottom, width, height }
}
