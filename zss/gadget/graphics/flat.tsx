import { useFrame } from '@react-three/fiber'
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import {
  Group,
  OrthographicCamera as OrthographicCameraImpl,
  Vector3,
} from 'three'
import { RUNTIME } from 'zss/config'
import { BoardTvSink } from 'zss/gadget/boardtvsink'
import { LAYER_TYPE } from 'zss/gadget/data/types'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import { BOARD_INSPECTOR_Z_BUFFER } from 'zss/gadget/graphics/boardinspectorz'
import { buildexitpreviewgroups } from 'zss/gadget/graphics/exitpreviewgroups'
import { stepflatcamera } from 'zss/gadget/graphics/flatcameraframe'
import { FlatLayer } from 'zss/gadget/graphics/flatlayer'
import { gadgeteditview } from 'zss/gadget/graphics/gadgeteditview'
import { exitpreviewlayerz } from 'zss/gadget/graphics/layerz'
import {
  PANVIEW_IDLE,
  type PanView,
  readboardgridforrender,
  resolvepanviewforrender,
  syncliveboardworldoffset,
} from 'zss/gadget/graphics/panviewsync'
import { BOARD_HEIGHT, BOARD_WIDTH } from 'zss/memory/types'
import { InspectorComponent } from 'zss/screens/inspector/component'

import { RenderLayer } from './renderlayer'

type GraphicsProps = {
  width: number
  height: number
}

