import type { Camera, Group } from 'three'
import { OrthographicCamera, PerspectiveCamera, Vector3, Vector4 } from 'three'
import {
  readmodelviewm00,
  spritepointhalfndc,
} from 'zss/gadget/graphics/framingrig'
import { clamp } from 'zss/mapping/number'

const EPS = 1e-5
/** Default NDC inset vs exact ±1 (float + tilt); call sites may override. */
const DEFAULT_NDC_EDGE_SLACK = 0.045
/** Only letterbox when projected span is clearly under full view. */
const DEFAULT_LETTERBOX_SPAN_MARGIN = 0.12

/** Axis-aligned bounds in NDC (`Vector3.project`). */
export type NdcAxisAlignedRect = {
  minx: number
  maxx: number
  miny: number
  maxy: number
}

const _local = new Vector3()
const _clipa = new Vector4()
const _clipb = new Vector4()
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
  camera.top = viewheight * 0.5
  camera.bottom = viewheight * -0.5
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

/** NDC of an arbitrary board-local point under a trial look-at. Mutates `corner.position`. */
export function projectboardlocaltondc(
  camera: Camera,
  corner: Group,
  lookatx: number,
  lookaty: number,
  localx: number,
  localy: number,
  localz: number,
  draww: number,
  drawh: number,
): { x: number; y: number } {
  const lx = (lookatx + 0.5) * draww
  const ly = (lookaty + 0.5) * drawh
  corner.position.set(-lx, -ly, 0)
  corner.updateWorldMatrix(true, true)
  _local.set(localx, localy, localz)
  _local.applyMatrix4(corner.matrixWorld).project(camera)
  const flipx = cameranegativeaspect(camera)
  return {
    x: flipx ? -_local.x : _local.x,
    y: _local.y,
  }
}

type FocusInterval = { lo: number; hi: number }

function mergeintervals(ivs: FocusInterval[]): FocusInterval[] {
  const sorted = ivs
    .filter((iv) => iv.lo <= iv.hi + 1e-8)
    .sort((a, b) => a.lo - b.lo)
  const out: FocusInterval[] = []
  for (const iv of sorted) {
    const last = out[out.length - 1]
    if (!last || iv.lo > last.hi + 1e-5) {
      out.push({ lo: iv.lo, hi: iv.hi })
    } else if (iv.hi > last.hi) {
      last.hi = iv.hi
    }
  }
  return out
}

function intersectsets(
  a: FocusInterval[],
  b: FocusInterval[],
): FocusInterval[] {
  const out: FocusInterval[] = []
  for (const i of a) {
    for (const j of b) {
      const lo = Math.max(i.lo, j.lo)
      const hi = Math.min(i.hi, j.hi)
      if (lo <= hi + 1e-8) {
        out.push({ lo, hi })
      }
    }
  }
  return mergeintervals(out)
}

function closestfocus(value: number, ivs: FocusInterval[], empty: number) {
  if (ivs.length === 0) {
    return empty
  }
  let best = empty
  let bestd = Infinity
  for (const iv of ivs) {
    const c = clamp(value, iv.lo, iv.hi)
    const d = Math.abs(c - value)
    if (d < bestd) {
      bestd = d
      best = c
    }
  }
  return best
}

type ClipLine = {
  x0: number
  y0: number
  w0: number
  x1: number
  y1: number
  w1: number
}

