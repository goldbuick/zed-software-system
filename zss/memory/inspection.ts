import { objectKeys } from 'ts-extras'
import { parsetarget } from 'zss/device'
import {
  apierror,
  registercopy,
  registereditoropen,
  vmclearscroll,
  vmcodeaddress,
} from 'zss/device/api'
import {
  modemdeletekeyswithprefix,
  modemwriteinitstring,
} from 'zss/device/modem'
import { SOFTWARE } from 'zss/device/session'
import {
  DIVIDER,
  zsstexttape,
  zsszedlinkline,
  zsszedlinklinechip,
} from 'zss/feature/zsstextui'
import { codepagepicksuffix } from 'zss/firmware/cli/utils'
import {
  registerhyperlinksharedbridge,
  registerhyperlinksharedcleanup,
  resolvehyperlinksharedbridge,
} from 'zss/gadget/data/api'
import { scrollwritelines } from 'zss/gadget/data/scrollwritelines'
import { indextopt, ptstoarea, rectpoints } from 'zss/mapping/2d'
import { range } from 'zss/mapping/array'
import { escapedoublequoted } from 'zss/mapping/string'
import { CYCLE_DEFAULT } from 'zss/mapping/tick'
import {
  MAYBE,
  isarray,
  isnumber,
  ispresent,
  isstring,
} from 'zss/mapping/types'
import { maptonumber, maptostring } from 'zss/mapping/value'
import { ispt } from 'zss/words/dir'
import { CATEGORY, COLLISION, NAME, PT, WORD } from 'zss/words/types'

import {
  READ_LAYER,
  memoryboardelementindex,
  memoryreadelement,
} from './boardaccess'
import { memoryboardelementisobject } from './boardelement'
import { memorysafedeleteelement, memorywriteterrain } from './boardlifecycle'
import {
  memoryinitboard,
  memoryreadboardbyaddress,
  memoryreadelementstat,
  memoryreadoverboard,
  memoryreadunderboard,
} from './boards'
import { memoryreadcodepage, memoryreadelementcodepage } from './bookoperations'
import { memoryensuremainbook } from './books'
import {
  memoryreadcodepagename,
  memoryreadcodepagestatdefaults,
  memoryreadcodepagetypeasstring,
} from './codepageoperations'
import {
  memorycardinaldirfromdelta,
  memoryclampdireditcardinal,
  memorywritedeltadirstat,
} from './deltadirstat'
import { memoryhassecretheap } from './inspectionbatch'
import { memoryloadermatches } from './loader'
import { memoryreadplayerboard } from './playerboard'
import { memoryreadeditboard, memoryreadgadgetboard } from './playermanagement'
import {
  memorycodepagetoprefix,
  memoryelementtodisplayprefix,
} from './rendering'
import {
  memoryreadbooklist,
  memoryreadmainbook,
  memoryreadoperator,
} from './session'
import {
  BOARD,
  BOARD_ELEMENT,
  BOARD_WIDTH,
  BOOK,
  CODE_PAGE,
  CODE_PAGE_TYPE,
} from './types'
function chipfromelement(board: MAYBE<BOARD>, element: MAYBE<BOARD_ELEMENT>) {
  const id = element?.id ?? memoryboardelementindex(board, element)
  return `inspect:${id}`
}

function memoryinspectjoinlinkwords(words: WORD[]): string {
  return words
    .map((w) => {
      if (isarray(w)) {
        return memoryinspectjoinlinkwords(w as unknown as WORD[])
      }
      const s = `${w ?? ''}`
      if (/\s/.test(s) || s.length === 0) {
        return `"${escapedoublequoted(s)}"`
      }
      return s
    })
    .join(' ')
}

