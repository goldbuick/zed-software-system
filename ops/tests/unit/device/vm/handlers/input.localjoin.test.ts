jest.mock('zss/device/api', () => ({
  apierror: jest.fn(() => false),
  apilog: jest.fn(),
}))

jest.mock('zss/device/vm/playerchatroster', () => ({
  emitchatconnectplayer: jest.fn(),
  emitchatdisconnectplayer: jest.fn(),
  maybeemitplayerchatroster: jest.fn(),
}))

jest.mock('zss/device/vm/gadgetsynctick', () => ({
  handlegadgetdesync: jest.fn(),
  handlegadgetlogout: jest.fn(),
}))

import type { DEVICE } from 'zss/device'
import type { MESSAGE } from 'zss/device/types'
import { handleinput } from 'zss/device/vm/handlers/input'
import { tracking } from 'zss/device/vm/state'
import { INPUT } from 'zss/gadget/data/types'
import { memorycreatebook, memoryreadflags } from 'zss/memory/bookoperations'
import {
  memorycreatecodepage,
  memoryreadcodepagedata,
} from 'zss/memory/codepageoperations'
import {
  memoryloginplayer,
  memorylogoutplayer,
  memoryreadplayeractive,
} from 'zss/memory/playermanagement'
import { memoryresetbooks, memorywritemainbook } from 'zss/memory/session'
import { CODE_PAGE_TYPE, MEMORY_LABEL } from 'zss/memory/types'

const PRIMARY = 'pid_12_localjoinprimary'
const LOCAL = `${PRIMARY}local1`

function makeplayablebook() {
  const playerpage = memorycreatecodepage(`@${MEMORY_LABEL.PLAYER}\n`, {})
  const titlepage = memorycreatecodepage(`@board ${MEMORY_LABEL.TITLE}\n`, {})
  const book = memorycreatebook([playerpage, titlepage])
  book.name = 'world'
  const board = memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(titlepage)!
  board.startx = 10
  board.starty = 12
  return book
}

function inputmessage(player: string, input: INPUT): MESSAGE {
  return {
    session: 'sess',
    player,
    id: 'msg',
    sender: 'software',
    target: 'vm:input',
    data: [input, 0],
  }
}

describe('handleinput local join', () => {
  const vm = { replynext: jest.fn() } as unknown as DEVICE
  let book = makeplayablebook()

  beforeEach(() => {
    jest.clearAllMocks()
    book = makeplayablebook()
    memoryresetbooks([book])
    memorywritemainbook(book.id)
    expect(memoryloginplayer(PRIMARY, {})).toBe(true)
  })

  afterEach(() => {
    memoryresetbooks([])
    delete tracking[PRIMARY]
    delete tracking[LOCAL]
  })

  it('rejoins a logged-out local that still has empty flags, then queues that input', () => {
    handleinput(vm, inputmessage(LOCAL, INPUT.MOVE_LEFT))
    expect(memoryreadplayeractive(LOCAL)).toBe(true)

    memorylogoutplayer(PRIMARY)
    expect(memoryreadplayeractive(PRIMARY)).toBe(false)
    expect(memoryreadplayeractive(LOCAL)).toBe(false)
    expect(book.flags[LOCAL]).toEqual(
      expect.objectContaining({
        deaths: 1,
        highscore: 0,
      }),
    )
    expect(memoryreadflags(book, LOCAL).board).toBeFalsy()

    expect(memoryloginplayer(PRIMARY, {})).toBe(true)
    handleinput(vm, inputmessage(LOCAL, INPUT.MOVE_RIGHT))

    expect(memoryreadplayeractive(LOCAL)).toBe(true)
    expect(memoryreadflags(book, LOCAL).inputqueue).toEqual([
      [INPUT.MOVE_RIGHT, 0],
    ])
  })

  it('queues input for an already-active local without joining again', () => {
    handleinput(vm, inputmessage(LOCAL, INPUT.MOVE_LEFT))
    expect(memoryreadplayeractive(LOCAL)).toBe(true)
    tracking[LOCAL] = 5

    handleinput(vm, inputmessage(LOCAL, INPUT.ACTION_OK))

    expect(tracking[LOCAL]).toBe(5)
    expect(memoryreadflags(book, LOCAL).inputqueue).toEqual([
      [INPUT.MOVE_LEFT, 0],
      [INPUT.ACTION_OK, 0],
    ])
  })

  it('queues login-player input without joining a local', () => {
    handleinput(vm, inputmessage(PRIMARY, INPUT.MOVE_UP))

    expect(memoryreadplayeractive(PRIMARY)).toBe(true)
    expect(memoryreadplayeractive(LOCAL)).toBe(false)
    expect(memoryreadflags(book, PRIMARY).inputqueue).toEqual([
      [INPUT.MOVE_UP, 0],
    ])
  })
})
