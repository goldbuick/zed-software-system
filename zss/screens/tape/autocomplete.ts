import { resolvecompletionargcontext } from 'zss/feature/lang/completioncontext'
import * as lexer from 'zss/feature/lang/lexer'
import type { COMMAND_ARGS_SIGNATURE } from 'zss/firmware'
import { GADGET_ZSS_WORDS } from 'zss/gadget/data/types'
import { MAYBE, isarray, ispresent, isstring } from 'zss/mapping/types'
import {
  CODE_PAGE_TYPE_STAT_KEYWORDS,
  iscodepagetypestatkeyword,
} from 'zss/words/stats'
import {
  WRITE_TEXT_CONTEXT,
  applystrtoindex,
  textformatreadedges,
  tokenizeandwritetextformat,
} from 'zss/words/textformat'
import { ARG_TYPE, COLOR, NAME } from 'zss/words/types'

import { type AUTO_COMPLETE_SUGGESTION, resolveargitems } from './argcomplete'
import { type ZSS_WORD_LIST_KEY } from './colors'
import { EDITOR_CODE_ROW } from './common'
import type { EDITOR_COMPLETE_CONTEXT } from './editorcomplete'
import { builtingstatnamesforcodepagetype } from './statcompletenames'
import { resolvestatlinkstage, statlinklabelromword } from './statlinkstages'
import {
  argsliststring,
  hintfromrom,
  resolvesuggestionhint,
} from './suggestionhints'
import {
  inferredvoiceforcommand,
  infersynthslots,
  synthfirstargkeywords,
} from './synthvoiceinfer'

const WORD_LIST_KEYS: ZSS_WORD_LIST_KEY[] = [
  'flags',
  'objects',
  'terrains',
  'boards',
  'palettes',
  'charsets',
  'loaders',
  'categories',
  'colors',
  'dirs',
  'dirmods',
  'exprs',
  'roles',
  'permissionconfigs',
  'players',
  'labels',
  'books',
]

/**
 * Builds a map from word (lowercase) to category name using GADGET_ZSS_WORDS.
 * Word lists and command record keys are included. Later categories overwrite
 * if a word appears in multiple.
 */
function buildwordcategorymap(words: GADGET_ZSS_WORDS): Map<string, string> {
  const map = new Map<string, string>()
  for (const key of WORD_LIST_KEYS) {
    const list = words[key]
    if (isarray(list)) {
      for (const w of list) {
        map.set(w.toLowerCase(), key)
      }
    }
  }
  // flatten stats lists
  for (const k of [
    ...words.statsboard,
    ...words.statshelper,
    ...words.statssender,
    ...words.statsinteraction,
    ...words.statsboolean,
    ...words.statsconfig,
  ]) {
    map.set(k.toLowerCase(), 'stats')
  }
  for (const k of words.roles) {
    map.set(k.toLowerCase(), 'roles')
  }
  for (const k of words.permissionconfigs) {
    map.set(k.toLowerCase(), 'permissionconfigs')
  }
  for (const k of words.players) {
    map.set(k.toLowerCase(), 'players')
  }
  return map
}

export type AUTO_COMPLETE = {
  suggestions: AUTO_COMPLETE_SUGGESTION[]
  prefix: string
  wordcol: number
  wordstart: number
  endoflinehint: boolean
  endoflineargs: COMMAND_ARGS_SIGNATURE
  /** Max `word.length` among suggestions; 0 when none. */
  maxsuggestionwordlen: number
  /** Lowercase command name after `#` for `editor:commands:` ROM lookup. */
  hintcommandname: string
}

export const EMPTY_AUTOCOMPLETE: AUTO_COMPLETE = {
  suggestions: [],
  prefix: '',
  wordcol: 0,
  wordstart: 0,
  endoflinehint: false,
  endoflineargs: [''],
  maxsuggestionwordlen: 0,
  hintcommandname: '',
}

const MAX_SUGGESTIONS = 8

function maxsuggestionwordlength(
  suggestions: AUTO_COMPLETE_SUGGESTION[],
): number {
  let m = 0
  for (const s of suggestions) {
    if (s.word.length > m) {
      m = s.word.length
    }
  }
  return m
}

