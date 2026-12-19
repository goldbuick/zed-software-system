import { LAYER, createtiles } from 'zss/gadget/data/types'
import { BOARD_HEIGHT, BOARD_WIDTH } from 'zss/memory/types'
import { COLOR } from 'zss/words/types'

/** Cardinal + diagonal directions for exit preview placeholders. */
export type EXIT_DIRECTION = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'

const DIR_INDEX: Record<EXIT_DIRECTION, number> = {
  n: 0,
  s: 1,
  e: 2,
  w: 3,
  nw: 4,
  ne: 5,
  sw: 6,
  se: 7,
}

const PLACEHOLDER_TILES = createtiles(
  'exitpreview',
  0,
  BOARD_WIDTH,
  BOARD_HEIGHT,
  0,
)

const size = BOARD_WIDTH * BOARD_HEIGHT
let x = 0
let y = 0
for (let i = 0; i < size; ++i) {
  const ix = x % 5
  const iy = y % 5
  const iz = (x + y) % 3
  const ic = ((x % 5) + (y % 15)) % 3
  if ((ix === 0 || ix === 2) && (iy === 0 || iy === 2)) {
    PLACEHOLDER_TILES.char[i] = iz === 0 ? 249 : 250
    PLACEHOLDER_TILES.color[i] = ic === 0 ? COLOR.LTGRAY : COLOR.DKGRAY
    PLACEHOLDER_TILES.bg[i] = COLOR.BLACK
    PLACEHOLDER_TILES.props[i] = 0
  }
  x++
  if (x === BOARD_WIDTH) {
    x = 0
    y++
  }
}

/** Fog-style placeholder tiles when a linked neighbor has no cache snapshot yet. */
export function buildundiscoveredexitlayers(dir: EXIT_DIRECTION): LAYER[] {
  const idx = DIR_INDEX[dir]
  const tiles = createtiles('exitpreview', idx, BOARD_WIDTH, BOARD_HEIGHT, 0)
  tiles.id = `exitundiscovered:${dir}`
  tiles.char = PLACEHOLDER_TILES.char
  tiles.color = PLACEHOLDER_TILES.color
  tiles.bg = PLACEHOLDER_TILES.bg
  tiles.props = PLACEHOLDER_TILES.props
  return [tiles]
}
