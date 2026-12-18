const mockedmemorysendtoelement = jest.fn()
jest.mock('zss/memory/gamesend', () => {
  const actual = jest.requireActual('zss/memory/gamesend') as Record<
    string,
    unknown
  >
  return {
    ...actual,
    memorysendtoelement: (...args: unknown[]) =>
      mockedmemorysendtoelement(...args),
  }
})

import {
  memorycreateboard,
  memorycreateboardobjectfromkind,
} from 'zss/memory/boardlifecycle'
import { memoryensureboardready } from 'zss/memory/boardlookup'
import { memorymoveobject } from 'zss/memory/boardmovement'
import { memoryreadelementstat } from 'zss/memory/boards'
import { memorycreatebook } from 'zss/memory/bookoperations'
import { memorycreatecodepage } from 'zss/memory/codepageoperations'
import { memoryresetbooks, memorywritemainbook } from 'zss/memory/session'
import { MEMORY_LABEL } from 'zss/memory/types'
import { READ_CONTEXT } from 'zss/words/reader'
import { COLLISION } from 'zss/words/types'

describe('player step onto @isitem', () => {
  afterEach(() => {
    mockedmemorysendtoelement.mockClear()
    memoryresetbooks([])
    READ_CONTEXT.board = undefined
    READ_CONTEXT.book = undefined
  })

  function setup(extrapages: string[] = []) {
    const pages = [
      memorycreatecodepage('@player\n', {}),
      memorycreatecodepage('@object gem\n@isitem\n@char 4\n', {}),
      memorycreatecodepage('@object rock\n@issolid\n@char 178\n', {}),
      ...extrapages.map((code) => memorycreatecodepage(code, {})),
    ]
    const book = memorycreatebook(pages)
    memoryresetbooks([book])
    memorywritemainbook(book.id)
    const board = memorycreateboard()
    board.id = 'board_itemstep'
    memoryensureboardready(board)
    book.timestamp = 10
    READ_CONTEXT.book = book
    READ_CONTEXT.board = board
    READ_CONTEXT.timestamp = 10
    return { book, board }
  }

  it('steps onto an @isitem object, sends touch, and leaves the item', () => {
    const { book, board } = setup()
    const player = memorycreateboardobjectfromkind(
      board,
      { x: 2, y: 2 },
      MEMORY_LABEL.PLAYER,
      'pid_hero',
    )!
    const gem = memorycreateboardobjectfromkind(
      board,
      { x: 3, y: 2 },
      'gem',
      'sid_gem',
    )!
    expect(memoryreadelementstat(gem, 'item')).toBe(1)
    memoryensureboardready(board)

    const moved = memorymoveobject(book, board, player, { x: 3, y: 2 })
    expect(moved).toBe(true)
    expect(player.x).toBe(3)
    expect(player.y).toBe(2)
    expect(gem.removed).toBeUndefined()
    expect(gem.x).toBe(3)
    expect(gem.y).toBe(2)
    expect(
      mockedmemorysendtoelement.mock.calls.some(
        (call) =>
          (call[1] as { id?: string })?.id === 'sid_gem' && call[2] === 'touch',
      ),
    ).toBe(true)
  })

  it('still blocks on a non-item object', () => {
    const { book, board } = setup()
    const player = memorycreateboardobjectfromkind(
      board,
      { x: 2, y: 4 },
      MEMORY_LABEL.PLAYER,
      'pid_hero',
    )!
    const rock = memorycreateboardobjectfromkind(
      board,
      { x: 3, y: 4 },
      'rock',
      'sid_rock',
    )!
    rock.collision = COLLISION.ISSOLID
    memoryensureboardready(board)

    const moved = memorymoveobject(book, board, player, { x: 3, y: 4 })
    expect(moved).toBe(false)
    expect(player.x).toBe(2)
    expect(player.y).toBe(4)
    expect(
      mockedmemorysendtoelement.mock.calls.some(
        (call) =>
          (call[1] as { id?: string })?.id === 'sid_rock' &&
          call[2] === 'touch',
      ),
    ).toBe(true)
  })
})
