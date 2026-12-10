import { RUNTIME } from 'zss/config'
import type { LAYER } from 'zss/gadget/data/types'
import { LAYER_TYPE } from 'zss/gadget/data/types'
import { NAME } from 'zss/words/types'

export type GRAPHICS_MODES = 'flat' | 'iso' | 'mode7' | 'fpv'

/** Fold player-flag / CONTROL graphics strings onto the canonical layer-stack variants. */
export function normalizelayerzvariant(value: unknown): GRAPHICS_MODES {
  const key = NAME(value)
  switch (key) {
    case 'fpv':
    case 'iso':
    case 'mode7':
    case 'flat':
      return key
    default:
      return 'flat'
  }
}

/** Lift a neighbor's over-board layers above that board's mid stack. */
export function exitpreviewlayerz(
  layer: LAYER,
  mode: GRAPHICS_MODES,
  isover: boolean,
): number {
  const z = maptolayerz(layer, mode)
  if (!isover) {
    return z
  }
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
  switch (mode) {
    case 'mode7':
      return z + drawheight * 1.75
    case 'flat':
      // Flat mid dither already sits at drawheight + 1.
      return z + drawheight + 2
    default:
      return z + drawheight + 1
  }
}

export function maptolayerz(layer: LAYER, mode: GRAPHICS_MODES): number {
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
  switch (layer.type) {
    case LAYER_TYPE.TILES:
      return 0
    case LAYER_TYPE.DITHER:
      return mode === 'iso' ? drawheight : drawheight + 1
    case LAYER_TYPE.SPRITES:
      return mode === 'iso' ? drawheight * 0.75 : drawheight * 0.5
  }
  return 0
}

/** Max sprite layer Z for stacked SPRITES layers; fallback matches `maptolayerz` default for sprites. */
export function maxspriteslayerz(
  layers: LAYER[],
  mode: GRAPHICS_MODES,
): number {
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
  let maxz = -Infinity
  for (const layer of layers) {
    if (layer.type === LAYER_TYPE.SPRITES) {
      maxz = Math.max(maxz, maptolayerz(layer, mode))
    }
  }
  if (maxz === -Infinity) {
    return mode === 'iso' ? drawheight * 0.75 : drawheight * 0.5
  }
  return maxz
}
