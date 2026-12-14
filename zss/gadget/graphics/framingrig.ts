import {
  type Camera,
  Group,
  Matrix4,
  type Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  Vector3,
  Vector4,
} from 'three'
import { RUNTIME } from 'zss/config'
import { VIEWSCALE } from 'zss/gadget/data/types'
import { BOARD_HEIGHT } from 'zss/memory/types'

/** Scene tilt for isometric view (pi/4 on X, -pi/4 on Z). */
export const ISO_SCENE_ROTATION: [number, number, number] = [
  Math.PI * 0.25,
  0,
  Math.PI * -0.25,
]

/** NDC coverage slack for iso portal offset + diamond projection. */
export const ISO_NDC_EDGE_SLACK = 0.02
/**
 * X cover inset scale. Converted to NDC via height/width so the side gap
 * tracks view aspect (equal pixel margin vs a square reference).
 */
export const ISO_X_INSET_SCALE = 0.24
/** NDC margin used when no sprite point size is supplied. */
export const ISO_PLAYER_FLOOR_MARGIN = 0.12
/** Iso SpriteMeshes scale. Stacks on the dpr uniform (see spritemeshes). */
export const ISO_SPRITE_SCALE = 1.25

export const MODE7_NDC_EDGE_SLACK_X = 0.055
export const MODE7_NDC_EDGE_SLACK_Y = 0.055
/** Mode7 Y cover slack passed to the clamp (tighter than the debug overlay). */
export const MODE7_FOCUS_EDGE_SLACK_Y = 0.01

const _mv = new Matrix4()
const _clip = new Vector4()
const _point = new Vector3()

export function isozoomfromviewscale(viewscale: number): number {
  switch (viewscale as VIEWSCALE) {
    case VIEWSCALE.NEAR:
      return 3
    default:
    case VIEWSCALE.MID:
      return 1.75
    case VIEWSCALE.FAR:
      return 1
  }
}

export function isocoverinsetx(viewwidth: number, viewheight: number) {
  if (viewwidth <= 0) {
    return 0
  }
  return ISO_X_INSET_SCALE * (viewheight / viewwidth)
}

/** Matches isolayer SPRITES `maptolayerz` (drawheight * 0.75). */
export function isoplayertopz(drawheight: number) {
  return drawheight * 0.75
}

/** Mode7 sprite layer z (`maptolayerz` sprites). */
export function mode7spritez(drawheight: number) {
  return drawheight * 0.5
}

/**
 * On-screen sprite point half-extent in NDC.
 * `gl_PointSize = pointSize.y * modelViewMatrix[0][0] * dpr * spritescale`
 * on a framebuffer of `view * dpr`. Half NDC is `gl_PointSize / fbo`.
 * Both dpr factors stay in the expression so a missing one changes DPR 2.
 */
export function spritepointhalfndc(input: {
  pointheight: number
  modelm00: number
  dpr: number
  viewwidth: number
  viewheight: number
  spritescale?: number
}): { halfx: number; halfy: number } {
  const dpr = input.dpr
  const pixels =
    Math.abs(input.pointheight * input.modelm00 * dpr) *
    (input.spritescale ?? 1)
  const fbovw = input.viewwidth * dpr
  const fbovh = input.viewheight * dpr
  return {
    halfx: fbovw > 0 ? pixels / fbovw : 0,
    halfy: fbovh > 0 ? pixels / fbovh : 0,
  }
}

/**
 * Mode7 billboard point half-extent.
 * `gl_PointSize = (heightOfNearPlane * pointSize.y) / clipW`
 * with `heightOfNearPlane` from `screenheight = viewheight * dpr`.
 * Do not drop the dpr pair: the FBO is `view * dpr` and the shader
 * comment forbids an extra `* dpr` on top of that.
 */
export function billboardpointhalfndc(input: {
  pointheight: number
  clipw: number
  fovrad: number
  viewwidth: number
  viewheight: number
  dpr: number
}): { halfx: number; halfy: number } {
  const dpr = input.dpr
  const tanhalf = Math.tan(input.fovrad * 0.5)
  const screenheight = input.viewheight * dpr
  const heightofnear = tanhalf > 0 ? screenheight / (2 * tanhalf) : 0
  const glpointsize =
    input.clipw !== 0 ? (heightofnear * input.pointheight) / input.clipw : 0
  const fbovw = input.viewwidth * dpr
  const fbovh = input.viewheight * dpr
  const pixels = Math.abs(glpointsize)
  return {
    halfx: fbovw > 0 ? pixels / fbovw : 0,
    halfy: fbovh > 0 ? pixels / fbovh : 0,
  }
}

/** `modelViewMatrix[0][0]` for a mesh under `object` (translation does not change it). */
export function readmodelviewm00(camera: Camera, object: Object3D): number {
  camera.updateMatrixWorld(true)
  object.updateWorldMatrix(true, false)
  _mv.multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld)
  return _mv.elements[0]
}

/** Clip-space w of a board-local point at a look-at focus. */
export function readcellclipw(
  camera: Camera,
  corner: Group,
  lookatx: number,
  lookaty: number,
  localx: number,
  localy: number,
  localz: number,
  draww: number,
  drawh: number,
): number {
  corner.position.set(-(lookatx + 0.5) * draww, -(lookaty + 0.5) * drawh, 0)
  corner.updateWorldMatrix(true, true)
  _point.set(localx, localy, localz).applyMatrix4(corner.matrixWorld)
  _clip.set(_point.x, _point.y, _point.z, 1)
  _clip.applyMatrix4(camera.matrixWorldInverse)
  _clip.applyMatrix4(camera.projectionMatrix)
  return _clip.w
}

