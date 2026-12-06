import type { BufferGeometry, Camera, Object3D } from 'three'
import { BufferAttribute, Vector3 } from 'three'
import type { NdcAxisAlignedRect } from 'zss/gadget/graphics/projectedtargetfocusfromcorners'

const EPS = 1e-5
const _world = new Vector3()

function cameranegativeaspect(camera: Camera) {
  return (
    'aspect' in camera &&
    typeof (camera as { aspect?: number }).aspect === 'number' &&
    (camera as { aspect: number }).aspect < 0
  )
}

/** Cover limits matching projectedtargetfocusfromcorners (no pads). */
export function framingcoverlimits(
  edgeslack: number,
  coverinsetx = 0,
  edgeslackytop = edgeslack,
  edgeslackybottom = edgeslackytop,
): NdcAxisAlignedRect {
  return {
    minx: -1 + edgeslack + coverinsetx + EPS,
    maxx: 1 - edgeslack - coverinsetx - EPS,
    miny: -1 + edgeslackybottom + EPS,
    maxy: 1 - edgeslackytop - EPS,
  }
}

/**
 * Map an NDC rect (same space as projectboardtondcrect) to 4 local-space
 * corners of `parent` via camera unproject. Mutates `geo` position attr
 * (12 floats: 4 xyz). Creates the attr if missing.
 */
export function syncndcrectlinegeometry(
  camera: Camera,
  parent: Object3D,
  geo: BufferGeometry,
  rect: NdcAxisAlignedRect,
) {
  const flipx = cameranegativeaspect(camera)
  const corners: [number, number][] = [
    [rect.minx, rect.miny],
    [rect.maxx, rect.miny],
    [rect.maxx, rect.maxy],
    [rect.minx, rect.maxy],
  ]
  let attr = geo.getAttribute('position') as BufferAttribute | undefined
  if (!attr || attr.count < 4) {
    attr = new BufferAttribute(new Float32Array(12), 3)
    geo.setAttribute('position', attr)
  }
  const arr = attr.array as Float32Array
  for (let i = 0; i < 4; i++) {
    const nx = flipx ? -corners[i][0] : corners[i][0]
    const ny = corners[i][1]
    _world.set(nx, ny, 0.5).unproject(camera)
    parent.worldToLocal(_world)
    const o = i * 3
    arr[o] = _world.x
    arr[o + 1] = _world.y
    arr[o + 2] = _world.z
  }
  attr.needsUpdate = true
  geo.computeBoundingSphere()
}

/**
 * Plus-shaped marker at raw NDC (`Vector3.project` output, no aspect flip),
 * mapped into `parent` local space. 4 points as 2 line segments.
 */
export function syncndccrossgeometry(
  camera: Camera,
  parent: Object3D,
  geo: BufferGeometry,
  nx: number,
  ny: number,
  size: number,
) {
  const points: [number, number][] = [
    [nx - size, ny],
    [nx + size, ny],
    [nx, ny - size],
    [nx, ny + size],
  ]
  let attr = geo.getAttribute('position') as BufferAttribute | undefined
  if (!attr || attr.count < 4) {
    attr = new BufferAttribute(new Float32Array(12), 3)
    geo.setAttribute('position', attr)
  }
  const arr = attr.array as Float32Array
  for (let i = 0; i < 4; i++) {
    _world.set(points[i][0], points[i][1], 0.5).unproject(camera)
    parent.worldToLocal(_world)
    const o = i * 3
    arr[o] = _world.x
    arr[o + 1] = _world.y
    arr[o + 2] = _world.z
  }
  attr.needsUpdate = true
  geo.computeBoundingSphere()
}

export function syncframingaabblines(
  camera: Camera,
  parent: Object3D,
  boardgeo: BufferGeometry,
  limitgeo: BufferGeometry,
  boardrect: NdcAxisAlignedRect,
  limitrect: NdcAxisAlignedRect,
) {
  syncndcrectlinegeometry(camera, parent, boardgeo, boardrect)
  syncndcrectlinegeometry(camera, parent, limitgeo, limitrect)
}
