import type { CHIP } from 'zss/chip'
import { BOARD_FIRMWARE } from 'zss/firmware/board'
import { pttoindex } from 'zss/mapping/2d'
import {
  memorycreateboardobjectfromkind,
  memorywriteterrainfromkind,
} from 'zss/memory/boardlifecycle'
import { memoryensureboardready } from 'zss/memory/boardlookup'
import { memorycreatebook } from 'zss/memory/bookoperations'
import {
  memorycreatecodepage,
  memoryreadcodepagedata,
} from 'zss/memory/codepageoperations'
import { memoryhaltallchips } from 'zss/memory/runtime'
import { memoryresetbooks, memorywritemainbook } from 'zss/memory/session'
import { BOARD_WIDTH, CODE_PAGE_TYPE } from 'zss/memory/types'
import { READ_CONTEXT } from 'zss/words/reader'

const QUERY = 'oid_putter'

function makechip() {
  return {
    set: jest.fn(),
    get: jest.fn(),
    yield: jest.fn(),
  } as unknown as CHIP
}

describe('#put under writes current-board terrain', () => {
  afterEach(() => {
    memoryhaltallchips()
    READ_CONTEXT.board = undefined
    READ_CONTEXT.book = undefined
    READ_CONTEXT.element = undefined
    READ_CONTEXT.elementid = ''
    READ_CONTEXT.elementfocus = ''
    READ_CONTEXT.timestamp = 0
    READ_CONTEXT.get = undefined
    READ_CONTEXT.words = []
    memoryresetbooks([])
  })

  it('writes current-board terrain and leaves the under board unchanged', () => {
    const wallpage = memorycreatecodepage('@terrain wall\n@char 219\n', {})
    const slimepage = memorycreatecodepage('@terrain slime\n@char 42\n', {})
    const objectpage = memorycreatecodepage('@gem\n@cycle 1\n#end\n', {})
    const cavepage = memorycreatecodepage('@board cave\n', {})
    const arenapage = memorycreatecodepage('@board arena\n', {})
    const book = memorycreatebook([
      wallpage,
      slimepage,
      objectpage,
      cavepage,
      arenapage,
    ])
    memoryresetbooks([book])
    memorywritemainbook(book.id)

    const board = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(arenapage)!
    board.id = arenapage.id
    board.under = cavepage.id
    memoryensureboardready(board)

    const underboard = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(cavepage)!
    underboard.id = cavepage.id
    memoryensureboardready(underboard)

    memorywriteterrainfromkind(board, { x: 5, y: 5 }, 'wall')
    memorywriteterrainfromkind(underboard, { x: 5, y: 5 }, 'wall')
    const query = memorycreateboardobjectfromkind(
      board,
      { x: 5, y: 5 },
      'gem',
      QUERY,
    )!

    READ_CONTEXT.book = book
    READ_CONTEXT.board = board
    READ_CONTEXT.element = query
    READ_CONTEXT.elementid = QUERY
    READ_CONTEXT.elementfocus = QUERY
    READ_CONTEXT.timestamp = 1

    const put = BOARD_FIRMWARE.getcommand('put')!
    put(makechip(), ['under', 'slime'])

    expect(board.terrain[pttoindex({ x: 5, y: 5 }, BOARD_WIDTH)]?.kind).toBe(
      'slime',
    )
    expect(
      underboard.terrain[pttoindex({ x: 5, y: 5 }, BOARD_WIDTH)]?.kind,
    ).toBe('wall')
  })
})
