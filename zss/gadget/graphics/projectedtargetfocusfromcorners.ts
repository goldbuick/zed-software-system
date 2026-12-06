import type { Camera, Group } from 'three'
import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import { clamp } from 'zss/mapping/number'

const EPS = 1e-5
const BINARY_ITERS = 24
/** Default NDC inset vs exact ±1 (float + tilt); call sites may override. */
const DEFAULT_NDC_EDGE_SLACK = 0.045
/** Only letterbox when projected span is clearly under full view. */
const DEFAULT_LETTERBOX_SPAN_MARGIN = 0.12
const GAUSS_SEIDEL_PASSES = 3
/** Samples to locate a feasible focus when ok only in the middle of [0, board]. */
const RANGE_PROBE_SAMPLES = 32

/** Axis-aligned bounds in NDC (`Vector3.project`). */
export type NdcAxisAlignedRect = {
  minx: number
  maxx: number
  miny: number
  maxy: number
}

const _local = new Vector3()
/** Floor + optional top-of-geometry corners (iso walls sit at +Z). */
const _corners = [
  new Vector3(),
  new Vector3(),
  new Vector3(),
  new Vector3(),
  new Vector3(),
  new Vector3(),
  new Vector3(),
  new Vector3(),
]

function cameranegativeaspect(camera: Camera) {
  return (
    'aspect' in camera &&
    typeof (camera as { aspect?: number }).aspect === 'number' &&
    (camera as { aspect: number }).aspect < 0
  )
}

function snapprojectionaspectfromview(
  camera: Camera,
  viewwidth: number,
  viewheight: number,
): number | undefined {
  if (!(camera instanceof PerspectiveCamera) || viewheight <= 0) {
    return undefined
  }
  const saved = camera.aspect
  const ratio = viewwidth / viewheight
  camera.aspect = saved < 0 ? -ratio : ratio
  camera.updateProjectionMatrix()
  return saved
}

function restoreprojectionaspect(camera: Camera, saved: number | undefined) {
  if (saved === undefined) {
    return
  }
  const c = camera as PerspectiveCamera
  c.aspect = saved
  c.updateProjectionMatrix()
}

type Savedorthographicfrustum = {
  left: number
  right: number
  top: number
  bottom: number
}

function snaporthographicprojectionfromview(
  camera: Camera,
  viewwidth: number,
  viewheight: number,
): Savedorthographicfrustum | undefined {
  if (!(camera instanceof OrthographicCamera)) {
    return undefined
  }
  const saved: Savedorthographicfrustum = {
    left: camera.left,
    right: camera.right,
    top: camera.top,
    bottom: camera.bottom,
  }
  camera.left = viewwidth * -0.5
  camera.right = viewwidth * 0.5
  camera.top = viewheight * -0.5
  camera.bottom = viewheight * 0.5
  camera.updateProjectionMatrix()
  return saved
}

function restoreorthographicprojection(
  camera: Camera,
  saved: Savedorthographicfrustum | undefined,
) {
  if (saved === undefined) {
    return
  }
  const c = camera as OrthographicCamera
  c.left = saved.left
  c.right = saved.right
  c.top = saved.top
  c.bottom = saved.bottom
  c.updateProjectionMatrix()
}

/**
 * Project the board box at trial focus through `corner.matrixWorld` + camera.
 * Floor quad at z=0; when `boardtopz` != 0 also includes the top face (iso wall
 * caps / pillars). Mutates `corner.position` for the trial; caller restores.
 */
export function projectboardtondcrect(
  camera: Camera,
  corner: Group,
  focusx: number,
  focusy: number,
  boarddraww: number,
  boarddrawh: number,
  draww: number,
  drawh: number,
  boardtopz = 0,
): NdcAxisAlignedRect {
  const fx = (focusx + 0.5) * draww
  const fy = (focusy + 0.5) * drawh
  corner.position.set(-fx, -fy, 0)
  corner.updateWorldMatrix(true, true)

  _corners[0].set(0, 0, 0)
  _corners[1].set(boarddraww, 0, 0)
  _corners[2].set(0, boarddrawh, 0)
  _corners[3].set(boarddraww, boarddrawh, 0)
  const cornercount = boardtopz !== 0 ? 8 : 4
  if (cornercount === 8) {
    _corners[4].set(0, 0, boardtopz)
    _corners[5].set(boarddraww, 0, boardtopz)
    _corners[6].set(0, boarddrawh, boardtopz)
    _corners[7].set(boarddraww, boarddrawh, boardtopz)
  }

  let minx = Infinity
  let maxx = -Infinity
  let miny = Infinity
  let maxy = -Infinity
  const flipx = cameranegativeaspect(camera)
  for (let i = 0; i < cornercount; i++) {
    _local.copy(_corners[i]).applyMatrix4(corner.matrixWorld).project(camera)
    const nx = flipx ? -_local.x : _local.x
    const ny = _local.y
    if (nx < minx) {
      minx = nx
    }
    if (nx > maxx) {
      maxx = nx
    }
    if (ny < miny) {
      miny = ny
    }
    if (ny > maxy) {
      maxy = ny
    }
  }
  return { minx, maxx, miny, maxy }
}