function memoryinspecteditboardlines(player: string): string[] {
  const playerboard = memoryreadplayerboard(player)
  if (!ispresent(playerboard)) {
    return []
  }
  const editboard = memoryreadeditboard(player)
  const lines: string[] = []
  if (editboard !== 'over') {
    const over = memoryreadoverboard(playerboard)
    if (ispresent(over)) {
      lines.push(
        zsszedlinklinechip(
          'batch',
          'editboard:over',
          `inspect over: ${over.name}`,
        ),
      )
    }
  }
  if (editboard !== 'mid') {
    lines.push(
      zsszedlinklinechip(
        'batch',
        'editboard:mid',
        `inspect mid: ${playerboard.name}`,
      ),
    )
  }
  if (editboard !== 'under') {
    const under = memoryreadunderboard(playerboard)
    if (ispresent(under)) {
      lines.push(
        zsszedlinklinechip(
          'batch',
          'editboard:under',
          `inspect under: ${under.name}`,
        ),
      )
    }
  }
  return lines
}

export function memoryinspectboardlines(
  player: string,
  board: string,
): string[] {
  const boardcodepage = memoryreadcodepage(
    memoryreadbooklist(),
    board,
    CODE_PAGE_TYPE.BOARD,
  )
  const boardname = memoryreadcodepagename(boardcodepage)
  return [
    zsszedlinklinechip(
      'batch',
      `pageopen:${board}`,
      `edit $blue[board] $white${boardname}`,
    ),
    zsszedlinklinechip(
      'batch',
      `istargetless copyit ${board}`,
      `board id ${board}`,
    ),
    ...memoryinspecteditboardlines(player),
  ]
}

export function memoryinspectloaderlines(p1: PT, p2: PT): string[] {
  const loaders = memoryloadermatches('text', 'gadget:action')
  if (!loaders.length) {
    return []
  }
  const area = ptstoarea(p1, p2)
  const lines = []
  for (let i = 0; i < loaders.length; ++i) {
    const codepage = loaders[i]
    const name = memoryreadcodepagename(codepage)
    lines.push(
      zsszedlinklinechip(
        'gadget',
        `action "" ${codepage.id} ${area}`,
        `run ${name}`,
      ),
    )
  }
  return lines
}

const elementhyperlinktypes = [
  'rn',
  'range',
  'sl',
  'select',
  'nm',
  'number',
  'tx',
  'text',
  'dir',
  'zssedit',
  'charedit',
  'coloredit',
  'bgedit',
]

type ELEMENT_HYPERLINK_CONTEXT = {
  board: string
  elementbyid?: string
  elementbyindex?: number
  elementsbypoints?: PT[]
}

const elementhyperlinkcontext: ELEMENT_HYPERLINK_CONTEXT = {
  board: '',
}

function registerhyperlinksforelementgetvalue(typ: string, name: string) {
  const maybeboard = memoryreadboardbyaddress(elementhyperlinkcontext.board)
  let element: MAYBE<BOARD_ELEMENT>
  if (elementhyperlinkcontext.elementbyid) {
    element = memoryreadelement(
      maybeboard,
      elementhyperlinkcontext.elementbyid,
      READ_LAYER.OBJECT,
    )
  } else if (isnumber(elementhyperlinkcontext.elementbyindex)) {
    const pt = indextopt(elementhyperlinkcontext.elementbyindex, BOARD_WIDTH)
    element = memoryreadelement(maybeboard, pt, READ_LAYER.ANY)
  } else if (isarray(elementhyperlinkcontext.elementsbypoints)) {
    const [first] = elementhyperlinkcontext.elementsbypoints
    if (ispt(first)) {
      element = memoryreadelement(maybeboard, first, READ_LAYER.ANY)
    }
  }
  // get falls back to kind data
  const kind = element?.kinddata
  const maybevalue =
    element?.[name as keyof BOARD_ELEMENT] ??
    kind?.[name as keyof BOARD_ELEMENT]
  switch (typ) {
    case 'rn':
    case 'range':
    case 'sl':
    case 'select':
    case 'nm':
    case 'number':
    case 'bgedit':
    case 'charedit':
    case 'coloredit':
      switch (name) {
        case 'group':
          return isstring(maybevalue)
            ? parseInt(maybevalue.replace('group', ''))
            : 0
        case 'cycle':
          return maptonumber(maybevalue, CYCLE_DEFAULT)
        case 'collision':
          return maptonumber(maybevalue, COLLISION.ISWALK)
        case 'p1':
        case 'p2':
        case 'p3':
        case 'p4':
        case 'p5':
        case 'p6':
        case 'p7':
        case 'p8':
        case 'p9':
        case 'p10':
        case 'p11':
        case 'p12':
        case 'p13':
        case 'p14':
        case 'p15':
        case 'p16':
        case 'p17':
        case 'p18':
        case 'p19':
        case 'p20':
        case 'item':
        case 'pushable':
        case 'breakable':
        default:
          // update to return stat default value
          return maptonumber(maybevalue, 0)
      }
    case 'tx':
    case 'text':
    case 'zssedit':
      return maptostring(maybevalue)
    case 'dir':
      switch (name) {
        case 'step':
          return memorycardinaldirfromdelta(
            element?.stepx ?? kind?.stepx ?? 0,
            element?.stepy ?? kind?.stepy ?? 0,
          )
        case 'shoot':
          return memorycardinaldirfromdelta(
            element?.shootx ?? kind?.shootx ?? 0,
            element?.shooty ?? kind?.shooty ?? 0,
          )
        default:
          return memoryclampdireditcardinal(maybevalue)
      }
  }
  return 0
}

