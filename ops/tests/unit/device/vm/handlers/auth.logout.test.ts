jest.mock('zss/memory/playerboard', () => ({
  memoryreadplayerboard: jest.fn(),
}))

jest.mock('zss/device/api', () => ({
  apilog: jest.fn(),
  gadgetclientgotofade: jest.fn(),
  registerinspector: jest.fn(),
  registerloginready: jest.fn(),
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

jest.mock('zss/memory/playermanagement', () => ({
  memorylogoutplayer: jest.fn(),
  memoryloginplayer: jest.fn(),
  memoryislocalplayerid: jest.fn((player: string) => player.includes('local')),
  memorylistlocalplayersfor: jest.fn(() => []),
}))

jest.mock('zss/memory/session', () => ({
  memoryisoperator: jest.fn(() => false),
  memoryreadoperator: jest.fn(() => 'op'),
  memorywritehalt: jest.fn(),
}))

jest.mock('zss/memory/permissions', () => ({
  memoryistokenbanned: jest.fn(() => false),
  memorywritecommandpermissions: jest.fn(),
  memorywriteplayertotoken: jest.fn(),
}))

jest.mock('zss/memory/utilities', () => ({
  memoryreadconfig: jest.fn(),
  memorysetconfig: jest.fn(),
}))

import type { DEVICE } from 'zss/device'
import { gadgetclientgotofade, registerloginready } from 'zss/device/api'
import type { MESSAGE } from 'zss/device/types'
import { handlelogout } from 'zss/device/vm/handlers/auth'
import { handlegadgetlogout } from 'zss/device/vm/gadgetsynctick'
import { memoryreadplayerboard } from 'zss/memory/playerboard'
import {
  memorylistlocalplayersfor,
  memorylogoutplayer,
} from 'zss/memory/playermanagement'

describe('handlelogout gotofade', () => {
  const vm = { emit: jest.fn() } as unknown as DEVICE

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('emits gotofade with resetorigin before loginready when no board', () => {
    jest.mocked(memoryreadplayerboard).mockReturnValue(undefined)

    handlelogout(vm, {
      player: 'pid_endgame',
      data: undefined,
    } as MESSAGE)

    expect(gadgetclientgotofade).toHaveBeenCalledWith(vm, 'pid_endgame', true)
    expect(memorylogoutplayer).toHaveBeenCalledWith('pid_endgame')
    expect(registerloginready).toHaveBeenCalledWith(vm, 'pid_endgame')
    expect(gadgetclientgotofade.mock.invocationCallOrder[0]).toBeLessThan(
      registerloginready.mock.invocationCallOrder[0],
    )
    expect(handlegadgetlogout).toHaveBeenCalledWith(vm, 'pid_endgame')
    expect(memorylogoutplayer.mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(handlegadgetlogout).mock.invocationCallOrder[0],
    )
  })

  it('voids local gadgets when the primary logs out', () => {
    jest
      .mocked(memorylistlocalplayersfor)
      .mockReturnValue(['pid_endgamelocal1'])

    handlelogout(vm, {
      player: 'pid_endgame',
      data: undefined,
    } as MESSAGE)

    expect(handlegadgetlogout).toHaveBeenCalledWith(vm, 'pid_endgame')
    expect(handlegadgetlogout).toHaveBeenCalledWith(vm, 'pid_endgamelocal1')
  })
})
