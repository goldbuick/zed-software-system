jest.mock('zss/config', () => ({
  RUNTIME: {
    YIELD_AT_COUNT: 512,
    DRAW_CHAR_SCALE: 2,
    DRAW_CHAR_WIDTH: () => 16,
    DRAW_CHAR_HEIGHT: () => 28,
  },
  LANG_DEV: false,
  LANG_TYPES: false,
  DEBUG_SHOW_CODE: false,
  TRACE_CODE: '',
  DEBUG_LOG: false,
}))

import { Lexer } from 'chevrotain'
import * as lexer from 'zss/feature/lang/lexer'
import { tokenize } from 'zss/feature/lang/lexer'
import type { GADGET_ZSS_WORDS } from 'zss/gadget/data/types'
import {
  applycodetokencolors,
  buildzsswordcolors,
  ZSS_COLOR_MAP,
  ZSS_MUSIC_DRUM,
  ZSS_MUSIC_NOTE,
  ZSS_MUSIC_OCTAVE,
  ZSS_MUSIC_PITCH,
  ZSS_MUSIC_REST,
  ZSS_MUSIC_TIME,
  ZSS_MUSIC_TIMEMOD,
  ZSS_TYPE_BLOCK,
  ZSS_TYPE_COMMAND,
  ZSS_TYPE_COMMENT,
  ZSS_TYPE_DIRECTIVE,
  ZSS_TYPE_LABEL,
  ZSS_TYPE_NUMBER,
  ZSS_TYPE_STATNAME,
  ZSS_TYPE_SYMBOL,
  ZSS_TYPE_TEXT,
} from 'zss/screens/tape/colors'
import { tokenizeline } from 'zss/screens/terminal/terminalinputhelpers'
import { createwritetextcontext } from 'zss/words/textformat'
import { COLOR } from 'zss/words/types'

function emptywords(): GADGET_ZSS_WORDS {
  return {
    langcommands: {},
    clicommands: {},
    loadercommands: {},
    runtimecommands: {},
    flags: [],
    statsboard: [],
    statshelper: [],
    statssender: [],
    statsinteraction: [],
    statsboolean: [],
    statsconfig: [],
    objects: [],
    terrains: [],
    boards: [],
    palettes: [],
    charsets: [],
    loaders: [],
    categories: [],
    colors: [],
    dirs: [],
    dirmods: [],
    exprs: [],
    roles: [],
    permissionconfigs: [],
    players: [],
    books: [],
    labels: [],
    commandargmeta: {},
  }
}

function markfirststat(tokens: { tokenTypeIdx?: number; payload?: unknown }[]) {
  let isfirst = true
  for (let i = 0; i < tokens.length; ++i) {
    const token = tokens[i]
    if (token.tokenTypeIdx === lexer.stat.tokenTypeIdx) {
      token.payload = isfirst
      isfirst = false
    }
  }
}

function paintline(line: string, firststat = true) {
  const width = Math.max(line.length + 2, 8)
  const context = createwritetextcontext(width, 1, COLOR.WHITE, COLOR.BLACK)
  context.char = Array(width).fill(' ')
  context.color = Array(width).fill(COLOR.WHITE)
  context.bg = Array(width).fill(COLOR.BLACK)
  const tokens = tokenize(line.length ? `${line}\n` : ' \n').tokens.filter(
    (token) => (token.startLine ?? 1) === 1,
  )
  if (firststat) {
    markfirststat(tokens)
  } else {
    for (let i = 0; i < tokens.length; ++i) {
      if (tokens[i].tokenTypeIdx === lexer.stat.tokenTypeIdx) {
        tokens[i].payload = false
      }
    }
  }
  applycodetokencolors(0, 0, 0, width - 1, tokens, context, line)
  return context.color
}

function colorsof(line: string, snippet: string, firststat = true) {
  const start = line.indexOf(snippet)
  expect(start).toBeGreaterThanOrEqual(0)
  return paintline(line, firststat).slice(start, start + snippet.length)
}

