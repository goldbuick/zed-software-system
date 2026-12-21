/* eslint-disable react-refresh/only-export-components */
// @ts-expect-error yes
import { GamepadListener } from 'gamepad.js'
import isHotKey from 'is-hotkey'
import mitt from 'mitt'
import { ReactNode, useEffect, useState } from 'react'
import { objectKeys } from 'ts-extras'
import { createdevice } from 'zss/device'
import {
  apilog,
  registerbookmarkclirun,
  registerperfmonitor,
  vmcli,
  vmdoot,
  vminput,
  vmrefscroll,
} from 'zss/device/api'
import {
  toastselectcycledisplay,
  toastselectscrollblocked,
  toastselecttoggledsidebarmode,
} from 'zss/device/displayplayertoast'
import { afterdisplayplayerchanged } from 'zss/device/gadgetclient'
import {
  hostfamilyscrollclearplayer,
  hostfamilyscrollisopen,
} from 'zss/device/hostfamilyscroll'
import {
  registerreaddisplayplayer,
  registerreadplayer,
} from 'zss/device/registerplayer'
import {
  SELECT_LONGPRESS_MS,
  type SELECT_PRESS_STATE,
  selectpressdown,
  selectpressisshort,
  selectpressmarklong,
  selectpressshouldlong,
} from 'zss/device/selectlongpress'
import { SOFTWARE } from 'zss/device/session'
import { setdisplayplayer } from 'zss/device/setdisplayplayer'
import { dispatchchromeaction } from 'zss/feature/inputbindings/chrome'
import {
  clearconnectedpad,
  listconnectedpads,
  readpadidforindex,
  setconnectedpad,
} from 'zss/feature/inputbindings/connectedpads'
import {
  keyeventfieldsfromsource,
  keysourcefromevent,
  listgameinputsforcode,
  readpadstickroles,
  resolvechromekey,
  resolvegamekeytoinput,
  resolvepadbutton,
  resolvepadkeytoinput,
} from 'zss/feature/inputbindings/resolve'
import {
  GAME_ACTION_TO_INPUT,
  type KEY_SOURCE,
} from 'zss/feature/inputbindings/schema'
import { togglesidebarmode } from 'zss/feature/sidebarmode'
import {
  INPUT,
  INPUT_ALT,
  INPUT_CTRL,
  INPUT_SHIFT,
} from 'zss/gadget/data/types'
import { useGadgetClient, useTape } from 'zss/gadget/data/zustandstores'
import { useDeviceData } from 'zss/gadget/device'
import {
  UserInputContext,
  user,
  userfocuspop,
  userfocuspush,
} from 'zss/gadget/userinputcontext'
import type { UserInputMods } from 'zss/gadget/userinputtypes'
import { TICK_RATE } from 'zss/mapping/tick'
import { isnumber, ispresent } from 'zss/mapping/types'
import { perfmeasure } from 'zss/perf/ui'
import { ismac } from 'zss/words/system'
import { NAME } from 'zss/words/types'

import { type Mobiletextfield, getmobiletextelement } from './mobiletext'

type INPUT_STATE = Record<INPUT, boolean>

// user input
const inputstates: Record<number, INPUT_STATE> = {}

function playerlocal(index: number) {
  return `${registerreadplayer()}local${index}`
}

function listconnectedlocalplayerids() {
  const keys = objectKeys(inputstates)
  const out: string[] = []
  for (let i = 0; i < keys.length; ++i) {
    const index = parseFloat(keys[i])
    if (index > 0) {
      out.push(playerlocal(index))
    }
  }
  return out
}

function syncconnectedlocalplayerids() {
  useDeviceData.setState({
    connectedlocalplayerids: listconnectedlocalplayerids(),
  })
}

/** Exported for split-sidebar layout / tests. */
export function readconnectedlocalplayerids() {
  return listconnectedlocalplayerids()
}

function indexfordisplayplayer(display: string, login: string) {
  if (!display || display === login) {
    return 0
  }
  if (!display.startsWith(login)) {
    return -1
  }
  const suffix = display.slice(login.length)
  if (!suffix.startsWith('local')) {
    return -1
  }
  return parseFloat(suffix.slice('local'.length))
}

function displayplayerforpadindex(index: number) {
  if (index > 0) {
    return playerlocal(index)
  }
  return registerreadplayer()
}

