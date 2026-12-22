import { defaultinputbindings } from 'zss/feature/inputbindings/defaults'
import {
  resolvechromekey,
  resolvegamekeytoinput,
  resolvepadbutton,
  resolvepadbuttontoinput,
  resolvepadkeytoinput,
  readpadstickroles,
} from 'zss/feature/inputbindings/resolve'
import {
  GAME_ACTION_TO_INPUT,
  keysourcesequal,
} from 'zss/feature/inputbindings/schema'
import {
  labelkeysources,
  labelpadbutton,
  labelpadbuttontarget,
  parsepadbuttontarget,
  parsetypedkeylist,
  parsetypedpadlist,
  parsetypedpadtoken,
} from 'zss/feature/inputbindings/sourcelabel'
import {
  addchromekeysource,
  addgamekeysources,
  cloneinputbindings,
  readinputbindings,
  replacechromekeys,
  replacegamekeys,
  resetinputbindings,
  setpadbuttontarget,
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
      resolvegamekeytoinput('Enter', { ctrl: false, alt: false, shift: false }),
    ).toBe(INPUT.ACTION_OK)
    expect(
      resolvegamekeytoinput('KeyZ', { ctrl: false, alt: false, shift: false }),
    ).toBeUndefined()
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

  it('defaults map chrome KeyC and typed chars', () => {
    expect(
      resolvechromekey('KeyC', { ctrl: false, alt: false, shift: false }, 'c'),
    ).toBe('quickcli')
    expect(
      resolvechromekey('Slash', { ctrl: false, alt: false, shift: false }, '/'),
    ).toBe('openhash')
    expect(
      resolvechromekey('Slash', { ctrl: false, alt: false, shift: true }, '?'),
    ).toBe('openhash')
    expect(
      resolvechromekey('Digit2', { ctrl: false, alt: false, shift: true }, '@'),
    ).toBeUndefined()
    expect(
      resolvechromekey('Digit2', { ctrl: false, alt: false, shift: false }, '2'),
    ).toBeUndefined()
    expect(
      resolvechromekey('Digit3', { ctrl: false, alt: false, shift: true }, '#'),
    ).toBeUndefined()
    expect(
      resolvechromekey('Digit3', { ctrl: false, alt: false, shift: false }, '3'),
    ).toBeUndefined()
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
    const result = addgamekeysources('ok', {
      kind: 'key',
      code: 'KeyZ',
    })
    expect(result.ok).toBe(true)
    const moved = addgamekeysources('cancel', {
      kind: 'key',
      code: 'KeyZ',
    })
    expect(moved.movedfrom).toBe('ok')
    expect(
      resolvegamekeytoinput('KeyZ', { ctrl: false, alt: false, shift: false }),
    ).toBe(INPUT.ACTION_CANCEL)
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

  it('shared pad profile maps buttons to inputs or keys', () => {
    expect(resolvepadbuttontoinput(0)).toBe(INPUT.ACTION_OK)
    expect(resolvepadbuttontoinput(1)).toBe(INPUT.ACTION_CANCEL)
    expect(resolvepadbutton(2)).toEqual({
      kind: 'key',
      source: { kind: 'key', code: 'KeyZ' },
    })
    expect(resolvepadbutton(3)).toEqual({
      kind: 'key',
      source: { kind: 'key', code: 'KeyX' },
    })
    expect(resolvepadbutton(4)).toEqual({
      kind: 'key',
      source: { kind: 'key', code: 'KeyQ' },
    })
    expect(resolvepadbutton(6)).toEqual({
      kind: 'key',
      source: { kind: 'key', code: 'ControlLeft' },
    })
    expect(resolvepadbutton(7)).toEqual({
      kind: 'key',
      source: { kind: 'key', code: 'ControlRight' },
    })
    expect(resolvepadbutton(10)).toBeUndefined()
    expect(resolvepadbutton(11)).toBeUndefined()
    setpadbuttontarget(10, {
      kind: 'key',
      source: { kind: 'key', code: 'KeyC' },
    })
    expect(resolvepadbutton(10)).toEqual({
      kind: 'key',
      source: { kind: 'key', code: 'KeyC' },
    })
    setpadbuttontarget(4, { kind: 'input', input: 'ok' })
    expect(resolvepadbuttontoinput(4)).toBe(INPUT.ACTION_OK)
    setpadsticksswap(true)
    const sticks = readpadstickroles()
    expect(sticks.left).toBe('shoot')
    expect(sticks.right).toBe('move')
  })

  it('local pad key targets resolve through game keyboard binds', () => {
    expect(resolvepadkeytoinput({ kind: 'key', code: 'ArrowLeft' })).toBe(
      INPUT.MOVE_LEFT,
    )
    expect(resolvepadkeytoinput({ kind: 'key', code: 'KeyZ' })).toBeUndefined()
    expect(resolvepadkeytoinput({ kind: 'key', code: 'KeyQ' })).toBeUndefined()
  })

  it('chrome and game namespaces are independent for KeyC', () => {
    expect(
      resolvegamekeytoinput('KeyC', { ctrl: false, alt: false, shift: false }),
    ).toBeUndefined()
    expect(
      resolvechromekey('KeyC', { ctrl: false, alt: false, shift: false }, 'c'),
    ).toBe('quickcli')
    addgamekeysources('ok', { kind: 'key', code: 'KeyC' })
    addchromekeysource('openhash', { kind: 'key', code: 'KeyC' })
    expect(
      resolvechromekey('KeyC', { ctrl: false, alt: false, shift: false }, 'c'),
    ).toBe('openhash')
    expect(
      resolvegamekeytoinput('KeyC', { ctrl: false, alt: false, shift: false }),
    ).toBe(INPUT.ACTION_OK)
  })

  it('validate rejects corrupt and accepts defaults clone', () => {
    expect(validateinputbindings(null)).toBeUndefined()
    expect(validateinputbindings({ version: 2 })).toBeUndefined()
    const ok = validateinputbindings(cloneinputbindings(defaultinputbindings()))
    expect(ok?.version).toBe(1)
    expect(ok?.game.move_up?.length).toBeGreaterThan(0)
    expect(ok?.pad.buttons[0]).toEqual({ kind: 'input', input: 'ok' })
    expect(ok?.pad.buttons[2]).toEqual({
      kind: 'key',
      source: { kind: 'key', code: 'KeyZ' },
    })
  })

  it('validate ignores saved per-id pad maps and uses defaults', () => {
    const parsed = validateinputbindings({
      version: 1,
      game: defaultinputbindings().game,
      chrome: defaultinputbindings().chrome,
      pads: {
        'Old Pad': {
          buttons: { ok: [{ kind: 'padbutton', index: 4 }] },
          sticks: { left: 'shoot', right: 'move' },
        },
      },
    })
    expect(parsed?.pad.buttons[0]).toEqual({ kind: 'input', input: 'ok' })
    expect(parsed?.pad.buttons[2]).toEqual({
      kind: 'key',
      source: { kind: 'key', code: 'KeyZ' },
    })
    expect(parsed?.pad.sticks).toEqual({ left: 'move', right: 'shoot' })
    expect(parsed?.game.move_up?.length).toBeGreaterThan(0)
  })

  it('validate inverts a post-split action-centric pad and restores key defaults', () => {
    const parsed = validateinputbindings({
      version: 1,
      game: defaultinputbindings().game,
      chrome: defaultinputbindings().chrome,
      pad: {
        buttons: {
          move_up: [{ kind: 'padbutton', index: 12 }],
          move_down: [{ kind: 'padbutton', index: 13 }],
          move_left: [{ kind: 'padbutton', index: 14 }],
          move_right: [{ kind: 'padbutton', index: 15 }],
          shoot_up: [],
          shoot_down: [],
          shoot_left: [],
          shoot_right: [],
          ok: [{ kind: 'padbutton', index: 0 }],
          cancel: [{ kind: 'padbutton', index: 1 }],
        },
        sticks: { left: 'shoot', right: 'move' },
      },
    })
    expect(parsed?.pad.buttons[0]).toEqual({ kind: 'input', input: 'ok' })
    expect(parsed?.pad.buttons[2]).toEqual({
      kind: 'key',
      source: { kind: 'key', code: 'KeyZ' },
    })
    expect(parsed?.pad.sticks).toEqual({ left: 'shoot', right: 'move' })
  })

  it('validate keeps a customized inverted pad map', () => {
    const parsed = validateinputbindings({
      version: 1,
      game: defaultinputbindings().game,
      chrome: defaultinputbindings().chrome,
      pad: {
        buttons: {
          move_up: [{ kind: 'padbutton', index: 12 }],
          move_down: [{ kind: 'padbutton', index: 13 }],
          move_left: [{ kind: 'padbutton', index: 14 }],
          move_right: [{ kind: 'padbutton', index: 15 }],
          ok: [
            { kind: 'padbutton', index: 0 },
            { kind: 'padbutton', index: 4 },
          ],
          cancel: [{ kind: 'padbutton', index: 1 }],
        },
        sticks: { left: 'move', right: 'shoot' },
      },
    })
    expect(parsed?.pad.buttons[4]).toEqual({ kind: 'input', input: 'ok' })
    expect(parsed?.pad.buttons[2]).toBeUndefined()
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
    ).toBe(INPUT.ACTION_OK)
  })

  it('GAME_ACTION_TO_INPUT covers remappable inputs', () => {
    expect(GAME_ACTION_TO_INPUT.cancel).toBe(INPUT.ACTION_CANCEL)
    expect(
      keysourcesequal(
        { kind: 'key', code: 'KeyA' },
        { kind: 'key', code: 'KeyA' },
      ),
    ).toBe(true)
  })

  it('parses and serializes typed chrome list / , ?', () => {
    const list = parsetypedkeylist('/ , ?')
    expect(list).toEqual([
      { kind: 'key', code: 'Slash' },
      { kind: 'key', code: '', char: '?' },
    ])
    expect(labelkeysources(list)).toBe('/, ?')
    expect(parsetypedkeylist('/,')).toBeUndefined()
    expect(parsetypedkeylist('')).toEqual([])
  })

  it('? matches event.key even when shift produced it', () => {
    expect(
      resolvechromekey('Slash', { ctrl: false, alt: false, shift: true }, '?'),
    ).toBe('openhash')
    expect(
      resolvechromekey('KeyC', { ctrl: false, alt: false, shift: false }, 'c'),
    ).not.toBe('openhash')
  })

  it('validate migrates old factory chrome binds', () => {
    const parsed = validateinputbindings({
      version: 1,
      game: defaultinputbindings().game,
      chrome: {
        quickcli: [{ kind: 'key', code: 'KeyC' }],
        tapeopen: [
          { kind: 'key', code: '', char: '/' },
          { kind: 'key', code: '', char: '?' },
        ],
        openhash: [
          { kind: 'key', code: '', char: '3' },
          { kind: 'key', code: '', char: '#' },
        ],
      },
    })
    expect(parsed?.chrome).not.toHaveProperty('tapeopen')
    expect(parsed?.chrome.openhash).toEqual([
      { kind: 'key', code: '', char: '/' },
      { kind: 'key', code: '', char: '?' },
    ])
  })

  it('validate migrates stripped factory openhash binds', () => {
    const parsed = validateinputbindings({
      version: 1,
      game: defaultinputbindings().game,
      chrome: {
        quickcli: [{ kind: 'key', code: 'KeyC' }],
        openhash: [
          { kind: 'key', code: '', char: '3' },
          { kind: 'key', code: '', char: '#' },
        ],
      },
    })
    expect(parsed?.chrome.openhash).toEqual([
      { kind: 'key', code: '', char: '/' },
      { kind: 'key', code: '', char: '?' },
    ])
  })

  it('validate keeps customized chrome binds', () => {
    const parsed = validateinputbindings({
      version: 1,
      game: defaultinputbindings().game,
      chrome: {
        quickcli: [{ kind: 'key', code: 'KeyC' }],
        tapeopen: [{ kind: 'key', code: '', char: '/' }],
        openhash: [{ kind: 'key', code: '', char: '#' }],
      },
    })
    expect(parsed?.chrome).not.toHaveProperty('tapeopen')
    expect(parsed?.chrome.openhash).toEqual([
      { kind: 'key', code: '', char: '#' },
    ])
  })

  it('replace list moves conflicts and empty unbinds', () => {
    addgamekeysources('ok', { kind: 'key', code: 'KeyZ' })
    replacegamekeys('cancel', [{ kind: 'key', code: 'KeyZ' }])
    expect(
      resolvegamekeytoinput('KeyZ', { ctrl: false, alt: false, shift: false }),
    ).toBe(INPUT.ACTION_CANCEL)
    expect(readinputbindings().game.ok).toEqual([{ kind: 'key', code: 'Enter' }])
    replacechromekeys('openhash', [])
    expect(
      resolvechromekey('Slash', { ctrl: false, alt: false, shift: false }, '/'),
    ).toBeUndefined()
  })

  it('labels named keys and pads in uppercase and still parses lowercase', () => {
    expect(labelkeysources([{ kind: 'key', code: 'ArrowUp' }])).toBe('UP')
    expect(labelkeysources([{ kind: 'key', code: 'KeyC', ctrl: true }])).toBe(
      'CTRL+C',
    )
    expect(labelpadbutton({ kind: 'padbutton', index: 12 })).toBe('D-UP')
    expect(labelpadbutton({ kind: 'padbutton', index: 10 })).toBe('L3')
    expect(parsetypedpadtoken('l3')).toEqual({ kind: 'padbutton', index: 10 })
    expect(parsetypedpadtoken('R3')).toEqual({ kind: 'padbutton', index: 11 })
    expect(parsetypedkeylist('up, l-ctrl, ctrl+c')).toEqual([
      { kind: 'key', code: 'ArrowUp' },
      { kind: 'key', code: 'ControlLeft' },
      { kind: 'key', code: 'KeyC', ctrl: true },
    ])
    expect(parsetypedkeylist('UP, L-CTRL, CTRL+C')).toEqual([
      { kind: 'key', code: 'ArrowUp' },
      { kind: 'key', code: 'ControlLeft' },
      { kind: 'key', code: 'KeyC', ctrl: true },
    ])
    expect(parsetypedpadlist('d-up, D-UP')).toEqual([
      { kind: 'padbutton', index: 12 },
      { kind: 'padbutton', index: 12 },
    ])
  })

  it('parses pad targets as INPUT names or keys', () => {
    expect(parsepadbuttontarget('ACTION_OK')).toEqual({
      kind: 'input',
      input: 'ok',
    })
    expect(parsepadbuttontarget('move_left')).toEqual({
      kind: 'input',
      input: 'move_left',
    })
    expect(parsepadbuttontarget('q')).toEqual({
      kind: 'key',
      source: { kind: 'key', code: 'KeyQ' },
    })
    expect(labelpadbuttontarget({ kind: 'input', input: 'ok' })).toBe(
      'ACTION_OK',
    )
    expect(
      labelpadbuttontarget({
        kind: 'key',
        source: { kind: 'key', code: 'KeyZ' },
      }),
    ).toBe('Z')
    setpadbuttontarget(0, parsepadbuttontarget('q'))
    expect(resolvepadbutton(0)).toEqual({
      kind: 'key',
      source: { kind: 'key', code: 'KeyQ' },
    })
  })
})
