import { READ_LAYER, memoryreadelement } from 'zss/memory/boardaccess'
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
import { memoryresetbooks, memorywritemainbook } from 'zss/memory/session'
import { CODE_PAGE_TYPE } from 'zss/memory/types'
import { readexpr } from 'zss/words/expr'
import { READ_CONTEXT } from 'zss/words/reader'

const QUERY = 'oid_queryobject'

describe('any under terrain match', () => {
  afterEach(() => {
    READ_CONTEXT.book = undefined
    READ_CONTEXT.board = undefined
    READ_CONTEXT.element = undefined
    READ_CONTEXT.elementid = ''
    READ_CONTEXT.elementfocus = ''
    READ_CONTEXT.words = []
    memoryresetbooks([])
  })

  function setupboard() {
    const wallpage = memorycreatecodepage('@terrain wall\n@char 219\n', {})
    const gempage = memorycreatecodepage('@gem\n@cycle 1\n#end\n', {})
    const boardpage = memorycreatecodepage('@board arena\n', {})
    const book = memorycreatebook([wallpage, gempage, boardpage])
    memoryresetbooks([book])
    memorywritemainbook(book.id)
    const board = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(boardpage)!
    board.id = boardpage.id
    memoryensureboardready(board)

    memorywriteterrainfromkind(board, { x: 5, y: 5 }, 'wall')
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
    READ_CONTEXT.elementfocus = ''
    return { board, query }
  }

  it('matches terrain under an object with any under', () => {
    const { board } = setupboard()
    READ_CONTEXT.words = ['any', 'under', 'wall']
    const [value] = readexpr(0)
    expect(Array.isArray(value)).toBe(true)
    expect(value).toHaveLength(1)
    expect(value[0].kind).toBe('wall')
    expect(
      memoryreadelement(board, { x: 5, y: 5 }, READ_LAYER.TERRAIN)?.kind,
    ).toBe('wall')
  })

  it('does not match the object sitting on that cell', () => {
    setupboard()
    READ_CONTEXT.words = ['any', 'under', 'gem']
    const [value] = readexpr(0)
    expect(value).toEqual([])
  })
})
