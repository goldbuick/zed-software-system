import type { CHIP } from 'zss/chip'
import { DRIVER_TYPE, firmwaregetcommand } from 'zss/firmware/runner'
import { READ_CONTEXT } from 'zss/words/reader'

const CHAT_HEADER = '(.*?)\\|(.*?):(.*)'

function handler(driver: DRIVER_TYPE) {
  const command = firmwaregetcommand(driver, 'readstring')
  if (!command) {
    throw new Error(`missing command readstring on ${driver}`)
  }
  return command
}

function makechip(flags: Record<string, any>): CHIP {
  const get = (name: string) => flags[name]
  READ_CONTEXT.get = get
  return {
    get,
    set(name: string, value: any) {
      flags[name] = value
      return value
    },
  } as CHIP
}

describe('#readstring', () => {
  afterEach(() => {
    READ_CONTEXT.get = undefined
  })

  it('is registered on CLI, loader, and runtime', () => {
    expect(firmwaregetcommand(DRIVER_TYPE.CLI, 'readstring')).toBeDefined()
    expect(firmwaregetcommand(DRIVER_TYPE.LOADER, 'readstring')).toBeDefined()
    expect(firmwaregetcommand(DRIVER_TYPE.RUNTIME, 'readstring')).toBeDefined()
  })

  it('captures groups from a stat haystack', () => {
    const flags: Record<string, any> = {
      chatmessage: 'alice|F1:https://youtu.be/abc',
    }
    handler(DRIVER_TYPE.RUNTIME)(makechip(flags), [
      'chatmessage',
      CHAT_HEADER,
      'chatuser',
      'chatvoice',
      'chattext',
    ])
    expect(flags.chatuser).toBe('alice')
    expect(flags.chatvoice).toBe('F1')
    expect(flags.chattext).toBe('https://youtu.be/abc')
  })

  it('captures groups from a quoted haystack', () => {
    const flags: Record<string, any> = {}
    handler(DRIVER_TYPE.CLI)(makechip(flags), [
      '42 foo',
      '^(\\d+)\\s+(\\w+)$',
      'count',
      'label',
    ])
    expect(flags.count).toBe('42')
    expect(flags.label).toBe('foo')
  })

  it('sets 0 when the pattern misses', () => {
    const flags: Record<string, any> = { line: 'nope' }
    handler(DRIVER_TYPE.LOADER)(makechip(flags), ['line', '^https?://', 'url'])
    expect(flags.url).toBe(0)
  })
})