function filtersuggestions(
  prefix: string,
  items: AUTO_COMPLETE_SUGGESTION[],
): AUTO_COMPLETE_SUGGESTION[] {
  if (prefix.length < 1) {
    return []
  }
  const lower = prefix.toLowerCase()
  const seen = new Set<string>()
  const matches = items
    .filter(({ word }) => {
      const wl = word.toLowerCase()
      if (!seen.has(wl) && wl.startsWith(lower) && wl !== lower) {
        seen.add(wl)
        return true
      }
      return false
    })
    .sort((a, b) => a.word.localeCompare(b.word))
    .slice(0, MAX_SUGGESTIONS)
  return matches
}

/** Type-slot kinds: empty prefix lists a page in kind-table order; otherwise filter. */
function filterkindsuggestions(
  prefix: string,
  items: AUTO_COMPLETE_SUGGESTION[],
): AUTO_COMPLETE_SUGGESTION[] {
  if (prefix.length < 1) {
    return items.slice(0, MAX_SUGGESTIONS)
  }
  return filtersuggestions(prefix, items)
}

function cursorinimage(token: { startColumn?: number }, col: number): number {
  const start = (token.startColumn ?? 1) - 1
  return Math.max(0, col - start)
}

function tagwords(
  words: string[],
  category: string,
): AUTO_COMPLETE_SUGGESTION[] {
  return words.map((word) => ({ word, category }))
}

function tagrecordkeys(
  rec: Record<string, unknown>,
  category: string,
): AUTO_COMPLETE_SUGGESTION[] {
  return Object.keys(rec).map((word) => ({ word, category }))
}

/** Book codepage names from gadget word lists (terminal `@` complete). */
function codepagecompletenames(
  words: GADGET_ZSS_WORDS,
): AUTO_COMPLETE_SUGGESTION[] {
  const lists: { key: keyof GADGET_ZSS_WORDS; category: string }[] = [
    { key: 'objects', category: 'objects' },
    { key: 'terrains', category: 'terrains' },
    { key: 'boards', category: 'boards' },
    { key: 'palettes', category: 'palettes' },
    { key: 'charsets', category: 'charsets' },
    { key: 'loaders', category: 'loaders' },
  ]
  const seen = new Set<string>()
  const out: AUTO_COMPLETE_SUGGESTION[] = []
  for (let i = 0; i < lists.length; ++i) {
    const { key, category } = lists[i]
    const list = words[key]
    if (!isarray(list)) {
      continue
    }
    for (let j = 0; j < list.length; ++j) {
      const word = list[j]
      if (typeof word !== 'string') {
        continue
      }
      const lower = word.toLowerCase()
      if (seen.has(lower)) {
        continue
      }
      seen.add(lower)
      out.push({ word, category })
    }
  }
  return out
}

/** play lexer tokens swallow args into one image; use the first word. */
function isfreeformcommandtoken(token: {
  tokenTypeIdx?: number | undefined
}): boolean {
  return token.tokenTypeIdx === lexer.command_play.tokenTypeIdx
}

function commandnamefromnametoken(token: {
  tokenTypeIdx?: number | undefined
  image?: string
}): string {
  const image = token.image ?? ''
  if (isfreeformcommandtoken(token)) {
    const space = image.indexOf(' ')
    const first = space >= 0 ? image.slice(0, space) : image
    return NAME(first).toLowerCase()
  }
  return NAME(image).toLowerCase()
}

function firstcontenttokenidx(
  tokens: NonNullable<EDITOR_CODE_ROW['tokens']>,
): number {
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]
    const idx = tok.tokenTypeIdx
    if (
      idx === lexer.newline.tokenTypeIdx ||
      idx === lexer.whitespace.tokenTypeIdx
    ) {
      continue
    }
    return i
  }
  return -1
}

