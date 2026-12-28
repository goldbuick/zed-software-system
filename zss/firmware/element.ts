import { CHIP } from 'zss/chip'
import {
  apilog,
  registerstickysession,
  registerstickyuser,
  registerstickyvoice,
  vmlogout,
} from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { chattextcontainsslur } from 'zss/feature/slurfilter'
import { createfirmware } from 'zss/firmware'
import { EXPR_COMPLETE_LISTS } from 'zss/firmware/autocompleteconstants'
import {
  INPUT_FLAG_NAMES,
  type PLAYER_INPUT_FLAGS,
  applyinputqueue,
} from 'zss/firmware/elementinput'
import { regexcaptures } from 'zss/firmware/regexcaptures'
import { pick } from 'zss/mapping/array'
import { clamp } from 'zss/mapping/number'
import {
  MAYBE,
  isarray,
  isnumber,
  ispresent,
  isstring,
} from 'zss/mapping/types'
import { maptonumber, maptostring } from 'zss/mapping/value'
import {
  READ_LAYER,
  memorylistelement,
  memoryreadelement,
} from 'zss/memory/boardaccess'
import { memoryevaldir } from 'zss/memory/boarddirection'
import { memoryelementdrawreadid } from 'zss/memory/boarddrawtickqueue'
import {
  memoryapplyboardelementcolor,
  memoryboardelementisobject,
} from 'zss/memory/boardelement'
import { memorysafedeleteelement } from 'zss/memory/boardlifecycle'
import {
  memorydeleteboardobjectnamedlookup,
  memorywriteboardnamed,
} from 'zss/memory/boardlookup'
import {
  memorymoveboardobject,
  memorymoveobject,
} from 'zss/memory/boardmovement'
import {
  memoryclearelementkinddata,
  memorymorphboardobject,
  memoryreadboardbyevaldir,
  memoryreadelementkind,
  memoryreadelementstat,
  memorywriteelementfromkind,
} from 'zss/memory/boards'
import {
  memoryreadelementdisplay,
  memoryreadflags,
} from 'zss/memory/bookoperations'
import { memorycodehaslabel } from 'zss/memory/codehaslabel'
import {
  memoryapplyelementstats,
  memoryreadcodepagestatsfromtext,
} from 'zss/memory/codepageoperations'
import { memorysendtoelement } from 'zss/memory/gamesend'
import {
  memoryclearlightstat,
  memoryparselightstatvalue,
  memoryreadlightpsetargs,
  memorywritelightstat,
} from 'zss/memory/lightstat'
import {
  memoryhaltchip,
  memoryruncodepage,
  memorytickonce,
} from 'zss/memory/runtime'
import { memoryreadoperator } from 'zss/memory/session'
import { memoryfindplayerforelement } from 'zss/memory/spatialqueries'
import { BOARD_ELEMENT } from 'zss/memory/types'
import { CATEGORY_CONSTS, isstrcategory } from 'zss/words/category'
import { collisionconsts, isstrcollision } from 'zss/words/collision'
import {
  isstrcolor,
  mapcolortostrcolor,
  mapstrcolortoattributes,
} from 'zss/words/color'
import { colorconsts } from 'zss/words/colorconsts'
import { DIR_CONSTS, isstrdir } from 'zss/words/dir'
import { STR_KIND } from 'zss/words/kind'
import { READ_CONTEXT, readargs, readargsuntilend } from 'zss/words/reader'
import {
  isremotestatname,
  mapremotestatname,
  resolveremotedir,
} from 'zss/words/remoteattr'
import { REMOTE_STAT_WORDS } from 'zss/words/remotestatwords'
import { parsesend } from 'zss/words/send'
import { ARG_TYPE, COLLISION, COLOR, NAME, PT, WORD } from 'zss/words/types'

/** Object-only self commands: fail loud on terrain once-shots. */
function firmwareneedsobject(chip: CHIP, command: string): boolean {
  if (memoryboardelementisobject(READ_CONTEXT.element)) {
    return false
  }
  chip.set('didfail', 1)
  apilog(SOFTWARE, READ_CONTEXT.elementfocus, `${command} needs an object`)
  return true
}

const STANDARD_STAT_NAMES = new Set([
  // display
  'char',
  'color',
  'bg',
  'displaychar',
  'displaycolor',
  'displaybg',
  'displayname',
  // interaction
  'item',
  'group',
  'party',
  'player',
  'pushable',
  'collision',
  'breakable',
  // config
  'p1',
  'p2',
  'p3',
  'p4',
  'p5',
  'p6',
  'p7',
  'p8',
  'p9',
  'p10',
  'p11',
  'p12',
  'p13',
  'p14',
  'p15',
  'p16',
  'p17',
  'p18',
  'p19',
  'p20',
  'cycle',
  'stepx',
  'stepy',
  'shootx',
  'shooty',
  'didfail',
  'light',
  'lightsteps',
  'lightx',
  'lighty',
  // run & with arg
  'arg',
])

function writeremotedeltadir(
  element: BOARD_ELEMENT,
  words: WORD[],
  valueindex: number,
  writex: 'stepx' | 'shootx',
  writey: 'stepy' | 'shooty',
) {
  const [ascaller] = readargs(words, valueindex, [ARG_TYPE.DIR])
  const dest = memoryevaldir(READ_CONTEXT.board, element, '', ascaller.dir, {
    x: element.x ?? 0,
    y: element.y ?? 0,
  })
  const x = element.x ?? 0
  const y = element.y ?? 0
  element[writex] = dest.destpt.x - x
  element[writey] = dest.destpt.y - y
}