function switchdisplayplayertoselectpad(index: number) {
  const display = registerreaddisplayplayer()
  if (hostfamilyscrollisopen(display)) {
    toastselectscrollblocked()
    return
  }
  setdisplayplayer(displayplayerforpadindex(index), { toast: false })
  toastselectcycledisplay(registerreaddisplayplayer())
}

function togglesidebarmodefromselect() {
  const mode = togglesidebarmode()
  toastselecttoggledsidebarmode(mode)
}

let selectpress: SELECT_PRESS_STATE | undefined
let selectpadindex: number | undefined
let selectlongtimer: ReturnType<typeof setTimeout> | undefined

function clearselectlongtimer() {
  if (selectlongtimer !== undefined) {
    clearTimeout(selectlongtimer)
    selectlongtimer = undefined
  }
}

function onselectbuttondown(index: number) {
  if (selectpress) {
    return
  }
  clearselectlongtimer()
  selectpadindex = index
  selectpress = selectpressdown(Date.now())
  selectlongtimer = setTimeout(() => {
    if (!selectpress || !selectpressshouldlong(selectpress, Date.now())) {
      return
    }
    selectpress = selectpressmarklong(selectpress)
    togglesidebarmodefromselect()
  }, SELECT_LONGPRESS_MS)
}

function onselectbuttonup(index: number) {
  if (selectpadindex !== index) {
    return
  }
  clearselectlongtimer()
  if (selectpressisshort(selectpress)) {
    switchdisplayplayertoselectpad(index)
  }
  selectpress = undefined
  selectpadindex = undefined
}

function isscrollnavinput(input: INPUT) {
  return (
    input === INPUT.ACTION_OK ||
    input === INPUT.ACTION_CANCEL ||
    input === INPUT.MOVE_UP ||
    input === INPUT.MOVE_DOWN ||
    input === INPUT.MOVE_LEFT ||
    input === INPUT.MOVE_RIGHT
  )
}

// keep alive ping every 10 clock seconds
const DOOT_RATE = 10
let keepalive = 0

// handle input repeat
const acc: Record<number, number> = {}
let previous = performance.now()

export const INPUT_RATE = TICK_RATE

const INPUT_OPS = [
  INPUT.MOVE_UP,
  INPUT.MOVE_DOWN,
  INPUT.MOVE_LEFT,
  INPUT.MOVE_RIGHT,
  INPUT.SHOOT_UP,
  INPUT.SHOOT_DOWN,
  INPUT.SHOOT_LEFT,
  INPUT.SHOOT_RIGHT,
  INPUT.ACTION_OK,
  INPUT.ACTION_CANCEL,
  INPUT.ACTION_MENU,
]

function modsfrominputstate(inputstate: INPUT_STATE): UserInputMods {
  return {
    alt: !!inputstate[INPUT.ALT],
    ctrl: !!inputstate[INPUT.CTRL],
    shift: !!inputstate[INPUT.SHIFT],
  }
}

function pollinput() {
  const now = performance.now()
  const delta = now - previous

  const idx = objectKeys(inputstates)
  for (let i = 0; i < idx.length; ++i) {
    const index = parseFloat(idx[i])
    acc[index] = acc[index] ?? 0
    acc[index] += delta
    if (acc[index] >= INPUT_RATE) {
      acc[index] -= INPUT_RATE
      const inputstate = inputstates[index]
      const mods = modsfrominputstate(inputstate)
      for (let ii = 0; ii < INPUT_OPS.length; ++ii) {
        const input = INPUT_OPS[ii]
        if (inputstate[input]) {
          userinputinvoke(index, input, mods)
        }
      }
    }
  }

  previous = now
  setTimeout(pollinput, 10)
}

function sendlocaldoots() {
  const login = registerreadplayer()
  if (!login) {
    return
  }
  const pads = listconnectedpads()
  for (let i = 0; i < pads.length; ++i) {
    const padindex = pads[i].index
    if (padindex > 0) {
      vmdoot(SOFTWARE, playerlocal(padindex))
    }
  }
}

function handleuserinputsecond() {
  ++keepalive
  if (keepalive >= DOOT_RATE) {
    keepalive = 0
    sendlocaldoots()
  }
}

pollinput()

