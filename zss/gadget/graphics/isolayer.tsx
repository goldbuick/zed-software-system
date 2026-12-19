import { useMemo } from 'react'
import { RUNTIME } from 'zss/config'
import { LAYER, LAYER_TYPE } from 'zss/gadget/data/types'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import { ISO_SPRITE_SCALE } from 'zss/gadget/graphics/framingrig'
import { ispresent } from 'zss/mapping/types'
import { BOARD_SIZE, BOARD_WIDTH } from 'zss/memory/types'
import { recordfilterrebuild } from 'zss/perf/renderupdatestats'
import { COLLISION, COLOR } from 'zss/words/types'
import { useShallow } from 'zustand/react/shallow'

import {
  filterlayer2floor,
  filterlayer2flooredge,
  filterlayer2walls,
  filterlayer2water,
} from './blocks'
import { DarknessMeshes } from './darknessmeshes'
import { layerspritevisible } from './layerspritevisible'
import { PillarwMeshes } from './pillarmeshes'
import { ShadowMeshes } from './shadowmeshes'
import { SpriteMeshes } from './spritemeshes'
import { Tiles } from './tiles'

type GraphicsLayerProps = {
  id: string
  z: number
  from?: 'under' | 'over' | 'layers'
  layers?: LAYER[]
  hideplayer?: boolean
}

export function IsoLayer({
  id,
  z,
  from,
  layers,
  hideplayer,
}: GraphicsLayerProps) {
  const layer = useGadgetClient(
    useShallow((state) => {
      // Exit previews pass `layers` plus `from="over"` for the skirt. The
      // list is not gadget.over, so it has to win the lookup.
      if (ispresent(layers)) {
        return layers.find((item) => item.id === id)
      }
      if (ispresent(from)) {
        return state.gadget[from]?.find((item) => item.id === id)
      }
      return undefined
    }),
  )
  const boarddirtycount = useGadgetClient(
    useShallow((state) => {
      const stack = [
        ...(state.gadget.layers ?? []),
        ...(state.gadget.over ?? []),
        ...(state.gadget.under ?? []),
      ]
      for (let i = 0; i < stack.length; ++i) {
        const item = stack[i]
        if (item.type === LAYER_TYPE.TILES) {
          const count = item.dirtycells?.length ?? 0
          if (count > 0) {
            return count
          }
        }
      }
      return 0
    }),
  )

  const drawwidth = RUNTIME.DRAW_CHAR_WIDTH()
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()

  // memoize the per-type filter outputs so we do not rebuild four large
  // typed arrays + a derived walls cap on every parent commit when the
  // underlying layer reference is unchanged.
  const tilelayer = layer?.type === LAYER_TYPE.TILES ? layer : undefined
  // Memo on layer identity only is unsafe: sim reuses LAYER_* buffers and mutates
  // char/sprite arrays in place. Invalidate when board dirtycells or sprite count changes.
  // See zss/perf/docs/render-gadget-optimizations.md (Aug 2026 prod regression).
  const tilefilters = useMemo(() => {
    void boarddirtycount
    if (!tilelayer) {
      return undefined
    }
    const floor = filterlayer2floor(
      tilelayer.char,
      tilelayer.color,
      tilelayer.bg,
      tilelayer.props,
    )
    const walls = filterlayer2walls(
      tilelayer.char,
      tilelayer.color,
      tilelayer.bg,
      tilelayer.props,
    )
    const water = filterlayer2water(
      tilelayer.char,
      tilelayer.color,
      tilelayer.bg,
      tilelayer.props,
    )
    const ground = filterlayer2flooredge(
      tilelayer.char,
      tilelayer.color,
      tilelayer.bg,
      tilelayer.props,
    )
    // 219 fills the side. 220 is only the lower half, so a clear bg
    // discards the rest and leaves a hole at the end of the solid.
    const wallscap = {
      char: walls.char.map((c) => (c !== 0 ? 219 : 0)),
      color: walls.char.map((c) => (c !== 0 ? COLOR.BLACK : COLOR.ONCLEAR)),
      bg: walls.char.map((c) => (c !== 0 ? COLOR.BLACK : COLOR.ONCLEAR)),
    }
    recordfilterrebuild('iso')
    return { floor, walls, water, ground, wallscap }
  }, [tilelayer, boarddirtycount])

  const spritelayer = layer?.type === LAYER_TYPE.SPRITES ? layer : undefined
  const spritecount = spritelayer?.sprites?.length ?? 0
  const spritefilters = useMemo(() => {
    void boarddirtycount
    void spritecount
    if (!spritelayer) {
      return undefined
    }
    const othersprites = spritelayer.sprites.filter(
      (sprite) =>
        (sprite.stat as COLLISION) !== COLLISION.ISSWIM &&
        layerspritevisible(sprite, hideplayer),
    )
    const watersprites = spritelayer.sprites.filter(
      (sprite) =>
        (sprite.stat as COLLISION) === COLLISION.ISSWIM &&
        layerspritevisible(sprite, hideplayer),
    )
    const shadowsprites = othersprites.filter(
      (sprite) => (sprite.stat as COLLISION) !== COLLISION.ISGHOST,
    )
    return { othersprites, watersprites, shadowsprites }
  }, [spritelayer, hideplayer, boarddirtycount, spritecount])

  switch (layer?.type) {
    default:
    case LAYER_TYPE.BLANK:
    case LAYER_TYPE.MEDIA:
      return null
    case LAYER_TYPE.TILES: {
      if (!tilefilters) {
        return null
      }
      const { floor, walls, water, ground, wallscap } = tilefilters
      return (
        <>
          <group key={layer.id} position={[0, 0, z]}>
            <Tiles
              width={layer.width}
              height={layer.height}
              char={floor.char}
              color={floor.color}
              bg={floor.bg}
              dirtycells={layer.dirtycells}
            />
            <group position-z={drawheight * -0.5}>
              <Tiles
                width={layer.width}
                height={layer.height}
                char={water.char}
                color={water.color}
                bg={water.bg}
                dirtycells={layer.dirtycells}
              />
            </group>
            {from !== 'over' && (
              <group position-z={drawheight * -1}>
                <PillarwMeshes
                  width={BOARD_WIDTH}
                  char={ground.char}
                  color={ground.color}
                  bg={ground.bg}
                />
              </group>
            )}
            <PillarwMeshes
              width={BOARD_WIDTH}
              char={wallscap.char}
              color={wallscap.color}
              bg={wallscap.bg}
            />
            <group position-z={drawheight}>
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
        </>
      )
    }
    case LAYER_TYPE.SPRITES: {
      if (!spritefilters) {
        return null
      }
      const { othersprites, watersprites, shadowsprites } = spritefilters
      return (
        <group key={layer.id} position={[0, 0, z]}>
          <ShadowMeshes sprites={shadowsprites} limit={BOARD_SIZE}>
            {(ix, iy) => [
              ix * drawwidth,
              (iy + 0.25) * drawheight,
              drawheight * -0.75 + 0.5,
            ]}
          </ShadowMeshes>
          <SpriteMeshes sprites={othersprites} scale={ISO_SPRITE_SCALE} />
          <group position-z={drawheight * -1}>
            <SpriteMeshes sprites={watersprites} scale={ISO_SPRITE_SCALE} />
          </group>
        </group>
      )
    }
    case LAYER_TYPE.DITHER: {
      // TODO replace this with the darkness meshes instances
      return (
        <group key={layer.id} position={[0, 0, z]}>
          <DarknessMeshes alphas={layer.alphas} width={BOARD_WIDTH} />
        </group>
      )
    }
  }
}