function getautocompletefromtokens(
  row: EDITOR_CODE_ROW,
  col: number,
  words: GADGET_ZSS_WORDS,
  editorctx?: EDITOR_COMPLETE_CONTEXT,
  codepagetype?: string,
  statcomplete: 'editor' | 'codepages' = 'editor',
  rows?: EDITOR_CODE_ROW[],
  cursorrow?: number,
): MAYBE<AUTO_COMPLETE> {
  const tokens = row.tokens
  if (!tokens?.length) {
    return undefined
  }
  const cursor = col + 1

  let activetokenidx = -1
  for (let t = 0; t < tokens.length; t++) {
    const tok = tokens[t]
    const startx = tok.startColumn ?? 1
    if (startx <= cursor && tok.tokenTypeIdx !== lexer.newline.tokenTypeIdx) {
      activetokenidx = t
    } else if (startx > cursor) {
      break
    }
  }

  if (activetokenidx >= 0) {
    // handle being at the end of a line
    if (
      activetokenidx > 0 &&
      tokens[activetokenidx].tokenTypeIdx === lexer.newline.tokenTypeIdx
    ) {
      --activetokenidx
    }

    const wordcategorymap = buildwordcategorymap(words)

    // get token context
    const token = tokens[activetokenidx]
    const wordcol = (token.startColumn ?? 1) - 1
    const wordstart = row.start + wordcol

    // detect command token under cursor or to our left, and first token after it (command name)
    let cmdidx = -1
    if (token.tokenTypeIdx === lexer.command.tokenTypeIdx) {
      cmdidx = activetokenidx
    } else {
      for (let i = activetokenidx - 1; i >= 0; i--) {
        if (tokens[i].tokenTypeIdx === lexer.command.tokenTypeIdx) {
          cmdidx = i
          break
        }
      }
    }

    let endoflinehint = cmdidx >= 0
    const nametoken = cmdidx >= 0 ? tokens[cmdidx + 1] : undefined
    const maybecommand = nametoken ? commandnamefromnametoken(nametoken) : ''
    const hintcommandname = maybecommand
    const cmdlookup = maybecommand
    const maybesig =
      words.langcommands[cmdlookup] ??
      words.clicommands[cmdlookup] ??
      words.loadercommands[cmdlookup] ??
      words.runtimecommands[cmdlookup]

    let endoflineargs = ispresent(maybesig)
      ? maybesig
      : ([`send the message ${maybecommand}`] as COMMAND_ARGS_SIGNATURE)

    let prefix = ''
    let activecategory = ''
    switch (token.tokenTypeIdx) {
      case lexer.command.tokenTypeIdx:
        // skip
        break
      case lexer.stat.tokenTypeIdx:
        activecategory = 'stat'
        break
      case lexer.label.tokenTypeIdx:
        // `:name` as a #command argument (e.g. #zap :touch) — not a line label
        if (cmdidx >= 0 && activetokenidx >= cmdidx + 2) {
          prefix = (token.image ?? '').toLowerCase()
          activecategory = ''
        } else {
          activecategory = 'label'
        }
        break
      case lexer.hyperlink.tokenTypeIdx:
        activecategory = 'hyperlink'
        break
      case lexer.hyperlinktext.tokenTypeIdx:
        activecategory = 'hyperlinktext'
        break
      case lexer.comment.tokenTypeIdx:
        activecategory = 'comment'
        break
      case lexer.command_play.tokenTypeIdx:
        // Free-form remainder; EOL hint only (no keyword popup).
        activecategory = 'freeformcommand'
        break
      case lexer.command_if.tokenTypeIdx:
      case lexer.command_do.tokenTypeIdx:
      case lexer.command_done.tokenTypeIdx:
      case lexer.command_else.tokenTypeIdx:
      case lexer.command_while.tokenTypeIdx:
      case lexer.command_repeat.tokenTypeIdx:
      case lexer.command_waitfor.tokenTypeIdx:
      case lexer.command_foreach.tokenTypeIdx:
      case lexer.command_break.tokenTypeIdx:
      case lexer.command_continue.tokenTypeIdx:
        activecategory = 'commands'
        prefix = token.image ?? ''
        break
      case lexer.text.tokenTypeIdx:
      case lexer.stringliteral.tokenTypeIdx:
      case lexer.numberliteral.tokenTypeIdx:
        if (cmdidx >= 0 && activetokenidx === cmdidx + 1) {
          prefix = tokens[cmdidx + 1].image ?? ''
          activecategory = 'commands'
        } else if (cmdidx >= 0 && activetokenidx >= cmdidx + 2) {
          // Command argument — leave category empty for default resolveargitems
          prefix = NAME(token.image).toLowerCase()
          activecategory = ''
        } else {
          prefix = NAME(token.image).toLowerCase()
          activecategory = wordcategorymap.get(prefix) ?? 'text'
        }
        break
      default:
        // Dir/color/expr tokens inside a #command still complete as args.
        if (cmdidx >= 0 && activetokenidx >= cmdidx + 2) {
          prefix = NAME(token.image).toLowerCase()
          activecategory = ''
        } else if (cmdidx < 0) {
          prefix = NAME(token.image).toLowerCase()
          activecategory = wordcategorymap.get(prefix) ?? ''
        }
        break
    }

    // Movement shorthand at line start (/go, ?try) — not when inside a #command
    if (cmdidx < 0) {
      const firstidx = firstcontenttokenidx(tokens)
      const first = firstidx >= 0 ? tokens[firstidx] : undefined
      if (first?.tokenTypeIdx === lexer.divide.tokenTypeIdx) {
        activecategory = 'shortgo'
      } else if (first?.tokenTypeIdx === lexer.query.tokenTypeIdx) {
        activecategory = 'shorttry'
      }
    }

    switch (activecategory) {
      case 'freeformcommand': {
        return {
          suggestions: [],
          prefix: '',
          wordcol,
          wordstart,
          endoflinehint: true,
          endoflineargs,
          maxsuggestionwordlen: 0,
          hintcommandname,
        }
      }
      case 'commands': {
        const items = [
          ...tagrecordkeys(words.langcommands, 'commands'),
          ...tagrecordkeys(words.clicommands, 'commands'),
          ...tagrecordkeys(words.loadercommands, 'commands'),
          ...tagrecordkeys(words.runtimecommands, 'commands'),
        ]
        const suggestions = filtersuggestions(prefix, items)
        return {
          suggestions,
          prefix,
          wordcol,
          wordstart,
          endoflinehint,
          endoflineargs,
          maxsuggestionwordlen: maxsuggestionwordlength(suggestions),
          hintcommandname,
        }
      }
      case 'stat': {
        endoflinehint = true
        const image = token.image ?? ''
        const stageinfo = resolvestatlinkstage(image, cursorinimage(token, col))

        // Terminal: suggest book codepage names only (no editor type/field/stage path)
        if (statcomplete === 'codepages') {
          const statprefix = stageinfo.prefix || stageinfo.name
          const items = codepagecompletenames(words)
          const suggestions =
            statprefix.length < 1
              ? items.slice(0, MAX_SUGGESTIONS)
              : filtersuggestions(statprefix, items)
          endoflineargs = statprefix
            ? [hintfromrom('stats', statprefix)]
            : [hintfromrom('stats')]
          return {
            suggestions,
            prefix: statprefix,
            wordcol,
            wordstart: row.start + wordcol + stageinfo.wordstartinimage,
            endoflinehint,
            endoflineargs,
            maxsuggestionwordlen: maxsuggestionwordlength(suggestions),
            hintcommandname: '',
          }
        }

        const firstline = row.start === 0
        const kinditems = tagwords(stageinfo.kindwords, 'stats')

        if (stageinfo.stage === 'label') {
          endoflineargs = [
            hintfromrom('stats', statlinklabelromword(stageinfo.canonical)),
          ]
          return {
            suggestions: [],
            prefix: '',
            wordcol,
            wordstart: row.start + wordcol + stageinfo.wordstartinimage,
            endoflinehint,
            endoflineargs,
            maxsuggestionwordlen: 0,
            hintcommandname: '',
          }
        }

        if (
          stageinfo.stage === 'type' ||
          (stageinfo.stage === 'typed' && stageinfo.prefix.length > 0)
        ) {
          const suggestions = filterkindsuggestions(stageinfo.prefix, kinditems)
          endoflineargs = stageinfo.canonical
            ? [hintfromrom('stats', stageinfo.canonical)]
            : stageinfo.name
              ? [hintfromrom('stats', stageinfo.name)]
              : [hintfromrom('stats')]
          return {
            suggestions,
            prefix: stageinfo.prefix,
            wordcol: wordcol + stageinfo.wordstartinimage,
            wordstart: row.start + wordcol + stageinfo.wordstartinimage,
            endoflinehint,
            endoflineargs,
            maxsuggestionwordlen: maxsuggestionwordlength(suggestions),
            hintcommandname: '',
          }
        }

        if (
          stageinfo.stage === 'typed' ||
          (stageinfo.stage === 'args' && stageinfo.canonical)
        ) {
          endoflineargs = [hintfromrom('stats', stageinfo.canonical)]
          return {
            suggestions: [],
            prefix: '',
            wordcol,
            wordstart: row.start + wordcol + stageinfo.wordstartinimage,
            endoflinehint,
            endoflineargs,
            maxsuggestionwordlen: 0,
            hintcommandname: '',
          }
        }

        // name or args without kind (e.g. @cycle 1)
        const statprefix = stageinfo.prefix || stageinfo.name
        let stathintkey = stageinfo.name
        if (!iscodepagetypestatkeyword(stathintkey) && firstline) {
          stathintkey = 'object'
        }
        endoflineargs = [hintfromrom('stats', stathintkey)]
        const typeitems = firstline
          ? tagwords([...CODE_PAGE_TYPE_STAT_KEYWORDS], 'stats')
          : []
        const statnames = builtingstatnamesforcodepagetype(codepagetype)
        const fielditems = tagwords(statnames, 'stats')
        const items = [...typeitems, ...fielditems]
        let suggestions: AUTO_COMPLETE_SUGGESTION[]
        if (firstline && statprefix.length < 1) {
          suggestions = typeitems.slice(0, MAX_SUGGESTIONS)
        } else {
          suggestions = filtersuggestions(statprefix, items)
        }
        return {
          suggestions,
          prefix: statprefix,
          wordcol,
          wordstart: row.start + wordcol + stageinfo.wordstartinimage,
          endoflinehint,
          endoflineargs,
          maxsuggestionwordlen: maxsuggestionwordlength(suggestions),
          hintcommandname: '',
        }
      }
      case 'text': {
        endoflinehint = true
        endoflineargs = [hintfromrom('text')]
        return {
          suggestions: [],
          prefix,
          wordcol,
          wordstart,
          endoflinehint,
          endoflineargs,
          maxsuggestionwordlen: 0,
          hintcommandname: '',
        }
      }
      case 'shortgo':
      case 'shorttry': {
        endoflinehint = true
        endoflineargs = [hintfromrom(activecategory)]
        return {
          suggestions: [],
          prefix: '',
          wordcol,
          wordstart,
          endoflinehint,
          endoflineargs,
          maxsuggestionwordlen: 0,
          hintcommandname: '',
        }
      }
      case 'label':
      case 'comment': {
        endoflinehint = true
        endoflineargs = [hintfromrom(activecategory)]
        return {
          suggestions: [],
          prefix,
          wordcol,
          wordstart,
          endoflinehint,
          endoflineargs,
          maxsuggestionwordlen: 0,
          hintcommandname: '',
        }
      }
      case 'hyperlink': {
        endoflinehint = true
        const image = token.image ?? ''
        const stageinfo = resolvestatlinkstage(image, cursorinimage(token, col))
        const kinditems = tagwords(stageinfo.kindwords, 'hyperlink')

        if (stageinfo.stage === 'label') {
          // Should not happen on hyperlink token (label is hyperlinktext)
          endoflineargs = [
            hintfromrom('hyperlink', statlinklabelromword(stageinfo.canonical)),
          ]
          return {
            suggestions: [],
            prefix: '',
            wordcol,
            wordstart,
            endoflinehint,
            endoflineargs,
            maxsuggestionwordlen: 0,
            hintcommandname: '',
          }
        }

        if (
          stageinfo.stage === 'type' ||
          (stageinfo.stage === 'typed' && stageinfo.prefix.length > 0)
        ) {
          const suggestions = filterkindsuggestions(stageinfo.prefix, kinditems)
          endoflineargs = stageinfo.canonical
            ? [hintfromrom('hyperlink', stageinfo.canonical)]
            : [hintfromrom('hyperlink')]
          return {
            suggestions,
            prefix: stageinfo.prefix,
            wordcol: wordcol + stageinfo.wordstartinimage,
            wordstart: row.start + wordcol + stageinfo.wordstartinimage,
            endoflinehint,
            endoflineargs,
            maxsuggestionwordlen: maxsuggestionwordlength(suggestions),
            hintcommandname: '',
          }
        }

        if (
          stageinfo.stage === 'typed' ||
          (stageinfo.stage === 'args' && stageinfo.canonical)
        ) {
          endoflineargs = [hintfromrom('hyperlink', stageinfo.canonical)]
          return {
            suggestions: [],
            prefix: '',
            wordcol,
            wordstart: row.start + wordcol + stageinfo.wordstartinimage,
            endoflinehint,
            endoflineargs,
            maxsuggestionwordlen: 0,
            hintcommandname: '',
          }
        }

        // target / name stage
        endoflineargs = [hintfromrom('hyperlink')]
        return {
          suggestions: [],
          prefix: stageinfo.prefix,
          wordcol,
          wordstart: row.start + wordcol + stageinfo.wordstartinimage,
          endoflinehint,
          endoflineargs,
          maxsuggestionwordlen: 0,
          hintcommandname: '',
        }
      }
      case 'hyperlinktext': {
        endoflinehint = true
        // Kind lives on the preceding hyperlink token
        let priorcanonical = ''
        for (let i = activetokenidx - 1; i >= 0; --i) {
          if (tokens[i].tokenTypeIdx === lexer.hyperlink.tokenTypeIdx) {
            const prior = resolvestatlinkstage(
              tokens[i].image ?? '',
              (tokens[i].image ?? '').length,
            )
            priorcanonical = prior.canonical
            break
          }
        }
        endoflineargs = [
          hintfromrom('hyperlink', statlinklabelromword(priorcanonical)),
        ]
        return {
          suggestions: [],
          prefix,
          wordcol,
          wordstart,
          endoflinehint,
          endoflineargs,
          maxsuggestionwordlen: 0,
          hintcommandname: '',
        }
      }
      default: {
        let items: AUTO_COMPLETE_SUGGESTION[] = []
        if (cmdidx >= 0 && activetokenidx >= cmdidx + 2) {
          const argctx = resolvecompletionargcontext(
            tokens,
            cmdidx,
            activetokenidx,
            maybesig,
          )
          const argindex = argctx?.argslot ?? activetokenidx - cmdidx - 2
          const firstarglower =
            argctx?.firstarglower ??
            NAME(tokens[cmdidx + 2]?.image ?? '').toLowerCase()
          const meta = words.commandargmeta?.[hintcommandname]
          const resolvedmeta = synthmetaforinferredvoice(
            meta,
            hintcommandname,
            argindex,
            rows,
            cursorrow,
          )
          items = resolveargitems({
            words,
            meta: resolvedmeta,
            argindex,
            firstarglower,
            maybesig,
            prefix,
            editorctx,
            dirphase: argctx?.dirphase,
          })
        }
        const suggestions = filtersuggestions(prefix, items)
        return {
          suggestions,
          prefix,
          wordcol,
          wordstart,
          endoflinehint,
          endoflineargs,
          maxsuggestionwordlen: maxsuggestionwordlength(suggestions),
          hintcommandname,
        }
      }
    }
  }

  return undefined
}

