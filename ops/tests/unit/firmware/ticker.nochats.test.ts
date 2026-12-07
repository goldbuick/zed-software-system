import type { CHIP } from 'zss/chip'
import { apichat, vmloader } from 'zss/device/api'
import { CLI_FIRMWARE } from 'zss/firmware/cli'
import { RUNTIME_FIRMWARE } from 'zss/firmware/runtime'
import { gadgetcheckqueue } from 'zss/gadget/data/api'
import { memoryreadflags } from 'zss/memory/bookoperations'
import { memorycanruncommand } from 'zss/memory/permissions'
import { READ_CONTEXT } from 'zss/words/reader'
import { CATEGORY } from 'zss/words/types'

jest.mock('zss/device/api', () => ({
  ...jest.requireActual('zss/device/api'),
  apichat: jest.fn(() => true),
  vmloader: jest.fn(),
  apitoast: jest.fn(),
  gadgetclientbonk: jest.fn(),
  gadgetclientzap: jest.fn(),
  gadgetclientfadeout: jest.fn(),
  gadgetclientfadein: jest.fn(),
  vmmakeitscroll: jest.fn(),
  vmrefscroll: jest.fn(),
}))

jest.mock('zss/gadget/data/api', () => ({
  ...jest.requireActual('zss/gadget/data/api'),
  gadgetcheckqueue: jest.fn(() => []),
}))

jest.mock('zss/memory/bookoperations', () => ({
  ...jest.requireActual('zss/memory/bookoperations'),
  memoryreadflags: jest.fn(() => ({ user: 'alice' })),
}))

jest.mock('zss/memory/permissions', () => ({
  ...jest.requireActual('zss/memory/permissions'),
  memorycanruncommand: jest.fn(() => true),
}))

const chip = {
  command: jest.fn(() => 0),
} as unknown as CHIP

