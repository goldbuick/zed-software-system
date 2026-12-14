import { damp, damp3 } from 'maath/easing'
import type { Dispatch, SetStateAction } from 'react'
import type { Camera, Group, Vector3 } from 'three'
import type { LAYER, TICKER } from 'zss/gadget/data/types'
import {
  FOCUS_ANIM_RATE,
  type FocusUserData,
  type LayerControl,
  readgridbias,
  stashfocusexitsnap,
  stepfocuswithboardtransition,
} from 'zss/gadget/graphics/camerafocus'
import { gadgettoexitsnap } from 'zss/gadget/graphics/exitpreviewgroups'
import {
  type PanView,
  panviewequals,
  setdofplayerworld,
} from 'zss/gadget/graphics/panviewsync'
import { tickerpublishfromtickers } from 'zss/gadget/graphics/tickeranchors'
import { clamp } from 'zss/mapping/number'

export type BOARD_VIEW_FRAME = {
  boardchanged: boolean
  panphase: boolean
  biasdx: -1 | 0 | 1
  biasdy: -1 | 0 | 1
}

type DOF_EFFECT = {
  bokehScale: number
  cocMaterial: { worldFocusRange: number; focusDistance: number }
}

/** Slide-board lens: corner tracks the focus cell. Iso and mode7 share this. */
export function slidecornertofocus(
  corner: Group,
  focusx: number,
  focusy: number,
  drawwidth: number,
  drawheight: number,
  frame: BOARD_VIEW_FRAME,
  delta: number,
): void {
  const fx = (focusx + 0.5) * drawwidth
  const fy = (focusy + 0.5) * drawheight
  const targetcornerx = -fx
  const targetcornery = -fy
  if (frame.boardchanged && !frame.panphase) {
    corner.position.set(targetcornerx, targetcornery, 0)
    return
  }
  if (frame.panphase && frame.biasdx !== 0) {
    corner.position.y = targetcornery
    damp(corner.position, 'x', targetcornerx, FOCUS_ANIM_RATE, delta)
    return
  }
  if (frame.panphase && frame.biasdy !== 0) {
    corner.position.x = targetcornerx
    damp(corner.position, 'y', targetcornery, FOCUS_ANIM_RATE, delta)
    return
  }
  damp3(
    corner.position,
    [targetcornerx, targetcornery, 0],
    FOCUS_ANIM_RATE,
    delta,
  )
}

/**
 * Shared portal frame: focus, edge pan, exit epoch, then the mode lens,
 * then depth of field, tickers, and the under inset.
 */
export function stepboardview(input: {
  userdata: FocusUserData
  control: LayerControl
  gadget: Parameters<typeof gadgettoexitsnap>[0]
  currentboard: string
  delta: number
  localfocusx: number
  localfocusy: number
  snapfocus?: boolean
  panviewref: { current: PanView }
  setpanview: (next: PanView) => void
  setexitpreviewepoch: Dispatch<SetStateAction<number>>
  lens: (frame: BOARD_VIEW_FRAME) => void
  dof?: {
    effect: DOF_EFFECT
    bokeh: number
    range: number
    camera: Camera
    liveboard: Group | null
    playerworld: Vector3
    camworld: Vector3
    focusx: number
    focusy: number
    spritesz: number
    drawwidth: number
    drawheight: number
  }
  tickers?: {
    tickers: TICKER[]
    layers: LAYER[]
    boardgroup: Group
    camera: Camera
    drawwidth: number
    drawheight: number
    cols: number
    rows: number
    boardz: number
    offsetcols?: number
    offsetrows?: number
  }
  under?: {
    group: Group
    viewwidth: number
    viewheight: number
    boarddrawwidth: number
    boarddrawheight: number
  }
}): void {
  const boardchanged = input.currentboard !== input.userdata.currentboard
  stepfocuswithboardtransition(
    input.userdata,
    input.control,
    input.currentboard,
    input.localfocusx,
    input.localfocusy,
    input.delta,
    input.snapfocus,
  )
  stashfocusexitsnap(input.userdata, gadgettoexitsnap(input.gadget))

  const bias = readgridbias(input.userdata)
  const panphase = input.userdata.panphase === true
  const nextpanview: PanView = {
    panphase,
    biasdx: bias.dx,
    biasdy: bias.dy,
  }
  if (!panviewequals(nextpanview, input.panviewref.current)) {
    input.setpanview(nextpanview)
  }
  if (boardchanged) {
    input.setexitpreviewepoch((epoch) => epoch + 1)
  }

  input.lens({
    boardchanged,
    panphase,
    biasdx: bias.dx,
    biasdy: bias.dy,
  })

  const dof = input.dof
  if (dof) {
    dof.effect.bokehScale = dof.bokeh
    dof.effect.cocMaterial.worldFocusRange = dof.range
    if (
      setdofplayerworld(
        dof.playerworld,
        dof.liveboard,
        dof.focusx,
        dof.focusy,
        dof.drawwidth,
        dof.drawheight,
        dof.spritesz,
      )
    ) {
      dof.camera.getWorldPosition(dof.camworld)
      dof.effect.cocMaterial.focusDistance = dof.camworld.distanceTo(
        dof.playerworld,
      )
    }
  }

  const tickers = input.tickers
  if (tickers) {
    tickerpublishfromtickers(tickers)
  }

  const under = input.under
  if (under) {
    const xscale = clamp(under.viewwidth / under.boarddrawwidth, 1.0, 10.0)
    const yscale = clamp(under.viewheight / under.boarddrawheight, 1.0, 10.0)
    const rscale = Math.max(xscale, yscale)
    under.group.position.x = under.viewwidth - under.boarddrawwidth * rscale
    under.group.position.y = under.viewheight - under.boarddrawheight * rscale
    under.group.scale.setScalar(rscale)
  }
}
