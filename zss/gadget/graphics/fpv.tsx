import { useFrame } from '@react-three/fiber'
import { DepthOfField } from '@react-three/postprocessing'
import { damp, damp3, dampE } from 'maath/easing'
import { DepthOfFieldEffect } from 'postprocessing'
import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react'
import {
  Group,
  PerspectiveCamera as PerspectiveCameraImpl,
  Vector3,
} from 'three'
import { RUNTIME } from 'zss/config'
import { BoardTvSink } from 'zss/gadget/boardtvsink'
import { mergetickerttsoverlay } from 'zss/gadget/data/ttstickeroverlay'
import { LAYER_TYPE, VIEWSCALE, readgadgetcontrol } from 'zss/gadget/data/types'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import { useDeviceData } from 'zss/gadget/device'
import { DepthFog } from 'zss/gadget/fx/depthfog'
import { boardinspectorzfromgadgetstacks } from 'zss/gadget/graphics/boardinspectorz'
import { stepboardview } from 'zss/gadget/graphics/boardviewstep'
import { initfocusifneeded } from 'zss/gadget/graphics/camerafocus'
import { buildexitpreviewgroups } from 'zss/gadget/graphics/exitpreviewgroups'
import { FlatLayer } from 'zss/gadget/graphics/flatlayer'
import { FPVLayer } from 'zss/gadget/graphics/fpvlayer'
import { fpvfocusposition, fpvtilt } from 'zss/gadget/graphics/framingrig'
import { gadgeteditview } from 'zss/gadget/graphics/gadgeteditview'
import {
  exitpreviewlayerz,
  maptolayerz,
  maxspriteslayerz,
} from 'zss/gadget/graphics/layerz'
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
import { PillarwMeshes } from 'zss/gadget/graphics/pillarmeshes'
import { RenderLayer } from 'zss/gadget/graphics/renderlayer'
import { BOARD_HEIGHT, BOARD_WIDTH } from 'zss/memory/types'
import { InspectorComponent } from 'zss/screens/inspector/component'
import { COLOR } from 'zss/words/types'

function maptofov(viewscale: VIEWSCALE): number {
  switch (viewscale) {
    case VIEWSCALE.NEAR:
      return 25
    default:
    case VIEWSCALE.MID:
      return 75
    case VIEWSCALE.FAR:
      return 110
  }
}

const FOV_MATRIX_EPS = 1e-3
const CARDINAL_PREVIEW_KEYS = new Set([
  'e',
  'w',
  'n',
  's',
  'de',
  'dw',
  'dn',
  'ds',
  'e2',
  'w2',
  'n2',
  's2',
])

const edgechars: number[] = []
const edgecolors: number[] = []
const edgebgs: number[] = []
for (let y = 0; y < BOARD_HEIGHT; ++y) {
  for (let x = 0; x < BOARD_WIDTH; ++x) {
    if (x === 0 || x === BOARD_WIDTH - 1 || y === 0 || y === BOARD_HEIGHT - 1) {
      edgechars.push(32)
      edgecolors.push(COLOR.BLACK)
      edgebgs.push(COLOR.BLACK)
    } else {
      edgechars.push(0)
      edgecolors.push(0)
      edgebgs.push(COLOR.ONCLEAR)
    }
  }
}