function synthmetaforinferredvoice(
  meta: GADGET_ZSS_WORDS['commandargmeta'][string] | undefined,
  command: string,
  argindex: number,
  rows: EDITOR_CODE_ROW[] | undefined,
  cursorrow: number | undefined,
): GADGET_ZSS_WORDS['commandargmeta'][string] | undefined {
  if (argindex !== 0 || !rows || cursorrow === undefined) {
    return meta
  }
  const voice = inferredvoiceforcommand(
    infersynthslots(rows, cursorrow),
    command,
  )
  if (!voice) {
    return meta
  }
  const keywords = synthfirstargkeywords(voice)
  return {
    ...meta,
    byposition: [keywords, ...(meta?.byposition?.slice(1) ?? [])],
  }
}

export function getautocomplete(
  row: MAYBE<EDITOR_CODE_ROW>,
  cursor: number,
  words: GADGET_ZSS_WORDS,
  editorctx?: EDITOR_COMPLETE_CONTEXT,
  codepagetype?: string,
  statcomplete: 'editor' | 'codepages' = 'editor',
  rows?: EDITOR_CODE_ROW[],
  cursorrow?: number,
): AUTO_COMPLETE {
  if (!ispresent(row)) {
    return EMPTY_AUTOCOMPLETE
  }
  return (
    getautocompletefromtokens(
      row,
      cursor - row.start,
      words,
      editorctx,
      codepagetype,
      statcomplete,
      rows,
      cursorrow,
    ) ?? EMPTY_AUTOCOMPLETE
  )
}