describe('syntax highlighting', () => {
  beforeEach(() => {
    buildzsswordcolors({
      ...emptywords(),
      flags: ['door'],
    })
  })

  it('maps every live lexer token except skipped whitespace', () => {
    const missing: string[] = []
    const seen = new Set<number>()
    for (const value of Object.values(lexer)) {
      if (
        !value ||
        typeof value !== 'object' ||
        Array.isArray(value) ||
        !('tokenTypeIdx' in value) ||
        typeof value.tokenTypeIdx !== 'number'
      ) {
        continue
      }
      if (seen.has(value.tokenTypeIdx)) {
        continue
      }
      seen.add(value.tokenTypeIdx)
      if (value.group === Lexer.SKIPPED) {
        continue
      }
      if (ZSS_COLOR_MAP[value.tokenTypeIdx] === undefined) {
        missing.push(String(value.name ?? value.tokenTypeIdx))
      }
    }
    expect(missing).toEqual([])
  })

  it('paints command, block, comment, and label tokens', () => {
    expect(colorsof('#if 1', '#')).toEqual([ZSS_TYPE_SYMBOL])
    expect(colorsof('#if 1', 'if')).toEqual([ZSS_TYPE_COMMAND, ZSS_TYPE_COMMAND])
    expect(colorsof('#if do', 'do')).toEqual([ZSS_TYPE_BLOCK, ZSS_TYPE_BLOCK])
    expect(colorsof("'note", "'note")).toEqual(
      Array("'note".length).fill(ZSS_TYPE_COMMENT),
    )
    expect(colorsof(':touch', ':touch')).toEqual(
      Array(':touch'.length).fill(ZSS_TYPE_LABEL),
    )
  })

  it('splits @char name and value when the stat is not first', () => {
    const line = '@char 1'
    const colors = paintline(line, false)
    expect(colors.slice(0, 5)).toEqual(Array(5).fill(ZSS_TYPE_STATNAME))
    expect(colors[6]).toBe(ZSS_TYPE_NUMBER)
  })

  it('does not paint valid @viewit / @runit stats as errors', () => {
    expect(colorsof('@site viewit https://zed.cafe', '@site', false)).toEqual(
      Array('@site'.length).fill(ZSS_TYPE_STATNAME),
    )
    expect(colorsof('@go runit #help', '@go', false)).toEqual(
      Array('@go'.length).fill(ZSS_TYPE_STATNAME),
    )
    expect(paintline('@site viewit https://zed.cafe', false)[0]).not.toBe(
      COLOR.DKRED,
    )
  })

  it('paints pget as a symbol', () => {
    expect(colorsof('#if pget 1', 'pget')).toEqual(
      Array('pget'.length).fill(ZSS_TYPE_SYMBOL),
    )
  })

  it('colors #play notes per character', () => {
    const line = '#play cx+#4'
    expect(colorsof(line, '#')).toEqual([ZSS_TYPE_SYMBOL])
    expect(colorsof(line, 'play')).toEqual(Array(4).fill(ZSS_TYPE_COMMAND))
    expect(colorsof(line, 'cx+#4')).toEqual([
      ZSS_MUSIC_NOTE,
      ZSS_MUSIC_REST,
      ZSS_MUSIC_OCTAVE,
      ZSS_MUSIC_PITCH,
      ZSS_MUSIC_DRUM,
    ])
  })

  it('colors #bgplay rests, drums, time, octave, and pitch', () => {
    const line = '#bgplay xq+#'
    expect(colorsof(line, 'bgplay')).toEqual(Array(6).fill(ZSS_TYPE_COMMAND))
    expect(colorsof(line, 'xq+#')).toEqual([
      ZSS_MUSIC_REST,
      ZSS_MUSIC_TIME,
      ZSS_MUSIC_OCTAVE,
      ZSS_MUSIC_PITCH,
    ])
    expect(colorsof('#play 4', '4')).toEqual([ZSS_MUSIC_DRUM])
    expect(colorsof('#play c3', '3')).toEqual([ZSS_MUSIC_TIMEMOD])
  })

  it('colors a bare play text line per note', () => {
    expect(colorsof('play cx', 'play')).toEqual(Array(4).fill(ZSS_TYPE_COMMAND))
    expect(colorsof('play cx', 'cx')).toEqual([ZSS_MUSIC_NOTE, ZSS_MUSIC_REST])
  })

  it('does not paint past a play token', () => {
    const line = 'play cde'
    const colors = paintline(line)
    expect(colors[line.length]).toBe(COLOR.WHITE)
  })

  it('looks up word-map names without regard to case', () => {
    expect(colorsof('#if DOOR', 'DOOR')).toEqual(
      Array('DOOR'.length).fill(COLOR.DKYELLOW),
    )
  })

  it('overlays $SHAKE on a text token', () => {
    const line = 'hello $SHAKE there'
    expect(colorsof(line, '$SHAKE')).toEqual(
      Array('$SHAKE'.length).fill(ZSS_TYPE_DIRECTIVE),
    )
    expect(colorsof(line, 'hello')).toEqual(Array(5).fill(ZSS_TYPE_TEXT))
  })

  it('overlays $SHAKE inside a #play message', () => {
    expect(colorsof('#play c #$SHAKE', '$SHAKE')).toEqual(
      Array('$SHAKE'.length).fill(ZSS_TYPE_DIRECTIVE),
    )
  })

  it('marks the first CLI @ stat with payload', () => {
    const tokens = tokenizeline('@object gem')
    const stat = tokens.find(
      (token) => token.tokenTypeIdx === lexer.stat.tokenTypeIdx,
    )
    expect(stat?.payload).toBe(true)
  })
})