/**
 * NDC of a board cell center under trial look-at focus. Optional `cellz` is
 * local +Z (iso sprite layer uses ~0.75 * drawh). Mutates `corner.position`.
 */
export function projectcelltondc(
  camera: Camera,
  corner: Group,
  lookatx: number,
  lookaty: number,
  cellx: number,
  celly: number,
  draww: number,
  drawh: number,
  cellz = 0,
): { x: number; y: number } {
  const lx = (lookatx + 0.5) * draww
  const ly = (lookaty + 0.5) * drawh
  corner.position.set(-lx, -ly, 0)
  corner.updateWorldMatrix(true, true)
  _local.set((cellx + 0.5) * draww, (celly + 0.5) * drawh, cellz)
  _local.applyMatrix4(corner.matrixWorld).project(camera)
  const flipx = cameranegativeaspect(camera)
  return {
    x: flipx ? -_local.x : _local.x,
    y: _local.y,
  }
}

/**
 * Largest t in [lo, hi] where `ok(t)` (assumes ok true near lo or already true at hi).
 */
function largestwhereok(
  ok: (t: number) => boolean,
  lo: number,
  hi: number,
): number {
  if (ok(hi)) {
    return hi
  }
  if (!ok(lo)) {
    return NaN
  }
  let a = lo
  let b = hi
  for (let i = 0; i < BINARY_ITERS; i++) {
    const mid = (a + b) * 0.5
    if (ok(mid)) {
      a = mid
    } else {
      b = mid
    }
  }
  return a
}

/**
 * Smallest t in [lo, hi] where `ok(t)` (assumes ok true near hi or already true at lo).
 */
function smallestwhereok(
  ok: (t: number) => boolean,
  lo: number,
  hi: number,
): number {
  if (ok(lo)) {
    return lo
  }
  if (!ok(hi)) {
    return NaN
  }
  let a = lo
  let b = hi
  for (let i = 0; i < BINARY_ITERS; i++) {
    const mid = (a + b) * 0.5
    if (ok(mid)) {
      b = mid
    } else {
      a = mid
    }
  }
  return b
}

/**
 * Contiguous focus range where `ok` holds. Handles true-at-low, true-at-high,
 * all-true, and true-in-middle (probe). Empty → NaN bounds.
 */
function focusokrange(
  ok: (t: number) => boolean,
  boardmax: number,
): { flo: number; fhi: number } {
  const ok0 = ok(0)
  const okw = ok(boardmax)
  if (ok0 && okw) {
    return { flo: 0, fhi: boardmax }
  }
  if (ok0 && !okw) {
    const fhi = largestwhereok(ok, 0, boardmax)
    return { flo: 0, fhi }
  }
  if (!ok0 && okw) {
    const flo = smallestwhereok(ok, 0, boardmax)
    return { flo, fhi: boardmax }
  }
  let seed = NaN
  for (let i = 1; i < RANGE_PROBE_SAMPLES; i++) {
    const t = (boardmax * i) / RANGE_PROBE_SAMPLES
    if (ok(t)) {
      seed = t
      break
    }
  }
  if (!Number.isFinite(seed)) {
    return { flo: NaN, fhi: NaN }
  }
  const flo = smallestwhereok(ok, 0, seed)
  const fhi = largestwhereok(ok, seed, boardmax)
  return { flo, fhi }
}

/**
 * When no focus fully satisfies one-sided Y cover, pick the sample that
 * minimizes remaining void on the required edge(s).
 */
function besteffortfocusy(
  ndcat: (fx: number, fy: number) => NdcAxisAlignedRect,
  fx: number,
  boardheight: number,
  boardcentery: number,
  covertop: boolean,
  coverbottom: boolean,
  toplimit: number,
  bottomlimit: number,
): number {
  let bestfy = boardcentery
  let bestscore = Infinity
  for (let i = 0; i <= RANGE_PROBE_SAMPLES; i++) {
    const fy = (boardheight * i) / RANGE_PROBE_SAMPLES
    const b = ndcat(fx, fy)
    let score = 0
    if (coverbottom) {
      score += Math.max(0, b.miny - bottomlimit)
    }
    if (covertop) {
      score += Math.max(0, toplimit - b.maxy)
    }
    if (score < bestscore) {
      bestscore = score
      bestfy = fy
    }
  }
  return bestfy
}

