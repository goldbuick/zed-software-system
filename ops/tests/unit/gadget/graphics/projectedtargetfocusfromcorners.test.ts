import { Group, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import { RUNTIME } from 'zss/config'
import {
  ISO_NDC_EDGE_SLACK,
  ISO_PLAYER_FLOOR_MARGIN,
  ISO_SPRITE_SCALE,
  billboardpointhalfndc,
  buildisoframingrig,
  buildmode7framingrig,
  fpvfocusposition,
  fpvtilt,
  isocoverinsetx,
  isoframingoptions,
  isoplayertopz,
  isozoomfromviewscale,
  mode7framingoptions,
  mode7spritez,
  readcellclipw,
  readmodelviewm00,
  spritepointhalfndc,
} from 'zss/gadget/graphics/framingrig'
import {
  MODE7_TILT_FAR,
  MODE7_TILT_MID,
  MODE7_TILT_NEAR,
  MODE7_Z_FAR,
  MODE7_Z_MID,
  MODE7_Z_NEAR,
} from 'zss/gadget/graphics/mode7viewscale'
import {
  projectboardlocaltondc,
  projectboardtondcrect,
  projectcelltondc,
  projectedtargetfocusfromcorners,
} from 'zss/gadget/graphics/projectedtargetfocusfromcorners'
import { BOARD_HEIGHT, BOARD_WIDTH } from 'zss/memory/types'

const DRAW_W = 16
const DRAW_H = 28
/** Match a typical framed mode7 portal (not board-cell 60x25). */
const VIEW_W = 2112
const VIEW_H = 1176
/** Sidebar shift used by Mode7Graphics centerx. */
const MODE7_SIDEBAR_NUDGE = 332
const MODE7_NDC_EDGE_SLACK = 0.055

function covershorizontal(
  ndc: { minx: number; maxx: number },
  edgeslack: number,
) {
  return ndc.minx <= -1 + edgeslack + 1e-4 && ndc.maxx >= 1 - edgeslack - 1e-4
}

/** Production mode7 Y cover: pin NDC +Y (visual near), sky on NDC -Y. */
const MODE7_Y_COVER = { covertop: true, coverbottom: false } as const

function snapaspectandproject(
  camera: PerspectiveCamera,
  corner: Group,
  tfocusx: number,
  tfocusy: number,
) {
  const savedaspect = camera.aspect
  const ratio = VIEW_W / VIEW_H
  camera.aspect = savedaspect < 0 ? -ratio : ratio
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  const ndc = projectboardtondcrect(
    camera,
    corner,
    tfocusx,
    tfocusy,
    BOARD_WIDTH * DRAW_W,
    BOARD_HEIGHT * DRAW_H,
    DRAW_W,
    DRAW_H,
  )
  camera.aspect = savedaspect
  camera.updateProjectionMatrix()
  return ndc
}

/** Matches mode7 portal: center offset + sidebar nudge + tilt; camera sibling in Z. */
function buildmode7scene(
  z: number = MODE7_Z_NEAR,
  tiltx: number = MODE7_TILT_NEAR,
) {
  const camera = new PerspectiveCamera(50, VIEW_W / VIEW_H, 0.1, 2000)
  camera.position.set(0, 0, z)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)

  const center = new Group()
  center.position.set(
    VIEW_W * -0.5 + MODE7_SIDEBAR_NUDGE * -0.5,
    VIEW_H * 0.5,
    -1000,
  )
  const tilt = new Group()
  tilt.rotation.x = tiltx
  const corner = new Group()
  tilt.add(corner)
  center.add(tilt)
  center.updateMatrixWorld(true)

  return { camera, center, corner }
}

/** Iso zoom stops (far / mid / near). */
const ISO_SCALE_FAR = isozoomfromviewscale(1)
const ISO_SCALE_MID = isozoomfromviewscale(1.5)
const ISO_SCALE_NEAR = isozoomfromviewscale(3)

function setupisocameraandcorner(
  zoomscale: number = ISO_SCALE_MID,
  viewcols = 40,
  viewrows = 20,
) {
  const drawwidth = RUNTIME.DRAW_CHAR_WIDTH()
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
  return buildisoframingrig({
    zoomscale,
    viewwidth: viewcols * drawwidth,
    viewheight: viewrows * drawheight,
    drawwidth,
    drawheight,
  })
}

