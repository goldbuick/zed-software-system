import {
  LAYER_TYPE,
  VIEWSCALE,
  type LAYER_CONTROL,
} from 'zss/gadget/data/types'
import { memorycreateboardobjectfromkind } from 'zss/memory/boardlifecycle'
import { memoryensureboardready } from 'zss/memory/boardlookup'
import {
  memorycreatebook,
  memoryreadflag,
  memorywriteflag,
} from 'zss/memory/bookoperations'
import {
  memorycreatecodepage,
  memoryreadcodepagedata,
} from 'zss/memory/codepageoperations'
import {
  memoryconverttogadgetcontrollayer,
  memoryreadgadgetviewgraphics,
  memoryreadgraphics,
} from 'zss/memory/rendering'
import { memoryresetbooks, memorywritemainbook } from 'zss/memory/session'
import { CODE_PAGE_TYPE, MEMORY_LABEL } from 'zss/memory/types'

const PLAYER = 'pid_player'

describe('under-edit gadget view graphics', () => {
  afterEach(() => {
    memoryresetbooks([])
  })

  function setupboard() {
    const boardpage = memorycreatecodepage('@board test\n', {})
    const book = memorycreatebook([boardpage])
    memoryresetbooks([book])
    memorywritemainbook(book.id)
    const board = memoryreadcodepagedata(boardpage, CODE_PAGE_TYPE.BOARD)!
    return { book, board }
  }

  function setupplayerboard() {
    const { book, board } = setupboard()
    memoryensureboardready(board)
    memorycreateboardobjectfromkind(
      board,
      { x: 3, y: 4 },
      MEMORY_LABEL.PLAYER,
      PLAYER,
    )
    return { book, board }
  }

  it('keeps flag graphics and camera when not editing under', () => {
    const { book, board } = setupboard()
    memorywriteflag(book, PLAYER, 'graphics', 'iso' as never)
    memorywriteflag(book, PLAYER, 'camera', 'near' as never)
    memorywriteflag(book, PLAYER, 'editboard', 'mid' as never)

    expect(memoryreadgadgetviewgraphics(PLAYER, board)).toEqual(
      memoryreadgraphics(PLAYER, board),
    )
    expect(memoryreadgadgetviewgraphics(PLAYER, board).graphics).toBe('iso')
    expect(memoryreadgadgetviewgraphics(PLAYER, board).camera).toBe('near')
  })

  it('forces flat + far while editing under and leaves flags unchanged', () => {
    const { book, board } = setupboard()
    board.facing = 90
    memorywriteflag(book, PLAYER, 'graphics', 'iso' as never)
    memorywriteflag(book, PLAYER, 'camera', 'near' as never)
    memorywriteflag(book, PLAYER, 'editboard', 'under' as never)

    const view = memoryreadgadgetviewgraphics(PLAYER, board)
    expect(view.graphics).toBe('flat')
    expect(view.camera).toBe('far')
    expect(view.facing).toBe(90)
    expect(memoryreadflag(book, PLAYER, 'graphics')).toBe('iso')
    expect(memoryreadflag(book, PLAYER, 'camera')).toBe('near')
    expect(memoryreadgraphics(PLAYER, board).graphics).toBe('iso')
  })

  it('keeps flag graphics for over-board edit', () => {
    const { book, board } = setupboard()
    memorywriteflag(book, PLAYER, 'graphics', 'fpv' as never)
    memorywriteflag(book, PLAYER, 'camera', 'mid' as never)
    memorywriteflag(book, PLAYER, 'editboard', 'over' as never)

    const view = memoryreadgadgetviewgraphics(PLAYER, board)
    expect(view.graphics).toBe('fpv')
    expect(view.camera).toBe('mid')
  })

  it('emits flat graphics and far viewscale on the control layer while editing under', () => {
    const { book, board } = setupplayerboard()
    memorywriteflag(book, PLAYER, 'graphics', 'iso' as never)
    memorywriteflag(book, PLAYER, 'camera', 'near' as never)
    memorywriteflag(book, PLAYER, 'editboard', 'under' as never)

    const [control] = memoryconverttogadgetcontrollayer(PLAYER, 1000, board)
    expect(control.type).toBe(LAYER_TYPE.CONTROL)
    const layer = control as LAYER_CONTROL
    expect(layer.graphics).toBe('flat')
    expect(layer.viewscale).toBe(VIEWSCALE.FAR)
  })

  it('maps flag camera and graphics onto control when not editing under', () => {
    const { book, board } = setupplayerboard()
    memorywriteflag(book, PLAYER, 'graphics', 'iso' as never)
    memorywriteflag(book, PLAYER, 'camera', 'near' as never)
    memorywriteflag(book, PLAYER, 'editboard', 'mid' as never)

    const [control] = memoryconverttogadgetcontrollayer(PLAYER, 1001, board)
    const layer = control as LAYER_CONTROL
    expect(layer.graphics).toBe('iso')
    expect(layer.viewscale).toBe(VIEWSCALE.NEAR)
  })
})
