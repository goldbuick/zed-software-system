import { memoryupdatedrawdirty } from 'zss/memory/boarddrawdirty'
import { BOARD, BOARD_ELEMENT, BOARD_SIZE } from 'zss/memory/types'
import { COLLISION } from 'zss/words/types'

jest.mock('zss/config', () => ({
  LANG_DEV: false,
  LANG_TYPES: false,
  DEBUG_SHOW_CODE: false,
  TRACE_CODE: '',
  DEBUG_LOG: false,
  RUNTIME: {
    YIELD_AT_COUNT: 512,
    DRAW_CHAR_SCALE: 2,
    DRAW_CHAR_WIDTH: () => 0,
    DRAW_CHAR_HEIGHT: () => 0,
  },
}))

jest.mock('zss/feature/lang/langcompileclient', () => ({
  compilescript: (_name: string, code: string) => ({
    labels: code.includes(':drawdisplay') ? { drawdisplay: [1] } : {},
  }),
}))

function makeboard(
  objects: Record<string, BOARD_ELEMENT>,
  terrain: BOARD_ELEMENT[],
) {
  return {
    id: 'board_test',
    name: 'board test',
    objects,
    terrain,
  } as BOARD
}

function maketerrain(x: number, y: number, code: string): BOARD_ELEMENT {
  const terrain: BOARD_ELEMENT = {
    x,
    y,
    kind: 'terrain_kind',
  }
  Object.assign(terrain, {
    kinddata: { id: 'terrain_kind', code },
  })
  return terrain
}

function makeobject(
  id: string,
  code: string,
  collision: COLLISION = COLLISION.ISWALK,
): BOARD_ELEMENT {
  const object: BOARD_ELEMENT = {
    id,
    x: 1,
    y: 1,
    collision,
    kind: 'object_kind',
  }
  Object.assign(object, {
    kinddata: { id: 'object_kind', code },
  })
  return object
}

describe('memoryupdatedrawdirty', () => {
  it('vacates cell and neighbors after object moves', () => {
    const terrain = new Array<BOARD_ELEMENT>(BOARD_SIZE)
    const tidx = 5 + 5 * 60
    terrain[tidx] = maketerrain(5, 5, ':drawdisplay\n#end')

    const mover = makeobject('sid_move', ':drawdisplay\n#end')
    mover.x = 5
    mover.y = 5
    const board = makeboard({ [mover.id ?? '']: mover }, terrain)

    memoryupdatedrawdirty(board, 1)
    expect((board.drawallowids?.size ?? 0) > 0).toBe(true)

    memoryupdatedrawdirty(board, 2)
    expect(board.drawallowids?.size ?? 0).toBe(0)

    mover.x = 6
    mover.y = 6
    memoryupdatedrawdirty(board, 3)

    expect(board.drawallowids?.has(`${tidx}`)).toBe(true)
    expect(board.drawallowids?.has('sid_move')).toBe(true)
  })
})
