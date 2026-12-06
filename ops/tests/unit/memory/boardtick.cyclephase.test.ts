import { memorytickboard } from 'zss/memory/boardtick'
import { BOARD, BOARD_ELEMENT, BOARD_SIZE, CODE_PAGE_TYPE } from 'zss/memory/types'
import { rozzttickactive } from 'zss/mapping/tick'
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

function makeboard(objects: Record<string, BOARD_ELEMENT>) {
  return {
    id: 'board_cyclephase',
    name: 'board cyclephase',
    objects,
    terrain: new Array<BOARD_ELEMENT>(BOARD_SIZE),
  } as BOARD
}

function makeobject(
  id: string,
  collision: COLLISION = COLLISION.ISWALK,
): BOARD_ELEMENT {
  const object: BOARD_ELEMENT = {
    id,
    x: 1,
    y: 1,
    collision,
    cycle: 10,
    kind: 'object_kind',
  }
  Object.assign(object, {
    kinddata: { id: 'object_kind', code: ':tick\n#end' },
  })
  return object
}

function tickobjectids(board: BOARD) {
  return memorytickboard(board, 1)
    .filter(
      (item) => item.pass !== 'draw' && item.type === CODE_PAGE_TYPE.OBJECT,
    )
    .map((item) => item.object?.id)
}

describe('memorytickboard cycle phase (RoZZT Stats[] order)', () => {
  it('keeps shooter tick index when bullets are created after it', () => {
    const shooter = makeobject('sid_shooter')
    const board = makeboard({
      [shooter.id ?? '']: shooter,
    })

    expect(tickobjectids(board)).toEqual(['sid_shooter'])

    board.objects.sid_b1 = makeobject('sid_b1', COLLISION.ISBULLET)
    board.objects.sid_b2 = makeobject('sid_b2', COLLISION.ISBULLET)
    board.objects.sid_b3 = makeobject('sid_b3', COLLISION.ISBULLET)

    const ids = tickobjectids(board)
    expect(ids).toEqual(['sid_shooter', 'sid_b1', 'sid_b2', 'sid_b3'])
    expect(ids.indexOf('sid_shooter')).toBe(0)
  })

  it('cycle-10 shooter stays off-phase when bullets append after it', () => {
    const shooterindex = 0
    const cycle = 10
    // Old bucket bug: each live bullet bumped index so t % 10 === index % 10
    // every tick. Insertion-order index stays 0 while bullets append.
    for (let bulletcount = 0; bulletcount <= 5; ++bulletcount) {
      for (let t = 0; t < 30; ++t) {
        const active = rozzttickactive(t, cycle, shooterindex)
        const wrongindex = shooterindex + bulletcount
        if (bulletcount > 0 && t % cycle === wrongindex % cycle) {
          // Would have been active under unstable run-list indexing.
          expect(active).toBe(t % cycle === shooterindex % cycle)
        }
      }
    }
    expect(rozzttickactive(0, cycle, shooterindex)).toBe(true)
    expect(rozzttickactive(1, cycle, shooterindex)).toBe(false)
    expect(rozzttickactive(10, cycle, shooterindex)).toBe(true)
  })
})
