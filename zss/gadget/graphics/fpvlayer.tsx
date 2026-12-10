import { RUNTIME } from 'zss/config'
import { registerreadplayer } from 'zss/device/registerplayer'
import { useBoardTvVisible } from 'zss/feature/mediapipe/boardtvvisible'
import { LAYER, LAYER_TYPE, layersreadcontrol } from 'zss/gadget/data/types'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import { ispresent } from 'zss/mapping/types'
import { BOARD_WIDTH } from 'zss/memory/types'
import { recordfilterrebuild } from 'zss/perf/renderupdatestats'
import { COLLISION } from 'zss/words/types'
import { useShallow } from 'zustand/react/shallow'

import { BillboardMeshes } from './billboardmeshes'
import { splitlayer2fpvtiles } from './blocks'
import { DarknessMeshes } from './darknessmeshes'
import { PillarwMeshes } from './pillarmeshes'
import { ShadowMeshes } from './shadowmeshes'
import { Tiles } from './tiles'

type GraphicsLayerProps = {
  id: string
  z: number
  from?: 'under' | 'over' | 'layers'
  layers?: LAYER[]
  multi?: boolean
  /** Camera-owner pid: hide this avatar in FPV (defaults to login player). */
  focusplayer?: string
  /** Billboard facing; defaults to display gadget control.facing. */
  facing?: number
}

export function FPVLayer({
  id,
  z,
  from,
  layers,
  multi = false,
  focusplayer,
  facing,
}: GraphicsLayerProps) {
  const loginplayer = registerreadplayer()
  const hideplayerid = focusplayer ?? loginplayer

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
  // Prop layers must not go through zustand: local-pane gadgets update via
  // fallback revision while the display store may stay unchanged.
  const layer = ispresent(layers)
    ? layers.find((item) => item.id === id)
    : layerfromstore

  const drawwidth = RUNTIME.DRAW_CHAR_WIDTH()
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
  const gadgetboard = useGadgetClient((state) => state.gadget.board ?? '')
  // Same gate as BoardTvSink: bound board + helper or stream.
  const skipceiling = useBoardTvVisible(gadgetboard)

  const control = layersreadcontrol(
    useGadgetClient.getState().gadget.layers ?? [],
  )
  const billboardfacing = ispresent(facing) ? facing : control.facing

  switch (layer?.type) {
    default:
    case LAYER_TYPE.BLANK:
    case LAYER_TYPE.MEDIA:
      return null
    case LAYER_TYPE.TILES: {
      const { floor, walls, water, sky, flooredge, skyedge } =
        splitlayer2fpvtiles(layer.char, layer.color, layer.bg, layer.props)
      recordfilterrebuild('fpv')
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
            {!multi && (
              <group position-z={drawheight * -0.25}>
                <PillarwMeshes
                  width={BOARD_WIDTH}
                  char={flooredge.char}
                  color={flooredge.color}
                  bg={flooredge.bg}
                  partial={0.25}
                />
              </group>
            )}
            <group position-z={0.5}>
              <PillarwMeshes
                width={BOARD_WIDTH}
                char={walls.char}
                color={walls.color}
                bg={walls.bg}
              />
            </group>
            {!skipceiling && (
              <group position-z={drawheight + 0.5}>
                <Tiles
                  width={layer.width}
                  height={layer.height}
                  char={sky.char}
                  color={sky.color}
                  bg={sky.bg}
                  dirtycells={layer.dirtycells}
                />
              </group>
            )}
            {!multi && !skipceiling && (
              <group position-z={drawheight + 0.5}>
                <PillarwMeshes
                  width={BOARD_WIDTH}
                  char={skyedge.char}
                  color={skyedge.color}
                  bg={skyedge.bg}
                  partial={0.5}
                />
                <PillarwMeshes
                  width={BOARD_WIDTH}
                  char={walls.char}
                  color={walls.color}
                  bg={walls.bg}
                />
              </group>
            )}
          </group>
        </>
      )
    }
    case LAYER_TYPE.SPRITES: {
      const rr = 8 / 14
      const othersprites: typeof layer.sprites = []
      const bulletsprites: typeof layer.sprites = []
      const watersprites: typeof layer.sprites = []
      const shadowsprites: typeof layer.sprites = []
      for (let i = 0; i < layer.sprites.length; ++i) {
        const sprite = layer.sprites[i]
        const stat = sprite.stat as COLLISION
        if (stat === COLLISION.ISBULLET) {
          bulletsprites.push(sprite)
        } else if (stat === COLLISION.ISSWIM) {
          watersprites.push(sprite)
        } else if (sprite.pid !== hideplayerid) {
          othersprites.push(sprite)
        }
        if (
          stat !== COLLISION.ISSWIM &&
          stat !== COLLISION.ISGHOST &&
          sprite.pid !== hideplayerid
        ) {
          shadowsprites.push(sprite)
        }
      }
      return (
        <group key={layer.id} position={[0, 0, z]}>
          <BillboardMeshes sprites={othersprites} facing={billboardfacing}>
            {(ix, iy) => [
              (ix + 0.5) * drawwidth,
              (iy + 0.5) * drawheight,
              drawheight * -0.5,
            ]}
          </BillboardMeshes>
          <BillboardMeshes sprites={bulletsprites} facing={billboardfacing}>
            {(ix, iy) => [
              (ix + 0.5) * drawwidth,
              (iy + 0.5) * drawheight,
              drawheight * -0.75,
            ]}
          </BillboardMeshes>
          <BillboardMeshes sprites={watersprites} facing={billboardfacing}>
            {(ix, iy) => [
              (ix + 0.5) * drawwidth,
              (iy + 0.5) * drawheight,
              drawheight * -1.25,
            ]}
          </BillboardMeshes>
          <ShadowMeshes sprites={shadowsprites}>
            {(ix, iy) => [
              ix * drawwidth,
              (iy + 0.5 - rr * 0.5) * drawheight,
              drawheight * -0.5 + 0.5,
            ]}
          </ShadowMeshes>
        </group>
      )
    }
    case LAYER_TYPE.DITHER: {
      return (
        <group key={layer.id} position={[0, 0, z]}>
          <DarknessMeshes alphas={layer.alphas} width={BOARD_WIDTH} />
        </group>
      )
    }
  }
}
