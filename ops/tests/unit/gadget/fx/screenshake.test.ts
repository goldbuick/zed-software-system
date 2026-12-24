import {
  readscreenshakeoffset,
  resetscreenshake,
  startscreenshake,
  togglescreenrumble,
  useScreenShake,
} from 'zss/gadget/fx/screenshake'
import {
  readscreenflashalpha,
  resetscreenflash,
  startscreenflash,
} from 'zss/gadget/fx/screenflash'

describe('screenshake / flash', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    resetscreenshake()
    resetscreenflash()
  })

  afterEach(() => {
    resetscreenshake()
    resetscreenflash()
    jest.useRealTimers()
  })

  it('shake offsets while active then clears', () => {
    startscreenshake(100)
    const during = readscreenshakeoffset(Date.now())
    expect(during.dx !== 0 || during.dy !== 0).toBe(true)
    jest.advanceTimersByTime(120)
    expect(readscreenshakeoffset(Date.now())).toEqual({ dx: 0, dy: 0 })
  })

  it('rumble toggles on then off', () => {
    togglescreenrumble()
    expect(useScreenShake.getState().rumble).toBe(true)
    expect(readscreenshakeoffset(Date.now()).dx !== 0).toBe(true)
    togglescreenrumble()
    expect(useScreenShake.getState().rumble).toBe(false)
    expect(readscreenshakeoffset(Date.now())).toEqual({ dx: 0, dy: 0 })
  })

  it('flash is opaque then clears', () => {
    startscreenflash(50)
    expect(readscreenflashalpha(Date.now())).toBe(1)
    jest.advanceTimersByTime(60)
    expect(readscreenflashalpha(Date.now())).toBe(0)
  })
})
