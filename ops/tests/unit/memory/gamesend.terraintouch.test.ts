import type { TICKER } from 'zss/gadget/data/types'
import { cleartickreadcontextall } from 'zss/firmware/runtime'
import { READ_LAYER, memoryreadelement } from 'zss/memory/boardaccess'
import {
  memorycreateboard,
  memorycreateboardobjectfromkind,
  memorywriteterrainfromkind,
} from 'zss/memory/boardlifecycle'
import { memoryensureboardready } from 'zss/memory/boardlookup'
import { memorymoveobject } from 'zss/memory/boardmovement'
import {
  memorycreatebook,
  memoryreadflags,
  memorywriteflag,
} from 'zss/memory/bookoperations'
import {
  memorycreatecodepage,
  memoryreadcodepagedata,
} from 'zss/memory/codepageoperations'
import { memorymoveplayertoboard } from 'zss/memory/playermanagement'
import { memoryappendboardtickers } from 'zss/memory/rendering'
import { memoryhaltallchips } from 'zss/memory/runtime'
import {
  memoryresetbooks,
  memorywritemainbook,
} from 'zss/memory/session'
import {
  BOARD_WIDTH,
  CODE_PAGE_TYPE,
  MEMORY_LABEL,
} from 'zss/memory/types'
import { READ_CONTEXT } from 'zss/words/reader'
import { COLLISION } from 'zss/words/types'

const FOREST = `@terrain forest
@issolid
@isitem
@notbreakable
@char 176
@color black
@bg dkgreen
#end
:touch
#bgplay ta
#give forestnote do
 $ticker A path is cleared through the forest.
#done
#die
`

const SOLID_TOUCH = `@terrain wallnote
@issolid
@char 219
#end
:touch
#give walltouched 1
#end
`

const SOLID_PLAIN = `@terrain solid
@issolid
@char 219
#end
`

const WATER_TOUCH = `@terrain water
@isswimable
@char 176
#end
:touch
#give waternote 1
$ticker Your way is blocked by water.
#end
`

const FAKE_TOUCH = `@terrain fake
@iswalkable
@char 178
#end
:touch
#give fakenote do
 $ticker Fake wall - secret passage!
#done
`

