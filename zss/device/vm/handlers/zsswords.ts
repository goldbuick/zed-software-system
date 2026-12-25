import { objectKeys } from 'ts-extras'
import type { DEVICE } from 'zss/device'
import type { MESSAGE } from 'zss/device/types'
import {
  STATS_BOARD,
  STATS_BOOLEAN,
  STATS_CONFIG,
  STATS_HELPER,
  STATS_INTERACTION,
  STATS_SENDER,
} from 'zss/device/vm/state'
import { EXPR_COMPLETE_LISTS } from 'zss/firmware/autocompleteconstants'
import {
  DRIVER_TYPE,
  firmwaregetcommandargmeta,
  firmwaregetcommandargs,
  firmwarelistcommands,
} from 'zss/firmware/runner'
import { GADGET_ZSS_WORDS } from 'zss/gadget/data/types'
import { ispresent } from 'zss/mapping/types'
import { memorylistcodepage, memoryreadflags } from 'zss/memory/bookoperations'
import { memorycollectcodelabels } from 'zss/memory/codelabels'
import { memoryreadcodepagename } from 'zss/memory/codepageoperations'
import {
  PERMISSION_CONFIG_NAMES,
  PERMISSION_ROLES,
  memoryreadplayertotoken,
} from 'zss/memory/permissions'
import { memoryreadbooklist, memoryreadmainbook } from 'zss/memory/session'
import { CODE_PAGE_TYPE } from 'zss/memory/types'
import { CATEGORY_CONSTS } from 'zss/words/category'
import { collisionconsts } from 'zss/words/collision'
import { colorconsts } from 'zss/words/colorconsts'
import { DIR_CONSTS } from 'zss/words/dir'
import { ARG_TYPE } from 'zss/words/types'
const dirmods = [
  'cw',
  'ccw',
  'oop',
  'rndp',
  'to',
  'over',
  'under',
  'within',
  'awayby',
  'elements',
]