function emptyinputstate(): INPUT_STATE {
  return {
    [INPUT.NONE]: false,
    [INPUT.ALT]: false,
    [INPUT.CTRL]: false,
    [INPUT.SHIFT]: false,
    [INPUT.MOVE_UP]: false,
    [INPUT.MOVE_DOWN]: false,
    [INPUT.MOVE_LEFT]: false,
    [INPUT.MOVE_RIGHT]: false,
    [INPUT.ACTION_OK]: false,
    [INPUT.ACTION_CANCEL]: false,
    [INPUT.ACTION_MENU]: false,
    [INPUT.SHOOT_UP]: false,
    [INPUT.SHOOT_DOWN]: false,
    [INPUT.SHOOT_LEFT]: false,
    [INPUT.SHOOT_RIGHT]: false,
  }
}

function readinput(index: number): INPUT_STATE {
  inputstates[index] = inputstates[index] ?? emptyinputstate()
  return inputstates[index]
}

export function inputdown(index: number, input: INPUT) {
  const inputstate = readinput(index)
  // make sure to trigger input event
  // when we change from false to true state
  if (!inputstate[input]) {
    // reset input repeat
    acc[index] = INPUT_RATE * -2
    // emit input event
    userinputinvoke(index, input, modsfrominputstate(inputstate))
  }
  // track state change
  inputstate[input] = true
}

export function inputup(index: number, input: INPUT) {
  const inputstate = readinput(index)
  inputstate[input] = false
}

// focus

export { UserInputContext }

// keyboard input

export function modsfromevent(event: KeyboardEvent): UserInputMods {
  return {
    alt: event.altKey,
    ctrl: ismac ? event.metaKey : event.ctrlKey,
    shift: event.shiftKey,
  }
}

/**
 * Fire a synthetic keydown through the same path as a real keyboard event
 * (mods + focused UserInput keydown). Mirrors the old T9 NumKey `user.keyboard`
 * chord approach without @testing-library/user-event.
 */
export function triggerhotkey(
  key: string,
  mods: { ctrl?: boolean; shift?: boolean; alt?: boolean } = {},
) {
  const ctrl = !!mods.ctrl
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ctrlKey: ismac ? false : ctrl,
    metaKey: ismac ? ctrl : false,
    shiftKey: !!mods.shift,
    altKey: !!mods.alt,
  })
  handlekeydown(event)
}

function keyboardeventfromsource(
  type: 'keydown' | 'keyup',
  source: KEY_SOURCE,
): KeyboardEvent {
  const fields = keyeventfieldsfromsource(source)
  return new KeyboardEvent(type, {
    key: fields.key,
    code: fields.code,
    bubbles: true,
    cancelable: true,
    ctrlKey: ismac ? false : fields.ctrl,
    metaKey: ismac ? fields.ctrl : false,
    shiftKey: fields.shift,
    altKey: fields.alt,
  })
}

type PAD_HOLD =
  | { kind: 'input'; input: INPUT }
  | { kind: 'key'; source: KEY_SOURCE }

const padholds: Record<string, PAD_HOLD> = {}

function padholdid(index: number, button: number): string {
  return `${index}:${button}`
}

function applypadbutton(index: number, button: number, down: boolean) {
  const holdid = padholdid(index, button)
  if (!down) {
    const held = padholds[holdid]
    delete padholds[holdid]
    if (!held) {
      return
    }
    if (held.kind === 'input') {
      inputup(index, held.input)
      return
    }
    if (index === 0) {
      handlekeyup(keyboardeventfromsource('keyup', held.source))
      return
    }
    const localinput = resolvepadkeytoinput(held.source)
    if (localinput !== undefined) {
      inputup(index, localinput)
    }
    return
  }

  const target = resolvepadbutton(button)
  if (!target) {
    return
  }
  if (target.kind === 'input') {
    const mapped = GAME_ACTION_TO_INPUT[target.input]
    padholds[holdid] = { kind: 'input', input: mapped }
    inputdown(index, mapped)
    return
  }
  if (index === 0) {
    padholds[holdid] = { kind: 'key', source: { ...target.source } }
    handlekeydown(keyboardeventfromsource('keydown', target.source))
    return
  }
  const localinput = resolvepadkeytoinput(target.source)
  if (localinput === undefined) {
    return
  }
  padholds[holdid] = { kind: 'input', input: localinput }
  inputdown(index, localinput)
}

