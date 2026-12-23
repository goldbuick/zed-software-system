/**
 * One-cell inspect offers the same batch clipboard links as an area selection.
 */
import { RUNTIME } from 'zss/config'
import { durableget, durableupdate } from 'zss/feature/durable'
import { scrollwritelines } from 'zss/gadget/data/scrollwritelines'
import { READ_LAYER, memoryreadelement } from 'zss/memory/boardaccess'
import { memorywriteterrainfromkind } from 'zss/memory/boardlifecycle'
import {
  memorycreatebook,
  memoryreadflag,
} from 'zss/memory/bookoperations'
import {
  memorycreatecodepage,
  memoryreadcodepagedata,
} from 'zss/memory/codepageoperations'
import { memoryinspect } from 'zss/memory/inspection'
import {
  memoryinspectbatchcommand,
  memoryinspectcopy,
  memoryinspectpaste,
} from 'zss/memory/inspectionbatch'
import {
  memorywritebookplayerboard,
  memorywritegadgetboard,
} from 'zss/memory/playermanagement'
import { memoryresetbooks } from 'zss/memory/session'
import { BOARD, CODE_PAGE_TYPE } from 'zss/memory/types'
import { inspectormarkeditlift } from 'zss/screens/inspector/inspectormark'

const store = new Map<string, unknown>()

jest.mock('zss/feature/durable', () => ({
  durableget: jest.fn(async () => undefined),
  durableupdate: jest.fn(async () => undefined),
}))

jest.mock('zss/gadget/data/scrollwritelines', () => ({
  scrollwritelines: jest.fn(),
}))

const PLAYER = 'pid_one_cell'
const PT = { x: 4, y: 9 }
const EMPTY = { x: 1, y: 1 }

function lasttape(): string {
  const calls = jest.mocked(scrollwritelines).mock.calls
  return calls[calls.length - 1][2] as string
}

describe('one-cell inspect clipboard', () => {
  beforeEach(() => {
    store.clear()
    jest.mocked(durableget).mockImplementation(async (key: string) => {
      return store.get(key)
    })
    jest.mocked(durableupdate).mockImplementation(async (key, updater) => {
      store.set(key, updater(store.get(key)))
    })
  })

  afterEach(() => {
    memoryresetbooks([])
    store.clear()
    jest.mocked(scrollwritelines).mockReset()
  })

  it('offers copy and cut, and paste after a buffer exists', async () => {
    const wallpage = memorycreatecodepage('@terrain wall\n@char 178\n', {})
    const boardpage = memorycreatecodepage('@board title\n', {})
    const book = memorycreatebook([wallpage, boardpage])
    memoryresetbooks([book], book.id)
    const board = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(boardpage)!
    memorywritebookplayerboard(book, PLAYER, board.id)
    memorywriteterrainfromkind(board, PT, 'wall')

    await memoryinspect(PLAYER, PT, PT)
    const before = lasttape()
    expect(before).toContain('copy elements')
    expect(before).toContain('cut elements')
    expect(before).not.toContain('paste elements')
    expect(before).toContain(`copy:${PT.x},${PT.y},${PT.x},${PT.y}`)

    await memoryinspect(PLAYER, EMPTY, EMPTY)
    const emptybefore = lasttape()
    expect(emptybefore).toContain('copy elements')
    expect(emptybefore).toContain('cut elements')
    expect(emptybefore).not.toContain('paste elements')
    expect(emptybefore).toContain(
      `copy:${EMPTY.x},${EMPTY.y},${EMPTY.x},${EMPTY.y}`,
    )

    await memoryinspectcopy(PLAYER, PT, PT, 'copyall')

    await memoryinspect(PLAYER, PT, PT)
    const after = lasttape()
    expect(after).toContain('copy elements')
    expect(after).toContain('cut elements')
    expect(after).toContain('paste elements')
    expect(after).toContain(`paste:${PT.x},${PT.y},${PT.x},${PT.y}`)

    await memoryinspect(PLAYER, EMPTY, EMPTY)
    const emptyafter = lasttape()
    expect(emptyafter).toContain('paste elements')
    expect(emptyafter).toContain(
      `paste:${EMPTY.x},${EMPTY.y},${EMPTY.x},${EMPTY.y}`,
    )
  })
})

function terrainkind(board: BOARD, pt: { x: number; y: number }) {
  return memoryreadelement(board, pt, READ_LAYER.TERRAIN)?.kind ?? ''
}