function registerhyperlinksforelementsetvalue(
  typ: string,
  name: string,
  value: WORD,
) {
  const maybeboard = memoryreadboardbyaddress(elementhyperlinkcontext.board)
  const elements: MAYBE<BOARD_ELEMENT>[] = []
  if (elementhyperlinkcontext.elementbyid) {
    elements.push(
      memoryreadelement(
        maybeboard,
        elementhyperlinkcontext.elementbyid,
        READ_LAYER.OBJECT,
      ),
    )
  } else if (isnumber(elementhyperlinkcontext.elementbyindex)) {
    const pt = indextopt(elementhyperlinkcontext.elementbyindex, BOARD_WIDTH)
    elements.push(memoryreadelement(maybeboard, pt, READ_LAYER.ANY))
  } else if (isarray(elementhyperlinkcontext.elementsbypoints)) {
    for (const pt of elementhyperlinkcontext.elementsbypoints) {
      if (ispt(pt)) {
        elements.push(memoryreadelement(maybeboard, pt, READ_LAYER.ANY))
      }
    }
  }
  switch (name) {
    case 'group':
      if (isnumber(value)) {
        for (const element of elements) {
          if (ispresent(element)) {
            element.group = `group${value}`
          }
        }
      }
      break
    default:
      switch (typ) {
        case 'rn':
        case 'range':
        case 'sl':
        case 'select':
        case 'nm':
        case 'number':
        case 'bgedit':
        case 'charedit':
        case 'coloredit': {
          const withvalue = maptonumber(value, 0)
          for (const element of elements) {
            if (ispresent(element)) {
              element[name as keyof BOARD_ELEMENT] = withvalue
            }
          }
          const editedboard = memoryreadboardbyaddress(
            elementhyperlinkcontext.board,
          )
          if (ispresent(editedboard)) {
            editedboard.drawneedfull = true
          }
          break
        }
        case 'tx':
        case 'text':
        case 'zssedit': {
          const withvalue = maptostring(value)
          for (const element of elements) {
            if (ispresent(element)) {
              element[name as keyof BOARD_ELEMENT] = withvalue
            }
          }
          break
        }
        case 'dir': {
          const cardinal = memoryclampdireditcardinal(value)
          if (name === 'step' || name === 'shoot') {
            const writex = name === 'step' ? 'stepx' : 'shootx'
            const writey = name === 'step' ? 'stepy' : 'shooty'
            for (const element of elements) {
              if (ispresent(element)) {
                memorywritedeltadirstat(
                  maybeboard,
                  element,
                  [cardinal],
                  writex,
                  writey,
                )
              }
            }
            if (ispresent(maybeboard)) {
              maybeboard.drawneedfull = true
            }
          } else {
            for (const element of elements) {
              if (ispresent(element)) {
                element[name as keyof BOARD_ELEMENT] = cardinal
              }
            }
          }
          break
        }
      }
      break
  }
}

