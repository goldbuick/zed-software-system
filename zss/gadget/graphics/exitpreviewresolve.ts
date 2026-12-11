import type { LAYER } from 'zss/gadget/data/types'
import type { CACHED_BOARD_LAYERS } from 'zss/gadget/data/zustandstores'
import { CORNER_EXIT_DISPUTED } from 'zss/memory/types'

import {
  type EXIT_DIRECTION,
  buildundiscoveredexitlayers,
} from './undiscoveredexitlayers'

export type ExitPreviewResolve = {
  layers: LAYER[]
  /** First index drawn as the neighbor's over board. */
  overstart: number
}

function fogpreview(
  direction: EXIT_DIRECTION,
  hasunderboard: boolean | undefined,
): ExitPreviewResolve {
  if (hasunderboard) {
    return { layers: [], overstart: 0 }
  }
  const layers = buildundiscoveredexitlayers(direction)
  return { layers, overstart: layers.length }
}

export function resolveexitpreview(
  exitboardid: string,
  layercachemap: Map<string, CACHED_BOARD_LAYERS>,
  direction: EXIT_DIRECTION,
  hasunderboard?: boolean,
  withover = false,
): ExitPreviewResolve {
  if (exitboardid === CORNER_EXIT_DISPUTED) {
    return fogpreview(direction, hasunderboard)
  }
  const cached = layercachemap.get(exitboardid)
  const layers = cached?.layers ?? []
  if (layers.length > 0) {
    const over = withover ? (cached?.over ?? []) : []
    if (over.length > 0) {
      return {
        layers: [...layers, ...over],
        overstart: layers.length,
      }
    }
    return { layers, overstart: layers.length }
  }
  return fogpreview(direction, hasunderboard)
}