const AC_BG = COLOR.DKBLUE
const AC_FG = COLOR.YELLOW
const AC_SEL_BG = COLOR.BLACK
const AC_SEL_FG = COLOR.YELLOW
const AC_HINT_FG = COLOR.LTGRAY
const AC_BORDER_HINT_FG = COLOR.GREEN
export type AutocompleteEdge = ReturnType<typeof textformatreadedges>

function applysuggestioncolors(
  bufindex: number,
  text: string,
  fg: number,
  bg: number,
  context: WRITE_TEXT_CONTEXT,
) {
  applystrtoindex(bufindex, text, context)
  for (let c = 0; c < text.length; c++) {
    context.color[bufindex + c] = fg
    context.bg[bufindex + c] = bg
  }
  context.changed()
}

/** Draw status-strip / beside-popup hint; honors `$COLOR` format codes. Returns cells written. */
export function drawhinttext(
  hint: string,
  hintx: number,
  hinty: number,
  rightbound: number,
  context: WRITE_TEXT_CONTEXT,
  fg: number = AC_BORDER_HINT_FG,
): number {
  if (!hint || hintx > rightbound) {
    return 0
  }
  const prevx = context.x
  const prevy = context.y
  const prevwrap = context.disablewrap
  const prevactive = { ...context.active }

  context.x = hintx
  context.y = hinty
  context.disablewrap = true
  context.active.color = fg
  context.active.bg = AC_SEL_BG
  context.active.leftedge = hintx
  context.active.rightedge = rightbound
  context.active.topedge = hinty
  context.active.bottomedge = hinty

  tokenizeandwritetextformat(hint, context, false)
  const written = Math.max(0, context.x - hintx)

  context.x = prevx
  context.y = prevy
  context.disablewrap = prevwrap
  context.active = prevactive
  context.changed()
  return written
}

