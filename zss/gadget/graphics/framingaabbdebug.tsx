import { useFrame } from '@react-three/fiber'
import { memo, useMemo, useRef } from 'react'
import type { MutableRefObject } from 'react'
import type { BufferGeometry, Camera, Group } from 'three'
import { FRAMING_AABB_DEBUG } from 'zss/config'
import {
  framingcoverlimits,
  syncframingaabblines,
} from 'zss/gadget/graphics/framingaabboverlay'
import type { NdcAxisAlignedRect } from 'zss/gadget/graphics/projectedtargetfocusfromcorners'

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
}

/**
 * Dev overlay: cyan = projected board NDC AABB, magenta = cover limits.
 * No-op unless `ZSS_DEBUG_FRAMING_AABB=true`.
 */
export const FramingAabbDebug = memo(function FramingAabbDebug({
  camera,
  edgeslack,
  edgeslackytop,
  edgeslackybottom,
  coverinsetx = 0,
  boardrectref,
}: FramingAabbDebugProps) {
  const groupref = useRef<Group>(null)
  const boardgeoref = useRef<BufferGeometry>(null)
  const limitgeoref = useRef<BufferGeometry>(null)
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
    const boardrect = boardrectref.current
    if (!group || !boardgeo || !limitgeo || !boardrect) {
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
    </group>
  )
})
