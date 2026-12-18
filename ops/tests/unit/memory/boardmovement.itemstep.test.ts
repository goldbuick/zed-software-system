import { cleartickreadcontextall } from 'zss/firmware/runtime'
import {
  memorycreateboard,
  memorycreateboardobjectfromkind,
} from 'zss/memory/boardlifecycle'
import { memoryensureboardready } from 'zss/memory/boardlookup'
import { memorymoveobject } from 'zss/memory/boardmovement'
import { memoryreadelementstat } from 'zss/memory/boards'
import {
  memorycreatebook,
  memoryreadflags,
  memorywriteflag,
} from 'zss/memory/bookoperations'
import { memorycreatecodepage } from 'zss/memory/codepageoperations'
import { memoryhaltallchips } from 'zss/memory/runtime'
import { memoryresetbooks, memorywritemainbook } from 'zss/memory/session'
import { MEMORY_LABEL } from 'zss/memory/types'
import { READ_CONTEXT } from 'zss/words/reader'
import { COLLISION } from 'zss/words/types'

const KEY = [
  '@object key',
  '@isitem',
  '@char 12',
  '#end',
  ':touch',
  '#if redkey do',
  '#end',
  '#else do',
  '#set redkey 1',
  '#die',
  '#done',
  '',
].join('\n')

const DOOR = [
  '@object door',
  '@isitem',
  '@char 10',
  '#end',
  ':touch',
  '#if redkey do',
  '#clear redkey',
  '#die',
  '#done',
  '#end',
  '',
].join('\n')

describe('player @isitem bump (keys/doors)', () => {
  afterEach(() => {
    cleartickreadcontextall()
    memoryhaltallchips()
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

  it('does not step onto a bare @isitem object that does not #die', () => {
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
    expect(moved).toBe(false)
    expect(player.x).toBe(2)
    expect(player.y).toBe(2)
    expect(gem.removed).toBeUndefined()
    expect(gem.x).toBe(3)
    expect(gem.y).toBe(2)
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
  })

  it('picks up a key with #die and refuses a second copy', () => {
    const { book, board } = setup([KEY])
    const player = memorycreateboardobjectfromkind(
      board,
      { x: 2, y: 2 },
      MEMORY_LABEL.PLAYER,
      'pid_hero',
    )!
    const key1 = memorycreateboardobjectfromkind(
      board,
      { x: 3, y: 2 },
      'key',
      'sid_key1',
    )!
    memoryensureboardready(board)

    expect(memoryreadelementstat(key1, 'item')).toBe(1)
    const first = memorymoveobject(book, board, player, { x: 3, y: 2 })
    expect(first).toBe(true)
    expect(player.x).toBe(3)
    expect(player.y).toBe(2)
    expect(key1.removed).toBeDefined()
    expect(memoryreadflags(book, 'pid_hero').redkey).toBeTruthy()

    const key2 = memorycreateboardobjectfromkind(
      board,
      { x: 4, y: 2 },
      'key',
      'sid_key2',
    )!
    memoryensureboardready(board)

    const second = memorymoveobject(book, board, player, { x: 4, y: 2 })
    expect(second).toBe(false)
    expect(player.x).toBe(3)
    expect(player.y).toBe(2)
    expect(key2.removed).toBeUndefined()
    expect(key2.x).toBe(4)
    expect(key2.y).toBe(2)
  })

  it('keeps a locked door shut and opens when the player has the key', () => {
    const { book, board } = setup([DOOR])
    const player = memorycreateboardobjectfromkind(
      board,
      { x: 2, y: 5 },
      MEMORY_LABEL.PLAYER,
      'pid_hero',
    )!
    const door = memorycreateboardobjectfromkind(
      board,
      { x: 3, y: 5 },
      'door',
      'sid_door',
    )!
    memoryensureboardready(board)

    const locked = memorymoveobject(book, board, player, { x: 3, y: 5 })
    expect(locked).toBe(false)
    expect(player.x).toBe(2)
    expect(door.removed).toBeUndefined()

    memorywriteflag(book, 'pid_hero', 'redkey', 1)
    const opened = memorymoveobject(book, board, player, { x: 3, y: 5 })
    expect(opened).toBe(true)
    expect(player.x).toBe(3)
    expect(player.y).toBe(5)
    expect(door.removed).toBeDefined()
    expect(memoryreadflags(book, 'pid_hero').redkey).toBeFalsy()
  })
})
