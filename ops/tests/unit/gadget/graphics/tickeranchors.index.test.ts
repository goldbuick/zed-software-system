import { LAYER_TYPE } from 'zss/gadget/data/types'
import { tickerfindspritexy } from 'zss/gadget/graphics/tickeranchors'
import { indextopt } from 'zss/mapping/2d'
import { BOARD_WIDTH } from 'zss/memory/types'

describe('tickerfindspritexy board index', () => {
  it('resolves a numeric terrain ticker id to board cell coords', () => {
    const index = 6 + 4 * BOARD_WIDTH
    const expected = indextopt(index, BOARD_WIDTH)
    expect(tickerfindspritexy([], String(index))).toEqual(expected)
  })

  it('still prefers a matching sprite over index fallback', () => {
    const index = 10
    const layers = [
      {
        type: LAYER_TYPE.SPRITES,
        sprites: [{ id: `board:obj`, pid: undefined, x: 3, y: 7 }],
      },
    ] as Parameters<typeof tickerfindspritexy>[0]
    expect(tickerfindspritexy(layers, 'obj')).toEqual({ x: 3, y: 7 })
    expect(tickerfindspritexy(layers, String(index))).toEqual(
      indextopt(index, BOARD_WIDTH),
    )
  })

  it('ignores out-of-range numeric ids', () => {
    expect(tickerfindspritexy([], '-1')).toBeUndefined()
    expect(tickerfindspritexy([], String(BOARD_WIDTH * 1000))).toBeUndefined()
  })
})