function registerhyperlinksforelement(
  chip: string,
  context: ELEMENT_HYPERLINK_CONTEXT,
) {
  const keep = Object.keys(context)
  const validate = Object.keys(elementhyperlinkcontext)
  // copy new context
  Object.assign(elementhyperlinkcontext, context)
  // remove unused keys
  for (const key of validate) {
    if (!keep.includes(key)) {
      delete elementhyperlinkcontext[key as keyof ELEMENT_HYPERLINK_CONTEXT]
    }
  }
  // remove any shared bridges that are no longer needed
  registerhyperlinksharedcleanup()
  // drop stale modem values for this chip so worker apply can init from get()
  modemdeletekeyswithprefix(`${NAME(chip)}:`)
  // register new shared bridges
  for (const type of elementhyperlinktypes) {
    const shared = resolvehyperlinksharedbridge(chip, type)
    if (ispresent(shared)) {
      continue
    }
    registerhyperlinksharedbridge(
      chip,
      type,
      registerhyperlinksforelementgetvalue,
      registerhyperlinksforelementsetvalue,
    )
  }
}

function memoryinspectclipboardlines(
  area: string,
  showpaste: boolean,
): string[] {
  const lines = [
    zsszedlinklinechip(
      'batch',
      `copy:${area} hk 1 " 1 " next`,
      'copy elements',
    ),
    zsszedlinklinechip('batch', `cut:${area} hk 2 " 2 " next`, 'cut elements'),
  ]
  if (showpaste) {
    lines.push(
      zsszedlinklinechip(
        'batch',
        `paste:${area} hk 3 " 3 " next`,
        'paste elements',
      ),
    )
  }
  return lines
}

export async function memoryinspect(player: string, p1: PT, p2: PT) {
  const mainbook = memoryensuremainbook()
  const showpaste = await memoryhassecretheap()
  if (!ispresent(mainbook)) {
    return
  }

  const board = memoryreadgadgetboard(player)
  if (!ispresent(board)) {
    return
  }

  // ensure named index
  memoryinitboard(board)

  // one element, or many ?
  if (p1.x === p2.x && p1.y === p2.y) {
    const element = memoryreadelement(board, p1, READ_LAYER.ANYGHOST)
    const codepage = memoryreadelementcodepage(mainbook, element)
    // found element def
    if (ispresent(element) && ispresent(codepage)) {
      memoryinspectelement(
        player,
        board,
        codepage,
        element,
        p1,
        memoryboardelementisobject(element),
        showpaste,
      )
      return
    }
    if (!element?.kind) {
      const area = ptstoarea(p1, p2)
      const emptylines = [
        `empty: ${p1.x}, ${p1.y}`,
        DIVIDER,
        ...memoryinspectclipboardlines(area, showpaste),
        zsszedlinklinechip(
          'empty',
          `copycoords:${p1.x},${p1.y} hk 5 " 5 "`,
          'copy coords',
        ),
        ...memoryinspectloaderlines(p1, p2),
        ...memoryinspectboardlines(player, board.id),
      ]
      scrollwritelines(player, 'inspect', zsstexttape(emptylines), 'refscroll')
      return
    }
  } else {
    memoryinspectarea(player, p1, p2, showpaste)
    return
  }
}