describe('terrain :touch delivery', () => {
  afterEach(() => {
    cleartickreadcontextall()
    memoryhaltallchips()
    memoryresetbooks([])
    READ_CONTEXT.board = undefined
    READ_CONTEXT.book = undefined
  })

  function setup(codes: string[]) {
    const pages = codes.map((code) => memorycreatecodepage(code, {}))
    const playerpage = memorycreatecodepage('@player\n', {})
    const book = memorycreatebook([playerpage, ...pages])
    memoryresetbooks([book])
    memorywritemainbook(book.id)
    const board = memorycreateboard()
    board.id = 'board_test'
    memoryensureboardready(board)
    book.timestamp = 10
    READ_CONTEXT.book = book
    READ_CONTEXT.board = board
    READ_CONTEXT.timestamp = 10
    return { book, board }
  }

  it('runs :touch sync on bump and lands after @isitem terrain #die', () => {
    const { book, board } = setup([FOREST])
    const dest = { x: 3, y: 2 }
    const idx = dest.x + dest.y * BOARD_WIDTH
    memorywriteterrainfromkind(board, dest, 'forest')
    expect(board.terrain[idx]?.kind).toBe('forest')

    const player = memorycreateboardobjectfromkind(
      board,
      { x: 2, y: 2 },
      MEMORY_LABEL.PLAYER,
      'pid_hero',
    )!
    memoryensureboardready(board)

    const moved = memorymoveobject(book, board, player, dest)
    expect(moved).toBe(true)
    expect(board.terrain[idx]).toBeUndefined()
    expect(player.x).toBe(dest.x)
    expect(player.y).toBe(dest.y)
    const flags = memoryreadflags(book, 'pid_hero')
    expect(flags.forestnote).toBeTruthy()
    // $ticker survives #die on board.tickers
    expect(board.tickers?.[String(idx)]?.text).toBe(
      'A path is cleared through the forest.',
    )
    const tickers: TICKER[] = []
    memoryappendboardtickers(board, tickers)
    expect(tickers).toEqual([
      {
        id: String(idx),
        prefix: expect.stringContaining('$CYAN'),
        text: expect.stringContaining('A path is cleared through the forest.'),
        tickertime: book.timestamp,
      },
    ])
  })

  it('runs :touch on solid terrain without clearing when no #die', () => {
    const { book, board } = setup([SOLID_TOUCH])
    const dest = { x: 4, y: 4 }
    const idx = dest.x + dest.y * BOARD_WIDTH
    memorywriteterrainfromkind(board, dest, 'wallnote')
    const player = memorycreateboardobjectfromkind(
      board,
      { x: 3, y: 4 },
      MEMORY_LABEL.PLAYER,
      'pid_hero',
    )!
    memoryensureboardready(board)

    const moved = memorymoveobject(book, board, player, dest)
    expect(moved).toBe(false)
    expect(board.terrain[idx]?.kind).toBe('wallnote')
    expect(memoryreadflags(book, 'pid_hero').walltouched).toBe(1)
    expect(player.x).toBe(3)
  })

  it('runs :touch when a player lands on walkable terrain', () => {
    const { book, board } = setup([FAKE_TOUCH])
    const dest = { x: 6, y: 4 }
    const idx = dest.x + dest.y * BOARD_WIDTH
    memorywriteterrainfromkind(board, dest, 'fake')
    expect(board.terrain[idx]?.kind).toBe('fake')

    const player = memorycreateboardobjectfromkind(
      board,
      { x: 5, y: 4 },
      MEMORY_LABEL.PLAYER,
      'pid_hero',
    )!
    memoryensureboardready(board)

    const moved = memorymoveobject(book, board, player, dest)
    expect(moved).toBe(true)
    expect(player.x).toBe(dest.x)
    expect(player.y).toBe(dest.y)
    expect(memoryreadflags(book, 'pid_hero').fakenote).toBeTruthy()
    // $ticker lands on board.tickers keyed by terrain index
    expect(board.tickers?.[String(idx)]?.text).toBe(
      'Fake wall - secret passage!',
    )
    expect(board.tickers?.[String(idx)]?.tickertime).toBe(book.timestamp)
    expect(board.tickers?.pid_hero).toBeUndefined()
    const tickers: TICKER[] = []
    memoryappendboardtickers(board, tickers)
    expect(tickers).toEqual([
      {
        id: String(idx),
        prefix: expect.stringContaining('$CYAN'),
        text: expect.stringContaining('Fake wall - secret passage!'),
        tickertime: book.timestamp,
      },
    ])
  })

  it('runs :touch on swimable terrain bump without moving the player', () => {
    const { book, board } = setup([WATER_TOUCH])
    const dest = { x: 7, y: 4 }
    const idx = dest.x + dest.y * BOARD_WIDTH
    memorywriteterrainfromkind(board, dest, 'water')
    expect(board.terrain[idx]?.kind).toBe('water')

    const player = memorycreateboardobjectfromkind(
      board,
      { x: 6, y: 4 },
      MEMORY_LABEL.PLAYER,
      'pid_hero',
    )!
    memoryensureboardready(board)

    const moved = memorymoveobject(book, board, player, dest)
    expect(moved).toBe(false)
    expect(player.x).toBe(6)
    expect(player.y).toBe(4)
    expect(memoryreadflags(book, 'pid_hero').waternote).toBe(1)
    expect(board.tickers?.[String(idx)]?.text).toBe(
      'Your way is blocked by water.',
    )
    expect(board.tickers?.[String(idx)]?.tickertime).toBe(book.timestamp)
    expect(board.tickers?.pid_hero).toBeUndefined()
    const tickers: TICKER[] = []
    memoryappendboardtickers(board, tickers)
    expect(tickers).toEqual([
      {
        id: String(idx),
        prefix: expect.stringContaining('$CYAN'),
        text: expect.stringContaining('Your way is blocked by water.'),
        tickertime: book.timestamp,
      },
    ])
  })

  it('no-ops when terrain has no :touch label', () => {
    const { book, board } = setup([SOLID_PLAIN])
    const dest = { x: 5, y: 5 }
    const idx = dest.x + dest.y * BOARD_WIDTH
    memorywriteterrainfromkind(board, dest, 'solid')
    const player = memorycreateboardobjectfromkind(
      board,
      { x: 4, y: 5 },
      MEMORY_LABEL.PLAYER,
      'pid_hero',
    )!
    memoryensureboardready(board)

    const moved = memorymoveobject(book, board, player, dest)
    expect(moved).toBe(false)
    expect(board.terrain[idx]?.kind).toBe('solid')
    expect(player.x).toBe(4)
  })

  it('edge entry clears forest terrain and places the player', () => {
    const forestpage = memorycreatecodepage(FOREST, {})
    const playerpage = memorycreatecodepage('@player\n', {})
    const boarda = memorycreatecodepage('@board src\n', {})
    const boardb = memorycreatecodepage('@board dest\n', {})
    const book = memorycreatebook([playerpage, forestpage, boarda, boardb])
    memoryresetbooks([book])
    memorywritemainbook(book.id)
    const src = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(boarda)!
    const dest = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(boardb)!
    src.id = boarda.id
    dest.id = boardb.id
    memoryensureboardready(src)
    memoryensureboardready(dest)

    const destpt = { x: 2, y: 3 }
    const idx = destpt.x + destpt.y * BOARD_WIDTH
    memorywriteterrainfromkind(dest, destpt, 'forest')
    expect(dest.terrain[idx]?.kind).toBe('forest')
    // Source must stay empty at that index so a wrong-board #die is visible.
    expect(src.terrain[idx]).toBeUndefined()

    const player = 'pid_testplayer01'
    memorycreateboardobjectfromkind(
      src,
      { x: 5, y: 5 },
      MEMORY_LABEL.PLAYER,
      player,
    )
    memorywriteflag(book, player, 'board', src.id)
    READ_CONTEXT.book = book
    // Edge walks keep READ_CONTEXT.board on the source board.
    READ_CONTEXT.board = src
    READ_CONTEXT.timestamp = book.timestamp

    const ok = memorymoveplayertoboard(book, player, dest.id, destpt, {
      x: 1,
      y: 0,
    })
    expect(ok).toBe(true)
    expect(dest.terrain[idx]).toBeUndefined()
    expect(src.terrain[idx]).toBeUndefined()
    expect(dest.objects[player]?.x).toBe(destpt.x)
    expect(dest.objects[player]?.y).toBe(destpt.y)
    expect(
      memoryreadelement(dest, destpt, READ_LAYER.OBJECT)?.id,
    ).toBe(player)
  })

  it('edge entry still refuses plain solid terrain', () => {
    const solidpage = memorycreatecodepage(SOLID_PLAIN, {})
    const playerpage = memorycreatecodepage('@player\n', {})
    const boarda = memorycreatecodepage('@board src\n', {})
    const boardb = memorycreatecodepage('@board dest\n', {})
    const book = memorycreatebook([playerpage, solidpage, boarda, boardb])
    memoryresetbooks([book])
    memorywritemainbook(book.id)
    const src = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(boarda)!
    const destboard = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(boardb)!
    src.id = boarda.id
    destboard.id = boardb.id
    memoryensureboardready(src)
    memoryensureboardready(destboard)

    const destpt = { x: 2, y: 3 }
    const idx = destpt.x + destpt.y * BOARD_WIDTH
    memorywriteterrainfromkind(destboard, destpt, 'solid')
    // collision may come from kinddata; ensure solid for blocker check
    destboard.terrain[idx]!.collision = COLLISION.ISSOLID

    const player = 'pid_testplayer01'
    memorycreateboardobjectfromkind(
      src,
      { x: 5, y: 5 },
      MEMORY_LABEL.PLAYER,
      player,
    )
    memorywriteflag(book, player, 'board', src.id)
    READ_CONTEXT.book = book
    READ_CONTEXT.board = src

    const ok = memorymoveplayertoboard(book, player, destboard.id, destpt, {
      x: 1,
      y: 0,
    })
    expect(ok).toBe(false)
    expect(destboard.terrain[idx]?.kind).toBe('solid')
    expect(src.objects[player]).toBeDefined()
    expect(destboard.objects[player]).toBeUndefined()
  })

  it('edge entry onto walkable terrain runs :touch after placing the player', () => {
    const fakepage = memorycreatecodepage(FAKE_TOUCH, {})
    const playerpage = memorycreatecodepage('@player\n', {})
    const boarda = memorycreatecodepage('@board src\n', {})
    const boardb = memorycreatecodepage('@board dest\n', {})
    const book = memorycreatebook([playerpage, fakepage, boarda, boardb])
    memoryresetbooks([book])
    memorywritemainbook(book.id)
    const src = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(boarda)!
    const destboard = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(boardb)!
    src.id = boarda.id
    destboard.id = boardb.id
    memoryensureboardready(src)
    memoryensureboardready(destboard)

    const destpt = { x: 2, y: 4 }
    memorywriteterrainfromkind(destboard, destpt, 'fake')

    const player = 'pid_testplayer01'
    memorycreateboardobjectfromkind(
      src,
      { x: 5, y: 5 },
      MEMORY_LABEL.PLAYER,
      player,
    )
    memorywriteflag(book, player, 'board', src.id)
    READ_CONTEXT.book = book
    READ_CONTEXT.board = src
    READ_CONTEXT.timestamp = book.timestamp

    const ok = memorymoveplayertoboard(book, player, destboard.id, destpt, {
      x: 1,
      y: 0,
    })
    expect(ok).toBe(true)
    expect(destboard.objects[player]?.x).toBe(destpt.x)
    expect(destboard.objects[player]?.y).toBe(destpt.y)
    expect(memoryreadflags(book, player).fakenote).toBeTruthy()
  })
})