function userinputinvoke(index: number, input: INPUT, mods: UserInputMods) {
  perfmeasure('input:userinputinvoke', () => {
    const login = registerreadplayer()
    const display = registerreaddisplayplayer()
    const displayidx = indexfordisplayplayer(display, login)
    const scrollopen = hostfamilyscrollisopen(display)

    // Only the display player's pad drives an open scroll.
    if (scrollopen && displayidx > 0 && isscrollnavinput(input)) {
      if (index === displayidx) {
        user.root.emit(INPUT[input], mods)
        return
      }
      if (index === 0) {
        return
      }
    }

    if (index === 0) {
      // primary input
      user.root.emit(INPUT[input], mods)
    } else {
      // local multiplayer input
      let bits = 0
      const player = playerlocal(index)
      if (mods.alt) {
        bits |= INPUT_ALT
      }
      if (mods.ctrl) {
        bits |= INPUT_CTRL
      }
      if (mods.shift) {
        bits |= INPUT_SHIFT
      }
      vminput(SOFTWARE, player, input, bits)
    }
  })
}

function readchromedispatchok(
  action: 'quickcli' | 'tapeopen' | 'openhash',
): boolean {
  const tape = useTape.getState()
  const terminalopen = tape.terminal.open || tape.terminalmode === 'quick'
  const editoropen = tape.editor.open
  if (action === 'tapeopen') {
    return !terminalopen && !editoropen
  }
  const scrollopen = (useGadgetClient.getState().gadget.scroll?.length ?? 0) > 0
  return !editoropen && !terminalopen && !scrollopen
}

function handlekeydown(event: KeyboardEvent) {
  const key = NAME(event.key)
  const mods = modsfromevent(event)
  const player = registerreadplayer()

  // block default browser behavior that messes with things
  switch (key) {
    case 's': // override default behavior
    case 'j':
    case 'o':
    case 'f':
    case 'g':
    case 'z':
    case 'y':
    case 'a':
    case 'p':
    case 'h':
    case 'k':
    case 'b':
    case 'n': // prevent default behavior
    case '[':
    case ']':
    case '0':
    case '1':
    case '2':
    case '3':
    case '4':
    case '5':
    case '6':
    case '7':
    case '8':
    case '9':
    case 'delete':
    case 'backspace':
      if (mods.alt || mods.ctrl || mods.shift) {
        event.preventDefault()
      }
      break
    case 'tab':
    case 'arrowleft':
    case 'arrowright':
    case 'arrowup':
    case 'arrowdown':
    case `'`:
    case '"':
    case '/':
      // << for firefox :<
      event.preventDefault()
      break
  }

  if (mods.alt) {
    inputdown(0, INPUT.ALT)
  } else {
    inputup(0, INPUT.ALT)
  }
  if (mods.ctrl) {
    inputdown(0, INPUT.CTRL)
  } else {
    inputup(0, INPUT.CTRL)
  }
  if (mods.shift) {
    inputdown(0, INPUT.SHIFT)
  } else {
    inputup(0, INPUT.SHIFT)
  }

  // Fixed Menu (Tab) -- not remappable.
  if (key === 'tab') {
    inputdown(0, INPUT.ACTION_MENU)
  }

  // Remappable game actions from the binding table.
  const source = keysourcefromevent(event)
  const gameinput = resolvegamekeytoinput(
    source.code,
    {
      ctrl: !!source.ctrl,
      alt: !!source.alt,
      shift: !!source.shift,
    },
    event.key,
  )
  if (gameinput !== undefined) {
    inputdown(0, gameinput)
    if (
      event.metaKey &&
      (gameinput === INPUT.MOVE_LEFT ||
        gameinput === INPUT.MOVE_RIGHT ||
        gameinput === INPUT.MOVE_UP ||
        gameinput === INPUT.MOVE_DOWN)
    ) {
      inputup(0, gameinput)
    }
  }

  // Chrome hotkeys (separate namespace; same key may also be a game bind).
  const chromeaction = resolvechromekey(
    source.code,
    {
      ctrl: !!source.ctrl,
      alt: !!source.alt,
      shift: !!source.shift,
    },
    event.key,
  )
  if (chromeaction && readchromedispatchok(chromeaction)) {
    dispatchchromeaction(chromeaction, player)
  }

  // Fixed system chords (not remappable).
  switch (key) {
    case 's':
      if (mods.ctrl) {
        vmcli(SOFTWARE, player, '#save')
      }
      break
    case 'j':
      if (mods.ctrl) {
        vmcli(SOFTWARE, player, mods.shift ? '#jointab hush' : '#jointab')
      }
      break
    case 'o':
      if (mods.ctrl) {
        vmcli(SOFTWARE, player, mods.shift ? '#joincode hush' : '#joincode')
      }
      break
    case 'k':
      if (mods.ctrl) {
        vmcli(SOFTWARE, player, '#fork')
      }
      break
    case 'h':
      if (mods.ctrl) {
        vmrefscroll(SOFTWARE, player)
      }
      break
    case 'f9':
      event.preventDefault()
      registerperfmonitor(SOFTWARE, player, undefined)
      break
    case '1':
    case '2':
    case '3':
    case '4':
    case '5':
    case '6':
      if (mods.ctrl) {
        const pinids = useTape.getState().terminal.pinids
        const index = parseInt(key, 10) - 1
        const id = pinids[index]
        if (ispresent(id)) {
          registerbookmarkclirun(SOFTWARE, player, id)
        }
      }
      break
  }
  user.root.emit('keydown', event)
}