/**
 * Focus Y when projected board height fits the view.
 *
 * Dual-edge (iso): pick fy so AABB midpoint matches the cover mid — under tilt,
 * `boardcentery` alone parks the board high in NDC.
 * One-sided (mode7): clamp control focus into the fy range that covers the
 * required edge(s). That pins visual-near just enough to kill mid-float, without
 * besteffort yanking look-at to the board rim (which clips the near edge).
 */
function letterboxfocusy(
  ndcat: (fx: number, fy: number) => NdcAxisAlignedRect,
  fx: number,
  boardheight: number,
  boardcentery: number,
  controlfocusy: number,
  covertop: boolean,
  coverbottom: boolean,
  toplimit: number,
  bottomlimit: number,
): number {
  if (covertop && coverbottom) {
    const targetmid = (toplimit + bottomlimit) * 0.5
    let bestfy = boardcentery
    let bestscore = Infinity
    for (let i = 0; i <= RANGE_PROBE_SAMPLES; i++) {
      const fy = (boardheight * i) / RANGE_PROBE_SAMPLES
      const b = ndcat(fx, fy)
      const mid = (b.miny + b.maxy) * 0.5
      const score = Math.abs(mid - targetmid)
      if (score < bestscore) {
        bestscore = score
        bestfy = fy
      }
    }
    return bestfy
  }
  const yok = (fy: number) => {
    const b = ndcat(fx, fy)
    const topok = !covertop || b.maxy >= toplimit
    const bottomok = !coverbottom || b.miny <= bottomlimit
    return topok && bottomok
  }
  const { flo, fhi } = focusokrange(yok, boardheight)
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo > fhi + 1e-4) {
    return besteffortfocusy(
      ndcat,
      fx,
      boardheight,
      boardcentery,
      covertop,
      coverbottom,
      toplimit,
      bottomlimit,
    )
  }
  return clamp(controlfocusy, flo, fhi)
}

export type ProjectedTargetFocusFromCornersInput = {
  camera: Camera
  corner: Group
  viewwidth: number
  viewheight: number
  drawwidth: number
  drawheight: number
  boardwidth: number
  boardheight: number
  controlfocusx: number
  controlfocusy: number
  /** NDC inset vs exact ±1 (X, and Y when Y overrides omitted); default 0.045. */
  edgeslack?: number
  /** NDC inset on both Y cover limits; overridden by edgeslackytop/bottom. */
  edgeslacky?: number
  /** NDC inset on +Y cover limit only; default edgeslacky ?? edgeslack. */
  edgeslackytop?: number
  /** NDC inset on -Y cover limit only; default edgeslacky ?? edgeslack. */
  edgeslackybottom?: number
  /** Letterbox when span <= avail - margin; default 0.12. */
  letterboxmargin?: number
  /**
   * Require projected board to cover the top of the view (NDC maxy).
   * Mode7 (rotation.z=PI): NDC +Y is the visual near/bottom — pass true and
   * coverbottom false so sky stays on NDC -Y / visual top.
   */
  covertop?: boolean
  /**
   * Require projected board to cover the bottom of the view (NDC miny).
   * Default true. Mode7 passes false.
   */
  coverbottom?: boolean
  /**
   * Focus Y used only when measuring X coverage / letterbox. Default tracks the
   * evolving Y focus (tilt couples axes). Pass board center so side insets stay
   * stable as the player walks north/south (mode7 / iso).
   */
  xcoveragefocusy?: number
  /**
   * Iso: on overflow, clamp look-at so the controlfocus cell stays in NDC
   * (player in view) instead of yanking look-at for board AABB edge cover.
   */
  keepplayerinview?: boolean
  /**
   * Local +Z of board top geometry included in the projected AABB (iso wall
   * caps at `drawheight`). Default 0 = floor quad only.
   */
  boardtopz?: number
  /**
   * Extra NDC inset on X cover limits only (beyond edgeslack). Leaves a side
   * gap vs the view rim and keeps look-at closer to edge players. Default 0.
   */
  coverinsetx?: number
  /**
   * When > 0: after AABB cover, if the controlfocus cell projects outside this
   * NDC margin, pull look-at toward controlfocus (smallest blend that restores
   * the player). AABB preferred; player on-screen is the hard floor.
   */
  playerfloormargin?: number
  /**
   * Local +Z of the player sprite marker included in the floor check (iso
   * SPRITES layer is `drawheight * 0.75`). Floor uses z=0 and this top.
   */
  playertopz?: number
  padleft?: number
  padright?: number
  padtop?: number
  padbottom?: number
}

