import { CHIP } from 'zss/chip'
import {
  COMMAND_ARGS_SIGNATURE,
  COMMAND_ARG_AUTOCOMPLETE,
  FIRMWARE,
  FIRMWARE_COMMAND,
} from 'zss/firmware'
import { MAYBE, ispresent } from 'zss/mapping/types'

import { AUDIO_FIRMWARE } from './audio'
import { BOARD_FIRMWARE } from './board'
import { CLI_FIRMWARE } from './cli'
import { ELEMENT_FIRMWARE } from './element'
import { LOADER_FIRMWARE } from './loader'
import { NETWORK_FIRMWARE } from './network'
import { RUNTIME_FIRMWARE } from './runtime'
import { TRANSFORM_FIRMWARE } from './transforms'

export enum DRIVER_TYPE {
  ERROR,
  // user input
  CLI,
  LOADER,
  // content
  RUNTIME,
}

/** Lazy so circular init (runtime -> gamesend -> ... -> runner) still sees RUNTIME_FIRMWARE. */
function readfirmware(id: string): MAYBE<FIRMWARE> {
  switch (id) {
    case 'audio':
      return AUDIO_FIRMWARE
    case 'board':
      return BOARD_FIRMWARE
    case 'cli':
      return CLI_FIRMWARE
    case 'element':
      return ELEMENT_FIRMWARE
    case 'runtime':
      return RUNTIME_FIRMWARE
    case 'loader':
      return LOADER_FIRMWARE
    case 'network':
      return NETWORK_FIRMWARE
    case 'transform':
      return TRANSFORM_FIRMWARE
    default:
      return undefined
  }
}

/** Docs path per firmware module id (Overview Modules / sidebar order). */
const FIRMWARE_MODULE_DOC_PATH: Record<string, string> = {
  audio: '/firmware/audio',
  board: '/firmware/board',
  cli: '/firmware/cli',
  element: '/firmware/element',
  loader: '/firmware/loader',
  network: '/firmware/network',
  runtime: '/firmware/runtime',
  transform: '/firmware/transforms',
}

const FIRMWARE_MODULE_DOC_ORDER = [
  'audio',
  'board',
  'cli',
  'element',
  'loader',
  'network',
  'runtime',
  'transform',
]

const standardlib = ['audio', 'board', 'network', 'transform', 'element']

const DRIVER_FIRMWARE = {
  [DRIVER_TYPE.ERROR]: [],
  // user input to drive software and terminal state
  [DRIVER_TYPE.CLI]: ['cli', ...standardlib],
  // importing external content into books
  [DRIVER_TYPE.LOADER]: ['loader', ...standardlib],
  // codepages - software to drive engine and UI
  [DRIVER_TYPE.RUNTIME]: ['runtime', ...standardlib],
}

const DRIVER_COMMANDS = {
  [DRIVER_TYPE.ERROR]: new Map<string, MAYBE<FIRMWARE_COMMAND>>(),
  // user input
  [DRIVER_TYPE.CLI]: new Map<string, MAYBE<FIRMWARE_COMMAND>>(),
  [DRIVER_TYPE.LOADER]: new Map<string, MAYBE<FIRMWARE_COMMAND>>(),
  // codepages
  [DRIVER_TYPE.RUNTIME]: new Map<string, MAYBE<FIRMWARE_COMMAND>>(),
}

function getfimrwares(driver: DRIVER_TYPE) {
  const lookup: string[] = DRIVER_FIRMWARE[driver] ?? []
  return lookup.map((i) => readfirmware(i)).filter(ispresent)
}

export function firmwarelistcommands(driver: DRIVER_TYPE): string[] {
  const commands: string[] = []
  const wares = getfimrwares(driver)

  for (let i = 0; i < wares.length; ++i) {
    commands.push(...wares[i].listcommands())
  }

  return commands
}

/**
 * Blume docs path for the firmware module that registers `name`.
 * First match in Overview Modules order wins when a command is shared.
 */
