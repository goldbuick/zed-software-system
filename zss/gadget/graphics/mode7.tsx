import { useFrame, useThree } from '@react-three/fiber'
import { DepthOfField } from '@react-three/postprocessing'
import { damp, damp3, dampE } from 'maath/easing'
import { DepthOfFieldEffect } from 'postprocessing'
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import {
  Group,
  PerspectiveCamera as PerspectiveCameraImpl,
  Vector3,
} from 'three'
import { FRAMING_AABB_DEBUG, RUNTIME } from 'zss/config'
import { BoardTvSink } from 'zss/gadget/boardtvsink'
import { LAYER_TYPE, VIEWSCALE, readgadgetcontrol } from 'zss/gadget/data/types'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import { boardinspectorzfromgadgetstacks } from 'zss/gadget/graphics/boardinspectorz'
import {
  FOCUS_ANIM_RATE,
  initfocusifneeded,
  isfocuspanphase,
  readgridbias,
  stashfocusexitsnap,
  stepfocuswithboardtransition,
} from 'zss/gadget/graphics/camerafocus'
import {
  buildexitpreviewgroups,
  gadgettoexitsnap,
} from 'zss/gadget/graphics/exitpreviewgroups'
import { FlatLayer } from 'zss/gadget/graphics/flatlayer'
import { FramingAabbDebug } from 'zss/gadget/graphics/framingaabbdebug'
import {
  MODE7_NDC_EDGE_SLACK_X,
  MODE7_NDC_EDGE_SLACK_Y,
  mode7framingoptions,
  withmode7destlens,
} from 'zss/gadget/graphics/framingrig'
import { gadgeteditview } from 'zss/gadget/graphics/gadgeteditview'
import {
  exitpreviewlayerz,
  maptolayerz,
  maxspriteslayerz,
} from 'zss/gadget/graphics/layerz'
import { Mode7Layer } from 'zss/gadget/graphics/mode7layer'
import {
  MODE7_TILT_FAR,
  MODE7_TILT_MID,
  MODE7_TILT_NEAR,
  MODE7_Z_FAR,
  MODE7_Z_MID,
  MODE7_Z_NEAR,
} from 'zss/gadget/graphics/mode7viewscale'
import {
  PANVIEW_IDLE,
  type PanView,
  panviewequals,
  readboardgridforrender,
  resolvepanviewforrender,
  setdofplayerworld,
  syncliveboardworldoffset,
} from 'zss/gadget/graphics/panviewsync'
import {
  type NdcAxisAlignedRect,
  projectboardtondcrect,
  projectedtargetfocusfromcorners,
} from 'zss/gadget/graphics/projectedtargetfocusfromcorners'
import { RenderLayer } from 'zss/gadget/graphics/renderlayer'
import { tickerpublishfromtickers } from 'zss/gadget/graphics/tickeranchors'
import { clamp } from 'zss/mapping/number'
import { BOARD_HEIGHT, BOARD_WIDTH } from 'zss/memory/types'
import { InspectorComponent } from 'zss/screens/inspector/component'
import { useShallow } from 'zustand/react/shallow'

const _camworld = new Vector3()

type GraphicsProps = {
  width: number
  height: number
}

function mapviewtoz(viewscale: number) {
  switch (viewscale as VIEWSCALE) {
    case VIEWSCALE.NEAR:
      return MODE7_Z_NEAR
    default:
    case VIEWSCALE.MID:
      return MODE7_Z_MID
    case VIEWSCALE.FAR:
      return MODE7_Z_FAR
  }
}

function mapviewtotilt(viewscale: number) {
  switch (viewscale as VIEWSCALE) {
    case VIEWSCALE.NEAR:
      return MODE7_TILT_NEAR
    default:
    case VIEWSCALE.MID:
      return MODE7_TILT_MID
    case VIEWSCALE.FAR:
      return MODE7_TILT_FAR
  }
}