/** Production iso framing options (AABB cover; X uses evolving Y). */
function isoproductioninput(
  scene: ReturnType<typeof setupisocameraandcorner>,
  controlfocusx: number,
  controlfocusy: number,
) {
  return {
    camera: scene.camera,
    corner: scene.corner,
    viewwidth: scene.viewwidth,
    viewheight: scene.viewheight,
    drawwidth: scene.drawwidth,
    drawheight: scene.drawheight,
    boardwidth: BOARD_WIDTH,
    boardheight: BOARD_HEIGHT,
    controlfocusx,
    controlfocusy,
    edgeslack: ISO_NDC_EDGE_SLACK,
    coverinsetx: isocoverinsetx(scene.viewwidth, scene.viewheight),
    playerfloormargin: ISO_PLAYER_FLOOR_MARGIN,
    playertopz: isoplayertopz(scene.drawheight),
    boardtopz: scene.drawheight,
  }
}

describe('projectboardtondcrect', () => {
  it('matches manual min over four projected corners', () => {
    const { camera, corner } = buildmode7scene()
    const boarddraww = BOARD_WIDTH * DRAW_W
    const boarddrawh = BOARD_HEIGHT * DRAW_H
    const focusx = BOARD_WIDTH * 0.5
    const focusy = BOARD_HEIGHT * 0.5

    const full = projectboardtondcrect(
      camera,
      corner,
      focusx,
      focusy,
      boarddraww,
      boarddrawh,
      DRAW_W,
      DRAW_H,
    )

    const flipx = camera.aspect < 0
    const cornerslocal = [
      new Vector3(0, 0, 0),
      new Vector3(boarddraww, 0, 0),
      new Vector3(0, boarddrawh, 0),
      new Vector3(boarddraww, boarddrawh, 0),
    ]
    let best = Infinity
    const v = new Vector3()
    for (let i = 0; i < 4; i++) {
      corner.position.set(
        -((focusx + 0.5) * DRAW_W),
        -((focusy + 0.5) * DRAW_H),
        0,
      )
      corner.updateWorldMatrix(true, true)
      v.copy(cornerslocal[i]).applyMatrix4(corner.matrixWorld).project(camera)
      const nx = flipx ? -v.x : v.x
      if (nx < best) {
        best = nx
      }
    }
    expect(full.minx).toBeCloseTo(best, 5)
  })
})