export function firmwarecommandmodulepath(name: string): string | undefined {
  for (let i = 0; i < FIRMWARE_MODULE_DOC_ORDER.length; i++) {
    const id = FIRMWARE_MODULE_DOC_ORDER[i]
    const ware = readfirmware(id)
    if (ispresent(ware?.getcommand(name))) {
      return FIRMWARE_MODULE_DOC_PATH[id]
    }
  }
  return undefined
}

/** Command names registered on a single firmware module (not first-match ownership). */
export function firmwaremodulelistcommands(moduleid: string): string[] {
  const ware = readfirmware(moduleid)
  if (!ispresent(ware)) {
    return []
  }
  return [...ware.listcommands()].sort((a, b) => a.localeCompare(b))
}

/** Firmware module ids that have Blume sidebar pages. */
export function firmwaremoduledocids(): string[] {
  return [...FIRMWARE_MODULE_DOC_ORDER]
}

export function firmwaremoduledocpath(moduleid: string): string | undefined {
  return FIRMWARE_MODULE_DOC_PATH[moduleid]
}

export function firmwaregetcommand(
  driver: DRIVER_TYPE,
  method: string,
): MAYBE<FIRMWARE_COMMAND> {
  const commands = DRIVER_COMMANDS[driver]

  // Hit cache only for resolved commands. Never cache misses: circular module
  // init can look up before RUNTIME_FIRMWARE is readable via readfirmware().
  if (commands.has(method)) {
    return commands.get(method)
  }

  let command: MAYBE<FIRMWARE_COMMAND>
  const wares = getfimrwares(driver)
  for (let i = 0; i < wares.length; ++i) {
    command = wares[i].getcommand(method)
    if (ispresent(command)) {
      commands.set(method, command)
      return command
    }
  }
  return undefined
}

export function firmwaregetcommandargs(
  driver: DRIVER_TYPE,
  method: string,
): MAYBE<COMMAND_ARGS_SIGNATURE> {
  const wares = getfimrwares(driver)
  for (let i = 0; i < wares.length; ++i) {
    const args = wares[i].getcommandargs(method)
    if (ispresent(args)) {
      return args
    }
  }
  return undefined
}

export function firmwaregetcommandargmeta(
  driver: DRIVER_TYPE,
  method: string,
): MAYBE<COMMAND_ARG_AUTOCOMPLETE> {
  const wares = getfimrwares(driver)
  for (let i = 0; i < wares.length; ++i) {
    const meta = wares[i].getcommandargmeta(method)
    if (ispresent(meta)) {
      return meta
    }
  }
  return undefined
}

export function firmwareget(
  driver: DRIVER_TYPE,
  chip: CHIP,
  name: string,
): [boolean, any] {
  const wares = getfimrwares(driver)
  for (let i = 0; i < wares.length; ++i) {
    const ware = wares[i]
    if (ware.get !== undefined) {
      const [result, value] = ware.get(chip, name)
      if (result) {
        return [result, value]
      }
    }
  }
  return [false, undefined]
}

export function firmwareset(
  driver: DRIVER_TYPE,
  chip: CHIP,
  name: string,
  value: any,
): [boolean, any] {
  const wares = getfimrwares(driver)
  for (let i = 0; i < wares.length; ++i) {
    const ware = wares[i]
    if (ware.set !== undefined) {
      const [result] = ware.set(chip, name, value)
      if (result) {
        return [result, value]
      }
    }
  }
  return [false, undefined]
}

export function firmwareeverytick(driver: DRIVER_TYPE, chip: CHIP) {
  const wares = getfimrwares(driver)
  for (let i = 0; i < wares.length; ++i) {
    wares[i].everytick(chip)
  }
}

export function firmwareaftertick(driver: DRIVER_TYPE, chip: CHIP) {
  const wares = getfimrwares(driver)
  for (let i = 0; i < wares.length; ++i) {
    wares[i].aftertick(chip)
  }
}
