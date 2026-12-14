import { RUNTIME } from 'zss/config'
import { normalizelayerzvariant } from 'zss/gadget/graphics/layerz'
import { MODE7_TILT_NEAR } from 'zss/gadget/graphics/mode7viewscale'

/** Pulls a coplanar mark toward the camera so it wins against wall tiles. */
export const INSPECTOR_MARK_DEPTH_BIAS = -4

/** Screen-door coverage for the cursor and selection ring. */
export const INSPECTOR_MARK_RING_ALPHA = 0.5

/** Full block. The rim uses it so every face of the extrusion is solid. */
export const INSPECTOR_MARK_BLOCK = 219

/** Short lift for the flat views. Iso is one cell. FPV is two cells. */
const MARK_LIFT = 0.25
const ISO_MARK_LIFT = 1
const FPV_MARK_LIFT = 2

/** Flat, iso, mode7, and fpv all draw the cursor and selection as that volume. */
export function inspectormarkis3d(graphics: unknown): boolean {
  switch (normalizelayerzvariant(graphics)) {
    case 'flat':
    case 'iso':
    case 'mode7':
    case 'fpv':
      return true
  }
}

/**
 * Iso and mode7 tilt the board under a perspective camera. The pick plane
 * stays above the floor so it receives the click; cell XY has to be the
 * ray's hit on the floor, or the selected cell shifts toward the camera.
 */
export function inspectormarkprojectstofloor(graphics: unknown): boolean {
  const mode = normalizelayerzvariant(graphics)
  return mode === 'iso' || mode === 'mode7'
}

/** Intersect a ray with z = `planez`. `t < 0` is behind the origin. */
export function rayplanez(
  originx: number,
  originy: number,
  originz: number,
  dirx: number,
  diry: number,
  dirz: number,
  planez: number,
): { x: number; y: number } | undefined {
  if (Math.abs(dirz) < 1e-8) {
    return undefined
  }
  const t = (planez - originz) / dirz
  if (t < 0) {
    return undefined
  }
  return {
    x: originx + dirx * t,
    y: originy + diry * t,
  }
}

/**
 * Local Z for a pillar base inside the inspector group (which sits at `stackz`).
 * Iso and mode7 start on the floor. FPV starts at the wall pillar base (world z 0.5).
 */
export function inspectormarkbasez(graphics: unknown, stackz: number): number {
  if (normalizelayerzvariant(graphics) === 'fpv') {
    return 0.5 - stackz
  }
  return -stackz
}

/**
 * Iso wall pillars run one cell up. FPV needs two cells so the box reads in
 * the corridor. Flat and mode7 stay a quarter cell.
 */
export function inspectormarkpartial(graphics: unknown): number {
  switch (normalizelayerzvariant(graphics)) {
    case 'iso':
      return ISO_MARK_LIFT
    case 'fpv':
      return FPV_MARK_LIFT
    case 'flat':
    case 'mode7':
      return MARK_LIFT
  }
}

/**
 * Pillar meshes have no top cap, and box-drawing strokes discard. Every mode
 * draws a solid extrusion with a tile cap, the same rim as mode7.
 */
export function inspectormarksolid(graphics: unknown): boolean {
  switch (normalizelayerzvariant(graphics)) {
    case 'flat':
    case 'iso':
    case 'mode7':
    case 'fpv':
      return true
  }
}

/** Replace frame glyphs with solid blocks. Interior zeros stay empty. */
export function solidmarkchars(char: number[]): number[] {
  return char.map((code) => (code === 0 ? 0 : INSPECTOR_MARK_BLOCK))
}

/** Local Z of the top of the extrusion, where the cap tiles sit. */
export function inspectormarktopz(graphics: unknown, stackz: number): number {
  return (
    inspectormarkbasez(graphics, stackz) +
    RUNTIME.DRAW_CHAR_HEIGHT() * inspectormarkpartial(graphics)
  )
}

/** Floor fill Z, just above the extrusion base in every mode. */
export function inspectormarkfillz(graphics: unknown, stackz: number): number {
  return inspectormarkbasez(graphics, stackz) + 0.15
}

/**
 * Extra local Z so the cursor sits on the over board.
 * The numbers match the over-layer `z` props in each view.
 * Under is a corner inset, so it stays at 0 and the view parents the cursor there.
 */
export function inspectormarkeditlift(
  graphics: unknown,
  editboard: unknown,
  layerslength: number,
): number {
  if (editboard !== 'over') {
    return 0
  }
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
  switch (normalizelayerzvariant(graphics)) {
    case 'flat':
      return 1 + layerslength
    case 'mode7':
      return drawheight * 1.75
    case 'iso':
    case 'fpv':
      return drawheight + 1
  }
}

export type PICK_SHEET_MARGIN = {
  minx: number
  miny: number
  maxx: number
  maxy: number
}

/**
 * Extra pick-sheet extent on every side. The steepest mode7 tilt is the
 * largest shear any mode applies, so one pad covers iso, mode7, flat, and
 * first-person. Hits past the board clamp to the edge cell.
 */
export function inspectormarkpickmargin(
  graphics: unknown,
  stackz: number,
): PICK_SHEET_MARGIN {
  switch (normalizelayerzvariant(graphics)) {
    case 'flat':
    case 'iso':
    case 'mode7':
    case 'fpv': {
      const pad = stackz * Math.tan(MODE7_TILT_NEAR)
      return { minx: -pad, miny: -pad, maxx: pad, maxy: pad }
    }
  }
}
