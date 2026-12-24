import { create } from 'zustand'

type SCREENSHAKE_STATE = {
  shakeuntil: number
  rumble: boolean
}

export const SCREENSHAKE_MS = 180
export const SCREENSHAKE_AMP = 6
export const SCREENRUMBLE_AMP = 3

export const useScreenShake = create<SCREENSHAKE_STATE>(() => ({
  shakeuntil: 0,
  rumble: false,
}))

export function startscreenshake(durationms = SCREENSHAKE_MS) {
  useScreenShake.setState({ shakeuntil: Date.now() + durationms })
}

export function togglescreenrumble() {
  useScreenShake.setState((state) => ({ rumble: !state.rumble }))
}

export function resetscreenshake() {
  useScreenShake.setState({ shakeuntil: 0, rumble: false })
}

export function readscreenshakeoffset(now = Date.now()): {
  dx: number
  dy: number
} {
  const { shakeuntil, rumble } = useScreenShake.getState()
  const shaking = now < shakeuntil
  if (!shaking && !rumble) {
    return { dx: 0, dy: 0 }
  }
  const amp = shaking ? SCREENSHAKE_AMP : SCREENRUMBLE_AMP
  const t = now / 16
  return {
    dx: Math.sin(t * 2.7) * amp,
    dy: Math.cos(t * 3.1) * amp,
  }
}
