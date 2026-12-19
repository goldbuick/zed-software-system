import { RUNTIME } from 'zss/config'
import { LAYER, LAYER_TYPE } from 'zss/gadget/data/types'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import { ispresent } from 'zss/mapping/types'
import { BOARD_SIZE, BOARD_WIDTH } from 'zss/memory/types'
import { recordfilterrebuild } from 'zss/perf/renderupdatestats'
import { COLLISION } from 'zss/words/types'
import { useShallow } from 'zustand/react/shallow'

import {
  filterlayer2floor,
  filterlayer2walls,
  filterlayer2water,
} from './blocks'
import { DarknessMeshes } from './darknessmeshes'
import { layerspritevisible } from './layerspritevisible'
import { ShadowMeshes } from './shadowmeshes'
import { SpriteMeshes } from './spritemeshes'
import { Tiles } from './tiles'

type Mode7LayerProps = {
  id: string
  z: number
  from?: 'under' | 'over' | 'layers'
  layers?: LAYER[]
  hideplayer?: boolean
  shadowheight?: number
  /** Portal view size for billboard point sizing (FBO = view * dpr). */
  viewwidth?: number
  viewheight?: number
}

export function Mode7Layer({
  id,
  z,
  from,
  layers,
  hideplayer,
  shadowheight = 0.5,
  viewwidth,
  viewheight,
}: Mode7LayerProps) {
  const layerfromstore = useGadgetClient(
    useShallow((state) => {
      if (ispresent(layers)) {
        return undefined
      }
      if (ispresent(from)) {
        return state.gadget[from]?.find((item) => item.id === id)
      }
      return undefined
    }),
  )
  const layer = ispresent(layers)
    ? layers.find((item) => item.id === id)
    : layerfromstore

  const drawwidth = RUNTIME.DRAW_CHAR_WIDTH()
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
  switch (layer?.type) {
    default:
    case LAYER_TYPE.BLANK:
    case LAYER_TYPE.MEDIA:
      return null
    case LAYER_TYPE.TILES: {
      const floor = filterlayer2floor(
        layer.char,
        layer.color,
        layer.bg,
        layer.props,
      )
      const walls = filterlayer2walls(
        layer.char,
        layer.color,
        layer.bg,
        layer.props,
      )
      const water = filterlayer2water(
        layer.char,
        layer.color,
        layer.bg,
        layer.props,
      )
      recordfilterrebuild('mode7')
      return (
        <group key={layer.id} position={[0, 0, z]}>
          <Tiles
            width={layer.width}
            height={layer.height}
            char={floor.char}
            color={floor.color}
            bg={floor.bg}
            dirtycells={layer.dirtycells}
          />
          <group position-z={drawheight * -0.25}>
            <Tiles
              width={layer.width}
              height={layer.height}
              char={water.char}
              color={water.color}
              bg={water.bg}
              dirtycells={layer.dirtycells}
            />
          </group>
          <group position-z={drawheight * 0.25}>
            <Tiles
              width={layer.width}
              height={layer.height}
              char={walls.char}
              color={walls.color}
              bg={walls.bg}
              dirtycells={layer.dirtycells}
            />
          </group>
        </group>
      )
    }
    case LAYER_TYPE.SPRITES: {
      const othersprites = layer.sprites.filter(
        (sprite) =>
          (sprite.stat as COLLISION) !== COLLISION.ISSWIM &&
          layerspritevisible(sprite, hideplayer),
      )
      const watersprites = layer.sprites.filter(
        (sprite) =>
          (sprite.stat as COLLISION) === COLLISION.ISSWIM &&
          layerspritevisible(sprite, hideplayer),
      )
      const shadowsprites = othersprites.filter(
        (sprite) => (sprite.stat as COLLISION) !== COLLISION.ISGHOST,
      )
      return (
        <group key={layer.id} position={[0, 0, z]}>
          <ShadowMeshes sprites={shadowsprites} limit={BOARD_SIZE}>
            {(ix, iy) => [
              ix * drawwidth,
              (iy + 0.5) * drawheight,
              drawheight * -shadowheight + 0.5,
            ]}
          </ShadowMeshes>
          <SpriteMeshes
            sprites={othersprites}
            withbillboards={true}
            viewwidth={viewwidth}
            viewheight={viewheight}
          />
          <group position-z={drawheight * -0.5}>
            <SpriteMeshes
              sprites={watersprites}
              withbillboards={true}
              viewwidth={viewwidth}
              viewheight={viewheight}
            />
          </group>
        </group>
      )
    }
    case LAYER_TYPE.DITHER: {
      return (
        <group position={[0, 0, z + 1]}>
          <DarknessMeshes alphas={layer.alphas} width={BOARD_WIDTH} />
        </group>
      )
    }
  }
}
