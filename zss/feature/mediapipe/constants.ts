import { CHAR_HEIGHT, CHAR_WIDTH } from 'zss/gadget/data/types'
import { normalizelayerzvariant } from 'zss/gadget/graphics/layerz'

/** Default board TV speaker trim (0-100); scaled by #vol main. */
export const MEDIAQUEUE_DEFAULT_TV_VOLUME = 90

/** useMedia.screen key for board TV remote stream. */
export const MEDIAQUEUE_PEER_LABEL = 'mediaqueue'

/** Landscape board TV size in char cells (all graphics modes). */
export const BOARD_TV_COLS = 40
export const BOARD_TV_ROWS = 15

/**
 * Helper compositor / visualizer canvas matches default DRAW_CHAR_SCALE.
 * Keep ops/mediapipe/native/src/media/mediatypes.h BOARDTV_* in lockstep
 * (40x15 cells -> 640x420).
 */
export const BOARD_TV_COMPOSITOR_SCALE = 2
export const BOARD_TV_COMPOSITOR_WIDTH =
  BOARD_TV_COLS * CHAR_WIDTH * BOARD_TV_COMPOSITOR_SCALE
export const BOARD_TV_COMPOSITOR_HEIGHT =
  BOARD_TV_ROWS * CHAR_HEIGHT * BOARD_TV_COMPOSITOR_SCALE

/** Z for board TV: just above floor tiles, below sprites. */
export function boardtvlayerz(graphics: string, drawheight: number): number {
  const mode = normalizelayerzvariant(graphics)
  switch (mode) {
    case 'flat':
      // Flat stacks layers at z=1,3,5...; terrain is 1, sprites are 3+.
      return 2
    case 'fpv':
    case 'iso':
      // Upright TV base sits between floor tiles (0) and wall pillars (~0.5 * drawheight).
      return 0.25
    case 'mode7':
      // Flat on the board plane; above TILES (0), below SPRITES (~0.5 * drawheight).
      return drawheight * 0.12
    default:
      return 2
  }
}

/** FPV and iso stand the TV upright; flat / mode7 lay it on the board plane. */
export function boardtvisupright(graphics: string): boolean {
  const mode = normalizelayerzvariant(graphics)
  return mode === 'fpv' || mode === 'iso'
}

export type BOARD_TV_LAYOUT = {
  videoflipvertical: boolean
  videoz: number
  backface: boolean
}

/**
 * Video z separation must clear depth-buffer precision in perspective / tilted
 * modes. backface: fpv walks around the TV, so the far side gets its own
 * turned-around copy -- a double-sided plane would read mirrored from behind.
 *
 * Now-playing text is drawn by the helper compositor overlay, not TV chrome.
 */
export function boardtvlayout(
  graphics: string,
  drawheight: number,
): BOARD_TV_LAYOUT {
  const mode = normalizelayerzvariant(graphics)
  return {
    videoflipvertical: true,
    videoz: mode === 'flat' ? 0.001 : drawheight * 0.05,
    backface: mode === 'fpv',
  }
}
