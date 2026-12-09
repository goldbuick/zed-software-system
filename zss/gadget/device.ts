import { create } from 'zustand'

export type TOUCHPAD_ZONE = {
  left: number
  top: number
  width: number
  height: number
}

export type TOUCHPADS = {
  move: TOUCHPAD_ZONE
  shoot: TOUCHPAD_ZONE
}

export type TOUCH_SIDEBAR_SIDE = 'left' | 'right'

/** Local multiplayer sidebar chrome: one display player vs stacked strips. */
export type SIDEBAR_MODE = 'cycle' | 'split'

export type DEVICE_DATA = {
  active: boolean
  saferows: number
  insetcols: number
  insetrows: number
  islowrez: boolean
  islandscape: boolean
  keyboardalt: boolean
  keyboardctrl: boolean
  keyboardshift: boolean
  showtouchcontrols: boolean
  /** CRT post chain is mounted; content may need to pre-compensate for it. */
  crtactive: boolean
  /** Tier A: hidden input + IME sync (strict touch-primary). */
  usemobiletextcapture: boolean
  /** Pixel rects for DOM MOVE/SHOOT touchpads; null when touch UI is off. */
  touchpads: TOUCHPADS | null
  /** Touch dock/sidebar split: which column holds the stats sidebar. */
  touchsidebarside: TOUCH_SIDEBAR_SIDE
  /** Host-family sidebar layout: cycle one player or split the strip. */
  sidebarmode: SIDEBAR_MODE
  /** Connected pad-local player ids (`…localN`) for split sidebar layout. */
  connectedlocalplayerids: string[]
  checknumbers: string
  wordlist: string[]
  wordlistflag: string
}

export const useDeviceData = create<DEVICE_DATA>(() => ({
  active: true,
  saferows: 1,
  insetcols: 1,
  insetrows: 1,
  islowrez: false,
  islandscape: true,
  keyboardalt: false,
  keyboardctrl: false,
  keyboardshift: false,
  showtouchcontrols: false,
  crtactive: false,
  usemobiletextcapture: false,
  touchpads: null,
  touchsidebarside: 'right',
  sidebarmode: 'cycle',
  connectedlocalplayerids: [],
  checknumbers: '',
  wordlist: [],
  wordlistflag: '',
}))
