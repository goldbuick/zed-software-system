import { create } from 'zustand'

type SCREENFLASH_STATE = {
  flashuntil: number
}

export const SCREENFLASH_MS = 90

export const useScreenFlash = create<SCREENFLASH_STATE>(() => ({
  flashuntil: 0,
}))

let flashgeneration = 0
let flashtimeout = 0

export function startscreenflash(durationms = SCREENFLASH_MS) {
  flashgeneration += 1
  const generation = flashgeneration
  if (flashtimeout !== 0) {
    clearTimeout(flashtimeout)
    flashtimeout = 0
  }
  useScreenFlash.setState({ flashuntil: Date.now() + durationms })
  flashtimeout = setTimeout(() => {
    if (generation !== flashgeneration) {
      return
    }
    useScreenFlash.setState({ flashuntil: 0 })
    flashtimeout = 0
  }, durationms) as unknown as number
}

export function resetscreenflash() {
  flashgeneration += 1
  if (flashtimeout !== 0) {
    clearTimeout(flashtimeout)
    flashtimeout = 0
  }
  useScreenFlash.setState({ flashuntil: 0 })
}

export function readscreenflashalpha(now = Date.now()): number {
  return now < useScreenFlash.getState().flashuntil ? 1 : 0
}
