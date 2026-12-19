import { damp, damp3 } from 'maath/easing'
import type { Dispatch, SetStateAction } from 'react'
import { Group, OrthographicCamera, Vector3 } from 'three'
import { FLAT_CAMERA_ORTHO_ASSERT } from 'zss/config'
import { type GADGET_STATE, readgadgetcontrol } from 'zss/gadget/data/types'
import {
  FOCUS_ANIM_RATE,
  initfocusifneeded,
  isfocuspanphase,
  readgridbias,
  stashfocusexitsnap,
  stepfocuswithboardtransition,
} from 'zss/gadget/graphics/camerafocus'
import { gadgettoexitsnap } from 'zss/gadget/graphics/exitpreviewgroups'
import {
  flatcameradevassertboardinortho,
  flatcameratargetfocus,
} from 'zss/gadget/graphics/flatcamerabounds'
import {
  type PanView,
  panviewequals,
  resolvepanviewforrender,
} from 'zss/gadget/graphics/panviewsync'
import { tickerpublishfromtickers } from 'zss/gadget/graphics/tickeranchors'
import { clamp } from 'zss/mapping/number'
import { BOARD_HEIGHT, BOARD_WIDTH } from 'zss/memory/types'

export type FlatCameraFrameInput = {
  camera: OrthographicCamera
  zoom: Group
  corner: Group
  under: Group
  liveboard: Group | null
  looktarget: Vector3
  delta: number
  viewwidth: number
  viewheight: number
  drawwidth: number
  drawheight: number
  boarddrawwidth: number
  boarddrawheight: number
  centerx: number
  centery: number
  width: number
  height: number
  panviewref: { current: PanView }
  setpanview: Dispatch<SetStateAction<PanView>>
  setexitpreviewepoch: Dispatch<SetStateAction<number>>
  gadget: GADGET_STATE
  tickercols?: number
  tickerrows?: number
  offsetcols?: number
  offsetrows?: number
}

/** One flat-camera frame. Corner placement divides by the zoom group's current scale. */
export function stepflatcamera(frame: FlatCameraFrameInput) {
  const {
    camera,
    zoom,
    corner,
    under,
    liveboard,
    looktarget,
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
    gadget,
    tickercols,
    tickerrows,
    offsetcols,
    offsetrows,
  } = frame
  const control = readgadgetcontrol(gadget)
  const currentboard = gadget.board

  const userdata = (camera.userData ??= {})
  if (initfocusifneeded(userdata, control, currentboard)) {
    zoom.scale.setScalar(control.viewscale)
  }

  damp3(zoom.scale, control.viewscale, FOCUS_ANIM_RATE, delta)
  // Corner math uses the scale already on the zoom group this frame.
  const viewscale = zoom.scale.x

  const { tfocusx, tfocusy } = flatcameratargetfocus({
    viewwidth,
    viewheight,
    drawwidth,
    drawheight,
    viewscale: control.viewscale,
    boardwidth: BOARD_WIDTH,
    boardheight: BOARD_HEIGHT,
    controlfocusx: control.focusx,
    controlfocusy: control.focusy,
  })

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
  // Schedule React commit only -- never flushSync mid-useFrame (remount race = void).
  // Live board offset waits for useLayoutEffect after the strip mounts.
  if (!panviewequals(nextpanview, panviewref.current)) {
    setpanview(nextpanview)
  }
  if (boardchanged) {
    // panview may already be idle while grid snapped -- force preview remount.
    setexitpreviewepoch((epoch) => epoch + 1)
  }
  const visualpan = resolvepanviewforrender(
    panviewref.current,
    userdata,
    currentboard,
  )

  const fx = (userdata.focusx + 0.5) * drawwidth
  const fy = (userdata.focusy + 0.5) * drawheight

  // Focus cell center at portal origin: center + scale * (corner + local) = 0
  const targetcornerx = -centerx / viewscale - fx
  const targetcornery = -centery / viewscale - fy

  // #goto / non-edge: hard snap corner. Edge pan: damp along travel axis.
  if (boardchanged && !panphase) {
    corner.position.set(targetcornerx, targetcornery, 0)
  } else if (visualpan.panphase && visualpan.biasdx !== 0) {
    // Cardinal east/west: damp X only; hold Y so corner cannot drift diagonal.
    corner.position.y = targetcornery
    damp(corner.position, 'x', targetcornerx, FOCUS_ANIM_RATE, delta)
  } else if (visualpan.panphase && visualpan.biasdy !== 0) {
    corner.position.x = targetcornerx
    damp(corner.position, 'y', targetcornery, FOCUS_ANIM_RATE, delta)
  } else {
    damp3(
      corner.position,
      [targetcornerx, targetcornery, 0],
      FOCUS_ANIM_RATE,
      delta,
    )
  }

  if (FLAT_CAMERA_ORTHO_ASSERT) {
    const boardwscaled = BOARD_WIDTH * drawwidth * viewscale
    const boardhscaled = BOARD_HEIGHT * drawheight * viewscale
    flatcameradevassertboardinortho({
      centerx,
      centery,
      viewscale,
      cornerx: corner.position.x,
      cornery: corner.position.y,
      drawwidth,
      drawheight,
      boardwidth: BOARD_WIDTH,
      boardheight: BOARD_HEIGHT,
      viewwidth,
      viewheight,
      cellepsilon: drawwidth * viewscale,
      checkhoriz: viewwidth <= boardwscaled,
      checkvert: viewheight <= boardhscaled,
    })
  }

  camera.up.set(0, 1, 0)
  looktarget.set(0, 0, 0)
  camera.position.set(0, 0, 1000)
  camera.lookAt(looktarget)
  camera.updateMatrixWorld()

  if (liveboard) {
    tickerpublishfromtickers({
      tickers: gadget.tickers ?? [],
      layers: gadget.layers ?? [],
      boardgroup: liveboard,
      camera,
      drawwidth,
      drawheight,
      cols: tickercols ?? width,
      rows: tickerrows ?? height,
      offsetcols,
      offsetrows,
    })
  }

  // under board corner inset (same framing as iso / mode7 / fpv)
  const xscale = clamp(viewwidth / boarddrawwidth, 1.0, 10.0)
  const yscale = clamp(viewheight / boarddrawheight, 1.0, 10.0)
  const rscale = Math.max(xscale, yscale)
  const rwidth = boarddrawwidth * rscale
  const rheight = boarddrawheight * rscale
  under.position.x = viewwidth - rwidth
  under.position.y = viewheight - rheight
  under.scale.setScalar(rscale)
}
