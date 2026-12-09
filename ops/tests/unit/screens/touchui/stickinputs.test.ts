jest.mock('zss/gadget/device', () => ({
  useDeviceData: {
    getState: () => ({
      keyboardshift: false,
      keyboardctrl: false,
      keyboardalt: false,
    }),
  },
}))

const inputdown = jest.fn()
const inputup = jest.fn()

jest.mock('zss/gadget/userinput', () => ({
  inputdown: (...args: unknown[]) => inputdown(...args),
  inputup: (...args: unknown[]) => inputup(...args),
}))

import { INPUT } from 'zss/gadget/data/types'
import {
  handlestickdirsmerged,
  handlestickmergesreset,
  mergedsnapdir,
  snapstickdegrees,
  STICK_DIAGONAL_HALF_DEG,
} from 'zss/screens/touchui/stickinputs'

describe('snapstickdegrees', () => {
  it('keeps near-cardinal angles on the cardinal', () => {
    expect(snapstickdegrees(90)).toBe(90)
    expect(snapstickdegrees(70)).toBe(90)
    expect(snapstickdegrees(110)).toBe(90)
    expect(snapstickdegrees(0)).toBe(0)
    expect(snapstickdegrees(20)).toBe(0)
    expect(snapstickdegrees(180)).toBe(180)
    expect(snapstickdegrees(270)).toBe(270)
  })

  it('snaps deep diagonals to the diagonal', () => {
    expect(snapstickdegrees(45)).toBe(45)
    expect(snapstickdegrees(40)).toBe(45)
    expect(snapstickdegrees(50)).toBe(45)
    expect(snapstickdegrees(135)).toBe(135)
  })

  it('treats diagonal half-width boundaries as inclusive', () => {
    const lo = 45 - STICK_DIAGONAL_HALF_DEG
    const hi = 45 + STICK_DIAGONAL_HALF_DEG
    expect(snapstickdegrees(lo)).toBe(45)
    expect(snapstickdegrees(hi)).toBe(45)
    expect(snapstickdegrees(lo - 1)).toBe(0)
    expect(snapstickdegrees(hi + 1)).toBe(90)
  })

  it('wraps around 0° to the left cardinal', () => {
    expect(snapstickdegrees(350)).toBe(0)
    expect(snapstickdegrees(359)).toBe(0)
    expect(snapstickdegrees(-10)).toBe(0)
  })
})

describe('mergedsnapdir', () => {
  it('returns the non-null stick alone', () => {
    expect(mergedsnapdir(90, null)).toBe(90)
    expect(mergedsnapdir(null, 180)).toBe(180)
  })

  it('cancels opposing directions', () => {
    expect(mergedsnapdir(0, 180)).toBeNull()
  })

  it('merges adjacent diagonals', () => {
    expect(mergedsnapdir(90, 180)).toBe(135)
  })
})

describe('handlestickdirsmerged edge tracking', () => {
  beforeEach(() => {
    inputdown.mockClear()
    inputup.mockClear()
    handlestickmergesreset()
  })

  it('edges move keys once for a new snap, not again for the same snap', () => {
    handlestickdirsmerged(90, null, true)
    const downs = inputdown.mock.calls.filter(
      (c) => c[1] === INPUT.MOVE_UP,
    ).length
    expect(downs).toBe(1)

    inputdown.mockClear()
    inputup.mockClear()
    handlestickdirsmerged(90, null, true)
    expect(
      inputdown.mock.calls.filter((c) => c[1] === INPUT.MOVE_UP).length,
    ).toBe(0)
    expect(
      inputup.mock.calls.filter((c) =>
        [
          INPUT.MOVE_UP,
          INPUT.MOVE_DOWN,
          INPUT.MOVE_LEFT,
          INPUT.MOVE_RIGHT,
        ].includes(c[1] as INPUT),
      ).length,
    ).toBe(0)
  })

  it('re-edges when snap direction changes', () => {
    handlestickdirsmerged(90, null, true)
    inputdown.mockClear()
    inputup.mockClear()

    handlestickdirsmerged(180, null, true)
    expect(inputup).toHaveBeenCalled()
    expect(
      inputdown.mock.calls.some((c) => c[1] === INPUT.MOVE_RIGHT),
    ).toBe(true)
  })

  it('clears moves when pointer ends', () => {
    handlestickdirsmerged(90, null, true)
    inputup.mockClear()
    handlestickdirsmerged(null, null, false)
    expect(inputup).toHaveBeenCalledWith(0, INPUT.MOVE_UP)
  })
})
