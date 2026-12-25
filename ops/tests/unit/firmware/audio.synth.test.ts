import type { CHIP } from 'zss/chip'
import { synthvoice, synthvoicefx } from 'zss/device/api'
import { AUDIO_FIRMWARE } from 'zss/firmware/audio'
import {
  memorymergesynthvoice,
  memorymergesynthvoicefx,
} from 'zss/memory/synthstate'
import { resolveargitems } from 'zss/screens/tape/argcomplete'
import { READ_CONTEXT } from 'zss/words/reader'

jest.mock('zss/device/api', () => ({
  ...jest.requireActual('zss/device/api'),
  synthvoice: jest.fn(),
  synthvoicefx: jest.fn(),
}))

jest.mock('zss/memory/synthstate', () => ({
  ...jest.requireActual('zss/memory/synthstate'),
  memorymergesynthvoice: jest.fn(),
  memorymergesynthvoicefx: jest.fn(),
}))

const emptywords = {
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

describe('AUDIO_FIRMWARE fx and ttsengine argmeta', () => {
  it('registers on/off for reverb and echo1', () => {
    const reverb = AUDIO_FIRMWARE.getcommandargmeta('reverb')
    const echo1 = AUDIO_FIRMWARE.getcommandargmeta('echo1')
    expect(reverb?.byposition?.[0]).toContain('on')
    expect(reverb?.byposition?.[0]).toContain('off')
    expect(reverb?.byposition?.[0]).toContain('decay')
    expect(echo1?.byposition?.[0]).toEqual(reverb?.byposition?.[0])
  })

  it('registers on/off/poles for phaser and phaser1', () => {
    const phaser = AUDIO_FIRMWARE.getcommandargmeta('phaser')
    const phaser1 = AUDIO_FIRMWARE.getcommandargmeta('phaser1')
    expect(phaser?.byposition?.[0]).toContain('on')
    expect(phaser?.byposition?.[0]).toContain('off')
    expect(phaser?.byposition?.[0]).toContain('poles')
    expect(phaser1?.byposition?.[0]).toEqual(phaser?.byposition?.[0])
  })

  it('suggests on for prefix o on reverb', () => {
    const meta = AUDIO_FIRMWARE.getcommandargmeta('reverb')
    const items = resolveargitems({
      words: emptywords,
      meta,
      argindex: 0,
      firstarglower: '',
      maybesig: undefined,
      prefix: 'o',
    })
    const words = items.map((item) => item.word)
    expect(words).toContain('on')
    expect(words).toContain('off')
  })

  it('registers ttsengine engines and fish models', () => {
    const meta = AUDIO_FIRMWARE.getcommandargmeta('ttsengine')
    expect(meta?.byposition?.[0]).toEqual(
      expect.arrayContaining(['piper', 'supertonic', 'fish']),
    )
    expect(meta?.whenfirst?.fish?.[2]).toEqual(
      expect.arrayContaining(['s2.1-pro-free', 's1']),
    )
  })
})

describe('AUDIO_FIRMWARE synth argmeta', () => {
  it('registers autocomplete for synth and synth1', () => {
    const synthmeta = AUDIO_FIRMWARE.getcommandargmeta('synth')
    const synth1meta = AUDIO_FIRMWARE.getcommandargmeta('synth1')
    expect(synthmeta?.byposition?.[0]).toEqual(synth1meta?.byposition?.[0])
    expect(synthmeta?.byposition?.[0]).toContain('bells')
    expect(synthmeta?.byposition?.[0]).toContain('buzz')
    expect(synthmeta?.byposition?.[0]).toContain('fmsquare')
    expect(synthmeta?.byposition?.[0]).toContain('harmonicity')
    const first = synthmeta?.byposition?.[0] ?? []
    expect(first.indexOf('string')).toBeLessThan(first.indexOf('detune'))
    expect(first.indexOf('fmsquare')).toBeLessThan(first.indexOf('harmonicity'))
    expect(synthmeta?.byposition?.[0]).not.toContain('drip')
    expect(synthmeta?.byposition?.[0]).not.toContain('epiano')
    expect(synthmeta?.byposition?.[0]).not.toContain('echo')
    expect(synthmeta?.byposition?.[0]).not.toContain('reverb')
  })

  it('suggests bells and buzz for prefix b', () => {
    const meta = AUDIO_FIRMWARE.getcommandargmeta('synth')
    const items = resolveargitems({
      words: emptywords,
      meta,
      argindex: 0,
      firstarglower: '',
      maybesig: undefined,
      prefix: 'b',
    })
    const words = items.map((item) => item.word)
    expect(words).toContain('bells')
    expect(words).toContain('buzz')
    expect(words).not.toContain('echo')
  })

  it('suggests square after modtype', () => {
    const meta = AUDIO_FIRMWARE.getcommandargmeta('synth')
    const items = resolveargitems({
      words: emptywords,
      meta,
      argindex: 1,
      firstarglower: 'modtype',
      maybesig: undefined,
      prefix: 's',
    })
    const words = items.map((item) => item.word)
    expect(words).toContain('square')
    expect(words).toContain('sine')
  })
})

describe('AUDIO_FIRMWARE synth command', () => {
  const chip = {} as CHIP

  beforeEach(() => {
    jest.clearAllMocks()
    READ_CONTEXT.elementfocus = 'player1'
    READ_CONTEXT.board = { id: 'board1' } as typeof READ_CONTEXT.board
  })

  it('does not route echo through synthvoicefx', () => {
    const handler = AUDIO_FIRMWARE.getcommand('synth')
    expect(handler).toBeDefined()
    handler!(chip, ['echo', 'on'])
    expect(synthvoicefx).not.toHaveBeenCalled()
    expect(memorymergesynthvoicefx).not.toHaveBeenCalled()
    expect(synthvoice).toHaveBeenCalled()
    expect(memorymergesynthvoice).toHaveBeenCalled()
  })

  it('routes buzz through synthvoice', () => {
    const handler = AUDIO_FIRMWARE.getcommand('synth1')
    expect(handler).toBeDefined()
    handler!(chip, ['buzz'])
    expect(synthvoicefx).not.toHaveBeenCalled()
    expect(synthvoice).toHaveBeenCalledWith(
      expect.anything(),
      'player1',
      'board1',
      0,
      'buzz',
      undefined,
    )
  })

  it('does not register voice-name commands', () => {
    expect(AUDIO_FIRMWARE.getcommand('string')).toBeUndefined()
    expect(AUDIO_FIRMWARE.getcommand('fmsquare')).toBeUndefined()
    expect(AUDIO_FIRMWARE.getcommand('fmsquare1')).toBeUndefined()
    expect(AUDIO_FIRMWARE.getcommandargmeta('piano')).toBeUndefined()
  })

  it('packs a one-number wave partials list as an array', () => {
    const handler = AUDIO_FIRMWARE.getcommand('synth1')
    expect(handler).toBeDefined()
    handler!(chip, ['fmsawtooth5', 1])
    expect(synthvoice).toHaveBeenCalledWith(
      expect.anything(),
      'player1',
      'board1',
      0,
      'fmsawtooth5',
      [1],
    )
  })

  it('selects string on play voices 0-3', () => {
    const handler = AUDIO_FIRMWARE.getcommand('synth')
    expect(handler).toBeDefined()
    handler!(chip, ['string'])
    expect(synthvoice).toHaveBeenCalledTimes(4)
    expect(synthvoice).toHaveBeenCalledWith(
      expect.anything(),
      'player1',
      'board1',
      0,
      'string',
      undefined,
    )
    expect(synthvoice).toHaveBeenCalledWith(
      expect.anything(),
      'player1',
      'board1',
      3,
      'string',
      undefined,
    )
  })
})