/** `A + B*f <= 0` and clip w > 0, clipped to `[0, boardmax]`. */
function halfspaceinterval(
  a: number,
  b: number,
  w0: number,
  w1: number,
  boardmax: number,
): FocusInterval | null {
  let lo = 0
  let hi = boardmax
  if (Math.abs(b) < 1e-12) {
    if (a > 1e-5) {
      return null
    }
  } else if (b > 0) {
    hi = Math.min(hi, -a / b)
  } else {
    lo = Math.max(lo, -a / b)
  }
  if (Math.abs(w1) < 1e-12) {
    if (w0 <= 1e-8) {
      return null
    }
  } else if (w1 > 0) {
    lo = Math.max(lo, -w0 / w1)
  } else {
    hi = Math.min(hi, -w0 / w1)
  }
  if (lo > hi + 1e-6) {
    return null
  }
  return { lo, hi }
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
   * Mode7: NDC +Y is the visual near/bottom — pass true and
   * coverbottom false so sky stays on NDC -Y / visual top.
   */
  covertop?: boolean
  /**
   * Require projected board to cover the bottom of the view (NDC miny).
   * Default true. Mode7 passes false.
   */
  coverbottom?: boolean
  /**
   * Focus Y used only when measuring X coverage. Default is the control focus
   * Y. Pass board center so side insets stay stable while walking north/south
   * (mode7). Iso leaves this unset: the 45 degree turn couples X and Y.
   */
  xcoveragefocusy?: number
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
   * When > 0 and no sprite point is given: keep the control cell center inside
   * this NDC margin. The sprite point size replaces this when set.
   */
  playerfloormargin?: number
  /**
   * Local +Z of the player sprite marker (iso SPRITES layer is `drawheight * 0.75`).
   */
  playertopz?: number
  /**
   * Sprite point height in world units (`pointSize.y`, production draw height).
   * When set, the clamp pads by the on-screen point instead of `playerfloormargin`.
   */
  spritepointheight?: number
  /** Multiplies the dpr uniform (iso sprites use 1.25). */
  spritescale?: number
  /** Device pixel ratio. Numerator and framebuffer both use it. */
  dpr?: number
  /** Mode7 billboards size from FOV and clip w, not the ortho point formula. */
  spritebillboard?: boolean
  padleft?: number
  padright?: number
  padtop?: number
  padbottom?: number
}

