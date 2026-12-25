import type { CHIP } from 'zss/chip'
import { apierror, synthtts, synthttsqueue } from 'zss/device/api'
import { AUDIO_FIRMWARE } from 'zss/firmware/audio'
import { memoryelementtotickerprefix } from 'zss/memory/rendering'
import { BOARD_ELEMENT } from 'zss/memory/types'
import { READ_CONTEXT } from 'zss/words/reader'
import { CATEGORY, COLOR } from 'zss/words/types'

jest.mock('zss/device/api', () => ({
  ...jest.requireActual('zss/device/api'),
  apierror: jest.fn(),
  synthtts: jest.fn(),
  synthttsqueue: jest.fn(),
}))

function guard(): BOARD_ELEMENT {
  const element: BOARD_ELEMENT = {
    id: 'guard1',
    kind: 'guard',
    name: 'guard',
    char: 2,
    color: COLOR.CYAN,
    bg: COLOR.BLACK,
    category: CATEGORY.ISOBJECT,
  }
  Object.assign(element, {
    kinddata: { id: 'guard', name: 'guard', char: 2 },
  })
  return element
}

describe('AUDIO_FIRMWARE tts ticker payload', () => {
  const chip = {} as CHIP

  beforeEach(() => {
    jest.clearAllMocks()
    READ_CONTEXT.elementfocus = 'player1'
    READ_CONTEXT.board = { id: 'board1' } as typeof READ_CONTEXT.board
    READ_CONTEXT.element = guard()
  })

  it('passes tickerkey and prefix+phrase on #tts', () => {
    const handler = AUDIO_FIRMWARE.getcommand('tts')
    expect(handler).toBeDefined()
    handler!(chip, ['default', 'Halt.'])
    const prefix = memoryelementtotickerprefix(READ_CONTEXT.element)
    expect(synthtts).toHaveBeenCalledWith(
      expect.anything(),
      'player1',
      'board1',
      'default',
      'Halt.',
      'guard1',
      `${prefix}Halt.`,
    )
  })

  it('passes tickerkey and prefix+phrase on #ttsqueue', () => {
    const handler = AUDIO_FIRMWARE.getcommand('ttsqueue')
    expect(handler).toBeDefined()
    handler!(chip, ['default', 'Halt.'])
    const prefix = memoryelementtotickerprefix(READ_CONTEXT.element)
    expect(synthttsqueue).toHaveBeenCalledWith(
      expect.anything(),
      'player1',
      'board1',
      'default',
      'Halt.',
      'guard1',
      `${prefix}Halt.`,
    )
  })

  it('uses element displayname in the TTS ticker prefix', () => {
    READ_CONTEXT.element = guard()
    READ_CONTEXT.element.displayname = 'Captain'
    const handler = AUDIO_FIRMWARE.getcommand('tts')
    handler!(chip, ['default', 'Halt.'])
    expect(synthtts).toHaveBeenCalledWith(
      expect.anything(),
      'player1',
      'board1',
      'default',
      'Halt.',
      'guard1',
      expect.stringContaining('$CYAN captain:$WHITE Halt.'),
    )
  })

  it('uses kind displayname when the element displayname is unset', () => {
    const element = guard()
    Object.assign(element, {
      kinddata: {
        id: 'guard',
        name: 'guard',
        char: 2,
        displayname: 'Watchman',
      },
    })
    READ_CONTEXT.element = element
    const handler = AUDIO_FIRMWARE.getcommand('ttsqueue')
    handler!(chip, ['default', 'Halt.'])
    expect(synthttsqueue).toHaveBeenCalledWith(
      expect.anything(),
      'player1',
      'board1',
      'default',
      'Halt.',
      'guard1',
      expect.stringContaining('$CYAN watchman:$WHITE Halt.'),
    )
  })

  it('fails loud when the speaker has no ticker key', () => {
    READ_CONTEXT.element = {
      kind: 'ghost',
      category: CATEGORY.ISOBJECT,
    }
    const handler = AUDIO_FIRMWARE.getcommand('tts')
    handler!(chip, ['default', 'Halt.'])
    expect(synthtts).not.toHaveBeenCalled()
    expect(apierror).toHaveBeenCalled()
  })
})