function handlekeyup(event: KeyboardEvent) {
  const key = NAME(event.key)
  const mods = modsfromevent(event)

  if (mods.alt) {
    inputdown(0, INPUT.ALT)
  } else {
    inputup(0, INPUT.ALT)
  }
  if (!mods.ctrl) {
    inputup(0, INPUT.CTRL)
  }
  if (mods.shift) {
    inputdown(0, INPUT.SHIFT)
  } else {
    inputup(0, INPUT.SHIFT)
  }

  if (key === 'tab') {
    inputup(0, INPUT.ACTION_MENU)
  }

  if (key === 'meta') {
    // special case for macos cmd + arrow keys
    inputup(0, INPUT.MOVE_LEFT)
    inputup(0, INPUT.MOVE_RIGHT)
    inputup(0, INPUT.MOVE_UP)
    inputup(0, INPUT.MOVE_DOWN)
  }

  const inputs = listgameinputsforcode(event.code, event.key)
  for (let i = 0; i < inputs.length; ++i) {
    inputup(0, inputs[i])
  }
}

/**
 * Capture-phase key routing from the hidden mobile text field into `handlekeydown` / `handlekeyup`.
 * Call from `bootstrapmobiletextcapture`; cleanup on unmount. Enter is passed through for textarea
 * when the editor is open so `\n` can be inserted.
 */
export function setupmobiletextkeyboardlisteners(
  element: Mobiletextfield,
): () => void {
  function editoropen() {
    return useTape.getState().editor.open
  }
  function onkeydowncapture(event: Event) {
    const ev = event as KeyboardEvent
    if (ev.target !== element) {
      return
    }
    const key = NAME(ev.key)
    // Textarea + editor: allow default Enter so `\n` is inserted; `onmobiletextinput` syncs.
    if (
      element instanceof HTMLTextAreaElement &&
      editoropen() &&
      key === 'enter'
    ) {
      ev.stopPropagation()
      return
    }
    ev.preventDefault()
    ev.stopPropagation()
    handlekeydown(ev)
  }
  function onkeyupcapture(event: Event) {
    const ev = event as KeyboardEvent
    if (ev.target !== element) {
      return
    }
    const key = NAME(ev.key)
    if (
      element instanceof HTMLTextAreaElement &&
      editoropen() &&
      key === 'enter'
    ) {
      ev.stopPropagation()
      return
    }
    ev.preventDefault()
    ev.stopPropagation()
    handlekeyup(ev)
  }
  element.addEventListener('keydown', onkeydowncapture, { capture: true })
  element.addEventListener('keyup', onkeyupcapture, { capture: true })
  return () => {
    element.removeEventListener('keydown', onkeydowncapture, { capture: true })
    element.removeEventListener('keyup', onkeyupcapture, { capture: true })
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
    },
    { passive: false },
  )

  window.addEventListener(
    'keydown',
    (event) => {
      const captureel = getmobiletextelement()
      if (captureel && event.target === captureel) {
        return
      }
      handlekeydown(event)
    },
    { capture: true },
  )

  window.addEventListener(
    'keyup',
    (event) => {
      const captureel = getmobiletextelement()
      if (captureel && event.target === captureel) {
        return
      }
      handlekeyup(event)
    },
    { capture: true },
  )

  window.addEventListener('blur', () => {
    inputup(0, INPUT.ALT)
    inputup(0, INPUT.CTRL)
    inputup(0, INPUT.SHIFT)
    inputup(0, INPUT.MOVE_UP)
    inputup(0, INPUT.MOVE_DOWN)
    inputup(0, INPUT.MOVE_LEFT)
    inputup(0, INPUT.MOVE_RIGHT)
    inputup(0, INPUT.SHOOT_UP)
    inputup(0, INPUT.SHOOT_DOWN)
    inputup(0, INPUT.SHOOT_LEFT)
    inputup(0, INPUT.SHOOT_RIGHT)
    inputup(0, INPUT.ACTION_OK)
    inputup(0, INPUT.ACTION_CANCEL)
    inputup(0, INPUT.ACTION_MENU)
  })
}

