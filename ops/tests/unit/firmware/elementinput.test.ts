import {
  applyinputqueue,
  pushdir,
  type PLAYER_INPUT_FLAGS,
} from 'zss/firmware/elementinput'
import { INPUT, INPUT_SHIFT } from 'zss/gadget/data/types'

function emptyflags(queue: [INPUT, number][] = []): PLAYER_INPUT_FLAGS {
  return {
    inputcurrent: 0,
    inputqueue: queue,
    inputmove: [],
    inputshoot: [],
    inputok: 0,
    inputcancel: 0,
    inputmenu: 0,
    inputalt: 0,
    inputctrl: 0,
    inputshift: 0,
  }
}

describe('pushdir', () => {
  it('keeps diagonals and drops opposing dirs', () => {
    expect(pushdir(['NORTH'], 'EAST')).toEqual(['NORTH', 'EAST'])
    expect(pushdir(['NORTH'], 'SOUTH')).toEqual(['SOUTH'])
  })
})

describe('applyinputqueue', () => {
  it('sets inputok for ACTION_OK without move or shift', () => {
    const flags = applyinputqueue(
      emptyflags([[INPUT.ACTION_OK, 0]]),
      undefined,
      undefined,
    )
    expect(flags.inputok).toBe(1)
    expect(flags.inputmove).toEqual([])
    expect(flags.inputshift).toBe(0)
  })

  it('coalesces diagonal MOVE_* into inputmove', () => {
    const flags = applyinputqueue(
      emptyflags([
        [INPUT.MOVE_UP, 0],
        [INPUT.MOVE_RIGHT, 0],
      ]),
      undefined,
      undefined,
    )
    expect(flags.inputmove).toEqual(['NORTH', 'EAST'])
    expect(flags.inputshoot).toEqual([])
  })

  it('coalesces diagonal SHOOT_* into inputshoot and mirrors inputmove+shift', () => {
    const flags = applyinputqueue(
      emptyflags([
        [INPUT.SHOOT_UP, 0],
        [INPUT.SHOOT_RIGHT, 0],
      ]),
      undefined,
      undefined,
    )
    expect(flags.inputshoot).toEqual(['NORTH', 'EAST'])
    expect(flags.inputmove).toEqual(['NORTH', 'EAST'])
    expect(flags.inputshift).toBe(1)
  })

  it('sets inputmove, inputshift, and inputshoot for MOVE_* with INPUT_SHIFT', () => {
    const flags = applyinputqueue(
      emptyflags([[INPUT.MOVE_UP, INPUT_SHIFT]]),
      undefined,
      undefined,
    )
    expect(flags.inputmove).toEqual(['NORTH'])
    expect(flags.inputshift).toBe(1)
    expect(flags.inputshoot).toEqual(['NORTH'])
  })

  it('sets inputcancel for ACTION_CANCEL without setting inputctrl', () => {
    const flags = applyinputqueue(
      emptyflags([[INPUT.ACTION_CANCEL, 0]]),
      undefined,
      undefined,
    )
    expect(flags.inputcancel).toBe(1)
    expect(flags.inputctrl).toBe(0)
  })

  it('sets inputctrl for INPUT.CTRL', () => {
    const flags = applyinputqueue(
      emptyflags([[INPUT.CTRL, 0]]),
      undefined,
      undefined,
    )
    expect(flags.inputctrl).toBe(1)
    expect(flags.inputcancel).toBe(0)
  })
})
