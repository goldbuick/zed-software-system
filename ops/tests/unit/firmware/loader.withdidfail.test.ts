import type { CHIP } from 'zss/chip'
import { LOADER_FIRMWARE } from 'zss/firmware/loader'
import { createchipid } from 'zss/mapping/guid'
import { memorycreateboardobjectfromkind } from 'zss/memory/boardlifecycle'
import { memoryensureboardready } from 'zss/memory/boardlookup'
import {
  memorycreatebook,
  memoryreadflags,
} from 'zss/memory/bookoperations'
import {
  memorycreatecodepage,
  memoryimportcodepage,
  memoryreadcodepagedata,
} from 'zss/memory/codepageoperations'
import { memorywritebookplayerboard } from 'zss/memory/playermanagement'
import {
  memoryreadmainbook,
  memoryresetbooks,
  memorywritemainbook,
} from 'zss/memory/session'
import { CODE_PAGE_TYPE, MEMORY_LABEL } from 'zss/memory/types'
import { READ_CONTEXT } from 'zss/words/reader'
import { CATEGORY } from 'zss/words/types'

function makechip(id: string): CHIP & { flags: Record<string, unknown> } {
  const flags: Record<string, unknown> = {}
  return {
    id: () => id,
    set: jest.fn((name: string, value: unknown) => {
      flags[name] = value
    }),
    get: jest.fn((name: string) => flags[name]),
    flags,
  } as unknown as CHIP & { flags: Record<string, unknown> }
}

function makeboardpage(name: string, pageid: string) {
  const page = memoryimportcodepage(
    {
      id: pageid,
      code: `@board ${name}\n`,
      board: {
        id: pageid,
        name,
        terrain: [],
        objects: {},
      },
    },
    { format: 'json' },
  )
  if (!page) {
    throw new Error(`failed to create board page ${pageid}`)
  }
  return page
}

function resetcontext() {
  READ_CONTEXT.board = undefined
  READ_CONTEXT.element = undefined
  READ_CONTEXT.elementid = ''
  READ_CONTEXT.elementisplayer = false
  READ_CONTEXT.elementfocus = ''
}

describe('loader didfail storage', () => {
  const loaderid = 'sid_loader_didfail'

  afterEach(() => {
    memoryresetbooks([])
    resetcontext()
  })

  it('round-trips didfail with no READ_CONTEXT.element', () => {
    const book = memorycreatebook([])
    memoryresetbooks([book])
    memorywritemainbook(book.id)
    resetcontext()

    const chip = { id: () => loaderid } as CHIP
    expect(LOADER_FIRMWARE.get?.(chip, 'didfail')).toEqual([true, 0])
    expect(LOADER_FIRMWARE.set?.(chip, 'didfail', 1)).toEqual([true, 1])
    expect(LOADER_FIRMWARE.get?.(chip, 'didfail')).toEqual([true, 1])
    expect(memoryreadflags(book, createchipid(loaderid)).didfail).toBe(1)
    expect(LOADER_FIRMWARE.set?.(chip, 'didfail', 0)).toEqual([true, 0])
    expect(LOADER_FIRMWARE.get?.(chip, 'didfail')).toEqual([true, 0])
  })
})

describe('#withXXX didfail', () => {
  const boardid = 'sid_board_arena___'
  const playerid = 'pid_12_aaaaaaaaaaaaaa'

  afterEach(() => {
    memoryresetbooks([])
    resetcontext()
  })

  function setupboard() {
    const playerkind = memorycreatecodepage(`@${MEMORY_LABEL.PLAYER}\n`, {
      object: { name: MEMORY_LABEL.PLAYER },
    })
    const goblinkind = memorycreatecodepage('@goblin\n', {
      object: { name: 'goblin' },
    })
    const boardpage = makeboardpage('arena', boardid)
    const book = memorycreatebook([playerkind, goblinkind, boardpage])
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
    return { book, board, goblin }
  }

  it('sets didfail 1 and keeps targeting when #withboard misses', () => {
    const { board } = setupboard()
    const chip = makechip('sid_loader_withboard_miss')
    READ_CONTEXT.board = board
    READ_CONTEXT.element = { x: 1, y: 2 }
    LOADER_FIRMWARE.getcommand('withboard')!(chip, ['nosuchboard'])
    expect(chip.flags.didfail).toBe(1)
    expect(READ_CONTEXT.board).toBe(board)
    expect(READ_CONTEXT.element).toEqual({ x: 1, y: 2 })
  })

  it('sets didfail 0 when #withboard hits', () => {
    const { board } = setupboard()
    const chip = makechip('sid_loader_withboard_hit')
    resetcontext()
    LOADER_FIRMWARE.getcommand('withboard')!(chip, [boardid])
    expect(chip.flags.didfail).toBe(0)
    expect(READ_CONTEXT.board?.id).toBe(board.id)
  })

  it('sets didfail 1 and keeps targeting when #withobject misses', () => {
    const { board, goblin } = setupboard()
    const chip = makechip('sid_loader_withobject_miss')
    READ_CONTEXT.board = board
    READ_CONTEXT.element = goblin
    READ_CONTEXT.elementid = goblin.id ?? ''
    LOADER_FIRMWARE.getcommand('withobject')!(chip, ['missing'])
    expect(chip.flags.didfail).toBe(1)
    expect(READ_CONTEXT.element).toBe(goblin)
    expect(READ_CONTEXT.elementid).toBe('oid_goblin')
    expect(goblin.didfail).toBeUndefined()
  })

  it('sets didfail 0 when #withobject hits', () => {
    const { board, goblin } = setupboard()
    const chip = makechip('sid_loader_withobject_hit')
    READ_CONTEXT.board = board
    resetcontext()
    READ_CONTEXT.board = board
    LOADER_FIRMWARE.getcommand('withobject')!(chip, ['oid_goblin'])
    expect(chip.flags.didfail).toBe(0)
    expect(READ_CONTEXT.element).toBe(goblin)
    expect(goblin.didfail).toBeUndefined()
  })

  it('sets didfail 1 and keeps targeting when #withplayerboard misses', () => {
    const { board } = setupboard()
    const chip = makechip('sid_loader_withplayer_miss')
    READ_CONTEXT.board = board
    READ_CONTEXT.element = { x: 3, y: 3 }
    LOADER_FIRMWARE.getcommand('withplayerboard')!(chip, [])
    expect(chip.flags.didfail).toBe(1)
    expect(READ_CONTEXT.board).toBe(board)
    expect(READ_CONTEXT.element).toEqual({ x: 3, y: 3 })
  })

  it('sets didfail 0 when #withplayerboard hits', () => {
    const { book, board } = setupboard()
    const player = memorycreateboardobjectfromkind(
      board,
      { x: 1, y: 1 },
      MEMORY_LABEL.PLAYER,
      playerid,
    )!
    player.category = CATEGORY.ISOBJECT
    player.player = playerid
    memorywritebookplayerboard(book, playerid, boardid)
    const chip = makechip('sid_loader_withplayer_hit')
    resetcontext()
    LOADER_FIRMWARE.getcommand('withplayerboard')!(chip, [])
    expect(chip.flags.didfail).toBe(0)
    expect(READ_CONTEXT.board?.id).toBe(board.id)
    expect(memoryreadmainbook()?.id).toBe(book.id)
  })
})
