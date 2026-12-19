import { useFrame } from '@react-three/fiber'
import { type PropsWithChildren, useMemo, useRef } from 'react'
import {
  type Group,
  type Object3D,
  Vector2,
  Vector3,
  type WebGLRenderer,
} from 'three'
import { panescreenscissor } from 'zss/gadget/graphics/panescreenscissor'

type PaneUnderClipProps = PropsWithChildren<{
  viewwidth: number
  viewheight: number
}>

function isclipdraw(obj: Object3D): obj is Object3D & {
  isMesh?: boolean
  isPoints?: boolean
  isLine?: boolean
  isSprite?: boolean
} {
  const drawable = obj as Object3D & {
    isMesh?: boolean
    isPoints?: boolean
    isLine?: boolean
    isSprite?: boolean
  }
  return (
    drawable.isMesh === true ||
    drawable.isPoints === true ||
    drawable.isLine === true ||
    drawable.isSprite === true
  )
}

/** Keep this pane's under board inside the pane rect. */
export function PaneUnderClip({
  viewwidth,
  viewheight,
  children,
}: PaneUnderClipProps) {
  const clipref = useRef<Group>(null)
  const rectref = useRef({ x: 0, y: 0, width: 0, height: 0 })
  const cornera = useMemo(() => new Vector3(), [])
  const cornerb = useMemo(() => new Vector3(), [])
  const bufsize = useMemo(() => new Vector2(), [])

  const enableclip = useMemo(
    () => (renderer: WebGLRenderer) => {
      const rect = rectref.current
      renderer.setScissorTest(true)
      renderer.setScissor(rect.x, rect.y, rect.width, rect.height)
    },
    [],
  )
  const disableclip = useMemo(
    () => (renderer: WebGLRenderer) => {
      renderer.setScissorTest(false)
    },
    [],
  )

  useFrame(({ gl, camera }) => {
    const clip = clipref.current
    if (!clip) {
      return
    }
    clip.updateWorldMatrix(true, false)
    cornera.set(0, 0, 0)
    cornerb.set(viewwidth, viewheight, 0)
    clip.localToWorld(cornera)
    clip.localToWorld(cornerb)
    cornera.project(camera)
    cornerb.project(camera)
    gl.getDrawingBufferSize(bufsize)
    rectref.current = panescreenscissor(
      cornera.x,
      cornera.y,
      cornerb.x,
      cornerb.y,
      bufsize.x,
      bufsize.y,
    )
    clip.traverse((obj) => {
      if (!isclipdraw(obj)) {
        return
      }
      obj.onBeforeRender = enableclip
      obj.onAfterRender = disableclip
    })
  })

  return <group ref={clipref}>{children}</group>
}