export function fpvfocusposition(
  focusx: number,
  focusy: number,
  drawwidth: number,
  drawheight: number,
): { x: number; y: number } {
  return {
    x: (focusx + 0.5) * drawwidth,
    y: -((focusy + 0.5) * drawheight),
  }
}

/**
 * Portal-board origin so a cell lines up with the FPV camera.
 * The camera inherits the UserScreen grid shift (half the character grid).
 * The board is rendered in a portal that does not, so it must be shifted by
 * the same amount. Half the raw viewport leaves the letterbox margin as a
 * sideways offset inside the cell.
 */
export function fpvboardorigin(
  viewwidth: number,
  viewheight: number,
  marginx: number,
  marginy: number,
): { x: number; y: number } {
  return {
    x: viewwidth * -0.5 + marginx,
    y: viewheight * 0.5 - marginy,
  }
}

export function withdestzoom<T>(zoom: Group, dest: number, fn: () => T): T {
  const sx = zoom.scale.x
  const sy = zoom.scale.y
  const sz = zoom.scale.z
  zoom.scale.setScalar(dest)
  zoom.updateMatrixWorld(true)
  try {
    return fn()
  } finally {
    zoom.scale.set(sx, sy, sz)
    zoom.updateMatrixWorld(true)
  }
}

export function withmode7destlens<T>(
  camera: PerspectiveCamera,
  tilt: Group,
  destz: number,
  desttiltx: number,
  fn: () => T,
): T {
  const z = camera.position.z
  const tx = tilt.rotation.x
  camera.position.z = destz
  tilt.rotation.x = desttiltx
  camera.updateMatrixWorld(true)
  tilt.updateMatrixWorld(true)
  try {
    return fn()
  } finally {
    camera.position.z = z
    tilt.rotation.x = tx
    camera.updateMatrixWorld(true)
    tilt.updateMatrixWorld(true)
  }
}

export function buildisoframingrig(input: {
  zoomscale: number
  viewwidth: number
  viewheight: number
  drawwidth?: number
  drawheight?: number
}) {
  const drawwidth = input.drawwidth ?? RUNTIME.DRAW_CHAR_WIDTH()
  const drawheight = input.drawheight ?? RUNTIME.DRAW_CHAR_HEIGHT()
  const camera = new OrthographicCamera(
    input.viewwidth * -0.5,
    input.viewwidth * 0.5,
    input.viewheight * -0.5,
    input.viewheight * 0.5,
    0.1,
    2000,
  )
  camera.position.set(0, 0, 1000)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)

  const root = new Group()
  root.position.set(0, 0, -500)
  const rotation = new Group()
  rotation.rotation.set(
    ISO_SCENE_ROTATION[0],
    ISO_SCENE_ROTATION[1],
    ISO_SCENE_ROTATION[2],
  )
  const zoom = new Group()
  zoom.scale.setScalar(input.zoomscale)
  const corner = new Group()
  zoom.add(corner)
  rotation.add(zoom)
  root.add(rotation)
  root.updateMatrixWorld(true)

  return {
    camera,
    root,
    rotation,
    zoom,
    corner,
    viewwidth: input.viewwidth,
    viewheight: input.viewheight,
    drawwidth,
    drawheight,
  }
}

export function buildmode7framingrig(input: {
  camerz: number
  tiltx: number
  viewwidth: number
  viewheight: number
  drawwidth?: number
  drawheight?: number
}) {
  const drawwidth = input.drawwidth ?? RUNTIME.DRAW_CHAR_WIDTH()
  const drawheight = input.drawheight ?? RUNTIME.DRAW_CHAR_HEIGHT()
  const camera = new PerspectiveCamera(
    50,
    -input.viewwidth / input.viewheight,
    0.1,
    2000,
  )
  camera.position.set(0, 0, input.camerz)
  camera.rotation.z = Math.PI
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)

  const root = new Group()
  root.position.set(0, 0, -1000)
  const tilt = new Group()
  tilt.rotation.x = input.tiltx
  const corner = new Group()
  tilt.add(corner)
  root.add(tilt)
  root.updateMatrixWorld(true)

  return {
    camera,
    root,
    tilt,
    corner,
    viewwidth: input.viewwidth,
    viewheight: input.viewheight,
    drawwidth,
    drawheight,
  }
}

export function isoframingoptions(
  viewwidth: number,
  viewheight: number,
  drawheight: number,
) {
  return {
    edgeslack: ISO_NDC_EDGE_SLACK,
    coverinsetx: isocoverinsetx(viewwidth, viewheight),
    playertopz: isoplayertopz(drawheight),
    boardtopz: drawheight,
    spritepointheight: drawheight,
    spritescale: ISO_SPRITE_SCALE,
  }
}

export function mode7framingoptions(drawheight: number) {
  return {
    edgeslack: MODE7_NDC_EDGE_SLACK_X,
    edgeslacky: MODE7_FOCUS_EDGE_SLACK_Y,
    covertop: true as const,
    coverbottom: false as const,
    xcoveragefocusy: BOARD_HEIGHT * 0.5,
    playertopz: mode7spritez(drawheight),
    spritepointheight: drawheight,
    spritebillboard: true as const,
  }
}