export function handlezsswords(vm: DEVICE, message: MESSAGE): void {
  const langcommands: GADGET_ZSS_WORDS['langcommands'] = {
    if: [ARG_TYPE.ANY, 'conditional logic'],
    try: [ARG_TYPE.DIR, ARG_TYPE.NAME, 'try moving with a fallback command'],
    give: [ARG_TYPE.NAME, ARG_TYPE.ANY, 'give the value'],
    take: [ARG_TYPE.NAME, ARG_TYPE.ANY, 'take the value'],
    else: ['else/else if branch of a conditional logic'],
    repeat: [ARG_TYPE.NUMBER, 'repeat the loop this many times'],
    while: [ARG_TYPE.ANY, 'loop until the condition is false'],
    waitfor: [ARG_TYPE.ANY, 'wait until the condition is true'],
    foreach: [
      ARG_TYPE.NAME,
      ARG_TYPE.ANY,
      ARG_TYPE.ANY,
      'iterate over a list of values',
    ],
    break: ['break out of the current loop'],
    continue: ['skip to the next iteration'],
    do: ['start of a do-done block'],
    done: ['end of a do-done block'],
  }
  const clicommands: GADGET_ZSS_WORDS['clicommands'] = {}
  const loadercommands: GADGET_ZSS_WORDS['loadercommands'] = {}
  const runtimecommands: GADGET_ZSS_WORDS['runtimecommands'] = {}
  for (const cmd of firmwarelistcommands(DRIVER_TYPE.CLI)) {
    const sig = firmwaregetcommandargs(DRIVER_TYPE.CLI, cmd)
    if (ispresent(sig)) {
      clicommands[cmd] = sig
    }
  }
  for (const cmd of firmwarelistcommands(DRIVER_TYPE.LOADER)) {
    const sig = firmwaregetcommandargs(DRIVER_TYPE.LOADER, cmd)
    if (ispresent(sig)) {
      loadercommands[cmd] = sig
    }
  }
  for (const cmd of firmwarelistcommands(DRIVER_TYPE.RUNTIME)) {
    const sig = firmwaregetcommandargs(DRIVER_TYPE.RUNTIME, cmd)
    if (ispresent(sig)) {
      runtimecommands[cmd] = sig
    }
  }
  const commandargmeta: GADGET_ZSS_WORDS['commandargmeta'] = {}
  for (const driver of [
    DRIVER_TYPE.CLI,
    DRIVER_TYPE.LOADER,
    DRIVER_TYPE.RUNTIME,
  ] as const) {
    for (const cmd of firmwarelistcommands(driver)) {
      const meta = firmwaregetcommandargmeta(driver, cmd)
      if (ispresent(meta)) {
        commandargmeta[cmd] = meta
      }
    }
  }
  // Langcommands are not firmware-registered; attach autocomplete meta here.
  // Terminal uses lists; editor uses editorctx variables when present.
  commandargmeta.give = {
    lists: ['flags', [...EXPR_COMPLETE_LISTS]],
    editor: ['variables'],
    repeatlists: true,
  }
  commandargmeta.take = {
    lists: ['flags', [...EXPR_COMPLETE_LISTS]],
    editor: ['variables'],
    repeatlists: true,
  }
  commandargmeta.if = {
    lists: [[...EXPR_COMPLETE_LISTS]],
    repeatlists: true,
  }
  commandargmeta.while = {
    lists: [[...EXPR_COMPLETE_LISTS]],
    repeatlists: true,
  }
  commandargmeta.waitfor = {
    lists: [[...EXPR_COMPLETE_LISTS]],
    repeatlists: true,
  }
  commandargmeta.try = {
    lists: [['dirs', 'dirmods'], 'commands'],
    repeatlists: true,
  }
  commandargmeta.foreach = {
    lists: ['flags', [...EXPR_COMPLETE_LISTS]],
    editor: ['variables'],
    repeatlists: true,
  }
  const zsswords: GADGET_ZSS_WORDS = {
    langcommands,
    clicommands,
    loadercommands,
    runtimecommands,
    flags: [
      ...objectKeys(memoryreadflags(memoryreadmainbook(), message.player)),
      'inputmove',
      'inputshoot',
      'inputalt',
      'inputctrl',
      'inputshift',
      'inputok',
      'inputcancel',
      'inputmenu',
      'didfail',
    ],
    statsboard: STATS_BOARD,
    statshelper: STATS_HELPER,
    statssender: STATS_SENDER,
    statsinteraction: STATS_INTERACTION,
    statsboolean: STATS_BOOLEAN,
    statsconfig: STATS_CONFIG,
    objects: memorylistcodepage(memoryreadbooklist(), {
      type: CODE_PAGE_TYPE.OBJECT,
    }).map((codepage) => memoryreadcodepagename(codepage)),
    terrains: memorylistcodepage(memoryreadbooklist(), {
      type: CODE_PAGE_TYPE.TERRAIN,
    }).map((codepage) => memoryreadcodepagename(codepage)),
    boards: memorylistcodepage(memoryreadbooklist(), {
      type: CODE_PAGE_TYPE.BOARD,
    }).map((codepage) => memoryreadcodepagename(codepage)),
    palettes: memorylistcodepage(memoryreadbooklist(), {
      type: CODE_PAGE_TYPE.PALETTE,
    }).map((codepage) => memoryreadcodepagename(codepage)),
    charsets: memorylistcodepage(memoryreadbooklist(), {
      type: CODE_PAGE_TYPE.CHARSET,
    }).map((codepage) => memoryreadcodepagename(codepage)),
    loaders: memorylistcodepage(memoryreadbooklist(), {
      type: CODE_PAGE_TYPE.LOADER,
    }).map((codepage) => memoryreadcodepagename(codepage)),
    categories: [...objectKeys(CATEGORY_CONSTS)],
    colors: [...objectKeys(colorconsts)],
    dirs: [
      ...objectKeys(DIR_CONSTS).filter(
        (item) => dirmods.includes(item) === false,
      ),
    ],
    dirmods: [...dirmods, ...objectKeys(collisionconsts)],
    roles: [...PERMISSION_ROLES],
    permissionconfigs: [...PERMISSION_CONFIG_NAMES],
    players: objectKeys(memoryreadplayertotoken()),
    books: [
      ...new Set(
        memoryreadbooklist().flatMap((book) =>
          [book.name, book.id].filter((value) => value.length > 0),
        ),
      ),
    ],
    labels: memorycollectcodelabels(),
    commandargmeta,
    exprs: [
      'aligned',
      'contact',
      'blocked',
      'pget',
      'any',
      'countof',
      'color',
      'rnd',
      'abs',
      'intceil',
      'intfloor',
      'intround',
      'intsign',
      'clamp',
      'min',
      'max',
      'pick',
      'pickwith',
      'random',
      'randomwith',
      'run',
      'runwith',
    ],
  }
  vm.replynext(message, 'ackzsswords', zsswords)
}