export const FPVGraphics = memo(function FPVGraphics({
  width,
  height,
  player,
  isdisplay,
  originx = 0,
  originy = 0,
  framewidth,
  frameheight,
}: BOARD_GRAPHICS_PROPS) {
  const islowrez = useDeviceData((s) => s.islowrez)
  const positionref = useRef<Group>(null)
  const tiltref = useRef<Group>(null)
  const underref = useRef<Group>(null)
  const cameraref = useRef<PerspectiveCameraImpl>(null)
  const dofboardref = useRef<Group>(null)
  const liveboardref = useRef<Group>(null)
  const depthoffield = useRef<DepthOfFieldEffect>(null)
  const dofplayerworld = useRef(new Vector3())
  const dofcamworld = useRef(new Vector3())
  const lastprojfovref = useRef(Number.NaN)
  const lastprojaspectref = useRef(Number.NaN)
  const [boardcamera, setboardcamera] = useState<PerspectiveCameraImpl | null>(
    null,
  )
  const [panview, setpanview] = useState<PanView>(PANVIEW_IDLE)
  const panviewref = useRef(panview)
  panviewref.current = panview
  const [exitpreviewepoch, setexitpreviewepoch] = useState(0)

  const bindboardcamera = useCallback((c: PerspectiveCameraImpl | null) => {
    cameraref.current = c
    setboardcamera((prev) => (prev === c ? prev : c))
  }, [])

  const drawwidth = RUNTIME.DRAW_CHAR_WIDTH()
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
  const panewidth = width * drawwidth
  const paneheight = height * drawheight
  const boarddrawwidth = BOARD_WIDTH * drawwidth
  const boarddrawheight = BOARD_HEIGHT * drawheight
  const overlaycols = framewidth ?? width
  const overlayrows = frameheight ?? height

  useFrame((_, delta) => {
    if (
      !positionref.current ||
      !tiltref.current ||
      !underref.current ||
      !cameraref.current
    ) {
      return
    }

    const gadget = readpanegadget(player, isdisplay)
    const control = readgadgetcontrol(gadget)
    const currentboard = gadget.board
    const { layers = [] } = gadget

    const animrate = 0.05
    const animrateslow = 0.111

    const userdata = (cameraref.current.userData ??= {})
    if (initfocusifneeded(userdata, control, currentboard)) {
      userdata.lfocusx = control.focusx
      userdata.lfocusy = control.focusy
      userdata.lfacing = control.facing
      userdata.sway = 0
      userdata.vsway = 0
      userdata.lean = 0
      userdata.vlean = 0
    }

    const boardchanged = currentboard !== userdata.currentboard
    if (boardchanged) {
      userdata.sway = 0
      userdata.vsway = 0
      userdata.lean = 0
      userdata.vlean = 0
    }

    if (
      !boardchanged &&
      (userdata.lfocusx !== control.focusx ||
        userdata.lfocusy !== control.focusy)
    ) {
      const swayscale = 7
      const leanscale = 0.02
      const dx = (userdata.lfocusx ?? control.focusx) - control.focusx
      const dy = (userdata.lfocusy ?? control.focusy) - control.focusy
      const mappedfacing = Math.round(control.facing / (Math.PI * 0.5))
      switch (mappedfacing) {
        default:
        case 0: // north
          userdata.vsway = dy * swayscale
          userdata.vlean = dx * leanscale
          break
        case 1: // east
          userdata.vsway = -dx * swayscale
          userdata.vlean = dy * leanscale
          break
        case 2: // south
          userdata.vsway = -dy * swayscale
          userdata.vlean = -dx * leanscale
          break
        case 3: // west
          userdata.vsway = dx * swayscale
          userdata.vlean = -dy * leanscale
          break
      }
    }

    if (userdata.lfacing !== control.facing) {
      let df = control.facing - (userdata.lfacing ?? control.facing)
      if (df < -Math.PI) {
        df += Math.PI * 2
      } else if (df > Math.PI) {
        df += Math.PI * -2
      }
      const leanscale = 0.02
      userdata.vlean = df * leanscale
      userdata.lfacing = control.facing
    }

    const playerspritez = maxspriteslayerz(layers, 'fpv')
    const dofrange = control.viewscale === VIEWSCALE.NEAR ? 1800 : 2550
    stepboardview({
      userdata,
      control,
      gadget,
      currentboard,
      delta,
      localfocusx: control.focusx,
      localfocusy: control.focusy,
      snapfocus: true,
      panviewref,
      setpanview,
      setexitpreviewepoch,
      lens: (frame) => {
        const at = fpvfocusposition(
          userdata.focusx ?? control.focusx,
          userdata.focusy ?? control.focusy,
          drawwidth,
          drawheight,
        )
        const srange = 1.2
        positionref.current!.position.set(at.x, at.y, drawheight * 0.55)
        if (frame.boardchanged && !frame.panphase) {
          const rsx = Math.sin(userdata.sway ?? 0) * srange
          const rsy = Math.abs(Math.sin(userdata.sway ?? 0) * srange)
          cameraref.current!.position.set(rsx, 0, rsy)
          cameraref.current!.rotation.set(
            Math.PI * -0.49,
            0,
            userdata.lean ?? 0,
          )
        }
        dampE(
          tiltref.current!.rotation,
          [0, 0, fpvtilt(control.facing)],
          animrate,
          delta,
        )
        dampE(
          cameraref.current!.rotation,
          [Math.PI * -0.49, 0, userdata.lean ?? 0],
          animrate,
          delta,
        )
        const swx = Math.sin(userdata.sway ?? 0) * srange
        const swy = Math.abs(Math.sin(userdata.sway ?? 0) * srange)
        damp3(cameraref.current!.position, [swx, 0, swy], animrate, delta)
        userdata.sway = (userdata.sway ?? 0) + (userdata.vsway ?? 0) * delta
        damp(cameraref.current!.userData, 'vsway', 0, animrateslow)
        damp(
          cameraref.current!.userData,
          'lean',
          userdata.vlean ?? 0,
          animrateslow,
        )
        damp(cameraref.current!.userData, 'vlean', 0, animrateslow)
        damp(
          cameraref.current!,
          'fov',
          maptofov(control.viewscale),
          animrate,
          delta,
        )
        const lpr = lastprojfovref.current
        const lpa = lastprojaspectref.current
        if (
          !Number.isFinite(lpr) ||
          !Number.isFinite(lpa) ||
          Math.abs(cameraref.current!.fov - lpr) > FOV_MATRIX_EPS ||
          cameraref.current!.aspect !== lpa
        ) {
          cameraref.current!.updateProjectionMatrix()
          lastprojfovref.current = cameraref.current!.fov
          lastprojaspectref.current = cameraref.current!.aspect
        }
      },
      under: {
        group: underref.current,
        viewwidth: panewidth,
        viewheight: paneheight,
        boarddrawwidth,
        boarddrawheight,
      },
      dof: depthoffield.current
        ? {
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
          }
        : undefined,
      tickers:
        isdisplay && liveboardref.current
          ? {
              tickers: mergetickerttsoverlay(gadget.tickers ?? []),
              layers,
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
    })
  })

  const { editboard, fallbackrevision } = usePanegadgetsubs(isdisplay)
  void fallbackrevision

  const { layercachemap } = useGadgetClient.getState()
  const gadget = readpanegadget(player, isdisplay)
  const control = readgadgetcontrol(gadget)
  const { over = [], under = [], layers = [] } = gadget
  const paneeditboard = isdisplay ? editboard : gadget.editboard
  const editview = gadgeteditview(paneeditboard, layers, over, under)
  const { main, mainfrom, inset, insetfrom, showexits } = editview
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
    'fpv',
    main,
    editview.over,
    showexits ? exitpreviewgroups.map((g) => g.preview) : [],
  )

  const multi = editview.over.length > 0
  const layersindex = inset.length * 2 + 2
  const fpvdprscale = islowrez ? 0.5 : 1
  const uselayerprops = !isdisplay

  return (
    <>
      <PaneUnderClip viewwidth={panewidth} viewheight={paneheight}>
        <group ref={underref}>
          {inset.map((layer, i) =>
            uselayerprops ? (
              <FlatLayer
                key={layer.id}
                id={layer.id}
                layers={inset}
                z={i * 2}
              />
            ) : (
              <FlatLayer
                key={layer.id}
                from={insetfrom}
                id={layer.id}
                z={i * 2}
              />
            ),
          )}
        </group>
      </PaneUnderClip>
      <group position-z={layersindex}>
        <RenderLayer
          camera={boardcamera}
          viewwidth={panewidth}
          viewheight={paneheight}
          dprscale={fpvdprscale}
          effects={
            <>
              <DepthOfField ref={depthoffield} />
              {!islowrez && <DepthFog />}
            </>
          }
        >
          <group ref={positionref}>
            <group ref={tiltref}>
              <perspectiveCamera
                ref={bindboardcamera}
                near={0.1}
                far={3000}
                aspect={panewidth / paneheight}
                position={[0, 0, 0]}
              />
            </group>
          </group>
          <group ref={dofboardref}>
            <group ref={liveboardref}>
              {main.map((layer) =>
                layer.type !== LAYER_TYPE.SPRITES ? (
                  <FPVLayer
                    key={layer.id}
                    id={layer.id}
                    from={uselayerprops ? undefined : mainfrom}
                    layers={uselayerprops ? main : undefined}
                    z={maptolayerz(layer, 'fpv')}
                    multi={multi}
                    focusplayer={player}
                    facing={control.facing}
                  />
                ) : null,
              )}
              {main.map((layer) =>
                layer.type === LAYER_TYPE.SPRITES ? (
                  <FPVLayer
                    key={layer.id}
                    id={layer.id}
                    from={uselayerprops ? undefined : mainfrom}
                    layers={uselayerprops ? main : undefined}
                    z={maptolayerz(layer, 'fpv')}
                    multi={multi}
                    focusplayer={player}
                    facing={control.facing}
                  />
                ) : null,
              )}
              {editview.over.map((layer) => (
                <FPVLayer
                  key={layer.id}
                  from={uselayerprops ? undefined : 'over'}
                  layers={uselayerprops ? editview.over : undefined}
                  id={layer.id}
                  z={maptolayerz(layer, 'fpv') + drawheight + 1}
                  multi={multi}
                  focusplayer={player}
                  facing={control.facing}
                />
              ))}
              {isdisplay && <InspectorComponent z={inspectorz} />}
              {isdisplay && <BoardTvSink graphics="fpv" />}
            </group>
            {(showexits ? exitpreviewgroups : []).map(
              ({ key, preview, position }) => {
                if (preview.layers.length > 0) {
                  return (
                    <group
                      key={`${exitpreviewepoch}-${key}`}
                      position={position}
                    >
                      {preview.layers.map((layer, i) => (
                        <FPVLayer
                          key={layer.id}
                          id={layer.id}
                          layers={preview.layers}
                          z={exitpreviewlayerz(
                            layer,
                            'fpv',
                            i >= preview.overstart,
                          )}
                          multi={multi}
                          focusplayer={player}
                          facing={control.facing}
                        />
                      ))}
                    </group>
                  )
                }
                if (CARDINAL_PREVIEW_KEYS.has(key)) {
                  return (
                    <group key={key} position={position} scale-z={2}>
                      <PillarwMeshes
                        width={BOARD_WIDTH}
                        char={edgechars}
                        color={edgecolors}
                        bg={edgebgs}
                      />
                    </group>
                  )
                }
                return null
              },
            )}
          </group>
        </RenderLayer>
      </group>
    </>
  )
})
