import type { CHIP } from 'zss/chip'
import { compilescript } from 'zss/feature/lang/langcompileclient'
import { cleartickreadcontextall } from 'zss/firmware/runtime'
import { memorycreateboardobjectfromkind } from 'zss/memory/boardlifecycle'
import { memoryensureboardready } from 'zss/memory/boardlookup'
import { memorycreatebook } from 'zss/memory/bookoperations'
import {
  memorycreatecodepage,
  memoryreadcodepagedata,
} from 'zss/memory/codepageoperations'
import { memorysendtoelements } from 'zss/memory/gamesend'
import { memoryhaltallchips, memorytickobject } from 'zss/memory/runtime'
import { memoryresetbooks, memorywritemainbook } from 'zss/memory/session'
import { CODE_PAGE_TYPE } from 'zss/memory/types'
import { READ_CONTEXT } from 'zss/words/reader'

const GOBLIN = `@goblin
@cycle 1
#end
:fresh
#set p1 arg
#end
`

function stubchip(id: string): CHIP {
  return {
    id: () => id,
    send: jest.fn(),
    set: jest.fn(),
  } as unknown as CHIP
}

describe('#send trailing args', () => {
  afterEach(() => {
    cleartickreadcontextall()
    memoryhaltallchips()
    memoryresetbooks([])
  })

  function setupgoblin() {
    const build = compilescript('goblin', GOBLIN)
    expect(build.errors ?? []).toEqual([])
    const page = memorycreatecodepage(GOBLIN, {})
    const boardpage = memorycreatecodepage('@board arena\n', {})
    const book = memorycreatebook([page, boardpage])
    memoryresetbooks([book])
    memorywritemainbook(book.id)
    const board = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(boardpage)!
    board.id = boardpage.id
    memoryensureboardready(board)
    const goblin = memorycreateboardobjectfromkind(
      board,
      { x: 4, y: 4 },
      'goblin',
      'oid_goblin',
    )!
    const sender = memorycreateboardobjectfromkind(
      board,
      { x: 1, y: 1 },
      'goblin',
      'oid_sender',
    )!
    book.timestamp = 100
    READ_CONTEXT.book = book
    READ_CONTEXT.board = board
    READ_CONTEXT.element = sender
    READ_CONTEXT.elementid = sender.id ?? ''
    READ_CONTEXT.timestamp = 100
    return { book, board, goblin, sender }
  }

  function tickgoblin(
    book: ReturnType<typeof setupgoblin>['book'],
    board: ReturnType<typeof setupgoblin>['board'],
    goblin: ReturnType<typeof setupgoblin>['goblin'],
  ) {
    const kindcode = `${goblin.kinddata?.code ?? ''}\n${goblin.code ?? ''}`
    memorytickobject(book, board, goblin, kindcode)
  }

  it('sets arg from #goblin:fresh banana', () => {
    const { book, board, goblin, sender } = setupgoblin()
    memorysendtoelements(stubchip(sender.id ?? ''), sender, {
      targetname: 'oid_goblin',
      label: 'fresh',
      args: ['banana'],
    })
    tickgoblin(book, board, goblin)
    expect(goblin.arg).toBe('banana')
    expect(goblin.p1).toBe('banana')
  })

  it('joins multiple trailing words into arg', () => {
    const { book, board, goblin, sender } = setupgoblin()
    memorysendtoelements(stubchip(sender.id ?? ''), sender, {
      targetname: 'oid_goblin',
      label: 'fresh',
      args: ['cave', 'troll'],
    })
    tickgoblin(book, board, goblin)
    expect(goblin.arg).toBe('cave troll')
    expect(goblin.p1).toBe('cave troll')
  })

  it('leaves arg unchanged when send has no trailing words', () => {
    const { book, board, goblin, sender } = setupgoblin()
    goblin.arg = 'keep'
    memorysendtoelements(stubchip(sender.id ?? ''), sender, {
      targetname: 'oid_goblin',
      label: 'fresh',
      args: [],
    })
    tickgoblin(book, board, goblin)
    expect(goblin.arg).toBe('keep')
    expect(goblin.p1).toBe('keep')
  })
})