/**
 * Target focus for projected board framing. At a fixed lens, NDC of a board
 * point is a homography in focus (linear for ortho). Clamp the look-at to the
 * projected AABB. By default the player sprite is the hard limit and
 * board-edge cover is soft. When xcoveragefocusy is set (mode7), X cover is
 * the hard stop and an empty X cover centers the board. Restores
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
    boardtopz = 0,
    coverinsetx = 0,
    playerfloormargin = 0,
    playertopz = 0,
    spritepointheight = 0,
    spritescale = 1,
    dpr = 1,
    spritebillboard = false,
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
  // coverinsetx softens X cover vs the view rim (side gap; less look-at yank).
  const leftlimit = -1 + mxl + edgeslack + coverinsetx + EPS
  const rightlimit = 1 - mxr - edgeslack - coverinsetx - EPS
  const toplimit = 1 - myt - edgeslackytop - EPS
  const bottomlimit = -1 + myb + edgeslackybottom + EPS

  const spriteon = spritepointheight > 0
  const flipx = cameranegativeaspect(camera)
  let orthohalfx = 0
  let orthohalfy = 0
  let billkx = 0
  let billky = 0
  if (spriteon && spritebillboard && camera instanceof PerspectiveCamera) {
    const fovrad = (camera.fov * Math.PI) / 180
    const tanhalf = Math.tan(fovrad * 0.5)
    const screenheight = viewheight * dpr
    const heightofnear = tanhalf > 0 ? screenheight / (2 * tanhalf) : 0
    const glbase = heightofnear * spritepointheight
    const fbovw = viewwidth * dpr
    const fbovh = viewheight * dpr
    billkx = fbovw > 0 ? Math.abs(glbase / fbovw) : 0
    billky = fbovh > 0 ? Math.abs(glbase / fbovh) : 0
  } else if (spriteon) {
    const half = spritepointhalfndc({
      pointheight: spritepointheight,
      modelm00: readmodelviewm00(camera, corner),
      dpr,
      viewwidth,
      viewheight,
      spritescale,
    })
    orthohalfx = half.halfx
    orthohalfy = half.halfy
  }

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

  function fillclip(
    out: Vector4,
    localx: number,
    localy: number,
    localz: number,
    fx: number,
    fy: number,
  ) {
    corner.position.set(-(fx + 0.5) * drawwidth, -(fy + 0.5) * drawheight, 0)
    corner.updateWorldMatrix(true, true)
    _local.set(localx, localy, localz).applyMatrix4(corner.matrixWorld)
    out.set(_local.x, _local.y, _local.z, 1)
    out.applyMatrix4(camera.matrixWorldInverse)
    out.applyMatrix4(camera.projectionMatrix)
  }

  function clipline(
    localx: number,
    localy: number,
    localz: number,
    vary: 'x' | 'y',
    fixed: number,
  ): ClipLine {
    const fx0 = vary === 'x' ? 0 : fixed
    const fy0 = vary === 'y' ? 0 : fixed
    const fx1 = vary === 'x' ? 1 : fixed
    const fy1 = vary === 'y' ? 1 : fixed
    fillclip(_clipa, localx, localy, localz, fx0, fy0)
    const ax = _clipa.x
    const ay = _clipa.y
    const aw = _clipa.w
    fillclip(_clipb, localx, localy, localz, fx1, fy1)
    return {
      x0: ax,
      y0: ay,
      w0: aw,
      x1: _clipb.x - ax,
      y1: _clipb.y - ay,
      w1: _clipb.w - aw,
    }
  }

  function ndcinterval(
    line: ClipLine,
    axis: 'x' | 'y',
    limit: number,
    le: boolean,
    kextra: number,
    boardmax: number,
  ): FocusInterval | null {
    const signed = axis === 'x' && flipx ? -1 : 1
    const c0 = signed * (axis === 'x' ? line.x0 : line.y0)
    const c1 = signed * (axis === 'x' ? line.x1 : line.y1)
    if (le) {
      return halfspaceinterval(
        c0 + kextra - limit * line.w0,
        c1 - limit * line.w1,
        line.w0,
        line.w1,
        boardmax,
      )
    }
    return halfspaceinterval(
      -(c0 - kextra - limit * line.w0),
      -(c1 - limit * line.w1),
      line.w0,
      line.w1,
      boardmax,
    )
  }

  function boardlocals() {
    const zs = boardtopz !== 0 ? [0, boardtopz] : [0]
    const pts: { x: number; y: number; z: number }[] = []
    for (const z of zs) {
      pts.push(
        { x: 0, y: 0, z },
        { x: boarddrawwidth, y: 0, z },
        { x: 0, y: boarddrawheight, z },
        { x: boarddrawwidth, y: boarddrawheight, z },
      )
    }
    return pts
  }

  function playersamples() {
    const mx = (controlfocusx + 0.5) * drawwidth
    const my = (controlfocusy + 0.5) * drawheight
    const out: {
      x: number
      y: number
      z: number
      insetx: number
      insety: number
      bill: boolean
    }[] = []
    if (spriteon) {
      out.push({
        x: mx,
        y: my,
        z: playertopz,
        insetx: spritebillboard ? 0 : orthohalfx,
        insety: spritebillboard ? 0 : orthohalfy,
        bill: spritebillboard,
      })
      const zs = playertopz !== 0 ? [0, playertopz] : [0]
      for (const qz of zs) {
        for (const ox of [0, 1]) {
          for (const oy of [0, 1]) {
            out.push({
              x: (controlfocusx + ox) * drawwidth,
              y: (controlfocusy + oy) * drawheight,
              z: qz,
              insetx: 0,
              insety: 0,
              bill: false,
            })
          }
        }
      }
    } else if (playerfloormargin > 0) {
      out.push({
        x: mx,
        y: my,
        z: 0,
        insetx: playerfloormargin,
        insety: playerfloormargin,
        bill: false,
      })
      if (playertopz !== 0) {
        out.push({
          x: mx,
          y: my,
          z: playertopz,
          insetx: playerfloormargin,
          insety: playerfloormargin,
          bill: false,
        })
      }
    }
    return out
  }

  function coveronaxis(axis: 'x' | 'y', fixed: number): FocusInterval[] {
    const boardmax = axis === 'x' ? boardwidth : boardheight
    const pts = boardlocals()
    if (axis === 'x') {
      const lefts: FocusInterval[] = []
      const rights: FocusInterval[] = []
      for (const p of pts) {
        const line = clipline(p.x, p.y, p.z, 'x', fixed)
        const left = ndcinterval(line, 'x', leftlimit, true, 0, boardmax)
        const right = ndcinterval(line, 'x', rightlimit, false, 0, boardmax)
        if (left) {
          lefts.push(left)
        }
        if (right) {
          rights.push(right)
        }
      }
      return intersectsets(mergeintervals(lefts), mergeintervals(rights))
    }
    let acc: FocusInterval[] | null = null
    if (covertop) {
      const tops: FocusInterval[] = []
      for (const p of pts) {
        const line = clipline(p.x, p.y, p.z, 'y', fixed)
        const top = ndcinterval(line, 'y', toplimit, false, 0, boardmax)
        if (top) {
          tops.push(top)
        }
      }
      acc = mergeintervals(tops)
    }
    if (coverbottom) {
      const bots: FocusInterval[] = []
      for (const p of pts) {
        const line = clipline(p.x, p.y, p.z, 'y', fixed)
        const bot = ndcinterval(line, 'y', bottomlimit, true, 0, boardmax)
        if (bot) {
          bots.push(bot)
        }
      }
      const merged = mergeintervals(bots)
      acc = acc ? intersectsets(acc, merged) : merged
    }
    return acc ?? [{ lo: 0, hi: boardmax }]
  }

  function playeronaxis(axis: 'x' | 'y', fixed: number): FocusInterval[] {
    const samples = playersamples()
    const boardmax = axis === 'x' ? boardwidth : boardheight
    if (samples.length === 0) {
      return [{ lo: 0, hi: boardmax }]
    }
    let acc: FocusInterval[] = [{ lo: 0, hi: boardmax }]
    for (const s of samples) {
      const line = clipline(s.x, s.y, s.z, axis, fixed)
      const kextra = s.bill ? (axis === 'x' ? billkx : billky) : 0
      const inset = axis === 'x' ? s.insetx : s.insety
      const upper = ndcinterval(line, axis, 1 - inset, true, kextra, boardmax)
      const lower = ndcinterval(line, axis, -1 + inset, false, kextra, boardmax)
      if (!upper || !lower) {
        return []
      }
      acc = intersectsets(acc, intersectsets([upper], [lower]))
      if (acc.length === 0) {
        return []
      }
    }
    return acc
  }

  function pickfocus(
    cover: FocusInterval[],
    player: FocusInterval[] | null,
    control: number,
    empty: number,
  ) {
    if (player && player.length > 0) {
      const both = cover.length > 0 ? intersectsets(cover, player) : []
      return closestfocus(control, both.length > 0 ? both : player, empty)
    }
    return closestfocus(control, cover, empty)
  }

  function bestefforty(fx: number) {
    let best = boardcentery
    let bestscore = Infinity
    for (const fy of [0, boardcentery, boardheight]) {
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
        best = fy
      }
    }
    return best
  }

  function solvey1d(fx: number) {
    const b0 = ndcat(fx, boardcentery)
    const b1 = ndcat(fx, boardcentery + 1)
    const spany = b0.maxy - b0.miny
    if (covertop && coverbottom && spany <= availy - letterboxmargin) {
      const targetmid = (toplimit + bottomlimit) * 0.5
      const mid0 = (b0.miny + b0.maxy) * 0.5
      const mid1 = (b1.miny + b1.maxy) * 0.5
      const dmid = mid1 - mid0
      if (Math.abs(dmid) < 1e-8) {
        return clamp(controlfocusy, 0, boardheight)
      }
      return clamp(boardcentery + (targetmid - mid0) / dmid, 0, boardheight)
    }
    let lo = 0
    let hi = boardheight
    const dminy = b1.miny - b0.miny
    const dmaxy = b1.maxy - b0.maxy
    if (coverbottom && Math.abs(dminy) > 1e-8) {
      const bound = boardcentery + (bottomlimit - b0.miny) / dminy
      if (dminy > 0) {
        hi = Math.min(hi, bound)
      } else {
        lo = Math.max(lo, bound)
      }
    }
    if (covertop && Math.abs(dmaxy) > 1e-8) {
      const bound = boardcentery + (toplimit - b0.maxy) / dmaxy
      if (dmaxy > 0) {
        lo = Math.max(lo, bound)
      } else {
        hi = Math.min(hi, bound)
      }
    }
    if (lo > hi + 1e-4) {
      return bestefforty(fx)
    }
    return clamp(controlfocusy, lo, hi)
  }

  function solveortho() {
    const refx = boardcenterx
    const refy = boardcentery
    const origin = projectcelltondc(
      camera,
      corner,
      refx,
      refy,
      refx,
      refy,
      drawwidth,
      drawheight,
      0,
    )
    const stepx = projectcelltondc(
      camera,
      corner,
      refx + 1,
      refy,
      refx,
      refy,
      drawwidth,
      drawheight,
      0,
    )
    const stepy = projectcelltondc(
      camera,
      corner,
      refx,
      refy + 1,
      refx,
      refy,
      drawwidth,
      drawheight,
      0,
    )
    const jxx = stepx.x - origin.x
    const jyx = stepx.y - origin.y
    const jxy = stepy.x - origin.x
    const jyy = stepy.y - origin.y
    const b0 = ndcat(refx, refy)
    const spanx = b0.maxx - b0.minx
    const spany = b0.maxy - b0.miny
    const xempty = spanx + 1e-4 < rightlimit - leftlimit
    const useplayer = spriteon || playerfloormargin > 0
    if (!useplayer && xempty) {
      return { x: boardcenterx, y: solvey1d(boardcenterx) }
    }
    let sxlo = -Infinity
    let sxhi = Infinity
    if (!xempty) {
      sxlo = rightlimit - b0.maxx
      sxhi = leftlimit - b0.minx
    }
    const yletter =
      covertop &&
      coverbottom &&
      (spany <= availy - letterboxmargin ||
        spany + 1e-4 < toplimit - bottomlimit)
    let sylo = -Infinity
    let syhi = Infinity
    if (yletter) {
      const targetmid = (toplimit + bottomlimit) * 0.5
      const mid0 = (b0.miny + b0.maxy) * 0.5
      const sy = targetmid - mid0
      sylo = sy
      syhi = sy
    } else {
      if (coverbottom) {
        syhi = Math.min(syhi, bottomlimit - b0.miny)
      }
      if (covertop) {
        sylo = Math.max(sylo, toplimit - b0.maxy)
      }
    }
    let pxlo = -Infinity
    let pxhi = Infinity
    let pylo = -Infinity
    let pyhi = Infinity
    if (useplayer) {
      for (const s of playersamples()) {
        const p0 = projectboardlocaltondc(
          camera,
          corner,
          refx,
          refy,
          s.x,
          s.y,
          s.z,
          drawwidth,
          drawheight,
        )
        pxlo = Math.max(pxlo, -1 + s.insetx - p0.x)
        pxhi = Math.min(pxhi, 1 - s.insetx - p0.x)
        pylo = Math.max(pylo, -1 + s.insety - p0.y)
        pyhi = Math.min(pyhi, 1 - s.insety - p0.y)
      }
    }
    const playerok = pxlo <= pxhi + 1e-4 && pylo <= pyhi + 1e-4
    let usexlo = sxlo
    let usexhi = sxhi
    let useylo = sylo
    let useyhi = syhi
    if (useplayer && playerok) {
      if (xempty || sxlo > sxhi + 1e-4) {
        usexlo = pxlo
        usexhi = pxhi
      } else {
        const ilo = Math.max(sxlo, pxlo)
        const ihi = Math.min(sxhi, pxhi)
        if (ilo <= ihi + 1e-4) {
          usexlo = ilo
          usexhi = ihi
        } else {
          usexlo = pxlo
          usexhi = pxhi
        }
      }
      if (sylo > syhi + 1e-4) {
        useylo = pylo
        useyhi = pyhi
      } else {
        const ilo = Math.max(sylo, pylo)
        const ihi = Math.min(syhi, pyhi)
        if (ilo <= ihi + 1e-4) {
          useylo = ilo
          useyhi = ihi
        } else {
          useylo = pylo
          useyhi = pyhi
        }
      }
    }
    const dfx = controlfocusx - refx
    const dfy = controlfocusy - refy
    let scx = jxx * dfx + jxy * dfy
    let scy = jyx * dfx + jyy * dfy
    if (usexlo <= usexhi) {
      scx = clamp(scx, usexlo, usexhi)
    }
    if (useylo <= useyhi) {
      scy = clamp(scy, useylo, useyhi)
    }
    const det = jxx * jyy - jxy * jyx
    if (Math.abs(det) < 1e-8) {
      return {
        x: clamp(controlfocusx, 0, boardwidth),
        y: clamp(controlfocusy, 0, boardheight),
      }
    }
    return {
      x: clamp(refx + (jyy * scx - jxy * scy) / det, 0, boardwidth),
      y: clamp(refy + (jxx * scy - jyx * scx) / det, 0, boardheight),
    }
  }

  function solveperspective() {
    const wantplayer = spriteon || playerfloormargin > 0
    // Mode7 measures X at a fixed row. That cover is a hard stop: the player
    // does not pull the look-at past the left or right edge.
    const hardx = xcoveragefocusy !== undefined
    const yforx = xcoveragefocusy ?? controlfocusy
    const xcover = coveronaxis('x', yforx)
    const xplayer = wantplayer && !hardx ? playeronaxis('x', yforx) : null
    let fx = pickfocus(xcover, xplayer, controlfocusx, boardcenterx)
    if (!wantplayer) {
      const xcheck = ndcat(fx, yforx)
      const xcovers =
        xcheck.minx <= leftlimit + 1e-3 && xcheck.maxx >= rightlimit - 1e-3
      if (!xcovers) {
        const mid = ndcat(boardcenterx, yforx)
        if (mid.maxx - mid.minx + 1e-3 < rightlimit - leftlimit) {
          fx = boardcenterx
        }
      }
    }
    const ycover = coveronaxis('y', fx)
    const yplayer = wantplayer ? playeronaxis('y', fx) : null
    let fy = pickfocus(ycover, yplayer, controlfocusy, bestefforty(fx))
    if (wantplayer && !hardx) {
      const xplayer2 = playeronaxis('x', fy)
      const xcover2 = coveronaxis('x', fy)
      fx = pickfocus(xcover2, xplayer2, controlfocusx, boardcenterx)
      const ycover2 = coveronaxis('y', fx)
      const yplayer2 = playeronaxis('y', fx)
      fy = pickfocus(ycover2, yplayer2, controlfocusy, bestefforty(fx))
    }
    return {
      x: clamp(fx, 0, boardwidth),
      y: clamp(fy, 0, boardheight),
    }
  }

  const solved =
    camera instanceof OrthographicCamera ? solveortho() : solveperspective()
  const tfocusx = solved.x
  const tfocusy = solved.y

  corner.position.set(savedx, savedy, savedz)
  corner.updateWorldMatrix(true, true)
  restoreorthographicprojection(camera, savedortho)
  restoreprojectionaspect(camera, savedaspect)

  return { tfocusx, tfocusy }
}