export function memoryinspectarea(
  player: string,
  p1: PT,
  p2: PT,
  memoryhassecretheap: boolean,
) {
  const mainbook = memoryensuremainbook()
  if (!ispresent(mainbook)) {
    return
  }

  const board = memoryreadgadgetboard(player)
  if (!ispresent(board)) {
    return
  }

  const area = ptstoarea(p1, p2)
  const groupchip = `groups:${area}`
  registerhyperlinksforelement(groupchip, {
    board: board.id,
    elementsbypoints: rectpoints(p1.x, p1.y, p2.x, p2.y),
  })

  const grouptokens = [
    'group',
    'select',
    'none',
    '0',
    ...range(1, 127)
      .map((i) => [`group${i}`, `${i}`])
      .flat(),
  ]
  const groupline = zsszedlinkline(grouptokens.join(' '), 'group')

  const lines: string[] = [
    `selected: ${p1.x},${p1.y} - ${p2.x},${p2.y}`,
    DIVIDER,
    ...memoryinspectclipboardlines(area, memoryhassecretheap),
  ]
  lines.push(
    zsszedlinklinechip('batch', `copycoords:${area} hk 5 " 5 "`, 'copy coords'),
  )
  if (memoryhassecretheap) {
    lines.push(
      zsszedlinklinechip(
        'batch',
        `style:${area} hk s " S " next`,
        'style transfer',
      ),
    )
  }
  lines.push(
    zsszedlinklinechip(
      'batch',
      `remix:${area} hk r " R " next`,
      'remix coords',
    ),
    DIVIDER,
    zsszedlinkline('char charedit', 'set chars:'),
    zsszedlinkline('color coloredit', 'set colors:'),
    zsszedlinkline('bg bgedit', 'set bgs:'),
    zsszedlinklinechip('batch', `empty:${area} hk 0 " 0 " next`, 'make empty'),
    DIVIDER,
    groupline,
    ...memoryinspectloaderlines(p1, p2),
  )

  const x1 = Math.min(p1.x, p2.x)
  const y1 = Math.min(p1.y, p2.y)
  const x2 = Math.max(p1.x, p2.x)
  const y2 = Math.max(p1.y, p2.y)
  const ids = new Set<string>()
  for (let y = y1; y <= y2; ++y) {
    for (let x = x1; x <= x2; ++x) {
      const element = memoryreadelement(board, { x, y }, READ_LAYER.ANY)
      const codepage = memoryreadelementcodepage(mainbook, element)
      if (ispresent(codepage) && !ids.has(codepage.id)) {
        ids.add(codepage.id)
        const name = memoryreadcodepagename(codepage)
        const type = memoryreadcodepagetypeasstring(codepage)
        const prefix = memorycodepagetoprefix(codepage)
        lines.push(
          zsszedlinklinechip(
            'batch',
            `pageopen:${codepage.id}`,
            `edit $blue[${type}] ${prefix}$white${name}${codepagepicksuffix(codepage)}`,
          ),
        )
      }
    }
  }

  lines.push(...memoryinspectboardlines(player, board.id))

  scrollwritelines(player, 'inspect', zsstexttape(lines), groupchip)
}

export function memoryinspectcommand(path: string, player: string) {
  const mainbook = memoryreadmainbook()
  if (!ispresent(mainbook)) {
    return
  }
  const board = memoryreadgadgetboard(player)
  if (!ispresent(board)) {
    return
  }
  const inspect = parsetarget(path)
  const element = memoryreadelement(board, inspect.target, READ_LAYER.ANY)
  if (!ispresent(element)) {
    return
  }
  switch (inspect.path) {
    case 'copycoords':
      registercopy(SOFTWARE, player, [element.x ?? 0, element.y ?? 0].join(' '))
      break
    case 'empty':
      memorysafedeleteelement(board, element, mainbook.timestamp)
      break
    case 'code': {
      const booklist = memoryreadbooklist()
      let codepagebook: MAYBE<BOOK> = undefined
      for (let i = 0; i < booklist.length; ++i) {
        const maybebook = booklist[i]
        const codepage = memoryreadcodepage(
          maybebook,
          board.id,
          CODE_PAGE_TYPE.BOARD,
        )
        if (ispresent(codepage)) {
          codepagebook = maybebook
          break
        }
      }
      if (!ispresent(codepagebook)) {
        apierror(
          SOFTWARE,
          memoryreadoperator(),
          'inspect',
          `board ${board.id} not found in loaded books`,
        )
        break
      }
      const pagetype = 'object'
      const path = [board.id, element.id]
      modemwriteinitstring(
        vmcodeaddress(codepagebook.id, path),
        element.code ?? '',
      )
      vmclearscroll(SOFTWARE, player)
      const prefix = memoryelementtodisplayprefix(element)
      const title = `${prefix}$ONCLEAR$GREEN ${element.name ?? element.kind ?? '??'} - ${codepagebook.name}`
      registereditoropen(
        SOFTWARE,
        player,
        codepagebook.id,
        path,
        pagetype,
        title,
      )
      break
    }
    default:
      apierror(
        SOFTWARE,
        memoryreadoperator(),
        'inspect',
        'unknown inspect',
        inspect,
      )
      break
  }
}