function linkedboards(withover: boolean, withunder: boolean) {
  const wallpage = memorycreatecodepage('@terrain wall\n@char 178\n', {})
  const midpage = memorycreatecodepage('@board midboard\n', {})
  const overpage = withover
    ? memorycreatecodepage('@board overboard\n', {})
    : undefined
  const underpage = withunder
    ? memorycreatecodepage('@board underboard\n', {})
    : undefined
  const pages = [wallpage, midpage]
  if (overpage) {
    pages.push(overpage)
  }
  if (underpage) {
    pages.push(underpage)
  }
  const book = memorycreatebook(pages)
  memoryresetbooks([book], book.id)
  const mid = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(midpage)!
  const over = overpage
    ? memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(overpage)
    : undefined
  const under = underpage
    ? memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(underpage)
    : undefined
  if (over) {
    mid.over = over.id
  }
  if (under) {
    mid.under = under.id
  }
  memorywritebookplayerboard(book, PLAYER, mid.id)
  memorywriteterrainfromkind(mid, PT, 'wall')
  return { book, mid, over, under }
}

describe('gadget edit board', () => {
  beforeEach(() => {
    store.clear()
    jest.mocked(durableget).mockImplementation(async (key: string) => {
      return store.get(key)
    })
    jest.mocked(durableupdate).mockImplementation(async (key, updater) => {
      store.set(key, updater(store.get(key)))
    })
  })

  afterEach(() => {
    memoryresetbooks([])
    store.clear()
    jest.mocked(scrollwritelines).mockReset()
  })

  it('pastes onto the over board and leaves the player board unchanged', async () => {
    const { book, mid, over } = linkedboards(true, false)
    await memoryinspectcopy(PLAYER, PT, PT, 'copyterrain')
    expect(memorywritegadgetboard(PLAYER, 'over')).toBe(true)
    expect(memoryreadflag(book, PLAYER, 'editboard')).toBe('over')

    await memoryinspectpaste(PLAYER, EMPTY, EMPTY, 'pasteterrain')
    expect(terrainkind(over!, EMPTY)).toBe('wall')
    expect(terrainkind(mid, EMPTY)).toBe('')
    expect(terrainkind(mid, PT)).toBe('wall')
  })

  it('pastes onto the under board and leaves the player board unchanged', async () => {
    const { mid, under } = linkedboards(false, true)
    await memoryinspectcopy(PLAYER, PT, PT, 'copyterrain')
    expect(memorywritegadgetboard(PLAYER, 'under')).toBe(true)

    await memoryinspectpaste(PLAYER, EMPTY, EMPTY, 'pasteterrain')
    expect(terrainkind(under!, EMPTY)).toBe('wall')
    expect(terrainkind(mid, EMPTY)).toBe('')
    expect(terrainkind(mid, PT)).toBe('wall')
  })

  it('refuses over and under when those boards are missing', () => {
    const { book, mid } = linkedboards(false, false)
    expect(memorywritegadgetboard(PLAYER, 'over')).toBe(false)
    expect(memorywritegadgetboard(PLAYER, 'under')).toBe(false)
    expect(memoryreadflag(book, PLAYER, 'editboard')).toBeUndefined()
    expect(terrainkind(mid, PT)).toBe('wall')
  })

  it('lists the other layers on the inspect tape', async () => {
    const { book } = linkedboards(true, true)
    await memoryinspect(PLAYER, EMPTY, EMPTY)
    const midtape = lasttape()
    expect(midtape).toContain('inspect over: overboard')
    expect(midtape).toContain('inspect under: underboard')
    expect(midtape).not.toContain('inspect mid: midboard')

    await memoryinspectbatchcommand('editboard:over', PLAYER)
    expect(memoryreadflag(book, PLAYER, 'editboard')).toBe('over')
    await memoryinspect(PLAYER, EMPTY, EMPTY)
    const overtape = lasttape()
    expect(overtape).toContain('inspect mid: midboard')
    expect(overtape).toContain('inspect under: underboard')
    expect(overtape).not.toContain('inspect over:')

    await memoryinspectbatchcommand('editboard:under', PLAYER)
    await memoryinspect(PLAYER, EMPTY, EMPTY)
    const undertape = lasttape()
    expect(undertape).toContain('inspect mid: midboard')
    expect(undertape).toContain('inspect over: overboard')
    expect(undertape).not.toContain('inspect under:')
  })
})

describe('inspector edit lift', () => {
  it('lifts the cursor onto the over stack', () => {
    const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
    expect(inspectormarkeditlift('flat', 'mid', 4)).toBe(0)
    expect(inspectormarkeditlift('flat', 'under', 4)).toBe(0)
    expect(inspectormarkeditlift('iso', 'over', 4)).toBe(drawheight + 1)
    expect(inspectormarkeditlift('fpv', 'over', 4)).toBe(drawheight + 1)
    expect(inspectormarkeditlift('mode7', 'over', 4)).toBe(drawheight * 1.75)
    expect(inspectormarkeditlift('flat', 'over', 4)).toBe(5)
  })
})