export type DrawCommandArgHintOptions = {
  /** Extra prose from `editor:commands:<name>` ROM when present. */
  romhint?: string
}

/**
 * Draws the argument hint for a command on the status strip (border / divider).
 * Uses the trailing hint string from the command's single signature.
 */
export function drawcommandarghint(
  sig: COMMAND_ARGS_SIGNATURE,
  px: number,
  py: number,
  edge: AutocompleteEdge,
  context: WRITE_TEXT_CONTEXT,
  options?: DrawCommandArgHintOptions,
) {
  const withsig = [...sig]
  const hint = withsig.pop()
  if (!isstring(hint)) {
    return
  }
  let cursor = px
  const argsStr = argsliststring(withsig as ARG_TYPE[])
  if (argsStr) {
    const written = drawhinttext(argsStr, cursor, py, edge.right, context)
    if (written > 0) {
      cursor += written + 1
    }
  }
  const hintwritten = drawhinttext(hint, cursor, py, edge.right, context)
  if (hintwritten > 0) {
    cursor += hintwritten + 1
  }
  const rom = options?.romhint?.trim()
  if (rom && cursor <= edge.right) {
    drawhinttext(rom, cursor, py, edge.right, context)
  }
}

export type AUTOCOMPLETE_ROW_HIT = {
  index: number
  x: number
  y: number
  width: number
  height: number
}