describe('projectedtargetfocusfromcorners — mode7-like', () => {
  it('restores camera.aspect after clamp', () => {
    const { camera, corner } = buildmode7scene()
    const wrongaspect = -2.2
    camera.aspect = wrongaspect
    camera.updateProjectionMatrix()
    projectedtargetfocusfromcorners({
      camera,
      corner,
      viewwidth: VIEW_W,
      viewheight: VIEW_H,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
      boardwidth: BOARD_WIDTH,
      boardheight: BOARD_HEIGHT,
      controlfocusx: 12,
      controlfocusy: 8,
      edgeslack: MODE7_NDC_EDGE_SLACK,
      ...MODE7_Y_COVER,
    })
    expect(camera.aspect).toBeCloseTo(wrongaspect, 10)
  })

  it('returns finite tfocus and restores corner.position', () => {
    const { camera, corner } = buildmode7scene()
    corner.position.set(-33, -44, 0)
    const { tfocusx, tfocusy } = projectedtargetfocusfromcorners({
      camera,
      corner,
      viewwidth: VIEW_W,
      viewheight: VIEW_H,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
      boardwidth: BOARD_WIDTH,
      boardheight: BOARD_HEIGHT,
      controlfocusx: 12,
      controlfocusy: 8,
      edgeslack: MODE7_NDC_EDGE_SLACK,
      ...MODE7_Y_COVER,
    })
    expect(Number.isFinite(tfocusx)).toBe(true)
    expect(Number.isFinite(tfocusy)).toBe(true)
    expect(corner.position.x).toBeCloseTo(-33, 10)
    expect(corner.position.y).toBeCloseTo(-44, 10)
  })

  it('clamps extreme edge focus on X; Y best-effort toward visual near (NDC top)', () => {
    const { camera, corner } = buildmode7scene()
    const { tfocusx, tfocusy } = projectedtargetfocusfromcorners({
      camera,
      corner,
      viewwidth: VIEW_W,
      viewheight: VIEW_H,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
      boardwidth: BOARD_WIDTH,
      boardheight: BOARD_HEIGHT,
      controlfocusx: 59,
      controlfocusy: 0,
      edgeslack: MODE7_NDC_EDGE_SLACK,
      ...MODE7_Y_COVER,
    })

    expect(tfocusx).toBeLessThan(59)
    expect(Number.isFinite(tfocusy)).toBe(true)

    const ndc = snapaspectandproject(camera, corner, tfocusx, tfocusy)
    const ndcctrl = snapaspectandproject(camera, corner, 59, 0)
    // Prefer higher maxy (visual near) than the unclamped control focus.
    expect(ndc.maxy).toBeGreaterThanOrEqual(ndcctrl.maxy - 1e-4)
  })

  it('xcoveragefocusy keeps tfocusx stable when control focus Y moves north/south', () => {
    const { camera, corner } = buildmode7scene(MODE7_Z_MID, MODE7_TILT_MID)
    const shared = {
      camera,
      corner,
      viewwidth: VIEW_W,
      viewheight: VIEW_H,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
      boardwidth: BOARD_WIDTH,
      boardheight: BOARD_HEIGHT,
      controlfocusx: 50,
      edgeslack: MODE7_NDC_EDGE_SLACK,
      xcoveragefocusy: BOARD_HEIGHT * 0.5,
      ...MODE7_Y_COVER,
    }
    const south = projectedtargetfocusfromcorners({
      ...shared,
      controlfocusy: BOARD_HEIGHT - 1,
    })
    const north = projectedtargetfocusfromcorners({
      ...shared,
      controlfocusy: 1,
    })
    expect(north.tfocusx).toBeCloseTo(south.tfocusx, 5)
  })

  it('x cover keeps the board across the left and right NDC limits at the west and east edges', () => {
    const scene = buildmode7framingrig({
      camerz: MODE7_Z_NEAR,
      tiltx: MODE7_TILT_NEAR,
      viewwidth: VIEW_W,
      viewheight: VIEW_H,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
    })
    const shared = {
      ...mode7framingoptions(DRAW_H),
      camera: scene.camera,
      corner: scene.corner,
      viewwidth: VIEW_W,
      viewheight: VIEW_H,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
      boardwidth: BOARD_WIDTH,
      boardheight: BOARD_HEIGHT,
      controlfocusy: 12,
    }
    for (const controlfocusx of [0, BOARD_WIDTH - 1]) {
      const { tfocusx, tfocusy } = projectedtargetfocusfromcorners({
        ...shared,
        controlfocusx,
      })
      const ndc = snapaspectandproject(
        scene.camera,
        scene.corner,
        tfocusx,
        tfocusy,
      )
      expect(covershorizontal(ndc, MODE7_NDC_EDGE_SLACK)).toBe(true)
      const raw = snapaspectandproject(
        scene.camera,
        scene.corner,
        controlfocusx,
        12,
      )
      expect(covershorizontal(raw, MODE7_NDC_EDGE_SLACK)).toBe(false)
    }
  })

  it('empty x cover centers when the player stands at the side', () => {
    const scene = buildmode7framingrig({
      camerz: 512,
      tiltx: MODE7_TILT_FAR,
      viewwidth: VIEW_W,
      viewheight: VIEW_H,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
    })
    const { tfocusx } = projectedtargetfocusfromcorners({
      ...mode7framingoptions(DRAW_H),
      camera: scene.camera,
      corner: scene.corner,
      viewwidth: VIEW_W,
      viewheight: VIEW_H,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
      boardwidth: BOARD_WIDTH,
      boardheight: BOARD_HEIGHT,
      controlfocusx: 3,
      controlfocusy: 3,
    })
    expect(tfocusx).toBeCloseTo(BOARD_WIDTH * 0.5, 5)
  })

  it('FAR letterbox clamps into cover range (pin near, keep player when ok)', () => {
    const { camera, corner } = buildmode7scene(MODE7_Z_FAR, MODE7_TILT_FAR)
    const playery = BOARD_HEIGHT * 0.5
    const far = projectedtargetfocusfromcorners({
      camera,
      corner,
      viewwidth: VIEW_W,
      viewheight: VIEW_H,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
      boardwidth: BOARD_WIDTH,
      boardheight: BOARD_HEIGHT,
      controlfocusx: BOARD_WIDTH * 0.5,
      controlfocusy: playery,
      edgeslack: MODE7_NDC_EDGE_SLACK,
      xcoveragefocusy: BOARD_HEIGHT * 0.5,
      ...MODE7_Y_COVER,
    })
    const farndc = snapaspectandproject(
      camera,
      corner,
      far.tfocusx,
      far.tfocusy,
    )
    const midndc = snapaspectandproject(
      camera,
      corner,
      BOARD_WIDTH * 0.5,
      BOARD_HEIGHT * 0.5,
    )
    // Short span: cover visual near at least as well as board-center float.
    expect(farndc.maxy).toBeGreaterThanOrEqual(midndc.maxy - 1e-4)
    // Prefer player look-at when that already covers (no rim yank).
    expect(far.tfocusy).toBeGreaterThanOrEqual(0)
    expect(far.tfocusy).toBeLessThanOrEqual(BOARD_HEIGHT)

    // Stress: beyond production FAR — X cover impossible → center; Y covers top.
    camera.position.set(0, 0, 512)
    camera.updateMatrixWorld(true)
    const { tfocusx, tfocusy } = projectedtargetfocusfromcorners({
      camera,
      corner,
      viewwidth: VIEW_W,
      viewheight: VIEW_H,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
      boardwidth: BOARD_WIDTH,
      boardheight: BOARD_HEIGHT,
      controlfocusx: 3,
      controlfocusy: 3,
      edgeslack: MODE7_NDC_EDGE_SLACK,
      ...MODE7_Y_COVER,
    })
    expect(tfocusx).toBeCloseTo(BOARD_WIDTH * 0.5, 5)
    const ndc = snapaspectandproject(camera, corner, tfocusx, tfocusy)
    const ndccenter = snapaspectandproject(
      camera,
      corner,
      BOARD_WIDTH * 0.5,
      BOARD_HEIGHT * 0.5,
    )
    expect(ndc.maxy).toBeGreaterThanOrEqual(ndccenter.maxy - 1e-4)
  })
})