describe('ticker without chat', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(memorycanruncommand).mockReturnValue(true)
    READ_CONTEXT.timestamp = 42
    READ_CONTEXT.board = { id: 'board1' } as typeof READ_CONTEXT.board
    READ_CONTEXT.element = {
      id: 'obj1',
      name: 'votetracker',
      category: CATEGORY.ISOBJECT,
    } as typeof READ_CONTEXT.element
    READ_CONTEXT.elementid = 'obj1'
    READ_CONTEXT.elementisplayer = false
    READ_CONTEXT.elementfocus = 'player1'
  })

  it('runtime $ticker #text sets board.tickers and does not emit chat', () => {
    const handler = RUNTIME_FIRMWARE.getcommand('text')
    expect(handler).toBeDefined()
    handler!(chip, ['$ticker', 'hello', 'bubble'])
    expect(READ_CONTEXT.board?.tickers?.obj1).toEqual({
      text: 'hello bubble',
      tickertime: 42,
      name: 'votetracker',
    })
    expect(apichat).not.toHaveBeenCalled()
  })

  it('runtime $ticker from terrain once-shot lands on board.tickers by index', () => {
    READ_CONTEXT.element = {
      name: 'water',
      category: CATEGORY.ISTERRAIN,
      x: 1,
      y: 1,
    } as typeof READ_CONTEXT.element
    READ_CONTEXT.elementid = '61'
    READ_CONTEXT.elementisplayer = false
    READ_CONTEXT.elementfocus = 'player1'

    const handler = RUNTIME_FIRMWARE.getcommand('text')
    expect(handler).toBeDefined()
    handler!(chip, ['$ticker', 'blocked', 'by', 'water'])
    expect(READ_CONTEXT.board?.tickers?.['61']).toEqual({
      text: 'blocked by water',
      tickertime: 42,
      name: 'water',
    })
    expect(apichat).not.toHaveBeenCalled()
  })

  it('aftertick single-line queue sets board.tickers and does not emit chat', () => {
    jest.mocked(gadgetcheckqueue).mockReturnValueOnce(['vote update'])
    RUNTIME_FIRMWARE.everytick(chip)
    RUNTIME_FIRMWARE.aftertick(chip)
    expect(READ_CONTEXT.board?.tickers?.obj1).toEqual({
      text: 'vote update',
      tickertime: 42,
      name: 'votetracker',
    })
    expect(apichat).not.toHaveBeenCalled()
  })

  it('player #text keeps bubble, global tape apichat, and chat:message:player', () => {
    READ_CONTEXT.elementisplayer = true
    READ_CONTEXT.elementid = 'pid_player1'
    READ_CONTEXT.element = {
      id: 'pid_player1',
      kind: 'player',
    } as typeof READ_CONTEXT.element
    jest.mocked(memoryreadflags).mockReturnValue({ user: 'alice' } as ReturnType<
      typeof memoryreadflags
    >)

    const handler = CLI_FIRMWARE.getcommand('text')
    expect(handler).toBeDefined()
    handler!(chip, ['hello', 'world'])

    expect(READ_CONTEXT.board?.tickers?.pid_player1).toEqual({
      text: 'hello world',
      tickertime: 42,
      name: 'player',
      kind: 'player',
    })
    expect(apichat).toHaveBeenCalledWith(
      expect.anything(),
      'pid_player1',
      expect.stringContaining('hello world'),
    )
    expect(vmloader).toHaveBeenCalledWith(
      expect.anything(),
      'pid_player1',
      undefined,
      'text',
      'chat:message:player',
      'alice|:hello world',
    )
  })

  it('player #text includes string voice hint', () => {
    READ_CONTEXT.elementisplayer = true
    READ_CONTEXT.elementid = 'pid_player1'
    READ_CONTEXT.element = {
      id: 'pid_player1',
      kind: 'player',
    } as typeof READ_CONTEXT.element
    jest.mocked(memoryreadflags).mockReturnValue({
      user: 'alice',
      voice: 'F1',
    } as ReturnType<typeof memoryreadflags>)

    const handler = CLI_FIRMWARE.getcommand('text')
    handler!(chip, ['hello', 'world'])

    expect(vmloader).toHaveBeenCalledWith(
      expect.anything(),
      'pid_player1',
      undefined,
      'text',
      'chat:message:player',
      'alice|F1:hello world',
    )
  })

  it('player #text includes numeric voice hint', () => {
    READ_CONTEXT.elementisplayer = true
    READ_CONTEXT.elementid = 'pid_player1'
    READ_CONTEXT.element = {
      id: 'pid_player1',
      kind: 'player',
    } as typeof READ_CONTEXT.element
    jest.mocked(memoryreadflags).mockReturnValue({
      user: 'alice',
      voice: 3,
    } as ReturnType<typeof memoryreadflags>)

    const handler = CLI_FIRMWARE.getcommand('text')
    handler!(chip, ['hello', 'world'])

    expect(vmloader).toHaveBeenCalledWith(
      expect.anything(),
      'pid_player1',
      undefined,
      'text',
      'chat:message:player',
      'alice|3:hello world',
    )
  })

  it('player bare allowlisted URL issues #watch and skips chat', () => {
    READ_CONTEXT.elementisplayer = true
    READ_CONTEXT.elementid = 'pid_player1'
    READ_CONTEXT.element = {
      id: 'pid_player1',
      kind: 'player',
    } as typeof READ_CONTEXT.element

    const url = 'https://youtu.be/abc123'
    const handler = CLI_FIRMWARE.getcommand('text')
    expect(handler).toBeDefined()
    handler!(chip, [url])

    expect(chip.command).toHaveBeenCalledWith('watch', url)
    expect(apichat).not.toHaveBeenCalled()
    expect(vmloader).not.toHaveBeenCalled()
    expect(READ_CONTEXT.board?.tickers?.pid_player1).toBeUndefined()
  })

  it('player non-allowlisted URL still chats', () => {
    READ_CONTEXT.elementisplayer = true
    READ_CONTEXT.elementid = 'pid_player1'
    READ_CONTEXT.element = {
      id: 'pid_player1',
      kind: 'player',
    } as typeof READ_CONTEXT.element
    jest.mocked(memoryreadflags).mockReturnValue({ user: 'alice' } as ReturnType<
      typeof memoryreadflags
    >)

    const url = 'https://example.com/x'
    const handler = CLI_FIRMWARE.getcommand('text')
    handler!(chip, [url])

    expect(chip.command).not.toHaveBeenCalled()
    expect(apichat).toHaveBeenCalled()
    expect(vmloader).toHaveBeenCalledWith(
      expect.anything(),
      'pid_player1',
      undefined,
      'text',
      'chat:message:player',
      `alice|:${url}`,
    )
  })

  it('player allowlisted URL chats when watch permission denied', () => {
    READ_CONTEXT.elementisplayer = true
    READ_CONTEXT.elementid = 'pid_player1'
    READ_CONTEXT.element = {
      id: 'pid_player1',
      kind: 'player',
    } as typeof READ_CONTEXT.element
    jest.mocked(memorycanruncommand).mockReturnValue(false)
    jest.mocked(memoryreadflags).mockReturnValue({ user: 'alice' } as ReturnType<
      typeof memoryreadflags
    >)

    const url = 'https://youtu.be/abc123'
    const handler = CLI_FIRMWARE.getcommand('text')
    handler!(chip, [url])

    expect(chip.command).not.toHaveBeenCalled()
    expect(apichat).toHaveBeenCalled()
    expect(vmloader).toHaveBeenCalledWith(
      expect.anything(),
      'pid_player1',
      undefined,
      'text',
      'chat:message:player',
      `alice|:${url}`,
    )
  })
})
