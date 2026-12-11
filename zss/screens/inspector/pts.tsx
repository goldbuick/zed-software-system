import { useMemo } from 'react'
import { layersreadcontrol } from 'zss/gadget/data/types'
import { useGadgetClient, useInspector } from 'zss/gadget/data/zustandstores'
import { PillarwMeshes } from 'zss/gadget/graphics/pillarmeshes'
import { Tiles } from 'zss/gadget/graphics/tiles'
import { BOARD_HEIGHT, BOARD_SIZE, BOARD_WIDTH } from 'zss/memory/types'
import { COLOR } from 'zss/words/types'
import { useShallow } from 'zustand/react/shallow'

import {
  INSPECTOR_MARK_BLOCK,
  INSPECTOR_MARK_DEPTH_BIAS,
  INSPECTOR_MARK_RING_ALPHA,
  inspectormarkbasez,
  inspectormarkpartial,
  inspectormarktopz,
} from './inspectormark'

export function InspectorPts({ stackz = 0 }: { stackz?: number }) {
  const pts = useInspector(useShallow((state) => state.pts))
  const gadgetlayers = useGadgetClient((state) => state.gadget.layers)
  const graphics = useMemo(
    () => layersreadcontrol(gadgetlayers ?? []).graphics,
    [gadgetlayers],
  )
  const marks = useMemo(() => {
    const char = new Array<number>(BOARD_SIZE).fill(0)
    const color = new Array<number>(BOARD_SIZE).fill(COLOR.BLPURPLE)
    const bg = new Array<number>(BOARD_SIZE).fill(COLOR.ONCLEAR)
    for (let i = 0; i < pts.length; ++i) {
      const pt = pts[i]
      const idx = pt.x + pt.y * BOARD_WIDTH
      if (idx < 0 || idx >= BOARD_SIZE) {
        continue
      }
      char[idx] = INSPECTOR_MARK_BLOCK
      bg[idx] = COLOR.BLPURPLE
    }
    return { char, color, bg }
  }, [pts])

  const partial = inspectormarkpartial(graphics)
  const basez = inspectormarkbasez(graphics, stackz)
  const topz = inspectormarktopz(graphics, stackz)

  return (
    <>
      <group position-z={basez}>
        <PillarwMeshes
          width={BOARD_WIDTH}
          char={marks.char}
          color={marks.color}
          bg={marks.bg}
          partial={partial}
          scaleuv={false}
          ditheralpha={INSPECTOR_MARK_RING_ALPHA}
          skipraycast
        />
      </group>
      <group position-z={topz}>
        <Tiles
          width={BOARD_WIDTH}
          height={BOARD_HEIGHT}
          char={marks.char}
          color={marks.color}
          bg={marks.bg}
          skipraycast
          depthbias={INSPECTOR_MARK_DEPTH_BIAS * 2}
          ditheralpha={INSPECTOR_MARK_RING_ALPHA}
        />
      </group>
    </>
  )
}