export function memoryinspectelement(
  player: string,
  board: BOARD,
  codepage: CODE_PAGE,
  element: BOARD_ELEMENT,
  p1: PT,
  isobject: boolean,
  showpaste: boolean,
) {
  const mainbook = memoryensuremainbook()
  if (!ispresent(mainbook)) {
    return
  }

  const chip = chipfromelement(board, element)
  registerhyperlinksforelement(chip, {
    board: board.id,
    elementbyid: element.id,
    elementbyindex: memoryboardelementindex(board, element),
  })

  const stats = memoryreadcodepagestatdefaults(codepage)
  const targets = objectKeys(stats)

  const lines: string[] = []
  if (isobject) {
    lines.push(
      `object: ${element.name ?? element.kind ?? 'ERR'} ${p1.x}, ${p1.y} $white${element.id ?? ''}`,
    )
  } else {
    lines.push(`terrain: ${element.kind ?? 'ERR'} ${p1.x}, ${p1.y}`)
  }
  if (isobject) {
    lines.push(`cycle: ${memoryreadelementstat(element, 'cycle')}`)
  }

  const collision = memoryreadelementstat(element, 'collision')
  switch (collision as COLLISION) {
    case COLLISION.ISWALK:
      lines.push(`collision: iswalk`)
      break
    case COLLISION.ISSWIM:
      lines.push(`collision: isswim`)
      break
    case COLLISION.ISSOLID:
      lines.push(`collision: issolid`)
      break
    case COLLISION.ISBULLET:
      lines.push(`collision: isbullet`)
      break
    case COLLISION.ISGHOST:
      lines.push(`collision: isghost`)
      break
  }

  if (isobject) {
    lines.push(
      `ispushable: ${memoryreadelementstat(element, 'pushable') ? `yes` : `no`}`,
    )
  }
  lines.push(
    `isbreakable: ${
      memoryreadelementstat(element, 'breakable') ? `yes` : `no`
    }`,
  )

  lines.push(DIVIDER)

  for (let i = 0; i < targets.length; ++i) {
    const target = targets[i]
    switch (target) {
      case 'char':
      case 'cycle':
      case 'color':
      case 'bg':
      case 'group':
      case 'collision':
      case 'pushable':
      case 'breakable':
        break
      default:
        if (isarray(stats[target])) {
          // @p3 text  →  stats.p3 = ['text', '']  →  !p3 text;p3
          const [type, label, ...args] = stats[target]
          if (isstring(type)) {
            const linklabel =
              isstring(label) && label.length > 0 ? label : target
            const words: WORD[] = [target, type, ...args]
            lines.push(
              zsszedlinkline(memoryinspectjoinlinkwords(words), linklabel),
            )
          }
        }
        break
    }
  }

  const area = ptstoarea(p1, p1)
  lines.push(...memoryinspectclipboardlines(area, showpaste))
  lines.push(
    zsszedlinkline(
      memoryinspectjoinlinkwords(['copycoords', 'hk', '5', ' 5 ']),
      'copy coords',
    ),
  )
  lines.push(DIVIDER)
  lines.push(
    zsszedlinkline(
      'char charedit',
      `char: ${element.char ?? element.kinddata?.char ?? 1}`,
    ),
  )
  lines.push(
    zsszedlinkline(
      'color coloredit',
      `color: ${element.color ?? element.kinddata?.color ?? 15}`,
    ),
  )
  lines.push(
    zsszedlinkline(
      'bg bgedit',
      `bg: ${element.bg ?? element.kinddata?.bg ?? 0}`,
    ),
  )
  // Match area inspect: open empty submenu (terrain/objects/both), not instant delete
  lines.push(
    zsszedlinklinechip('batch', `empty:${area} hk 0 " 0 " next`, 'make empty'),
  )
  lines.push(DIVIDER)

  const grouptokens = [
    'group',
    'select',
    'none',
    '0',
    ...range(1, 127)
      .map((i) => [`group${i}`, `${i}`])
      .flat(),
  ]
  lines.push(zsszedlinkline(grouptokens.join(' '), 'group'))
  lines.push(...memoryinspectloaderlines(p1, p1))
  if (ispresent(codepage)) {
    const name = memoryreadcodepagename(codepage)
    const type = memoryreadcodepagetypeasstring(codepage)
    const prefix = memorycodepagetoprefix(codepage)
    lines.push(
      zsszedlinklinechip(
        'batch',
        `pageopen:${codepage.id}`,
        `edit $blue[${type}] ${prefix}$white${name}${codepagepicksuffix(codepage)}`,
      ),
    )
  }
  lines.push(...memoryinspectboardlines(player, board.id))

  scrollwritelines(player, 'inspect', zsstexttape(lines), chip)
}