export const Mode7Graphics = memo(function Mode7Graphics({
  width,
  height,
}: GraphicsProps) {
  const dpr = useThree((state) => state.viewport.dpr)
  const drawwidth = RUNTIME.DRAW_CHAR_WIDTH()
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
  const viewwidth = width * drawwidth
  const viewheight = height * drawheight
  const boarddrawwidth = BOARD_WIDTH * drawwidth
  const boarddrawheight = BOARD_HEIGHT * drawheight

  const rootref = useRef<Group>(null)
  const tiltref = useRef<Group>(null)
  const underref = useRef<Group>(null)
  const cornerref = useRef<Group>(null)
  const liveboardref = useRef<Group>(null)
  const cameraref = useRef<PerspectiveCameraImpl>(null)
  const [boardcamera, setboardcamera] = useState<PerspectiveCameraImpl | null>(
    null,
  )
  const depthoffield = useRef<DepthOfFieldEffect>(null)
  const framingaabbref = useRef<NdcAxisAlignedRect | null>(null)
  const dofplayerworld = useRef(new Vector3())
  const dofcamworld = useRef(new Vector3())
  const [panview, setpanview] = useState<PanView>(PANVIEW_IDLE)
  const panviewref = useRef(panview)
  panviewref.current = panview
  const [exitpreviewepoch, setexitpreviewepoch] = useState(0)

  const bindboardcamera = useCallback((c: PerspectiveCameraImpl | null) => {
    cameraref.current = c
    setboardcamera((prev) => (prev === c ? prev : c))
  }, [])

  useFrame((_, delta) => {
    if (
      !rootref.current ||
      !tiltref.current ||
      !underref.current ||
      !cornerref.current ||
      !cameraref.current ||
      !depthoffield.current
    ) {
      return
    }

    // camera focus logic
    const { gadget } = useGadgetClient.getState()
    const control = readgadgetcontrol(gadget)
    const currentboard = gadget.board

    // tracking state
    const userdata = (cameraref.current.userData ??= {})
    initfocusifneeded(userdata, control, currentboard)

    cameraref.current.rotation.z = Math.PI
    cameraref.current.updateProjectionMatrix()
    cameraref.current.updateMatrixWorld(true)

    // Board renders in the RenderTexture portal scene; the camera lives under
    // the screen layout groups. Pin the board origin under the camera so the
    // look-at cell is the view center for any layout (dock, margins, sidebar).
    cameraref.current.getWorldPosition(_camworld)
    rootref.current.position.x = _camworld.x
    rootref.current.position.y = _camworld.y
    rootref.current.updateMatrixWorld(true)
    cornerref.current.updateWorldMatrix(true, false)

    // Clamp at the destination Z and tilt, then ease the live lens toward them.
    const destz = mapviewtoz(control.viewscale)
    const desttilt = mapviewtotilt(control.viewscale)
    const camera = cameraref.current
    const tilt = tiltref.current
    const corner = cornerref.current
    const { tfocusx, tfocusy } = withmode7destlens(
      camera,
      tilt,
      destz,
      desttilt,
      () =>
        projectedtargetfocusfromcorners({
          camera,
          corner,
          viewwidth,
          viewheight,
          drawwidth,
          drawheight,
          boardwidth: BOARD_WIDTH,
          boardheight: BOARD_HEIGHT,
          controlfocusx: control.focusx,
          controlfocusy: control.focusy,
          ...mode7framingoptions(drawheight),
          dpr,
        }),
    )

    damp3(camera.position, [0, 0, destz], FOCUS_ANIM_RATE, delta)
    dampE(tilt.rotation, [desttilt, 0, 0], FOCUS_ANIM_RATE, delta)

    if (FRAMING_AABB_DEBUG) {
      const savedx = cornerref.current.position.x
      const savedy = cornerref.current.position.y
      const savedz = cornerref.current.position.z
      framingaabbref.current = projectboardtondcrect(
        cameraref.current,
        cornerref.current,
        tfocusx,
        tfocusy,
        boarddrawwidth,
        boarddrawheight,
        drawwidth,
        drawheight,
      )
      cornerref.current.position.set(savedx, savedy, savedz)
      cornerref.current.updateWorldMatrix(true, true)
    }

    const boardchanged = currentboard !== userdata.currentboard
    stepfocuswithboardtransition(
      userdata,
      control,
      currentboard,
      tfocusx,
      tfocusy,
      delta,
    )
    // Live board world offset: useLayoutEffect only (useFrame ahead of React remount = void).
    stashfocusexitsnap(userdata, gadgettoexitsnap(gadget))

    const bias = readgridbias(userdata)
    const panphase = isfocuspanphase(userdata)
    const nextpanview: PanView = {
      panphase,
      biasdx: bias.dx,
      biasdy: bias.dy,
    }
    if (!panviewequals(nextpanview, panviewref.current)) {
      setpanview(nextpanview)
    }
    if (boardchanged) {
      setexitpreviewepoch((epoch) => epoch + 1)
    }

    const fx = (userdata.focusx + 0.5) * drawwidth
    const fy = (userdata.focusy + 0.5) * drawheight
    const targetcornerx = -fx
    const targetcornery = -fy

    // #goto / non-edge: hard snap corner. Edge pan: damp along travel axis.
    if (boardchanged && !panphase) {
      cornerref.current.position.set(targetcornerx, targetcornery, 0)
    } else if (panphase && bias.dx !== 0) {
      cornerref.current.position.y = targetcornery
      damp(
        cornerref.current.position,
        'x',
        targetcornerx,
        FOCUS_ANIM_RATE,
        delta,
      )
    } else if (panphase && bias.dy !== 0) {
      cornerref.current.position.x = targetcornerx
      damp(
        cornerref.current.position,
        'y',
        targetcornery,
        FOCUS_ANIM_RATE,
        delta,
      )
    } else {
      damp3(
        cornerref.current.position,
        [targetcornerx, targetcornery, 0],
        FOCUS_ANIM_RATE,
        delta,
      )
    }

    // update dof (range/bokeh per zoom; focus distance tracks player in world space)
    switch (control.viewscale) {
      case VIEWSCALE.NEAR:
        depthoffield.current.bokehScale = 10
        depthoffield.current.cocMaterial.worldFocusRange = 1800
        break
      default:
      case VIEWSCALE.MID:
        depthoffield.current.bokehScale = 10
        depthoffield.current.cocMaterial.worldFocusRange = 2550
        break
      case VIEWSCALE.FAR:
        depthoffield.current.bokehScale = 10
        depthoffield.current.cocMaterial.worldFocusRange = 2550
        break
    }

    const playerspritez = maxspriteslayerz(gadget.layers ?? [], 'mode7')

    if (
      depthoffield.current &&
      setdofplayerworld(
        dofplayerworld.current,
        liveboardref.current,
        control.focusx,
        control.focusy,
        drawwidth,
        drawheight,
        playerspritez,
      )
    ) {
      cameraref.current.getWorldPosition(dofcamworld.current)
      depthoffield.current.cocMaterial.focusDistance =
        dofcamworld.current.distanceTo(dofplayerworld.current)
    }

    if (liveboardref.current) {
      tickerpublishfromtickers({
        tickers: gadget.tickers ?? [],
        layers: gadget.layers ?? [],
        boardgroup: liveboardref.current,
        camera: cameraref.current,
        drawwidth,
        drawheight,
        cols: width,
        rows: height,
        boardz: playerspritez,
      })
    }

    // framing
    const xscale = clamp(viewwidth / boarddrawwidth, 1.0, 10.0)
    const yscale = clamp(viewheight / boarddrawheight, 1.0, 10.0)
    const rscale = Math.max(xscale, yscale)
    const rwidth = boarddrawwidth * rscale
    const rheight = boarddrawheight * rscale
    underref.current.position.x = viewwidth - rwidth
    underref.current.position.y = viewheight - rheight
    underref.current.scale.setScalar(rscale)
  })

  // re-render when board or layer counts change (board change must trigger re-render)
  useGadgetClient((state) => state.gadget.board)
  useGadgetClient((state) => state.gadget.over?.length ?? 0)
  useGadgetClient((state) => state.gadget.under?.length ?? 0)
  useGadgetClient((state) => state.gadget.layers?.length ?? 0)
  const editboard = useGadgetClient((state) => state.gadget.editboard)
  // const controlviewscale = useGadgetClient(
  //   (state) => readgadgetcontrol(state.gadget).viewscale,
  // )
  useGadgetClient(
    useShallow((state) => ({
      exiteast: state.gadget.exiteast,
      exitwest: state.gadget.exitwest,
      exitnorth: state.gadget.exitnorth,
      exitsouth: state.gadget.exitsouth,
      exiteast2: state.gadget.exiteast2,
      exitwest2: state.gadget.exitwest2,
      exitnorth2: state.gadget.exitnorth2,
      exitsouth2: state.gadget.exitsouth2,
      exitne: state.gadget.exitne,
      exitnw: state.gadget.exitnw,
      exitse: state.gadget.exitse,
      exitsw: state.gadget.exitsw,
    })),
  )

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
  const inspectorz = boardinspectorzfromgadgetstacks(
    'mode7',
    main,
    editview.over,
    showexits ? exitpreviewgroups.map((g) => g.preview) : [],
  )

  const layersindex = inset.length * 2 + 2
  return (
    <>
      <perspectiveCamera
        ref={bindboardcamera}
        near={0.1}
        far={2000}
        aspect={-viewwidth / viewheight}
      />
      <group position-z={layersindex}>
        {boardcamera && (
          <RenderLayer
            camera={boardcamera}
            viewwidth={viewwidth}
            viewheight={viewheight}
            effects={
              <>
                <DepthOfField ref={depthoffield} />
              </>
            }
          >
            <FramingAabbDebug
              camera={boardcamera}
              edgeslack={MODE7_NDC_EDGE_SLACK_X}
              edgeslackytop={MODE7_NDC_EDGE_SLACK_Y}
              boardrectref={framingaabbref}
              cornerref={cornerref}
              drawwidth={drawwidth}
              drawheight={drawheight}
              viewwidth={viewwidth}
              viewheight={viewheight}
              mode="mode7"
            />
            <group ref={rootref} position-z={-1000}>
              <group ref={tiltref}>
                <group ref={cornerref}>
                  <group ref={liveboardref}>
                    {main.map((layer) =>
                      layer.type !== LAYER_TYPE.SPRITES ? (
                        <Mode7Layer
                          key={layer.id}
                          id={layer.id}
                          from={mainfrom}
                          z={maptolayerz(layer, 'mode7')}
                          viewwidth={viewwidth}
                          viewheight={viewheight}
                        />
                      ) : null,
                    )}
                    {main.map((layer) =>
                      layer.type === LAYER_TYPE.SPRITES ? (
                        <Mode7Layer
                          key={layer.id}
                          id={layer.id}
                          from={mainfrom}
                          z={maptolayerz(layer, 'mode7')}
                          viewwidth={viewwidth}
                          viewheight={viewheight}
                        />
                      ) : null,
                    )}
                    {editview.over.map((layer) => (
                      <Mode7Layer
                        key={layer.id}
                        id={layer.id}
                        from="over"
                        z={maptolayerz(layer, 'mode7') + drawheight * 1.75}
                        shadowheight={1.25}
                        viewwidth={viewwidth}
                        viewheight={viewheight}
                      />
                    ))}
                    <InspectorComponent z={inspectorz} />
                    <BoardTvSink graphics="mode7" />
                  </group>
                  {(showexits ? exitpreviewgroups : []).map(
                    ({ key, preview, position }) =>
                      preview.layers.length > 0 ? (
                        <group
                          key={`${exitpreviewepoch}-${key}`}
                          position={position}
                        >
                          {preview.layers.map((layer, i) => (
                            <Mode7Layer
                              key={layer.id}
                              id={layer.id}
                              layers={preview.layers}
                              z={exitpreviewlayerz(
                                layer,
                                'mode7',
                                i >= preview.overstart,
                              )}
                              viewwidth={viewwidth}
                              viewheight={viewheight}
                            />
                          ))}
                        </group>
                      ) : null,
                  )}
                </group>
              </group>
            </group>
          </RenderLayer>
        )}
      </group>
      <group ref={underref}>
        {inset.map((layer, i) => (
          <FlatLayer key={layer.id} id={layer.id} from={insetfrom} z={i * 2} />
        ))}
      </group>
    </>
  )
})
