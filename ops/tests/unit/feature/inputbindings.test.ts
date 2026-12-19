import { defaultinputbindings } from 'zss/feature/inputbindings/defaults'
import {
  resolvechromekey,
  resolvegamekeytoinput,
  resolvepadbuttontoinput,
  readpadstickroles,
} from 'zss/feature/inputbindings/resolve'
import {
  GAME_ACTION_TO_INPUT,
  keysourcesequal,
} from 'zss/feature/inputbindings/schema'
import {
  addchromekeysource,
  addgamekeysources,
  addpadbuttonsource,
  cloneinputbindings,
  readinputbindings,
  resetinputbindings,
  setpadsticksswap,
  unbindgameaction,
  validateinputbindings,
  writeinputbindings,
} from 'zss/feature/inputbindings/store'
import { INPUT } from 'zss/gadget/data/types'

describe('inputbindings', () => {
  beforeEach(() => {
    resetinputbindings()
  })

  it('defaults map arrows and WASD to move and shoot', () => {
    expect(
      resolvegamekeytoinput('ArrowUp', {
        ctrl: false,
        alt: false,
        shift: false,
      }),
    ).toBe(INPUT.MOVE_UP)
    expect(
      resolvegamekeytoinput('KeyW', { ctrl: false, alt: false, shift: false }),
    ).toBe(INPUT.SHOOT_UP)
    expect(
      resolvegamekeytoinput('KeyC', { ctrl: false, alt: false, shift: false }),
    ).toBe(INPUT.BUTTON_X)
  })

  it('move ignores extra alt/ctrl so terminal Alt/Cmd+Arrow still resolve', () => {
    expect(
      resolvegamekeytoinput('ArrowLeft', {
        ctrl: false,
        alt: true,
        shift: false,
      }),
    ).toBe(INPUT.MOVE_LEFT)
    expect(
      resolvegamekeytoinput('ArrowRight', {
        ctrl: true,
        alt: false,
        shift: false,
      }),
    ).toBe(INPUT.MOVE_RIGHT)
    expect(
      resolvegamekeytoinput('ArrowUp', {
        ctrl: true,
        alt: false,
        shift: true,
      }),
    ).toBe(INPUT.MOVE_UP)
    // Non-move stays exact: Ctrl+KeyW must not shoot
    expect(
      resolvegamekeytoinput('KeyW', { ctrl: true, alt: false, shift: false }),
    ).toBeUndefined()
  })

  it('defaults map chrome KeyC and Slash', () => {
    expect(
      resolvechromekey('KeyC', { ctrl: false, alt: false, shift: false }),
    ).toBe('quickcli')
    expect(
      resolvechromekey('Slash', { ctrl: false, alt: false, shift: false }),
    ).toBe('tapeopen')
    expect(
      resolvechromekey('Digit2', { ctrl: false, alt: false, shift: true }),
    ).toBe('openat')
  })

  it('allows several keyboard sources on one action', () => {
    addgamekeysources('move_up', { kind: 'key', code: 'KeyI' })
    expect(
      resolvegamekeytoinput('ArrowUp', {
        ctrl: false,
        alt: false,
        shift: false,
      }),
    ).toBe(INPUT.MOVE_UP)
    expect(
      resolvegamekeytoinput('KeyI', { ctrl: false, alt: false, shift: false }),
    ).toBe(INPUT.MOVE_UP)
  })

  it('conflict move within game namespace', () => {
    const result = addgamekeysources('button_a', {
      kind: 'key',
      code: 'KeyZ',
    })
    expect(result.ok).toBe(true)
    // KeyZ was already on button_a by default -- already bound
    const moved = addgamekeysources('button_b', {
      kind: 'key',
      code: 'KeyZ',
    })
    expect(moved.movedfrom).toBe('button_a')
    expect(
      resolvegamekeytoinput('KeyZ', { ctrl: false, alt: false, shift: false }),
    ).toBe(INPUT.BUTTON_B)
  })

  it('unbind leaves action dead until rebound', () => {
    unbindgameaction('move_up')
    expect(
      resolvegamekeytoinput('ArrowUp', {
        ctrl: false,
        alt: false,
        shift: false,
      }),
    ).toBeUndefined()
    addgamekeysources('move_up', { kind: 'key', code: 'KeyI' })
    expect(
      resolvegamekeytoinput('KeyI', { ctrl: false, alt: false, shift: false }),
    ).toBe(INPUT.MOVE_UP)
  })

  it('pad profile by id resolves buttons and stick swap', () => {
    const padid = 'Test Pad (Vendor: 1234)'
    addpadbuttonsource(padid, 'button_a', { kind: 'padbutton', index: 0 })
    expect(resolvepadbuttontoinput(padid, 0)).toBe(INPUT.BUTTON_A)
    // defaults still apply for unbound pads via readpadprofile
    const other = 'Other Pad'
    expect(resolvepadbuttontoinput(other, 0)).toBe(INPUT.BUTTON_A)
    setpadsticksswap(padid, true)
    const sticks = readpadstickroles(padid)
    expect(sticks.left).toBe('shoot')
    expect(sticks.right).toBe('move')
  })

  it('chrome and game namespaces are independent for KeyC', () => {
    expect(
      resolvegamekeytoinput('KeyC', { ctrl: false, alt: false, shift: false }),
    ).toBe(INPUT.BUTTON_X)
    expect(
      resolvechromekey('KeyC', { ctrl: false, alt: false, shift: false }),
    ).toBe('quickcli')
    addchromekeysource('tapeopen', { kind: 'key', code: 'KeyC' })
    expect(
      resolvechromekey('KeyC', { ctrl: false, alt: false, shift: false }),
    ).toBe('tapeopen')
    expect(
      resolvegamekeytoinput('KeyC', { ctrl: false, alt: false, shift: false }),
    ).toBe(INPUT.BUTTON_X)
  })

  it('validate rejects corrupt and accepts defaults clone', () => {
    expect(validateinputbindings(null)).toBeUndefined()
    expect(validateinputbindings({ version: 2 })).toBeUndefined()
    const ok = validateinputbindings(cloneinputbindings(defaultinputbindings()))
    expect(ok?.version).toBe(1)
    expect(ok?.game.move_up?.length).toBeGreaterThan(0)
  })

  it('write/read round trip keeps bindings', () => {
    addgamekeysources('ok', { kind: 'key', code: 'Space' })
    const snap = cloneinputbindings(readinputbindings())
    resetinputbindings()
    writeinputbindings(snap)
    expect(
      resolvegamekeytoinput('Space', {
        ctrl: false,
        alt: false,
        shift: false,
      }),
    ).toBe(INPUT.OK_BUTTON)
  })

  it('GAME_ACTION_TO_INPUT covers remappable inputs', () => {
    expect(GAME_ACTION_TO_INPUT.cancel).toBe(INPUT.CANCEL_BUTTON)
    expect(keysourcesequal(
      { kind: 'key', code: 'KeyA' },
      { kind: 'key', code: 'KeyA' },
    )).toBe(true)
  })
})
