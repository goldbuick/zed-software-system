import { Group } from 'three'
import { placeunderinset } from 'zss/gadget/graphics/underinset'
import { BOARD_HEIGHT, BOARD_WIDTH } from 'zss/memory/types'

const DRAW_W = 8
const DRAW_H = 14
const BOARD_W = BOARD_WIDTH * DRAW_W
const BOARD_H = BOARD_HEIGHT * DRAW_H

function placed(
  viewwidth: number,
  viewheight: number,
): { x: number; y: number; scale: number; right: number; top: number } {
  const under = new Group()
  placeunderinset(under, viewwidth, viewheight, BOARD_W, BOARD_H)
  const scale = under.scale.x
  return {
    x: under.position.x,
    y: under.position.y,
    scale,
    right: under.position.x + BOARD_W * scale,
    top: under.position.y + BOARD_H * scale,
  }
}

describe('placeunderinset', () => {
  it('covers a full pane and pins the under board to the far corner', () => {
    const viewwidth = BOARD_W + 160
    const viewheight = BOARD_H + 28
    const inset = placed(viewwidth, viewheight)
    expect(inset.scale).toBeCloseTo(
      Math.max(viewwidth / BOARD_W, viewheight / BOARD_H),
    )
    expect(inset.scale).toBeGreaterThanOrEqual(1)
    expect(inset.right).toBeCloseTo(viewwidth)
    expect(inset.top).toBeCloseTo(viewheight)
    expect(inset.x).toBeLessThanOrEqual(0)
    expect(inset.y).toBeLessThanOrEqual(0)
  })

  it('keeps native scale on a split half-pane and covers the pane', () => {
    const viewwidth = BOARD_W * 0.5
    const viewheight = BOARD_H
    const inset = placed(viewwidth, viewheight)
    expect(inset.scale).toBeCloseTo(1)
    expect(inset.right).toBeCloseTo(viewwidth)
    expect(inset.top).toBeCloseTo(viewheight)
    expect(inset.x).toBeLessThan(0)
    expect(inset.y).toBeCloseTo(0)
  })
})