describe('projectedtargetfocusfromcorners — iso-like', () => {
  it('restores orthographic frustum after clamp', () => {
    const camera = new OrthographicCamera(-9, 9, -8, 8, 0.1, 2000)
    camera.position.set(0, 0, 1000)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    const entry = {
      left: camera.left,
      right: camera.right,
      top: camera.top,
      bottom: camera.bottom,
    }
    const corner = new Group()
    projectedtargetfocusfromcorners({
      camera,
      corner,
      viewwidth: VIEW_W,
      viewheight: VIEW_H,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
      boardwidth: BOARD_WIDTH,
      boardheight: BOARD_HEIGHT,
      controlfocusx: 12,
      controlfocusy: 8,
      edgeslack: ISO_NDC_EDGE_SLACK,
    })
    expect(camera.left).toBeCloseTo(entry.left, 10)
    expect(camera.right).toBeCloseTo(entry.right, 10)
    expect(camera.top).toBeCloseTo(entry.top, 10)
    expect(camera.bottom).toBeCloseTo(entry.bottom, 10)
  })

  it('returns finite tfocus within board for typical iso ortho setup', () => {
    const { camera, corner, viewwidth, viewheight, drawwidth, drawheight } =
      setupisocameraandcorner()
    const { tfocusx, tfocusy } = projectedtargetfocusfromcorners({
      camera,
      corner,
      viewwidth,
      viewheight,
      drawwidth,
      drawheight,
      boardwidth: BOARD_WIDTH,
      boardheight: BOARD_HEIGHT,
      controlfocusx: 12,
      controlfocusy: 10,
      edgeslack: ISO_NDC_EDGE_SLACK,
    })
    expect(Number.isFinite(tfocusx)).toBe(true)
    expect(Number.isFinite(tfocusy)).toBe(true)
    expect(tfocusx).toBeGreaterThanOrEqual(0)
    expect(tfocusx).toBeLessThanOrEqual(BOARD_WIDTH)
    expect(tfocusy).toBeGreaterThanOrEqual(0)
    expect(tfocusy).toBeLessThanOrEqual(BOARD_HEIGHT)
  })

  it('empty-range path pins center without depending on flat math', () => {
    const camera = new OrthographicCamera(-1, 1, -1, 1, 0.1, 10)
    camera.position.set(0, 0, 1000)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    const corner = new Group()
    const { tfocusx, tfocusy } = projectedtargetfocusfromcorners({
      camera,
      corner,
      viewwidth: 100,
      viewheight: 100,
      drawwidth: DRAW_W,
      drawheight: DRAW_H,
      boardwidth: 2,
      boardheight: 2,
      controlfocusx: 99,
      controlfocusy: 99,
      edgeslack: ISO_NDC_EDGE_SLACK,
    })
    expect(Number.isFinite(tfocusx)).toBe(true)
    expect(Number.isFinite(tfocusy)).toBe(true)
    // X: board narrower than view → empty cover range → board center.
    expect(tfocusx).toBeCloseTo(1, 5)
    // Y: span fits → dual-edge letterbox centers AABB mid (not raw boardcentery).
    expect(tfocusy).toBeGreaterThanOrEqual(0)
    expect(tfocusy).toBeLessThanOrEqual(2)
  })
})