export function memoryinspectempty(
  player: string,
  p1: PT,
  p2: PT,
  mode: string,
) {
  const mainbook = memoryensuremainbook()
  if (!ispresent(mainbook)) {
    return
  }

  const board = memoryreadgadgetboard(player)
  if (!ispresent(board)) {
    return
  }

  switch (mode) {
    case 'emptyall': {
      for (let y = p1.y; y <= p2.y; ++y) {
        for (let x = p1.x; x <= p2.x; ++x) {
          const maybeobject = memoryreadelement(board, { x, y }, READ_LAYER.ANY)
          if (maybeobject?.category === CATEGORY.ISOBJECT) {
            memorysafedeleteelement(board, maybeobject, mainbook.timestamp)
          }
          memorywriteterrain(board, { x, y })
        }
      }
      break
    }
    case 'emptyobjects': {
      for (let y = p1.y; y <= p2.y; ++y) {
        for (let x = p1.x; x <= p2.x; ++x) {
          const maybeobject = memoryreadelement(
            board,
            { x, y },
            READ_LAYER.OBJECTGHOST,
          )
          if (maybeobject?.category === CATEGORY.ISOBJECT) {
            memorysafedeleteelement(board, maybeobject, mainbook.timestamp)
          }
        }
      }
      break
    }
    case 'emptyterrain': {
      for (let y = p1.y; y <= p2.y; ++y) {
        for (let x = p1.x; x <= p2.x; ++x) {
          memorywriteterrain(board, { x, y })
        }
      }
      break
    }
  }
}

export function memoryinspectemptymenu(player: string, p1: PT, p2: PT) {
  const mainbook = memoryensuremainbook()
  if (!ispresent(mainbook)) {
    return
  }

  const board = memoryreadgadgetboard(player)
  if (!ispresent(board)) {
    return
  }

  const area = ptstoarea(p1, p2)
  const lines = [
    `selected: ${p1.x},${p1.y} - ${p2.x},${p2.y}`,
    DIVIDER,
    zsszedlinklinechip(
      'batch',
      `emptyall:${area} hk 1 " 1 "`,
      'clear terrain & objects',
    ),
    zsszedlinklinechip(
      'batch',
      `emptyobjects:${area} hk 2 " 2 "`,
      'clear objects',
    ),
    zsszedlinklinechip(
      'batch',
      `emptyterrain:${area} hk 3 " 3 "`,
      'clear terrain',
    ),
  ]
  scrollwritelines(player, 'empty', zsstexttape(lines), 'batch')
}
