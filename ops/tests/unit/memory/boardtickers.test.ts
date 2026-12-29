import type { TICKER } from 'zss/gadget/data/types'
import { TICK_FPS } from 'zss/mapping/tick'
import {
  memoryclearticker,
  memoryexpireboardtickers,
  memorysetticker,
  memorysettickerfromelement,
  memorytickerelementkey,
} from 'zss/memory/boardtickers'
import { memoryappendboardtickers } from 'zss/memory/rendering'
import { BOARD, BOARD_ELEMENT, BOARD_WIDTH } from 'zss/memory/types'
import { CATEGORY } from 'zss/words/types'

jest.mock('zss/memory/session', () => ({
  ...jest.requireActual('zss/memory/session'),
  memoryreadmainbook: () => ({ id: 'main', timestamp: 100 }),
}))

describe('boardtickers', () => {
  function emptyboard(): BOARD {
    return {
      id: 'b1',
      name: 'b1',
      terrain: new Array(BOARD_WIDTH * 25).fill(undefined),
      objects: {},
    }
  }

  it('memorytickerelementkey uses object id', () => {
    const element: BOARD_ELEMENT = {
      id: 'obj9',
      category: CATEGORY.ISOBJECT,
    }
    expect(memorytickerelementkey(element)).toBe('obj9')
  })

  it('memorytickerelementkey uses terrain board index', () => {
    const element: BOARD_ELEMENT = {
      category: CATEGORY.ISTERRAIN,
      x: 2,
      y: 1,
    }
    expect(memorytickerelementkey(element)).toBe(String(2 + BOARD_WIDTH))
  })

  it('memorysetticker / memoryclearticker upsert and delete', () => {
    const board = emptyboard()
    memorysetticker(board, 'obj1', 'hi', 10, { name: 'npc' })
    expect(board.tickers?.obj1).toEqual({
      text: 'hi',
      tickertime: 10,
      name: 'npc',
    })
    memoryclearticker(board, 'obj1')
    expect(board.tickers?.obj1).toBeUndefined()
  })

  it('memorysetticker empty text clears', () => {
    const board = emptyboard()
    memorysetticker(board, 'obj1', 'hi', 10)
    memorysetticker(board, 'obj1', '', 11)
    expect(board.tickers?.obj1).toBeUndefined()
  })

  it('memorysettickerfromelement snapshots display fields', () => {
    const board = emptyboard()
    const element: BOARD_ELEMENT = {
      id: 'oid',
      category: CATEGORY.ISOBJECT,
      name: 'chest',
      kind: 'chest',
      char: 2,
      color: 15,
      bg: 0,
    }
    memorysettickerfromelement(board, element, 'loot', 7)
    expect(board.tickers?.oid).toEqual({
      text: 'loot',
      tickertime: 7,
      name: 'chest',
      kind: 'chest',
      char: 2,
      color: 15,
      bg: 0,
    })
  })

  it('memoryexpireboardtickers drops old entries', () => {
    const board = emptyboard()
    memorysetticker(board, 'fresh', 'a', 100)
    memorysetticker(board, 'stale', 'b', 100 - TICK_FPS * 5 - 1)
    memoryexpireboardtickers(board, 100)
    expect(board.tickers?.fresh?.text).toBe('a')
    expect(board.tickers?.stale).toBeUndefined()
  })

  it('memoryexpireboardtickers keeps long entries long enough to scroll', () => {
    const board = emptyboard()
    memorysetticker(board, 'long', 'x'.repeat(300), 0)
    memoryexpireboardtickers(board, TICK_FPS * 20)
    expect(board.tickers?.long).toBeDefined()
    memoryexpireboardtickers(board, TICK_FPS * 25 + 1)
    expect(board.tickers?.long).toBeUndefined()
  })

  it('memoryappendboardtickers keys by id and index; uses snapshot when gone', () => {
    const board = emptyboard()
    const idx = 3 + 2 * BOARD_WIDTH
    board.objects.obj1 = {
      id: 'obj1',
      category: CATEGORY.ISOBJECT,
      name: 'npc',
      kind: 'object',
    }
    board.terrain[idx] = {
      category: CATEGORY.ISTERRAIN,
      name: 'water',
      kind: 'water',
      x: 3,
      y: 2,
    }
    memorysetticker(board, 'obj1', 'hello', 100)
    memorysetticker(board, String(idx), 'splash', 100, {
      name: 'forest',
      kind: 'forest',
    })
    // live terrain still present for idx; also a die-surviving stub key
    memorysetticker(board, '999', 'gone', 100, {
      name: 'forest',
      kind: 'forest',
    })

    const tickers: TICKER[] = []
    memoryappendboardtickers(board, tickers)
    const byid = Object.fromEntries(tickers.map((t) => [t.id, t]))
    expect(byid.obj1?.text).toContain('hello')
    expect(byid[String(idx)]?.text).toContain('splash')
    expect(byid['999']?.text).toContain('gone')
    expect(byid['999']?.text).toBe('gone')
    expect(byid['999']?.prefix).toContain('$CYAN')
  })
})