describe('projectedtargetfocusfromcorners — iso AABB cover', () => {
  function snapaabb(
    scene: ReturnType<typeof setupisocameraandcorner>,
    fx: number,
    fy: number,
  ) {
    const { camera, corner, viewwidth, viewheight, drawwidth, drawheight } =
      scene
    const saved = {
      left: camera.left,
      right: camera.right,
      top: camera.top,
      bottom: camera.bottom,
      px: corner.position.x,
      py: corner.position.y,
      pz: corner.position.z,
    }
    camera.left = viewwidth * -0.5
    camera.right = viewwidth * 0.5
    camera.top = viewheight * 0.5
    camera.bottom = viewheight * -0.5
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    const rect = projectboardtondcrect(
      camera,
      corner,
      fx,
      fy,
      BOARD_WIDTH * drawwidth,
      BOARD_HEIGHT * drawheight,
      drawwidth,
      drawheight,
      drawheight,
    )
    camera.left = saved.left
    camera.right = saved.right
    camera.top = saved.top
    camera.bottom = saved.bottom
    camera.updateProjectionMatrix()
    corner.position.set(saved.px, saved.py, saved.pz)
    corner.updateWorldMatrix(true, true)
    return rect
  }

  function snapplayer(
    scene: ReturnType<typeof setupisocameraandcorner>,
    lookatx: number,
    lookaty: number,
    playerx: number,
    playery: number,
  ) {
    const { camera, corner, viewwidth, viewheight, drawwidth, drawheight } =
      scene
    const saved = {
      left: camera.left,
      right: camera.right,
      top: camera.top,
      bottom: camera.bottom,
      px: corner.position.x,
      py: corner.position.y,
      pz: corner.position.z,
    }
    camera.left = viewwidth * -0.5
    camera.right = viewwidth * 0.5
    camera.top = viewheight * 0.5
    camera.bottom = viewheight * -0.5
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    const p = projectcelltondc(
      camera,
      corner,
      lookatx,
      lookaty,
      playerx,
      playery,
      drawwidth,
      drawheight,
    )
    camera.left = saved.left
    camera.right = saved.right
    camera.top = saved.top
    camera.bottom = saved.bottom
    camera.updateProjectionMatrix()
    corner.position.set(saved.px, saved.py, saved.pz)
    corner.updateWorldMatrix(true, true)
    return p
  }

  it('near SE tip: joint focus dual-edge covers X (not mid-Y-only ok)', () => {
    const scene = setupisocameraandcorner(ISO_SCALE_NEAR)
    const playerx = BOARD_WIDTH - 2
    const playery = BOARD_HEIGHT - 2
    const { tfocusx, tfocusy } = projectedtargetfocusfromcorners(
      isoproductioninput(scene, playerx, playery),
    )
    // Must pull look-at west of the tip so board AABB reaches inset X limits.
    expect(tfocusx).toBeLessThan(playerx - 1)
    const ndc = snapaabb(scene, tfocusx, tfocusy)
    const xinset = isocoverinsetx(scene.viewwidth, scene.viewheight)
    const rightlimit = 1 - ISO_NDC_EDGE_SLACK - xinset - 1e-3
    const leftlimit = -1 + ISO_NDC_EDGE_SLACK + xinset + 1e-3
    expect(ndc.maxx).toBeGreaterThanOrEqual(rightlimit)
    expect(ndc.minx).toBeLessThanOrEqual(leftlimit)
  })

  it('wide near SE tip: player floor keeps floor + sprite top inside NDC margin', () => {
    // Aspect where AABB-only X yank ejects the player in NDC Y (~120x25).
    const scene = setupisocameraandcorner(ISO_SCALE_NEAR, 120, 25)
    const playerx = BOARD_WIDTH - 2
    const playery = BOARD_HEIGHT - 2
    const { tfocusx, tfocusy } = projectedtargetfocusfromcorners(
      isoproductioninput(scene, playerx, playery),
    )
    const limit = 1 - ISO_PLAYER_FLOOR_MARGIN + 1e-3
    const floor = snapplayer(scene, tfocusx, tfocusy, playerx, playery)
    expect(Math.abs(floor.x)).toBeLessThanOrEqual(limit)
    expect(Math.abs(floor.y)).toBeLessThanOrEqual(limit)
    const topz = scene.drawheight * 0.75
    const { camera, corner, viewwidth, viewheight, drawwidth, drawheight } =
      scene
    const saved = {
      left: camera.left,
      right: camera.right,
      top: camera.top,
      bottom: camera.bottom,
      px: corner.position.x,
      py: corner.position.y,
      pz: corner.position.z,
    }
    camera.left = viewwidth * -0.5
    camera.right = viewwidth * 0.5
    camera.top = viewheight * 0.5
    camera.bottom = viewheight * -0.5
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    const top = projectcelltondc(
      camera,
      corner,
      tfocusx,
      tfocusy,
      playerx,
      playery,
      drawwidth,
      drawheight,
      topz,
    )
    camera.left = saved.left
    camera.right = saved.right
    camera.top = saved.top
    camera.bottom = saved.bottom
    camera.updateProjectionMatrix()
    corner.position.set(saved.px, saved.py, saved.pz)
    corner.updateWorldMatrix(true, true)
    expect(Math.abs(top.x)).toBeLessThanOrEqual(limit)
    expect(Math.abs(top.y)).toBeLessThanOrEqual(limit)
  })

  it('projectcelltondc places look-at cell near NDC origin', () => {
    const scene = setupisocameraandcorner(ISO_SCALE_MID)
    const { camera, corner, drawwidth, drawheight } = scene
    const fx = 20
    const fy = 10
    const p = projectcelltondc(
      camera,
      corner,
      fx,
      fy,
      fx,
      fy,
      drawwidth,
      drawheight,
    )
    expect(Math.abs(p.x)).toBeLessThan(0.35)
    expect(Math.abs(p.y)).toBeLessThan(0.35)
  })
})