/** Shared row geometry for paint and touch hit targets. */
export function layoutautocompleterows(
  autocomplete: AUTO_COMPLETE,
  px: number,
  py: number,
  edge: AutocompleteEdge,
  drawabove?: boolean,
): AUTOCOMPLETE_ROW_HIT[] {
  if (autocomplete.suggestions.length === 0) {
    return []
  }

  const numrows = autocomplete.suggestions.length
  const maxitemlen =
    autocomplete.maxsuggestionwordlen > 0
      ? autocomplete.maxsuggestionwordlen
      : autocomplete.suggestions.reduce(
          (max, s) => Math.max(max, s.word.length),
          0,
        )
  const itemwidth = maxitemlen + 2

  let starty: number
  let yforindex: (i: number) => number
  if (drawabove) {
    // Draw with index 0 just above the input so MOVE_UP increases acindex = highlight moves up
    starty = py - numrows
    yforindex = (i) => starty + numrows - 1 - i
  } else {
    const drawbelow = py + numrows <= edge.bottom - 1
    starty = drawbelow ? py : Math.max(edge.top + 1, py - numrows - 1)
    yforindex = (i) => (drawbelow ? starty + i : starty + numrows - 1 - i)
  }

  const minY = drawabove ? edge.top : edge.top + 2
  const hits: AUTOCOMPLETE_ROW_HIT[] = []
  for (let i = 0; i < autocomplete.suggestions.length; i++) {
    const y = yforindex(i)
    if (y >= edge.bottom || y < minY) {
      continue
    }

    const rowstart = Math.max(px, edge.left)
    const rowend = Math.min(px + itemwidth - 1, edge.right - 1)
    if (rowstart > rowend) {
      continue
    }

    hits.push({
      index: i,
      x: rowstart,
      y,
      width: rowend - rowstart + 1,
      height: 1,
    })
  }
  return hits
}