createdevice('userinput', ['second'], (message) => {
  switch (message.target) {
    case 'second':
      handleuserinputsecond()
      break
    case 'up':
      if (isnumber(message.data)) {
        inputup(0, message.data)
      }
      break
    case 'down':
      if (isnumber(message.data)) {
        inputdown(0, message.data)
      }
      break
  }
})

// gamepad input

/** Select / View / Share — cycle display player (not remappable). */
const BUTTON_SELECT = 8
/** Menu / Start — layout (not remappable). */
const BUTTON_MENU = 9

const STICK_DEADZONE = 0.3

const axisstate: Record<number, Record<number, number>> = {}
/** Last digital stick sample per pad (poll compares; avoids edge-only gamepad.js). */
const axispollstate: Record<number, Record<number, number>> = {}

function readaxis(index: number) {
  axisstate[index] = axisstate[index] ?? {}
  return axisstate[index]
}

/** Match gamepad.js digital + deadzone so sticks are -1 / 0 / 1. */
function digitzoneaxis(raw: number): number {
  if (raw < STICK_DEADZONE && raw > -STICK_DEADZONE) {
    return 0
  }
  return raw > 0 ? 1 : raw < 0 ? -1 : 0
}

function syncstickaxis(index: number, neg: INPUT, pos: INPUT, value: number) {
  if (value <= -STICK_DEADZONE) {
    inputdown(index, neg)
    inputup(index, pos)
  } else if (value >= STICK_DEADZONE) {
    inputdown(index, pos)
    inputup(index, neg)
  } else {
    inputup(index, neg)
    inputup(index, pos)
  }
}

function writeaxis(index: number, axis: number, value: number) {
  const state = readaxis(index)
  state[axis] = value
  const sticks = readpadstickroles()
  const leftx = state[0] ?? 0
  const lefty = state[1] ?? 0
  const rightx = state[2] ?? 0
  const righty = state[3] ?? 0
  const movex = sticks.left === 'move' ? leftx : rightx
  const movey = sticks.left === 'move' ? lefty : righty
  const shootx = sticks.left === 'shoot' ? leftx : rightx
  const shooty = sticks.left === 'shoot' ? lefty : righty
  if (axis === 0 || axis === 1 || axis === 2 || axis === 3) {
    syncstickaxis(index, INPUT.MOVE_LEFT, INPUT.MOVE_RIGHT, movex)
    syncstickaxis(index, INPUT.MOVE_UP, INPUT.MOVE_DOWN, movey)
    syncstickaxis(index, INPUT.SHOOT_LEFT, INPUT.SHOOT_RIGHT, shootx)
    syncstickaxis(index, INPUT.SHOOT_UP, INPUT.SHOOT_DOWN, shooty)
  }
}

/**
 * Absolute stick poll (greggman-style). gamepad.js only emits on value *change*
 * after handler init; that missed localN sticks while buttons still worked.
 * Use Gamepad.index (not array slot) and sample navigator.getGamepads() each frame.
 */