function writeremoteattr(
  chip: CHIP,
  element: BOARD_ELEMENT,
  attr: string,
  words: WORD[],
  valueindex: number,
): 0 | 1 {
  const statname = mapremotestatname(attr)
  if (statname === 'step') {
    writeremotedeltadir(element, words, valueindex, 'stepx', 'stepy')
    chip.set('didfail', 0)
    return 0
  }
  if (statname === 'shoot') {
    writeremotedeltadir(element, words, valueindex, 'shootx', 'shooty')
    chip.set('didfail', 0)
    return 0
  }
  if (statname === 'light') {
    const { radius, dirwords, setdir } = memoryreadlightpsetargs(
      words,
      valueindex,
    )
    memorywritelightstat(READ_CONTEXT.board, element, radius, dirwords, setdir)
    chip.set('didfail', 0)
    return 0
  }
  if (!isremotestatname(statname)) {
    chip.set('didfail', 1)
    return 0
  }
  if (statname === 'x' || statname === 'y') {
    const [coord] = readargs(words, valueindex, [ARG_TYPE.NUMBER])
    const dest: PT = {
      x: statname === 'x' ? coord : (element.x ?? 0),
      y: statname === 'y' ? coord : (element.y ?? 0),
    }
    const moved = memorymoveobject(
      READ_CONTEXT.book,
      READ_CONTEXT.board,
      element,
      dest,
    )
    chip.set('didfail', moved ? 0 : 1)
    return 0
  }
  if (statname === 'color') {
    const [colorvalue] = readargs(words, valueindex, [ARG_TYPE.COLOR])
    if (ispresent(colorvalue)) {
      memoryapplyboardelementcolor(element, colorvalue)
      chip.set('didfail', 0)
    } else {
      chip.set('didfail', 1)
    }
    return 0
  }
  if (statname === 'bg') {
    const [value] = readargs(words, valueindex, [ARG_TYPE.ANY])
    if (isstrcolor(value)) {
      const { color, bg } = mapstrcolortoattributes(value)
      element.bg = color ?? bg ?? COLOR.PURPLE
      chip.set('didfail', 0)
    } else if (isnumber(value)) {
      element.bg = value
      chip.set('didfail', 0)
    } else {
      chip.set('didfail', 1)
    }
    return 0
  }
  const [value] = readargs(words, valueindex, [ARG_TYPE.ANY])
  if (statname === 'cycle' && isnumber(value)) {
    element.cycle = clamp(Math.round(value), 1, 255)
  } else {
    element[statname as keyof BOARD_ELEMENT] = value as never
  }
  chip.set('didfail', 0)
  return 0
}

function readinput(
  player: string,
  graphics: MAYBE<string>,
  facing: MAYBE<number>,
) {
  const flags = memoryreadflags(READ_CONTEXT.book, player) as PLAYER_INPUT_FLAGS
  return applyinputqueue(flags, graphics, facing)
}

function maptoconst(value: string) {
  const maybecategory = (CATEGORY_CONSTS as any)[value]
  if (ispresent(maybecategory)) {
    return maybecategory
  }
  const maybecollision = (collisionconsts as any)[value]
  if (ispresent(maybecollision)) {
    return maybecollision
  }
  const maybecolor = (colorconsts as any)[value]
  if (ispresent(maybecolor)) {
    return maybecolor
  }
  const maybedir = (DIR_CONSTS as any)[value]
  if (ispresent(maybedir)) {
    return maybedir
  }
  return undefined
}

function commandrun(chip: CHIP, words: WORD[], arg?: WORD): 0 | 1 {
  const send = parsesend(words)
  if (!ispresent(send.targetname)) {
    return 0
  }
  if (ispresent(arg)) {
    chip.set('arg', arg)
  }
  if (NAME(send.targetname) === 'self') {
    if (chip.haslabel(send.label)) {
      memoryruncodepage(READ_CONTEXT.element?.kind ?? '', send.label)
    } else {
      memoryruncodepage(send.label, '')
    }
  } else {
    memoryruncodepage(send.targetname, send.label)
  }
  return 0
}

function spreadarrayvalues(values: any[]): any[] {
  const flat: any[] = []
  for (let i = 0; i < values.length; ++i) {
    const value = values[i]
    if (
      isarray(value) &&
      !isstrdir(value) &&
      !isstrcategory(value) &&
      !isstrcollision(value) &&
      !isstrcolor(value)
    ) {
      flat.push(...value)
    } else {
      flat.push(value)
    }
  }
  return flat
}

function memorythudtickelement(element: BOARD_ELEMENT) {
  memoryreadelementkind(element)
  const code = `${element.kinddata?.code ?? ''}\n${element.code ?? ''}`
  if (code.trim() && memorycodehaslabel(code, 'thud')) {
    const chipid = `${memoryelementdrawreadid(element)}_thud`
    memorytickonce(
      READ_CONTEXT.book,
      READ_CONTEXT.board,
      READ_CONTEXT.element,
      code,
      chipid,
      'thud',
    )
  }
}