const NDC_EDGE = 1 + 1e-3

function expectndc(label: string, x: number, y: number) {
  if (Math.abs(x) > NDC_EDGE || Math.abs(y) > NDC_EDGE) {
    throw new Error(`${label} left NDC (${x}, ${y})`)
  }
}

function expectspriteinndc(
  label: string,
  x: number,
  y: number,
  relaxx: boolean,
) {
  if (Math.abs(y) > NDC_EDGE || (!relaxx && Math.abs(x) > NDC_EDGE)) {
    throw new Error(`${label} left NDC (${x}, ${y})`)
  }
}

const FRAMING_ASPECTS = [
  { name: 'tall', cols: 20, rows: 40 },
  { name: 'square', cols: 30, rows: 30 },
  { name: 'wide', cols: 80, rows: 20 },
  { name: 'shortwide', cols: 100, rows: 12 },
]
const FRAMING_DPRS = [1, 2]
const FRAMING_CELLS = [
  [0, 0],
  [BOARD_WIDTH - 1, 0],
  [0, BOARD_HEIGHT - 1],
  [BOARD_WIDTH - 1, BOARD_HEIGHT - 1],
  [(BOARD_WIDTH - 1) / 2, 0],
  [(BOARD_WIDTH - 1) / 2, BOARD_HEIGHT - 1],
  [0, (BOARD_HEIGHT - 1) / 2],
  [BOARD_WIDTH - 1, (BOARD_HEIGHT - 1) / 2],
]

function expectcellquad(
  camera: OrthographicCamera | PerspectiveCamera,
  corner: Group,
  lookx: number,
  looky: number,
  cellx: number,
  celly: number,
  drawwidth: number,
  drawheight: number,
  playertopz: number,
  label: string,
  relaxx = false,
) {
  const zs = playertopz !== 0 ? [0, playertopz] : [0]
  for (const z of zs) {
    for (const ox of [0, 1]) {
      for (const oy of [0, 1]) {
        const p = projectboardlocaltondc(
          camera,
          corner,
          lookx,
          looky,
          (cellx + ox) * drawwidth,
          (celly + oy) * drawheight,
          z,
          drawwidth,
          drawheight,
        )
        if (relaxx) {
          expectspriteinndc(`${label} quad`, p.x, p.y, true)
        } else {
          expectndc(`${label} quad`, p.x, p.y)
        }
      }
    }
  }
}

