import { BufferAttribute, BufferGeometry } from 'three'
import { RUNTIME } from 'zss/config'

/**
 * Single quad covering the board, plus an optional margin, +Y downward — same frame as `Tiles` /
 * `createTilemapBufferGeometryAttributes`, unlike Three.js PlaneGeometry
 * (which uses `vertices.push(x, -y, 0)` and mismatches tile row math).
 */
export function createboardpickgeometry(
  pickw: number,
  pickh: number,
  margin: { minx: number; miny: number; maxx: number; maxy: number } = {
    minx: 0,
    miny: 0,
    maxx: 0,
    maxy: 0,
  },
) {
  const cw = RUNTIME.DRAW_CHAR_WIDTH()
  const ch = RUNTIME.DRAW_CHAR_HEIGHT()
  const x0 = margin.minx
  const y0 = margin.miny
  const W = pickw * cw + margin.maxx
  const H = pickh * ch + margin.maxy
  const geo = new BufferGeometry()
  const pos = new Float32Array([
    x0,
    y0,
    0,
    W,
    y0,
    0,
    W,
    H,
    0,
    x0,
    y0,
    0,
    W,
    H,
    0,
    x0,
    H,
    0,
  ])
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.computeVertexNormals()
  return geo
}

/** Same triangle pair as the board pick quad, arbitrary pixel size (aligned to tile mesh, not PlaneGeometry). */
export function createpixelquadgeometry(widthpx: number, heightpx: number) {
  const W = widthpx
  const H = heightpx
  const geo = new BufferGeometry()
  const pos = new Float32Array([
    0,
    0,
    0,
    W,
    0,
    0,
    W,
    H,
    0,
    0,
    0,
    0,
    W,
    H,
    0,
    0,
    H,
    0,
  ])
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.computeVertexNormals()
  return geo
}
