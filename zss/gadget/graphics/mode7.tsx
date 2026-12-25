import { useFrame, useThree } from '@react-three/fiber'
import { DepthOfField } from '@react-three/postprocessing'
import { damp3, dampE } from 'maath/easing'
import { DepthOfFieldEffect } from 'postprocessing'
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import {
  Group,
  PerspectiveCamera as PerspectiveCameraImpl,
  Vector3,
} from 'three'
import { FRAMING_AABB_DEBUG, RUNTIME } from 'zss/config'
import { BoardTvSink } from 'zss/gadget/boardtvsink'
import { mergetickerttsoverlay } from 'zss/gadget/data/ttstickeroverlay'
import { LAYER_TYPE, VIEWSCALE, readgadgetcontrol } from 'zss/gadget/data/types'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import { boardinspectorzfromgadgetstacks } from 'zss/gadget/graphics/boardinspectorz'
import {
  slidecornertofocus,
  stepboardview,
} from 'zss/gadget/graphics/boardviewstep'
import {
  FOCUS_ANIM_RATE,
  initfocusifneeded,
} from 'zss/gadget/graphics/camerafocus'
import { buildexitpreviewgroups } from 'zss/gadget/graphics/exitpreviewgroups'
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
  type BOARD_GRAPHICS_PROPS,
  readpanegadget,
  usePanegadgetsubs,
} from 'zss/gadget/graphics/panegadget'
import { PaneUnderClip } from 'zss/gadget/graphics/paneunderclip'
import {
  PANVIEW_IDLE,
  type PanView,
  readboardgridforrender,
  resolvepanviewforrender,
  syncliveboardworldoffset,
} from 'zss/gadget/graphics/panviewsync'
import {
  type NdcAxisAlignedRect,
  projectboardtondcrect,
  projectedtargetfocusfromcorners,
} from 'zss/gadget/graphics/projectedtargetfocusfromcorners'
import { RenderLayer } from 'zss/gadget/graphics/renderlayer'
import { BOARD_HEIGHT, BOARD_WIDTH } from 'zss/memory/types'
import { InspectorComponent } from 'zss/screens/inspector/component'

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
  player,
  isdisplay,
  originx = 0,
  originy = 0,
  framewidth,
  frameheight,
}: BOARD_GRAPHICS_PROPS) {
  const dpr = useThree((state) => state.viewport.dpr)
  const drawwidth = RUNTIME.DRAW_CHAR_WIDTH()
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
  const viewwidth = width * drawwidth
  const viewheight = height * drawheight
  const boarddrawwidth = BOARD_WIDTH * drawwidth
  const boarddrawheight = BOARD_HEIGHT * drawheight
  const overlaycols = framewidth ?? width
  const overlayrows = frameheight ?? height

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

    const gadget = readpanegadget(player, isdisplay)
    const control = readgadgetcontrol(gadget)
    const currentboard = gadget.board

    const userdata = (cameraref.current.userData ??= {})
    initfocusifneeded(userdata, control, currentboard)

    cameraref.current.rotation.z = 0
    cameraref.current.updateProjectionMatrix()
    cameraref.current.updateMatrixWorld(true)
    cornerref.current.updateWorldMatrix(true, false)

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

    const playerspritez = maxspriteslayerz(gadget.layers ?? [], 'mode7')
    const dofrange = control.viewscale === VIEWSCALE.NEAR ? 1800 : 2550
    stepboardview({
      userdata,
      control,
      gadget,
      currentboard,
      delta,
      localfocusx: tfocusx,
      localfocusy: tfocusy,
      panviewref,
      setpanview,
      setexitpreviewepoch,
      lens: (frame) => {
        slidecornertofocus(
          cornerref.current!,
          userdata.focusx,
          userdata.focusy,
          drawwidth,
          drawheight,
          frame,
          delta,
        )
      },
      dof: {
        effect: depthoffield.current,
        bokeh: 10,
        range: dofrange,
        camera: cameraref.current,
        liveboard: liveboardref.current,
        playerworld: dofplayerworld.current,
        camworld: dofcamworld.current,
        focusx: control.focusx,
        focusy: control.focusy,
        spritesz: playerspritez,
        drawwidth,
        drawheight,
      },
      tickers:
        isdisplay && liveboardref.current
          ? {
              tickers: mergetickerttsoverlay(gadget.tickers ?? []),
              layers: gadget.layers ?? [],
              boardgroup: liveboardref.current,
              camera: cameraref.current,
              drawwidth,
              drawheight,
              cols: overlaycols,
              rows: overlayrows,
              boardz: playerspritez,
              offsetcols: originx / drawwidth,
              offsetrows: originy / drawheight,
            }
          : undefined,
      under: {
        group: underref.current,
        viewwidth,
        viewheight,
        boarddrawwidth,
        boarddrawheight,
      },
    })
  })

  const { editboard, fallbackrevision } = usePanegadgetsubs(isdisplay)
  void fallbackrevision

  const { layercachemap } = useGadgetClient.getState()
  const gadget = readpanegadget(player, isdisplay)
  const { over = [], under = [], layers = [] } = gadget
  const paneeditboard = isdisplay ? editboard : gadget.editboard
  const editview = gadgeteditview(paneeditboard, layers, over, under)
  const { main, mainfrom, inset, insetfrom, showexits } = editview
  const uselayerprops = !isdisplay
  const camuserdata = cameraref.current?.userData ?? {}
  const boardid = gadget.board ?? ''
  const visualpan = resolvepanviewforrender(panview, camuserdata, boardid)
  const rendergrid = readboardgridforrender(camuserdata, boardid)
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
      <group position-z={layersindex}>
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
          <perspectiveCamera
            ref={bindboardcamera}
            near={0.1}
            far={2000}
            aspect={viewwidth / viewheight}
          />
          {boardcamera && (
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
          )}
          <group ref={rootref} position-z={-1000}>
            <group ref={tiltref}>
              <group ref={cornerref}>
                <group ref={liveboardref}>
                  {main.map((layer) =>
                    layer.type !== LAYER_TYPE.SPRITES ? (
                      <Mode7Layer
                        key={layer.id}
                        id={layer.id}
                        from={uselayerprops ? undefined : mainfrom}
                        layers={uselayerprops ? main : undefined}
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
                        from={uselayerprops ? undefined : mainfrom}
                        layers={uselayerprops ? main : undefined}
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
                      from={uselayerprops ? undefined : 'over'}
                      layers={uselayerprops ? editview.over : undefined}
                      z={maptolayerz(layer, 'mode7') + drawheight * 1.75}
                      shadowheight={1.25}
                      viewwidth={viewwidth}
                      viewheight={viewheight}
                    />
                  ))}
                  {isdisplay && <InspectorComponent z={inspectorz} />}
                  {isdisplay && <BoardTvSink graphics="mode7" />}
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
                            hideplayer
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
      </group>
      <PaneUnderClip viewwidth={viewwidth} viewheight={viewheight}>
        <group ref={underref}>
          {inset.map((layer, i) => (
            <FlatLayer
              key={layer.id}
              id={layer.id}
              from={uselayerprops ? undefined : insetfrom}
              layers={uselayerprops ? inset : undefined}
              z={i * 2}
            />
          ))}
        </group>
      </PaneUnderClip>
    </>
  )
})
