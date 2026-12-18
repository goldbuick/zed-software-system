import { cleartickreadcontextall } from 'zss/firmware/runtime'
import { READ_LAYER, memoryreadelement } from 'zss/memory/boardaccess'
import { memorycreateboardobjectfromkind } from 'zss/memory/boardlifecycle'
import { memoryensureboardready } from 'zss/memory/boardlookup'
import { memorycreatebook } from 'zss/memory/bookoperations'
import {
  memorycreatecodepage,
  memoryreadcodepagedata,
} from 'zss/memory/codepageoperations'
import { memoryhaltallchips, memorytickmain } from 'zss/memory/runtime'
import { memoryresetbooks, memorywritemainbook } from 'zss/memory/session'
import { CODE_PAGE_TYPE } from 'zss/memory/types'

const SPAWNER_CYCLE1 = `@spawner
@cycle 1
:think
#put e walker
#end
`

const WALKER_CYCLE1 = `@walker
@cycle 1
@char 2
#walk e
#end
`

const SPAWNER_DEFAULT = `@spawner
@cycle 1
:think
#put e slowwalker
#end
`

const WALKER_DEFAULT = `@slowwalker
@char 2
#walk e
#end
`

describe('same-tick create joins the walk when cycle is 1', () => {
  afterEach(() => {
    memoryhaltallchips()
    cleartickreadcontextall()
    memoryresetbooks([])
  })

  it('ticks a #put @cycle 1 object in the same memorytickmain', () => {
    const spawnerpage = memorycreatecodepage(SPAWNER_CYCLE1, {})
    const walkerpage = memorycreatecodepage(WALKER_CYCLE1, {})
    const boardpage = memorycreatecodepage('@board arena\n', {})
    const book = memorycreatebook([spawnerpage, walkerpage, boardpage])
    memoryresetbooks([book])
    memorywritemainbook(book.id)

    const board = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(boardpage)!
    board.id = boardpage.id
    memoryensureboardready(board)
    const spawner = memorycreateboardobjectfromkind(
      board,
      { x: 5, y: 5 },
      'spawner',
      'oid_spawner',
    )
    expect(spawner).toBeDefined()

    memorytickmain(1, [board])
    const walked = memoryreadelement(board, { x: 7, y: 5 }, READ_LAYER.OBJECT)
    expect(walked?.kind).toBe('walker')
    expect(
      memoryreadelement(board, { x: 6, y: 5 }, READ_LAYER.OBJECT)?.kind,
    ).toBeUndefined()
  })

  it('leaves a default-cycle #put object unmoved until a later tick', () => {
    const spawnerpage = memorycreatecodepage(SPAWNER_DEFAULT, {})
    const walkerpage = memorycreatecodepage(WALKER_DEFAULT, {})
    const boardpage = memorycreatecodepage('@board arena\n', {})
    const book = memorycreatebook([spawnerpage, walkerpage, boardpage])
    memoryresetbooks([book])
    memorywritemainbook(book.id)

    const board = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(boardpage)!
    board.id = boardpage.id
    memoryensureboardready(board)
    const spawner = memorycreateboardobjectfromkind(
      board,
      { x: 5, y: 5 },
      'spawner',
      'oid_spawner',
    )
    expect(spawner).toBeDefined()

    memorytickmain(1, [board])
    expect(
      memoryreadelement(board, { x: 6, y: 5 }, READ_LAYER.OBJECT)?.kind,
    ).toBe('slowwalker')
    expect(
      memoryreadelement(board, { x: 7, y: 5 }, READ_LAYER.OBJECT)?.kind,
    ).toBeUndefined()
  })
})