export const ELEMENT_FIRMWARE = createfirmware({
  get(chip, name) {
    // check consts first (data normalization)
    const maybeconst = maptoconst(name)
    if (ispresent(maybeconst)) {
      return [true, maybeconst]
    }

    // if we are reading from input AND are a player
    if (READ_CONTEXT.elementisplayer && INPUT_FLAG_NAMES.has(name)) {
      // we need to have the context to rotate the input
      const graphics = chip.get('graphics')
      const facing = chip.get('facing')
      // pull the next input
      const value = readinput(READ_CONTEXT.elementid, graphics, facing)[name]
      return [ispresent(value), value]
    }

    // find focused on player
    const focus = memoryfindplayerforelement(
      READ_CONTEXT.board,
      { x: READ_CONTEXT.element?.x ?? -1, y: READ_CONTEXT.element?.y ?? -1 },
      READ_CONTEXT.elementfocus,
    )

    // player id
    const playerid =
      focus?.id ?? READ_CONTEXT.elementfocus ?? memoryreadoperator()

    // sender info
    const maybesender = READ_CONTEXT.element?.sender
    const sender = memoryreadelement(
      READ_CONTEXT.board,
      isstring(maybesender) ? maybesender : '',
      READ_LAYER.ANY,
    )

    // read stat
    switch (name) {
      // player-flag display prefs (no board fallback)
      case 'camera':
      case 'graphics': {
        const value = memoryreadflags(READ_CONTEXT.book, playerid)[name]
        return [true, ispresent(value) ? value : '']
      }
      case 'facing': {
        // read player flag
        const value = memoryreadflags(READ_CONTEXT.book, playerid)[name]
        return [
          true,
          ispresent(value)
            ? // player flags checked first
              value
            : // fallback to board
              (READ_CONTEXT.board?.facing ?? 0),
        ]
      }
      // writable
      case 'isdark':
        return [true, READ_CONTEXT.board?.isdark ? 1 : 0]
      case 'startx':
        return [true, READ_CONTEXT.board?.startx ?? 0]
      case 'starty':
        return [true, READ_CONTEXT.board?.starty ?? 0]
      // board displayed over/under this one
      case 'over':
        return [true, READ_CONTEXT.board?.over ?? '']
      case 'under':
        return [true, READ_CONTEXT.board?.under ?? '']
      case 'palette':
        return [true, READ_CONTEXT.board?.palette ?? '']
      case 'charset':
        return [true, READ_CONTEXT.board?.charset ?? '']
      // common stats
      case 'exitnorth':
        return [true, READ_CONTEXT.board?.exitnorth ?? '']
      case 'exitsouth':
        return [true, READ_CONTEXT.board?.exitsouth ?? '']
      case 'exitwest':
        return [true, READ_CONTEXT.board?.exitwest ?? '']
      case 'exiteast':
        return [true, READ_CONTEXT.board?.exiteast ?? '']
      case 'timelimit':
        return [true, READ_CONTEXT.board?.timelimit ?? 0]
      case 'restartonzap':
        return [true, READ_CONTEXT.board?.restartonzap ?? 0]
      case 'maxplayershots':
        return [true, READ_CONTEXT.board?.maxplayershots ?? 0]
      case 'b1':
        return [true, READ_CONTEXT.board?.b1 ?? 0]
      case 'b2':
        return [true, READ_CONTEXT.board?.b2 ?? 0]
      case 'b3':
        return [true, READ_CONTEXT.board?.b3 ?? 0]
      case 'b4':
        return [true, READ_CONTEXT.board?.b4 ?? 0]
      case 'b5':
        return [true, READ_CONTEXT.board?.b5 ?? 0]
      case 'b6':
        return [true, READ_CONTEXT.board?.b6 ?? 0]
      case 'b7':
        return [true, READ_CONTEXT.board?.b7 ?? 0]
      case 'b8':
        return [true, READ_CONTEXT.board?.b8 ?? 0]
      case 'b9':
        return [true, READ_CONTEXT.board?.b9 ?? 0]
      case 'b10':
        return [true, READ_CONTEXT.board?.b10 ?? 0]
      // read only
      case 'currenttick':
        return [true, READ_CONTEXT.timestamp]
      case 'boardid':
        return [true, READ_CONTEXT.board?.id ?? '']
      // env stats
      case 'playerid':
        return [true, playerid]
      case 'playerx':
        return [true, focus?.x ?? -1]
      case 'playery':
        return [true, focus?.y ?? -1]
      // object only
      case 'thisid':
        return [true, READ_CONTEXT.element?.id ?? '']
      case 'thisx':
        return [true, READ_CONTEXT.element?.x ?? -1]
      case 'thisy':
        return [true, READ_CONTEXT.element?.y ?? -1]
      case 'kind':
        return [true, READ_CONTEXT.element?.kind ?? '']
      case 'senderid':
        return [true, sender?.id ?? '']
      case 'senderx':
        return [true, sender?.x ?? -1]
      case 'sendery':
        return [true, sender?.y ?? -1]
      default: {
        // return result
        if (name === 'light') {
          const maybevalue = memoryreadelementstat(
            READ_CONTEXT.element,
            'lightsteps',
          )
          return [true, maybevalue ?? 0]
        }
        if (STANDARD_STAT_NAMES.has(name)) {
          const maybevalue = memoryreadelementstat(
            READ_CONTEXT.element,
            name as keyof BOARD_ELEMENT,
          )
          return [true, maybevalue ?? 0] // fallback to zero as default value from a stat
        }
        break
      }
    }

    // A stat holding an object id compares as that id while the object
    // remains on the board. Keys of board.objects are those ids.
    const boardobjects = READ_CONTEXT.board?.objects
    if (name && ispresent(boardobjects?.[name])) {
      return [true, name]
    }

    // fallback to player flags
    // read value
    const value = memoryreadflags(READ_CONTEXT.book, playerid)[name]
    return [ispresent(value), value]
  },
  set(_, name, value) {
    // check player's flags
    const focuspt = {
      x: READ_CONTEXT.element?.x ?? -1,
      y: READ_CONTEXT.element?.y ?? -1,
    }
    // >>> this <<< uses focus
    const focus = memoryfindplayerforelement(
      READ_CONTEXT.board,
      focuspt,
      READ_CONTEXT.elementfocus,
    )
    const player = focus?.id ?? READ_CONTEXT.elementfocus

    // write stat
    switch (name) {
      // board stats
      // pass-through to player flag
      case 'camera':
      case 'graphics':
        break
      case 'facing':
        // constrain facing to 360 degrees
        value = ((value % 360) + 360) % 360
        break
      // writable
      case 'isdark':
        if (ispresent(READ_CONTEXT.board)) {
          READ_CONTEXT.board.isdark = value ? 1 : 0
          return [true, READ_CONTEXT.board.isdark]
        }
        break
      case 'startx':
        if (ispresent(READ_CONTEXT.board)) {
          READ_CONTEXT.board.startx = maptonumber(value, 0)
          return [true, READ_CONTEXT.board.startx]
        }
        break
      case 'starty':
        if (ispresent(READ_CONTEXT.board)) {
          READ_CONTEXT.board.starty = maptonumber(value, 0)
          return [true, READ_CONTEXT.board.starty]
        }
        break
      // board displayed over/under this one
      case 'over':
        if (ispresent(READ_CONTEXT.board)) {
          const valuestr = maptostring(value)
          // reset lookup
          if (READ_CONTEXT.board.over !== valuestr) {
            READ_CONTEXT.board.overboard = undefined
          }
          READ_CONTEXT.board.over = valuestr
          return [true, valuestr]
        }
        break
      case 'under':
        if (ispresent(READ_CONTEXT.board)) {
          const valuestr = maptostring(value)
          // reset lookup
          if (READ_CONTEXT.board.under !== valuestr) {
            READ_CONTEXT.board.underboard = undefined
          }
          READ_CONTEXT.board.under = valuestr
          return [true, valuestr]
        }
        break
      case 'palette':
        if (ispresent(READ_CONTEXT.board)) {
          const valuestr = maptostring(value)
          // reset lookup
          if (READ_CONTEXT.board.palette !== valuestr) {
            READ_CONTEXT.board.palettepage = undefined
          }
          READ_CONTEXT.board.palette = valuestr
          return [true, valuestr]
        }
        break
      case 'charset':
        if (ispresent(READ_CONTEXT.board)) {
          const valuestr = maptostring(value)
          // reset lookup
          if (READ_CONTEXT.board.charset !== valuestr) {
            READ_CONTEXT.board.charsetpage = undefined
          }
          READ_CONTEXT.board.charset = valuestr
          return [true, valuestr]
        }
        break
      // common stats
      case 'exitnorth':
        if (ispresent(READ_CONTEXT.board)) {
          const valuestr = maptostring(value)
          if (READ_CONTEXT.board.exitnorth !== valuestr) {
            READ_CONTEXT.board.exitnorthboard = undefined
          }
          READ_CONTEXT.board.exitnorth = valuestr
          return [true, valuestr]
        }
        break
      case 'exitsouth':
        if (ispresent(READ_CONTEXT.board)) {
          const valuestr = maptostring(value)
          if (READ_CONTEXT.board.exitsouth !== valuestr) {
            READ_CONTEXT.board.exitsouthboard = undefined
          }
          READ_CONTEXT.board.exitsouth = valuestr
          return [true, valuestr]
        }
        break
      case 'exitwest':
        if (ispresent(READ_CONTEXT.board)) {
          const valuestr = maptostring(value)
          if (READ_CONTEXT.board.exitwest !== valuestr) {
            READ_CONTEXT.board.exitwestboard = undefined
          }
          READ_CONTEXT.board.exitwest = valuestr
          return [true, valuestr]
        }
        break
      case 'exiteast':
        if (ispresent(READ_CONTEXT.board)) {
          const valuestr = maptostring(value)
          if (READ_CONTEXT.board.exiteast !== valuestr) {
            READ_CONTEXT.board.exiteastboard = undefined
          }
          READ_CONTEXT.board.exiteast = valuestr
          return [true, valuestr]
        }
        break
      case 'timelimit':
        if (ispresent(READ_CONTEXT.board)) {
          return [true, (READ_CONTEXT.board.timelimit = maptonumber(value, 0))]
        }
        break
      case 'restartonzap':
        if (ispresent(READ_CONTEXT.board)) {
          return [true, (READ_CONTEXT.board.restartonzap = value ? 1 : 0)]
        }
        break
      case 'maxplayershots':
        if (ispresent(READ_CONTEXT.board)) {
          return [
            true,
            (READ_CONTEXT.board.maxplayershots = maptonumber(value, 0)),
          ]
        }
        break
      case 'b1':
        if (ispresent(READ_CONTEXT.board)) {
          return [true, (READ_CONTEXT.board.b1 = value)]
        }
        break
      case 'b2':
        if (ispresent(READ_CONTEXT.board)) {
          return [true, (READ_CONTEXT.board.b2 = value)]
        }
        break
      case 'b3':
        if (ispresent(READ_CONTEXT.board)) {
          return [true, (READ_CONTEXT.board.b3 = value)]
        }
        break
      case 'b4':
        if (ispresent(READ_CONTEXT.board)) {
          return [true, (READ_CONTEXT.board.b4 = value)]
        }
        break
      case 'b5':
        if (ispresent(READ_CONTEXT.board)) {
          return [true, (READ_CONTEXT.board.b5 = value)]
        }
        break
      case 'b6':
        if (ispresent(READ_CONTEXT.board)) {
          return [true, (READ_CONTEXT.board.b6 = value)]
        }
        break
      case 'b7':
        if (ispresent(READ_CONTEXT.board)) {
          return [true, (READ_CONTEXT.board.b7 = value)]
        }
        break
      case 'b8':
        if (ispresent(READ_CONTEXT.board)) {
          return [true, (READ_CONTEXT.board.b8 = value)]
        }
        break
      case 'b9':
        if (ispresent(READ_CONTEXT.board)) {
          return [true, (READ_CONTEXT.board.b9 = value)]
        }
        break
      case 'b10':
        if (ispresent(READ_CONTEXT.board)) {
          return [true, (READ_CONTEXT.board.b10 = value)]
        }
        break
      // read only
      // env stats
      case 'currenttick':
      case 'boardid':
        return [true, value] // readonly
      case 'playerid':
      case 'playerx':
      case 'playery':
        return [true, value] // readonly
      // object only
      case 'thisid':
      case 'thisx':
      case 'thisy':
        return [true, value] // readonly
      // sender info
      case 'senderid':
        if (ispresent(READ_CONTEXT.element)) {
          // yes this means you can write #set senderid <something>
          READ_CONTEXT.element.sender = value
        }
        return [true, value]
      case 'senderx':
      case 'sendery':
        return [true, value] // readonly
      default: {
        // we have to check the object's stats first
        if (name === 'light' && ispresent(READ_CONTEXT.element)) {
          if (value === 0 || value === '0') {
            memoryclearlightstat(READ_CONTEXT.element)
            return [true, 0]
          }
          const parsed = memoryparselightstatvalue(value)
          if (ispresent(parsed)) {
            // number-only: leave cone; string with dir tokens: set cone
            const setdir = parsed.dirwords.length > 0
            memorywritelightstat(
              READ_CONTEXT.board,
              READ_CONTEXT.element,
              parsed.radius,
              parsed.dirwords,
              setdir,
            )
            return [true, parsed.radius]
          }
          return [true, value]
        }
        if (STANDARD_STAT_NAMES.has(name)) {
          if (ispresent(READ_CONTEXT.element)) {
            switch (name) {
              case 'color':
                if (isstrcolor(value)) {
                  const { color, bg } = mapstrcolortoattributes(value)
                  if (ispresent(color)) {
                    READ_CONTEXT.element.color = color
                  }
                  if (ispresent(bg)) {
                    READ_CONTEXT.element.bg = bg
                  }
                } else if (isnumber(value)) {
                  READ_CONTEXT.element.color = value
                } else {
                  // error ?
                }
                break
              case 'bg':
                if (isstrcolor(value)) {
                  const { color, bg } = mapstrcolortoattributes(value)
                  READ_CONTEXT.element.bg = color ?? bg ?? COLOR.PURPLE
                } else if (isnumber(value)) {
                  READ_CONTEXT.element.bg = value
                } else {
                  // error ?
                }
                break
              case 'displaycolor':
                if (isstrcolor(value)) {
                  const { color, bg } = mapstrcolortoattributes(value)
                  if (ispresent(color)) {
                    READ_CONTEXT.element.displaycolor = color
                  }
                  if (ispresent(bg)) {
                    READ_CONTEXT.element.displaybg = bg
                  }
                } else if (isnumber(value)) {
                  READ_CONTEXT.element.displaycolor = value
                } else {
                  // error ?
                }
                break
              case 'displaybg': {
                if (isstrcolor(value)) {
                  const { color, bg } = mapstrcolortoattributes(value)
                  READ_CONTEXT.element.displaybg = color ?? bg ?? COLOR.PURPLE
                } else if (isnumber(value)) {
                  READ_CONTEXT.element.displaybg = value
                } else {
                  // error ?
                }
                break
              }
              default:
                READ_CONTEXT.element[name as keyof BOARD_ELEMENT] = value
                break
            }
          }
          return [true, value]
        }
        break
      }
    }

    // fallback to player flags
    const flags = memoryreadflags(READ_CONTEXT.book, player)
    if (ispresent(flags)) {
      if (
        (name === 'user' || name === 'session') &&
        isstring(value) &&
        chattextcontainsslur(value)
      ) {
        return [true, flags[name]]
      }
      flags[name] = value
      // sticky flags persist on the local register tab, not the host sim
      switch (name) {
        case 'user': {
          if (isstring(value)) {
            registerstickyuser(SOFTWARE, player, value)
          }
          break
        }
        case 'voice': {
          if (isstring(value) || isnumber(value)) {
            registerstickyvoice(SOFTWARE, player, value)
          }
          break
        }
        case 'session': {
          if (isstring(value)) {
            registerstickysession(SOFTWARE, player, value)
          }
          break
        }
      }
      return [true, value]
    }

    // notfound
    return [false, value]
  },
  aftertick(chip) {
    // walk after the program
    if (
      !READ_CONTEXT.element?.removed &&
      ispresent(READ_CONTEXT.element?.x) &&
      ispresent(READ_CONTEXT.element.y) &&
      ispresent(READ_CONTEXT.element.stepx) &&
      ispresent(READ_CONTEXT.element.stepy) &&
      (READ_CONTEXT.element.stepx || READ_CONTEXT.element.stepy)
    ) {
      const dest = {
        x: READ_CONTEXT.element.x + READ_CONTEXT.element.stepx,
        y: READ_CONTEXT.element.y + READ_CONTEXT.element.stepy,
      }
      if (
        !memorymoveobject(
          READ_CONTEXT.book,
          READ_CONTEXT.board,
          READ_CONTEXT.element,
          dest,
        )
      ) {
        // we failed to move, so we are blocked
        const blocked = memorymoveboardobject(
          READ_CONTEXT.board,
          READ_CONTEXT.element,
          dest,
        )
        memorysendtoelement(blocked, READ_CONTEXT.element, 'thud')
        // bullet :thud is run as a one-shot
        if (
          memoryreadelementstat(READ_CONTEXT.element, 'collision') ===
          COLLISION.ISBULLET
        ) {
          memorythudtickelement(READ_CONTEXT.element)
        }
      }
    }
    // are we player? and is our health number zero or below
    if (READ_CONTEXT.elementisplayer) {
      const health = chip.get('health')
      if (isnumber(health) && health <= 0) {
        // halt program
        chip.endofprogram()
        // signal outcome
        vmlogout(SOFTWARE, READ_CONTEXT.elementid)
        // immediately safedelete the element
        memorysafedeleteelement(
          READ_CONTEXT.board,
          READ_CONTEXT.element,
          READ_CONTEXT.timestamp,
        )
      }
    }
  },
})
  .command(
    'clear',
    [ARG_TYPE.NAME, 'variables (set to 0), or drop an array index'],
    (chip, words) => {
      if (isnumber(words[1])) {
        const [name, index] = readargs(words, 0, [
          ARG_TYPE.NAME,
          ARG_TYPE.NUMBER,
        ])
        if (words.length > 2) {
          chip.set('didfail', 1)
          return 0
        }
        if (!Number.isInteger(index) || index < 0) {
          chip.set('didfail', 1)
          return 0
        }
        const current = chip.get(name)
        if (!isarray(current)) {
          chip.set('didfail', 1)
          return 0
        }
        if (index >= current.length) {
          chip.set('didfail', 1)
          return 0
        }
        const next: any[] = []
        for (let i = 0; i < current.length; ++i) {
          if (i !== index) {
            next.push(current[i])
          }
        }
        chip.set(name, next)
        return 0
      }
      const [names] = readargsuntilend(words, 0, ARG_TYPE.NAME)
      for (let i = 0; i < names.length; ++i) {
        chip.set(names[i], 0)
      }
      return 0
    },
    { editor: ['variables'], lists: ['flags'] },
  )
  .command(
    'set',
    [ARG_TYPE.NAME, 'variable to value; multiple words joined with spaces'],
    (chip, words) => {
      const [name, ii] = readargs(words, 0, [ARG_TYPE.NAME])
      const [parts] = readargsuntilend(words, ii, ARG_TYPE.ANY)
      let value: any
      if (parts.length === 0) {
        value = 1
      } else if (parts.length === 1) {
        value = parts[0] ?? 1
      } else {
        value = parts.map(maptostring).join(' ')
      }
      chip.set(name, value)
      return 0
    },
    {
      editor: ['variables'],
      lists: ['flags', [...EXPR_COMPLETE_LISTS]],
      repeatlists: true,
    },
  )
  .command(
    'readstring',
    [
      ARG_TYPE.STRING,
      ARG_TYPE.NAME,
      'regex capture groups from a string into stats',
    ],
    (chip, words) => {
      const [haystack, pattern, ii] = readargs(words, 0, [
        ARG_TYPE.STRING,
        ARG_TYPE.NAME,
      ])
      regexcaptures(chip, haystack, pattern, words, ii)
      return 0
    },
    { lists: [undefined, ['stats', 'flags']] },
  )
  .command(
    'pset',
    [ARG_TYPE.DIR, ARG_TYPE.NAME, ARG_TYPE.ANY, 'attr on dir'],
    (chip, words) => {
      const [target, attrii] = resolveremotedir(words, 0)
      const [attr, valueii] = readargs(words, attrii, [ARG_TYPE.NAME])
      if (!ispresent(target)) {
        chip.set('didfail', 1)
        return 0
      }
      return writeremoteattr(chip, target, attr, words, valueii)
    },
    { byposition: [[], [...REMOTE_STAT_WORDS]] },
  )
  .command(
    'become',
    [ARG_TYPE.KIND, 'element into specified kind'],
    (chip, words) => {
      // read
      const [kind] = readargs(words, 0, [ARG_TYPE.KIND])

      // read current display
      const display = memoryreadelementdisplay(READ_CONTEXT.element)
      const [kindname, maybecolor] = kind

      const mergedstrcolor = [
        ...mapcolortostrcolor(display.color, display.bg),
        ...(maybecolor ?? []),
      ]
      const kindcolorcopy: STR_KIND = [kindname, mergedstrcolor]

      // make invisible
      memorydeleteboardobjectnamedlookup(
        READ_CONTEXT.board,
        READ_CONTEXT.element,
      )
      // nuke self
      if (
        memorysafedeleteelement(
          READ_CONTEXT.board,
          READ_CONTEXT.element,
          READ_CONTEXT.timestamp,
        )
      ) {
        const pt: PT = {
          x: READ_CONTEXT.element?.x ?? 0,
          y: READ_CONTEXT.element?.y ?? 0,
        }
        // write new element
        memorywriteelementfromkind(READ_CONTEXT.board, kindcolorcopy, pt)
      }
      // halt execution
      chip.endofprogram()
      return 0
    },
    { lists: ['kinds'] },
  )
  .command(
    'morph',
    [ARG_TYPE.KIND, 'change kind in place, drop code and kinddata'],
    (chip, words) => {
      if (firmwareneedsobject(chip, 'morph')) {
        return 0
      }
      const [kind] = readargs(words, 0, [ARG_TYPE.KIND])
      const ok = memorymorphboardobject(
        READ_CONTEXT.board,
        READ_CONTEXT.element,
        kind,
      )
      if (ok) {
        // halt replaces chip flags. yield on the fresh flags and return 1
        // so this script stops; the next boot re-inits the new kind.
        memoryhaltchip(READ_CONTEXT.elementid)
        chip.yield()
        chip.set('didfail', 0)
        return 1
      }
      chip.set('didfail', 1)
      return 0
    },
    { lists: ['kinds'] },
  )
  .command(
    'bind',
    [ARG_TYPE.NAME, 'kind and instance code from named element'],
    (chip, words) => {
      if (firmwareneedsobject(chip, 'bind')) {
        return 0
      }
      const self = READ_CONTEXT.element
      const [name] = readargs(words, 0, [ARG_TYPE.NAME])
      const elements = memorylistelement(READ_CONTEXT.board, { name })
      if (ispresent(self) && elements.length > 0) {
        // pick a random element to bind to
        const target = pick(...elements)
        // drop lookups
        memorydeleteboardobjectnamedlookup(READ_CONTEXT.board, self)
        memoryclearelementkinddata(self)
        // copy stats from target
        self.kind = target.kind
        self.code = target.code ?? ''
        // apply stats from code
        const instancestats = memoryreadcodepagestatsfromtext(self.code)
        memoryapplyelementstats(instancestats, self)
        // write new element
        memorywriteboardnamed(READ_CONTEXT.board, self)
        // halt execution
        memoryhaltchip(READ_CONTEXT.elementid)
      }
      return 0
    },
    { lists: ['objects'] },
  )
  .command(
    'char',
    [ARG_TYPE.ANY, 'character (self or at direction)'],
    (chip, words) => {
      const [value] = readargs(words, 0, [ARG_TYPE.ANY])
      if (isstrdir(value)) {
        const [dest, charvalue] = readargs(words, 0, [
          ARG_TYPE.DIR,
          ARG_TYPE.NUMBER,
        ])

        // read board by eval dir
        const board = memoryreadboardbyevaldir(dest, READ_CONTEXT.board)

        // handle multi-target dirs
        if (dest.targets.length) {
          let anyfailed = false
          for (let i = 0; i < dest.targets.length; ++i) {
            const target = dest.targets[i]
            const element = memoryreadelement(board, target, READ_LAYER.ANY)
            if (ispresent(element)) {
              element.char = charvalue
            } else {
              anyfailed = true
            }
          }
          chip.set('didfail', anyfailed ? 1 : 0)
          return 0
        }

        // handle single-target dirs
        const element = memoryreadelement(board, dest.destpt, READ_LAYER.ANY)
        if (ispresent(element)) {
          element.char = charvalue
        } else {
          chip.set('didfail', 1)
        }
      } else if (ispresent(READ_CONTEXT.element) && isnumber(value)) {
        // self char update
        READ_CONTEXT.element.char = value
        chip.set('didfail', 0)
      }
      return 0
    },
    { lists: [['dirs', 'dirmods']] },
  )
  .command(
    'color',
    [ARG_TYPE.COLOR, 'color (self or at direction)'],
    (chip, words) => {
      const [value] = readargs(words, 0, [ARG_TYPE.ANY])
      if (isstrdir(value)) {
        const [dest, colorvalue] = readargs(words, 0, [
          ARG_TYPE.DIR,
          ARG_TYPE.COLOR,
        ])

        // read board by eval dir
        const board = memoryreadboardbyevaldir(dest, READ_CONTEXT.board)

        // handle multi-target dirs
        if (dest.targets.length) {
          let anyfailed = false
          for (let i = 0; i < dest.targets.length; ++i) {
            const target = dest.targets[i]
            const element = memoryreadelement(board, target, READ_LAYER.ANY)
            if (ispresent(element)) {
              memoryapplyboardelementcolor(element, colorvalue ?? COLOR.PURPLE)
            } else {
              anyfailed = true
            }
          }
          chip.set('didfail', anyfailed ? 1 : 0)
          return 0
        }

        // handle single-target dirs
        const element = memoryreadelement(board, dest.destpt, READ_LAYER.ANY)
        if (ispresent(element)) {
          memoryapplyboardelementcolor(element, colorvalue ?? COLOR.PURPLE)
          chip.set('didfail', 0)
        } else {
          chip.set('didfail', 1)
        }
      } else {
        // self color update
        const [colorvalue] = readargs(words, 0, [ARG_TYPE.COLOR])
        if (ispresent(READ_CONTEXT.element) && ispresent(colorvalue)) {
          memoryapplyboardelementcolor(READ_CONTEXT.element, colorvalue)
          chip.set('didfail', 0)
        } else {
          chip.set('didfail', 1)
        }
      }
      return 0
    },
  )
  .command('go', [ARG_TYPE.DIR, 'element in direction'], (chip, words) => {
    if (firmwareneedsobject(chip, 'go')) {
      return 1
    }
    if (ispresent(READ_CONTEXT.element)) {
      // attempt to move
      const [dest] = readargs(words, 0, [ARG_TYPE.DIR])
      memorymoveobject(
        READ_CONTEXT.book,
        READ_CONTEXT.board,
        READ_CONTEXT.element,
        dest.destpt,
      )

      // always yield
      chip.yield()

      // if we moved return 0
      if (
        READ_CONTEXT.element.x === dest.destpt.x &&
        READ_CONTEXT.element.y === dest.destpt.y
      ) {
        return 0
      }
    }

    // if blocked, return 1
    return 1
  })
  .command(
    'walk',
    [
      ARG_TYPE.DIR,
      ARG_TYPE.MAYBE_NAME,
      ARG_TYPE.MAYBE_NAME,
      'cause element to move in direction each tick',
    ],
    (chip, words) => {
      if (!ispresent(READ_CONTEXT.element)) {
        return 0
      }

      // read walk direction and optional capture names
      const [dest, name1, name2] = readargs(words, 0, [
        ARG_TYPE.DIR,
        ARG_TYPE.MAYBE_NAME,
        ARG_TYPE.MAYBE_NAME,
      ])
      const x = READ_CONTEXT.element.x ?? 0
      const y = READ_CONTEXT.element.y ?? 0
      const dx = dest.destpt.x - x
      const dy = dest.destpt.y - y

      // both names: capture deltas instead of starting a walk
      if (ispresent(name1) && ispresent(name2)) {
        chip.set(name1, dx)
        chip.set(name2, dy)
        return 0
      }

      if (firmwareneedsobject(chip, 'walk')) {
        return 0
      }

      READ_CONTEXT.element.stepx = dx
      READ_CONTEXT.element.stepy = dy
      return 0
    },
    {
      editor: [undefined, 'variables', 'variables'],
      lists: [undefined, 'flags', 'flags'],
    },
  )
  .command('idle', ['execution until next tick'], (chip) => {
    chip.yield()
    return 0
  })
  .command(
    'end',
    [ARG_TYPE.ANY, "program (optionally set 'arg' variable)"],
    (chip, words) => {
      const [result] = readargs(words, 0, [ARG_TYPE.ANY])
      if (ispresent(result)) {
        chip.set('arg', result)
      }
      chip.endofprogram()
      return 0
    },
    { lists: [[...EXPR_COMPLETE_LISTS]], repeatlists: true },
  )
  .command('lock', ['against external messages'], (chip) => {
    chip.lock(chip.id())
    return 0
  })
  .command(
    'restore',
    [ARG_TYPE.STRING, 'all labels of given name'],
    (chip, words) => {
      chip.restore(maptostring(words[0]))
      return 0
    },
    { editor: ['labels'], lists: ['labels'] },
  )
  .command('unlock', ['against messages from others'], (chip) => {
    chip.unlock()
    return 0
  })
  .command(
    'zap',
    [ARG_TYPE.NAME, '-activate first label of given name'],
    (chip, words) => {
      chip.zap(maptostring(words[0]))
      return 0
    },
    { editor: ['labels'], lists: ['labels'] },
  )
  .command(
    'cycle',
    [ARG_TYPE.NUMBER, 'element cycle value (1-255)'],
    (_, words) => {
      if (ispresent(READ_CONTEXT.element)) {
        // read cycle
        const [cyclevalue] = readargs(words, 0, [ARG_TYPE.NUMBER])
        // write cycle
        READ_CONTEXT.element.cycle = clamp(Math.round(cyclevalue), 1, 255)
      }
      return 0
    },
  )
  .command('die', ['element (halt execution unless @isitem)'], (chip) => {
    memorysafedeleteelement(
      READ_CONTEXT.board,
      READ_CONTEXT.element,
      READ_CONTEXT.timestamp,
    )

    // Items keep running so commands after #die in :touch can finish.
    if (!memoryreadelementstat(READ_CONTEXT.element, 'item')) {
      chip.endofprogram()
    }
    return 0
  })
  .command(
    'run',
    [ARG_TYPE.NAME, 'object codepage of given name'],
    commandrun,
    {
      lists: ['objects'],
    },
  )
  .command(
    'runwith',
    [ARG_TYPE.ANY, ARG_TYPE.NAME, 'function with argument'],
    (chip, words) => {
      const [arg, ii] = readargs(words, 0, [ARG_TYPE.ANY])
      return commandrun(chip, words.slice(ii), arg)
    },
    { lists: [undefined, 'objects'] },
  )
  .command(
    'array',
    [ARG_TYPE.NAME, 'array variable; plain array values are spread'],
    (chip, words) => {
      const [name, ii] = readargs(words, 0, [ARG_TYPE.NAME])
      const [values] = readargsuntilend(words, ii, ARG_TYPE.ANY)
      chip.set(name, spreadarrayvalues(values))
      return 0
    },
    { editor: ['variables'], lists: ['flags'] },
  )
  .command(
    'read',
    [
      ARG_TYPE.ANY,
      ARG_TYPE.NUMBER_OR_STRING,
      ARG_TYPE.NAME,
      'property from object into variable',
    ],
    (chip, words) => {
      const [from, prop, name] = readargs(words, 0, [
        ARG_TYPE.ANY,
        ARG_TYPE.NUMBER_OR_STRING,
        ARG_TYPE.NAME,
      ])
      if (ispresent(from)) {
        const value = from[prop]
        chip.set(name, value)
      }
      return 0
    },
    {
      editor: [undefined, undefined, 'variables'],
      lists: [undefined, undefined, 'flags'],
    },
  )