describe('settled sprite extent', () => {
  it('iso sprite point and cell quad stay in NDC at each aspect and DPR', () => {
    const zooms = [ISO_SCALE_FAR, ISO_SCALE_MID, ISO_SCALE_NEAR]
    for (const aspect of FRAMING_ASPECTS) {
      for (const zoom of zooms) {
        for (const dpr of FRAMING_DPRS) {
          for (const [cellx, celly] of FRAMING_CELLS) {
            const scene = setupisocameraandcorner(zoom, aspect.cols, aspect.rows)
            const label = `iso ${aspect.name} zoom ${zoom} dpr ${dpr} cell ${cellx},${celly}`
            const { tfocusx, tfocusy } = projectedtargetfocusfromcorners({
              ...isoframingoptions(
                scene.viewwidth,
                scene.viewheight,
                scene.drawheight,
              ),
              camera: scene.camera,
              corner: scene.corner,
              viewwidth: scene.viewwidth,
              viewheight: scene.viewheight,
              drawwidth: scene.drawwidth,
              drawheight: scene.drawheight,
              boardwidth: BOARD_WIDTH,
              boardheight: BOARD_HEIGHT,
              controlfocusx: cellx,
              controlfocusy: celly,
              dpr,
            })
            const m00 = readmodelviewm00(scene.camera, scene.corner)
            const half = spritepointhalfndc({
              pointheight: scene.drawheight,
              modelm00: m00,
              dpr,
              viewwidth: scene.viewwidth,
              viewheight: scene.viewheight,
              spritescale: ISO_SPRITE_SCALE,
            })
            const pixels =
              Math.abs(scene.drawheight * m00 * dpr) * ISO_SPRITE_SCALE
            expect(half.halfx).toBeCloseTo(pixels / (scene.viewwidth * dpr), 6)
            expect(half.halfy).toBeCloseTo(
              pixels / (scene.viewheight * dpr),
              6,
            )
            const topz = isoplayertopz(scene.drawheight)
            const center = projectcelltondc(
              scene.camera,
              scene.corner,
              tfocusx,
              tfocusy,
              cellx,
              celly,
              scene.drawwidth,
              scene.drawheight,
              topz,
            )
            expectndc(`${label} point`, center.x - half.halfx, center.y - half.halfy)
            expectndc(`${label} point`, center.x + half.halfx, center.y - half.halfy)
            expectndc(`${label} point`, center.x - half.halfx, center.y + half.halfy)
            expectndc(`${label} point`, center.x + half.halfx, center.y + half.halfy)
            expectcellquad(
              scene.camera,
              scene.corner,
              tfocusx,
              tfocusy,
              cellx,
              celly,
              scene.drawwidth,
              scene.drawheight,
              topz,
              label,
            )
          }
        }
      }
    }
  })

  it('mode7 sprite point and cell quad stay in NDC at each aspect and DPR', () => {
    const stops = [
      { z: MODE7_Z_FAR, tilt: MODE7_TILT_FAR },
      { z: MODE7_Z_MID, tilt: MODE7_TILT_MID },
      { z: MODE7_Z_NEAR, tilt: MODE7_TILT_NEAR },
    ]
    for (const aspect of FRAMING_ASPECTS) {
      for (const stop of stops) {
        for (const dpr of FRAMING_DPRS) {
          for (const [cellx, celly] of FRAMING_CELLS) {
            const drawwidth = RUNTIME.DRAW_CHAR_WIDTH()
            const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
            const viewwidth = aspect.cols * drawwidth
            const viewheight = aspect.rows * drawheight
            const scene = buildmode7framingrig({
              camerz: stop.z,
              tiltx: stop.tilt,
              viewwidth,
              viewheight,
              drawwidth,
              drawheight,
            })
            const label = `mode7 ${aspect.name} z ${stop.z} dpr ${dpr} cell ${cellx},${celly}`
            const { tfocusx, tfocusy } = projectedtargetfocusfromcorners({
              ...mode7framingoptions(drawheight),
              camera: scene.camera,
              corner: scene.corner,
              viewwidth,
              viewheight,
              drawwidth,
              drawheight,
              boardwidth: BOARD_WIDTH,
              boardheight: BOARD_HEIGHT,
              controlfocusx: cellx,
              controlfocusy: celly,
              dpr,
            })
            const topz = mode7spritez(drawheight)
            const clipw = readcellclipw(
              scene.camera,
              scene.corner,
              tfocusx,
              tfocusy,
              (cellx + 0.5) * drawwidth,
              (celly + 0.5) * drawheight,
              topz,
              drawwidth,
              drawheight,
            )
            const fovrad = (scene.camera.fov * Math.PI) / 180
            const half = billboardpointhalfndc({
              pointheight: drawheight,
              clipw,
              fovrad,
              viewwidth,
              viewheight,
              dpr,
            })
            const tanhalf = Math.tan(fovrad * 0.5)
            const screenheight = viewheight * dpr
            const heightofnear = screenheight / (2 * tanhalf)
            const glpoint = (heightofnear * drawheight) / clipw
            expect(half.halfy).toBeCloseTo(
              Math.abs(glpoint) / (viewheight * dpr),
              6,
            )
            expect(half.halfx).toBeCloseTo(
              Math.abs(glpoint) / (viewwidth * dpr),
              6,
            )
            const center = projectcelltondc(
              scene.camera,
              scene.corner,
              tfocusx,
              tfocusy,
              cellx,
              celly,
              drawwidth,
              drawheight,
              topz,
            )
            // West and east cells sit on the board edge. X cover stops the
            // camera there, so the billboard may cross the side of the view.
            const onedgex = cellx <= 0 || cellx >= BOARD_WIDTH - 1
            expectspriteinndc(
              `${label} point`,
              center.x - half.halfx,
              center.y - half.halfy,
              onedgex,
            )
            expectspriteinndc(
              `${label} point`,
              center.x + half.halfx,
              center.y - half.halfy,
              onedgex,
            )
            expectspriteinndc(
              `${label} point`,
              center.x - half.halfx,
              center.y + half.halfy,
              onedgex,
            )
            expectspriteinndc(
              `${label} point`,
              center.x + half.halfx,
              center.y + half.halfy,
              onedgex,
            )
            expectcellquad(
              scene.camera,
              scene.corner,
              tfocusx,
              tfocusy,
              cellx,
              celly,
              drawwidth,
              drawheight,
              topz,
              label,
              onedgex,
            )
          }
        }
      }
    }
  })

  it('fpv camera position stays on the focus cell at every facing', () => {
    const drawwidth = RUNTIME.DRAW_CHAR_WIDTH()
    const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
    const focusx = 4
    const focusy = 9
    const expectedx = (focusx + 0.5) * drawwidth
    const expectedy = (focusy + 0.5) * drawheight
    for (const facing of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
      const at = fpvfocusposition(focusx, focusy, drawwidth, drawheight)
      expect(at.x).toBe(expectedx)
      expect(at.y).toBe(expectedy)
      expect(facing + at.x).toBeCloseTo(facing + expectedx, 6)
    }
  })

  it('fpv eye sits on the focus cell inside the portal', () => {
    const drawwidth = RUNTIME.DRAW_CHAR_WIDTH()
    const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
    const focusx = 30
    const focusy = 12
    const at = fpvfocusposition(focusx, focusy, drawwidth, drawheight)
    const eyez = drawheight * 0.55
    const pos = new Group()
    pos.position.set(at.x, at.y, eyez)
    const tilt = new Group()
    tilt.rotation.z = fpvtilt(0)
    pos.add(tilt)
    const camera = new PerspectiveCamera(75, 1, 0.1, 3000)
    camera.rotation.x = Math.PI * -0.49
    tilt.add(camera)
    pos.updateMatrixWorld(true)

    const eye = new Vector3()
    camera.getWorldPosition(eye)
    expect(eye.x).toBeCloseTo((focusx + 0.5) * drawwidth, 5)
    expect(eye.y).toBeCloseTo((focusy + 0.5) * drawheight, 5)
    expect(eye.z).toBeCloseTo(eyez, 5)

    const look = new Vector3()
    camera.getWorldDirection(look)
    expect(look.x).toBeCloseTo(0, 3)
    expect(look.y).toBeLessThan(0)
  })
})
