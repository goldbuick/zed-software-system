import type { Group } from 'three'
import { clamp } from 'zss/mapping/number'

const UNDER_INSET_SCALE_MIN = 1
const UNDER_INSET_SCALE_MAX = 10

/**
 * Cover the pane with the under board and pin it to the far corner.
 * Scale stays at least 1 so a small pane still shows native under tiles;
 * overflow past the pane is clipped by the pane under clip.
 */
export function placeunderinset(
  under: Group,
  viewwidth: number,
  viewheight: number,
  boarddrawwidth: number,
  boarddrawheight: number,
): void {
  const xscale = clamp(
    viewwidth / boarddrawwidth,
    UNDER_INSET_SCALE_MIN,
    UNDER_INSET_SCALE_MAX,
  )
  const yscale = clamp(
    viewheight / boarddrawheight,
    UNDER_INSET_SCALE_MIN,
    UNDER_INSET_SCALE_MAX,
  )
  const rscale = Math.max(xscale, yscale)
  under.position.x = viewwidth - boarddrawwidth * rscale
  under.position.y = viewheight - boarddrawheight * rscale
  under.scale.setScalar(rscale)
}