export const FlatGraphics = memo(function FlatGraphics({
  width,
  height,
}: GraphicsProps) {
  const drawwidth = RUNTIME.DRAW_CHAR_WIDTH()
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
  const viewwidth = width * RUNTIME.DRAW_CHAR_WIDTH()
  const viewheight = height * RUNTIME.DRAW_CHAR_HEIGHT()
  const boarddrawwidth = BOARD_WIDTH * drawwidth
  const boarddrawheight = BOARD_HEIGHT * drawheight
  const centerx = viewwidth * -0.5
  const centery = viewheight * -0.5

  const cameraref = useRef<OrthographicCameraImpl>(null)
  const [boardcamera, setboardcamera] = useState<OrthographicCameraImpl | null>(
    null,
  )
  const cornerref = useRef<Group>(null)
  const liveboardref = useRef<Group>(null)
  const zoomref = useRef<Group>(null)
  const underref = useRef<Group>(null)
  const looktarget = useRef(new Vector3())
  const [panview, setpanview] = useState<PanView>(PANVIEW_IDLE)
  const panviewref = useRef(panview)
  panviewref.current = panview
  // Bump when board/grid snaps in useFrame so exit-preview React nodes remount.
  const [exitpreviewepoch, setexitpreviewepoch] = useState(0)

  const bindboardcamera = useCallback((c: OrthographicCameraImpl | null) => {
    cameraref.current = c
    setboardcamera((prev) => (prev === c ? prev : c))
  }, [])

  useFrame((_, delta) => {
    if (
      !cameraref.current ||
      !zoomref.current ||
      !cornerref.current ||
      !underref.current
    ) {
      return
    }

    stepflatcamera({
      camera: cameraref.current,
      zoom: zoomref.current,
      corner: cornerref.current,
      under: underref.current,
      liveboard: liveboardref.current,
      looktarget: looktarget.current,
      delta,
      viewwidth,
      viewheight,
      drawwidth,
      drawheight,
      boarddrawwidth,
      boarddrawheight,
      centerx,
      centery,
      width,
      height,
      panviewref,
      setpanview,
      setexitpreviewepoch,
    })
  })

  // re-render when board or layer counts change (board change must trigger re-render)
  useGadgetClient((state) => state.gadget.board)
  useGadgetClient((state) => state.gadget.over?.length ?? 0)
  useGadgetClient((state) => state.gadget.under?.length ?? 0)
  useGadgetClient((state) => state.gadget.layers?.length ?? 0)
  const editboard = useGadgetClient((state) => state.gadget.editboard)
  useGadgetClient((state) => state.gadget.exiteast)
  useGadgetClient((state) => state.gadget.exitwest)
  useGadgetClient((state) => state.gadget.exitnorth)
  useGadgetClient((state) => state.gadget.exitsouth)
  useGadgetClient((state) => state.gadget.exiteast2)
  useGadgetClient((state) => state.gadget.exitwest2)
  useGadgetClient((state) => state.gadget.exitnorth2)
  useGadgetClient((state) => state.gadget.exitsouth2)
  useGadgetClient((state) => state.gadget.exitne)
  useGadgetClient((state) => state.gadget.exitnw)
  useGadgetClient((state) => state.gadget.exitse)
  useGadgetClient((state) => state.gadget.exitsw)

  const { gadget, layercachemap } = useGadgetClient.getState()
  const { over = [], under = [], layers = [] } = gadget
  const editview = gadgeteditview(editboard, layers, over, under)
  const { main, mainfrom, inset, insetfrom, showexits } = editview
  const camuserdata = cameraref.current?.userData ?? {}
  const boardid = gadget.board ?? ''
  const visualpan = resolvepanviewforrender(panview, camuserdata, boardid)
  const rendergrid = readboardgridforrender(camuserdata, boardid)
  // Wait-before-start: offset live board only after exit-preview strip commits.
  useLayoutEffect(() => {
    syncliveboardworldoffset(
      liveboardref.current,
      cameraref.current?.userData ?? {},
      boardid,
      drawwidth,
      drawheight,
    )
  }, [
    boardid,
    rendergrid.x,
    rendergrid.y,
    visualpan.panphase,
    visualpan.biasdx,
    visualpan.biasdy,
    drawwidth,
    drawheight,
  ])
  const exitpreviewgroups = buildexitpreviewgroups(
    gadget,
    layercachemap,
    drawwidth,
    drawheight,
    {
      boardgridx: rendergrid.x,
      boardgridy: rendergrid.y,
      bias: { dx: visualpan.biasdx, dy: visualpan.biasdy },
      panphase: visualpan.panphase,
      exitsnap: camuserdata.exitsnap,
    },
  )

  // z of the topmost board layer (must stay in sync with FlatLayer z props below)
  const topoverz =
    editview.over.length > 0
      ? 1 + main.length + (editview.over.length - 1) * 2
      : undefined
  const toplayersz = main.length > 0 ? 1 + (main.length - 1) * 2 : undefined
  const maintopz = topoverz ?? toplayersz ?? 1
  const exitzbase = maintopz + 2

  let maxcornerz = maintopz
  for (const { preview } of showexits ? exitpreviewgroups : []) {
    for (let i = 0; i < preview.layers.length; ++i) {
      maxcornerz = Math.max(
        maxcornerz,
        exitzbase +
          exitpreviewlayerz(preview.layers[i], 'flat', i >= preview.overstart),
      )
    }
  }
  const inspectorz = maxcornerz + BOARD_INSPECTOR_Z_BUFFER
  return (
    <>
      <RenderLayer
        camera={boardcamera}
        viewwidth={viewwidth}
        viewheight={viewheight}
        effects={<></>}
      >
        <orthographicCamera
          ref={bindboardcamera}
          left={viewwidth * -0.5}
          right={viewwidth * 0.5}
          top={viewheight * 0.5}
          bottom={viewheight * -0.5}
          near={0.1}
          far={2000}
          position={[0, 0, 1000]}
          onUpdate={(c) => c.updateProjectionMatrix()}
        />
        <group position={[centerx, centery, 0]}>
          <group ref={zoomref}>
            <group ref={cornerref}>
              <group ref={liveboardref}>
                {main.map((layer, i) =>
                  layer.type !== LAYER_TYPE.SPRITES ? (
                    <FlatLayer
                      key={layer.id}
                      from={mainfrom}
                      id={layer.id}
                      z={1 + i * 2}
                    />
                  ) : null,
                )}
                {main.map((layer, i) =>
                  layer.type === LAYER_TYPE.SPRITES ? (
                    <FlatLayer
                      key={layer.id}
                      from={mainfrom}
                      id={layer.id}
                      z={1 + i * 2}
                    />
                  ) : null,
                )}
                {editview.over.map((layer, i) => (
                  <FlatLayer
                    key={layer.id}
                    from="over"
                    id={layer.id}
                    z={1 + main.length + i * 2}
                  />
                ))}
                <InspectorComponent z={inspectorz} />
                <BoardTvSink graphics="flat" />
              </group>
              {(showexits ? exitpreviewgroups : []).map(
                ({ key, preview, position }) =>
                  preview.layers.length > 0 ? (
                    <group
                      key={`${exitpreviewepoch}-${key}`}
                      position={position}
                    >
                      {preview.layers.map((layer, i) => (
                        <FlatLayer
                          key={layer.id}
                          id={layer.id}
                          layers={preview.layers}
                          z={
                            exitzbase +
                            exitpreviewlayerz(
                              layer,
                              'flat',
                              i >= preview.overstart,
                            )
                          }
                        />
                      ))}
                    </group>
                  ) : null,
              )}
            </group>
          </group>
        </group>
      </RenderLayer>
      <group ref={underref}>
        {inset.map((layer, i) => (
          <FlatLayer key={layer.id} from={insetfrom} id={layer.id} z={i * 2} />
        ))}
      </group>
    </>
  )
})
