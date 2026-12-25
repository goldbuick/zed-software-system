import type { COMMAND_ARG_AUTOCOMPLETE } from 'zss/firmware'
import {
  DRIVER_TYPE,
  firmwaregetcommandargmeta,
  firmwaregetcommandargs,
  firmwarelistcommands,
} from 'zss/firmware/runner'
import { ARG_TYPE } from 'zss/words/types'

/** Open strings / no popup expected. Keep in sync with tape README free-form rule. */
const FREEFORM_COMMANDS = new Set([
  'play',
  'bgplay',
  'text',
  'stat',
  'hyperlink',
  'readline',
  'readjson',
  'readbin',
  'search',
  'bgm',
  'bookcreate',
  'joincode',
  'jointab',
  'watch',
  'tts',
  'ttsqueue',
  'synthrecord',
])

const COVERED_ARG_TYPES = new Set<number>([
  ARG_TYPE.COLOR,
  ARG_TYPE.COLOR_OR_GROUP,
  ARG_TYPE.DIR,
  ARG_TYPE.KIND,
  ARG_TYPE.MAYBE_KIND,
  ARG_TYPE.GROUP,
  ARG_TYPE.MAYBE_GROUP,
  ARG_TYPE.NUMBER,
  ARG_TYPE.MAYBE_NUMBER,
])

function hascompletemeta(meta: COMMAND_ARG_AUTOCOMPLETE | undefined): boolean {
  if (!meta) {
    return false
  }
  return Boolean(
    meta.byposition?.some((row) => row.length > 0) ||
      meta.lists?.some((row) => row !== undefined) ||
      meta.editor?.some((row) => row !== undefined) ||
      (meta.whenfirst && Object.keys(meta.whenfirst).length > 0) ||
      (meta.listswhenfirst && Object.keys(meta.listswhenfirst).length > 0) ||
      (meta.editorwhenfirst && Object.keys(meta.editorwhenfirst).length > 0),
  )
}

function argtypescovered(sig: readonly unknown[] | undefined): boolean {
  if (!sig) {
    return false
  }
  const types = sig.filter((item) => typeof item === 'number') as number[]
  if (types.length === 0) {
    return true
  }
  return types.every((t) => COVERED_ARG_TYPES.has(t))
}

describe('firmware autocomplete coverage', () => {
  it('classifies every firmware command as meta, ARG_TYPE-covered, or free-form', () => {
    const missing: string[] = []
    for (const driver of [
      DRIVER_TYPE.CLI,
      DRIVER_TYPE.LOADER,
      DRIVER_TYPE.RUNTIME,
    ] as const) {
      for (const name of firmwarelistcommands(driver)) {
        if (FREEFORM_COMMANDS.has(name)) {
          continue
        }
        const meta = firmwaregetcommandargmeta(driver, name)
        const sig = firmwaregetcommandargs(driver, name)
        if (hascompletemeta(meta) || argtypescovered(sig)) {
          continue
        }
        missing.push(`${DRIVER_TYPE[driver]}:${name}`)
      }
    }
    expect(missing).toEqual([])
  })
})