/**
 * Target focus for projected board framing. X always dual-edge AABB cover
 * (empty range → board center). Y letterboxes when span fits; on overflow
 * clamps for edge cover (or `keepplayerinview`). Optional `playerfloormargin`
 * then pulls look-at toward the player if cover would eject them. Restores
 * corner.position and camera projection.
 */
export function projectedtargetfocusfromcorners(
  input: ProjectedTargetFocusFromCornersInput,
): { tfocusx: number; tfocusy: number } {
  const {
    camera,
    corner,
    viewwidth,
    viewheight,
    drawwidth,
    drawheight,
    boardwidth,
    boardheight,
    controlfocusx,
    controlfocusy,
    edgeslack = DEFAULT_NDC_EDGE_SLACK,
    edgeslacky: edgeslackyinput,
    edgeslackytop: edgeslackytopinput,
    edgeslackybottom: edgeslackybottominput,
    letterboxmargin = DEFAULT_LETTERBOX_SPAN_MARGIN,
    covertop = true,
    coverbottom = true,
    xcoveragefocusy,
    keepplayerinview = false,
    boardtopz = 0,
    coverinsetx = 0,
    playerfloormargin = 0,
    playertopz = 0,
    padleft = 0,
    padright = 0,
    padtop = 0,
    padbottom = 0,
  } = input
  const edgeslacky = edgeslackyinput ?? edgeslack
  const edgeslackytop = edgeslackytopinput ?? edgeslacky
  const edgeslackybottom = edgeslackybottominput ?? edgeslacky

  const boarddrawwidth = boardwidth * drawwidth
  const boarddrawheight = boardheight * drawheight
  const halfw = viewwidth * 0.5
  const halfh = viewheight * 0.5
  const mxl = halfw > 0 ? padleft / halfw : 0
  const mxr = halfw > 0 ? padright / halfw : 0
  const myt = halfh > 0 ? padtop / halfh : 0
  const myb = halfh > 0 ? padbottom / halfh : 0
  const availy = 2 - myt - myb

  const savedx = corner.position.x
  const savedy = corner.position.y
  const savedz = corner.position.z
  const savedaspect = snapprojectionaspectfromview(
    camera,
    viewwidth,
    viewheight,
  )
  const savedortho = snaporthographicprojectionfromview(
    camera,
    viewwidth,
    viewheight,
  )
  camera.updateMatrixWorld(true)

  const boardcenterx = boardwidth * 0.5
  const boardcentery = boardheight * 0.5
  let tfocusx = boardcenterx
  let tfocusy = boardcentery
  let fyforx = controlfocusy

  // coverinsetx softens X cover vs the view rim (side gap; less look-at yank).
  const leftlimit = -1 + mxl + edgeslack + coverinsetx + EPS
  const rightlimit = 1 - mxr - edgeslack - coverinsetx - EPS
  const toplimit = 1 - myt - edgeslackytop - EPS
  const bottomlimit = -1 + myb + edgeslackybottom + EPS

  function ndcat(fx: number, fy: number) {
    return projectboardtondcrect(
      camera,
      corner,
      fx,
      fy,
      boarddrawwidth,
      boarddrawheight,
      drawwidth,
      drawheight,
      boardtopz,
    )
  }

  function playerndcat(lookatx: number, lookaty: number, cellz = 0) {
    return projectcelltondc(
      camera,
      corner,
      lookatx,
      lookaty,
      controlfocusx,
      controlfocusy,
      drawwidth,
      drawheight,
      cellz,
    )
  }

  const floorminx = -1 + mxl + playerfloormargin
  const floormaxx = 1 - mxr - playerfloormargin
  const floorminy = -1 + myb + playerfloormargin
  const floormaxy = 1 - myt - playerfloormargin

  function ndcinside(p: { x: number; y: number }) {
    return (
      p.x >= floorminx &&
      p.x <= floormaxx &&
      p.y >= floorminy &&
      p.y <= floormaxy
    )
  }

  // Floor cell + sprite top (iso tilt moves +Z into NDC Y).
  function playerinside(fx: number, fy: number) {
    if (!ndcinside(playerndcat(fx, fy, 0))) {
      return false
    }
    if (playertopz !== 0 && !ndcinside(playerndcat(fx, fy, playertopz))) {
      return false
    }
    return true
  }

  // X always dual-edge AABB cover (no independent letterbox). When cover is
  // impossible (board narrower than view), empty range falls back to center.
  // Y: letterbox when projected span fits; overflow clamps. One-sided Y
  // (mode7) pins the required edge; both-required empty range → center.
  const letterboxyboth = covertop && coverbottom
  const xmeasurey = xcoveragefocusy ?? undefined

  for (let pass = 0; pass < GAUSS_SEIDEL_PASSES; pass++) {
    const fyx = xmeasurey ?? fyforx
    if (keepplayerinview) {
      const xok = (fx: number) => {
        const p = playerndcat(fx, fyx)
        return p.x >= leftlimit && p.x <= rightlimit
      }
      const { flo, fhi } = focusokrange(xok, boardwidth)
      if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo > fhi + 1e-4) {
        tfocusx = clamp(controlfocusx, 0, boardwidth)
      } else {
        tfocusx = clamp(controlfocusx, flo, fhi)
      }
    } else {
      const xok = (fx: number) => {
        const b = ndcat(fx, fyx)
        return b.minx <= leftlimit && b.maxx >= rightlimit
      }
      const { flo, fhi } = focusokrange(xok, boardwidth)
      if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo > fhi + 1e-4) {
        tfocusx = boardcenterx
      } else {
        tfocusx = clamp(controlfocusx, flo, fhi)
      }
    }

    const fx = tfocusx
    // Fit test at board-center Y (flat analog: board height vs view). Under
    // perspective, span at extreme focus Y can inflate and falsely "overflow".
    const byfit = ndcat(fx, boardcentery)
    const spany = byfit.maxy - byfit.miny
    if (spany <= availy - letterboxmargin) {
      tfocusy = letterboxfocusy(
        ndcat,
        fx,
        boardheight,
        boardcentery,
        controlfocusy,
        covertop,
        coverbottom,
        toplimit,
        bottomlimit,
      )
    } else if (keepplayerinview) {
      const yok = (fy: number) => {
        const p = playerndcat(fx, fy)
        return p.y >= bottomlimit && p.y <= toplimit
      }
      const { flo, fhi } = focusokrange(yok, boardheight)
      if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo > fhi + 1e-4) {
        tfocusy = clamp(controlfocusy, 0, boardheight)
      } else {
        tfocusy = clamp(controlfocusy, flo, fhi)
      }
    } else {
      const yok = (fy: number) => {
        const b = ndcat(fx, fy)
        const topok = !covertop || b.maxy >= toplimit
        const bottomok = !coverbottom || b.miny <= bottomlimit
        return topok && bottomok
      }
      const { flo, fhi } = focusokrange(yok, boardheight)
      if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo > fhi + 1e-4) {
        tfocusy = letterboxyboth
          ? boardcentery
          : besteffortfocusy(
              ndcat,
              fx,
              boardheight,
              boardcentery,
              covertop,
              coverbottom,
              toplimit,
              bottomlimit,
            )
      } else {
        tfocusy = clamp(controlfocusy, flo, fhi)
      }
    }

    fyforx = tfocusy
  }

  // Player hard floor: AABB look-at may eject the control cell under iso skew
  // (wide aspect + tip). Blend toward controlfocus only as far as needed.
  if (playerfloormargin > 0 && !playerinside(tfocusx, tfocusy)) {
    if (playerinside(controlfocusx, controlfocusy)) {
      const aabbx = tfocusx
      const aabby = tfocusy
      let lo = 0
      let hi = 1
      for (let i = 0; i < BINARY_ITERS; i++) {
        const mid = (lo + hi) * 0.5
        const fx = aabbx + (controlfocusx - aabbx) * mid
        const fy = aabby + (controlfocusy - aabby) * mid
        if (playerinside(fx, fy)) {
          hi = mid
        } else {
          lo = mid
        }
      }
      tfocusx = aabbx + (controlfocusx - aabbx) * hi
      tfocusy = aabby + (controlfocusy - aabby) * hi
    } else {
      tfocusx = clamp(controlfocusx, 0, boardwidth)
      tfocusy = clamp(controlfocusy, 0, boardheight)
    }
  }

  corner.position.set(savedx, savedy, savedz)
  corner.updateWorldMatrix(true, true)
  restoreorthographicprojection(camera, savedortho)
  restoreprojectionaspect(camera, savedaspect)

  return { tfocusx, tfocusy }
}
