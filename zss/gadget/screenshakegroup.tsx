import { useFrame } from '@react-three/fiber'
import { type ReactNode, useRef } from 'react'
import type { Group } from 'three'
import { readscreenshakeoffset } from 'zss/gadget/fx/screenshake'

type ScreenShakeGroupProps = {
  x: number
  y: number
  children: ReactNode
}

/** Applies $SHAKE / $RUMBLE offset on top of the UserScreen origin. */
export function ScreenShakeGroup({ x, y, children }: ScreenShakeGroupProps) {
  const ref = useRef<Group>(null)
  useFrame(() => {
    const group = ref.current
    if (!group) {
      return
    }
    const { dx, dy } = readscreenshakeoffset()
    group.position.set(x + dx, y + dy, 0)
  })
  return (
    <group ref={ref} position={[x, y, 0]}>
      {children}
    </group>
  )
}