function pollgamepadsticks() {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) {
    return
  }
  const pads = navigator.getGamepads()
  for (let i = 0; i < pads.length; ++i) {
    const gp = pads[i]
    if (!gp?.connected) {
      continue
    }
    const index = gp.index

    // Ensure pad id exists even if connect event ordered oddly
    if (!readpadidforindex(index)) {
      const padid = `${gp.id}`
      setconnectedpad(index, padid)
      readinput(index)
      syncconnectedlocalplayerids()
    }

    axispollstate[index] = axispollstate[index] ?? {}
    const prev = axispollstate[index]
    const axiscount = Math.min(4, gp.axes.length)

    for (let axis = 0; axis < axiscount; ++axis) {
      const next = digitzoneaxis(gp.axes[axis] ?? 0)
      if (prev[axis] === next) {
        continue
      }
      prev[axis] = next
      writeaxis(index, axis, next)
    }
  }
}

function pollgamepadsticksloop() {
  pollgamepadsticks()
  window.requestAnimationFrame(pollgamepadsticksloop)
}
pollgamepadsticksloop()

// Buttons + connect/disconnect still via gamepad.js (sticks use poll above).
const gamepads = new GamepadListener({
  analog: false,
  deadZone: STICK_DEADZONE,
})
gamepads.on('gamepad:connected', (event: any) => {
  const player = registerreadplayer()
  const padid = `${event.detail.gamepad.id}`
  apilog(SOFTWARE, player, `connected ${padid}`)
  setconnectedpad(event.detail.index, padid)
  readinput(event.detail.index)
  syncconnectedlocalplayerids()
})
gamepads.on('gamepad:disconnected', (event: any) => {
  const player = registerreadplayer()
  const index = event.detail.index
  apilog(SOFTWARE, player, `disconnected gamepad ${index}`)
  clearconnectedpad(index)
  delete axispollstate[index]
  delete axisstate[index]
  const holdkeys = Object.keys(padholds)
  for (let i = 0; i < holdkeys.length; ++i) {
    if (holdkeys[i].startsWith(`${index}:`)) {
      delete padholds[holdkeys[i]]
    }
  }
  if (index > 0) {
    const localid = playerlocal(index)
    if (hostfamilyscrollclearplayer(localid)) {
      afterdisplayplayerchanged(registerreadplayer())
    }
  }
  delete inputstates[index]
  syncconnectedlocalplayerids()
})
gamepads.on('gamepad:button', (event: any) => {
  const index = event.detail.index
  const button = event.detail.button
  if (button === BUTTON_SELECT) {
    if (event.detail.value) {
      onselectbuttondown(index)
    } else {
      onselectbuttonup(index)
    }
    return
  }
  // Fixed Menu button -- not remappable.
  if (button === BUTTON_MENU) {
    if (event.detail.value) {
      inputdown(index, INPUT.ACTION_MENU)
    } else {
      inputup(index, INPUT.ACTION_MENU)
    }
    return
  }

  applypadbutton(index, button, !!event.detail.value)
})
gamepads.start()

// mouse && touch input - used to activate :tap labels

// components

const HOTKEY_EVENT = 'keyup'

type UserHotkeyProps = {
  hotkey: string
  althotkey?: string
  children: () => void
}

export function UserHotkey({ hotkey, althotkey, children }: UserHotkeyProps) {
  useEffect(() => {
    const invokecheck = isHotKey(hotkey, { byKey: true })
    const altinvokecheck = ispresent(althotkey)
      ? isHotKey(althotkey, { byKey: true })
      : undefined
    function hotkeycheck(event: KeyboardEvent) {
      if (
        user.ignorehotkeys === false &&
        (invokecheck(event) || altinvokecheck?.(event))
      ) {
        children()
      }
    }
    document.addEventListener(HOTKEY_EVENT, hotkeycheck, false)
    return () => document.removeEventListener(HOTKEY_EVENT, hotkeycheck, false)
  }, [hotkey, althotkey, children])

  return null
}

type UserFocusProps = {
  blockhotkeys?: boolean
  children?: ReactNode
}

export function UserFocus({ blockhotkeys, children }: UserFocusProps) {
  // event entry point
  const [current] = useState(() => mitt())

  // Identity stack: overlapping scroll/editor UserFocus must not restore the
  // wrong parent when the earlier overlay unmounts after the later one.
  useEffect(() => {
    userfocuspush(current, !!blockhotkeys)
    return () => {
      userfocuspop(current)
    }
  }, [current, blockhotkeys])

  return (
    <UserInputContext.Provider value={current}>
      {children}
    </UserInputContext.Provider>
  )
}
