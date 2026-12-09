import { useFrame } from '@react-three/fiber'
import { memo, useMemo, useRef } from 'react'
import type { MutableRefObject, RefObject } from 'react'
import type { BufferGeometry, Camera, Group } from 'three'
import { Vector3 } from 'three'
import { FRAMING_AABB_DEBUG } from 'zss/config'
import { debugingest } from 'zss/debugingest'
import { readgadgetcontrol } from 'zss/gadget/data/types'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import {
  framingcoverlimits,
  syncframingaabblines,
  syncndccrossgeometry,
} from 'zss/gadget/graphics/framingaabboverlay'
import type { NdcAxisAlignedRect } from 'zss/gadget/graphics/projectedtargetfocusfromcorners'

const PLAYER_CROSS_NDC = 0.06
const LOG_INTERVAL_MS = 1000

const _player = new Vector3()
const _lookat = new Vector3()

export type FramingAabbDebugProps = {
  camera: Camera
  edgeslack: number
  /** NDC +Y cover inset; default matches edgeslack. */
  edgeslackytop?: number
  /** NDC -Y cover inset; default matches edgeslackytop ?? edgeslack. */
  edgeslackybottom?: number
  /** Match iso `coverinsetx` so magenta shows the real X cover targets. */
  coverinsetx?: number
  /** Live projected board AABB; parent updates `.current` each frame. */
  boardrectref: MutableRefObject<NdcAxisAlignedRect | null>
  /** Live board corner group; player cell is projected through it as rendered. */
  cornerref: RefObject<Group | null>
  drawwidth: number
  drawheight: number
  viewwidth: number
  viewheight: number
  /** Log tag, e.g. `iso` / `mode7`. */
  mode: string
}

/**
 * Dev overlay: cyan = projected board NDC AABB, magenta = cover limits,
 * yellow = player cell projected through the live camera + corner.
 * Logs player NDC once per second via `debugingest` (needs ZSS_DEBUG_LOG).
 * No-op unless `ZSS_DEBUG_FRAMING_AABB=true`.
 */
export const FramingAabbDebug = memo(function FramingAabbDebug({
  camera,
  edgeslack,
  edgeslackytop,
  edgeslackybottom,
  coverinsetx = 0,
  boardrectref,
  cornerref,
  drawwidth,
  drawheight,
  viewwidth,
  viewheight,
  mode,
}: FramingAabbDebugProps) {
  const groupref = useRef<Group>(null)
  const boardgeoref = useRef<BufferGeometry>(null)
  const limitgeoref = useRef<BufferGeometry>(null)
  const playergeoref = useRef<BufferGeometry>(null)
  const lastlogref = useRef(0)
  const yslaptop = edgeslackytop ?? edgeslack
  const yslackbottom = edgeslackybottom ?? yslaptop
  const limitrect = useMemo(
    () => framingcoverlimits(edgeslack, coverinsetx, yslaptop, yslackbottom),
    [edgeslack, coverinsetx, yslaptop, yslackbottom],
  )

  useFrame(() => {
    if (!FRAMING_AABB_DEBUG) {
      return
    }
    const group = groupref.current
    const boardgeo = boardgeoref.current
    const limitgeo = limitgeoref.current
    const playergeo = playergeoref.current
    const boardrect = boardrectref.current
    const corner = cornerref.current
    if (
      !group ||
      !boardgeo ||
      !limitgeo ||
      !playergeo ||
      !boardrect ||
      !corner
    ) {
      return
    }
    group.updateWorldMatrix(true, false)
    camera.updateMatrixWorld(true)
    syncframingaabblines(
      camera,
      group,
      boardgeo,
      limitgeo,
      boardrect,
      limitrect,
    )

    const control = readgadgetcontrol(useGadgetClient.getState().gadget)
    corner.updateWorldMatrix(true, false)
    _player
      .set(
        (control.focusx + 0.5) * drawwidth,
        (control.focusy + 0.5) * drawheight,
        0,
      )
      .applyMatrix4(corner.matrixWorld)
      .project(camera)
    syncndccrossgeometry(
      camera,
      group,
      playergeo,
      _player.x,
      _player.y,
      PLAYER_CROSS_NDC,
    )

    const now = performance.now()
    if (now - lastlogref.current < LOG_INTERVAL_MS) {
      return
    }
    lastlogref.current = now
    const userdata = camera.userData ?? {}
    const camfocusx = Number(userdata.focusx ?? 0)
    const camfocusy = Number(userdata.focusy ?? 0)
    _lookat
      .set((camfocusx + 0.5) * drawwidth, (camfocusy + 0.5) * drawheight, 0)
      .applyMatrix4(corner.matrixWorld)
      .project(camera)
    const data = {
      viewscale: control.viewscale,
      view: [viewwidth, viewheight],
      player: [control.focusx, control.focusy],
      camfocus: [+camfocusx.toFixed(2), +camfocusy.toFixed(2)],
      lookatndc: [+_lookat.x.toFixed(3), +_lookat.y.toFixed(3)],
      playerndc: [+_player.x.toFixed(3), +_player.y.toFixed(3)],
      onscreen: Math.abs(_player.x) <= 1 && Math.abs(_player.y) <= 1,
      boardndc: [
        +boardrect.minx.toFixed(3),
        +boardrect.maxx.toFixed(3),
        +boardrect.miny.toFixed(3),
        +boardrect.maxy.toFixed(3),
      ],
    }
    debugingest(
      'framingaabbdebug.tsx',
      `${mode} ${JSON.stringify(data)}`,
      data,
      'framing',
    )
  })

  if (!FRAMING_AABB_DEBUG) {
    return null
  }

  return (
    <group ref={groupref} renderOrder={1000}>
      <lineLoop frustumCulled={false} renderOrder={1000}>
        <bufferGeometry ref={boardgeoref} />
        <lineBasicMaterial
          color="#00ffff"
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </lineLoop>
      <lineLoop frustumCulled={false} renderOrder={1001}>
        <bufferGeometry ref={limitgeoref} />
        <lineBasicMaterial
          color="#ff00ff"
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </lineLoop>
      <lineSegments frustumCulled={false} renderOrder={1002}>
        <bufferGeometry ref={playergeoref} />
        <lineBasicMaterial
          color="#ffff00"
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </lineSegments>
    </group>
  )
})