export function drawautocomplete(
  autocomplete: AUTO_COMPLETE,
  autocompleteindex: number,
  px: number,
  py: number,
  edge: AutocompleteEdge,
  context: WRITE_TEXT_CONTEXT,
  words: GADGET_ZSS_WORDS,
  drawabove?: boolean,
  omitselectedhint?: boolean,
) {
  if (autocomplete.suggestions.length === 0) {
    return
  }

  const effectiveindex = Math.max(0, autocompleteindex)
  const maxitemlen =
    autocomplete.maxsuggestionwordlen > 0
      ? autocomplete.maxsuggestionwordlen
      : autocomplete.suggestions.reduce(
          (max, s) => Math.max(max, s.word.length),
          0,
        )
  const itemwidth = maxitemlen + 2
  const hits = layoutautocompleterows(autocomplete, px, py, edge, drawabove)

  for (let h = 0; h < hits.length; h++) {
    const hit = hits[h]
    const i = hit.index
    const selected = i === effectiveindex
    const bg = selected ? AC_SEL_BG : AC_BG

    const textoffset = hit.x - px
    const fulltext = ` ${autocomplete.suggestions[i].word} `
      .padEnd(itemwidth, ' ')
      .substring(0, itemwidth)
    const text = fulltext.substring(textoffset, textoffset + hit.width)

    const bufindex = hit.x + hit.y * context.width
    applysuggestioncolors(
      bufindex,
      text,
      selected ? AC_SEL_FG : AC_FG,
      bg,
      context,
    )

    if (selected && !omitselectedhint) {
      const hint = resolvesuggestionhint(autocomplete.suggestions[i], words)
      if (hint) {
        const hintx = hit.x + text.length
        drawhinttext(hint, hintx, hit.y, edge.right, context, AC_HINT_FG)
      }
    }
  }
}
