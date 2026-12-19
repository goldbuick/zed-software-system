import type { DEVICE } from 'zss/device'
import type { MESSAGE } from 'zss/device/api'
import { handleticktock } from 'zss/device/vm/handlers/ticktock'
import { memorytickloaders } from 'zss/memory/runtime'
import * as session from 'zss/memory/session'
import type { BOOK } from 'zss/memory/types'

jest.mock('zss/memory/runtime', () => ({
  memorytickloaders: jest.fn(),
  memorytickmain: jest.fn(),
}))

jest.mock('zss/device/vm/gadgetsynctick', () => ({
  gadgetsynctick: jest.fn(),
}))

jest.mock('zss/memory/playermanagement', () => ({
  memoryreadbookplayerboards: jest.fn(() => []),
  memoryreadeditboard: jest.fn(() => 'mid'),
}))

jest.mock('zss/memory/boardaccess', () => ({
  memoryreadplayersonboard: jest.fn(() => []),
}))

jest.mock('zss/memory/gadgetlayersflags', () => ({
  memoryreadbookgadgetlayersforboard: jest.fn(() => ({})),
}))

jest.mock('zss/memory/rendering', () => ({
  memoryreadgadgetlayers: jest.fn(),
  memoryreadgadgetviewgraphics: jest.fn(),
}))

const stubmainbook: BOOK = {
  id: 'stub-main',
  name: 'main',
  timestamp: 0,
  activelist: [],
  pages: [],
  flags: {},
}

describe('handletick sim freeze', () => {
  const vm = {} as DEVICE
  const msg = {} as MESSAGE

  afterEach(() => {
    session.memorywritefrozen(false)
    jest.mocked(memorytickloaders).mockClear()
    jest.restoreAllMocks()
  })

  it('skips tick body when simfreeze is on', () => {
    jest
      .spyOn(session, 'memoryreadmainbook')
      .mockReturnValue(stubmainbook)
    session.memorywritefrozen(true)
    handleticktock(vm, msg)

    expect(memorytickloaders).not.toHaveBeenCalled()
  })

  it('runs loader tick when simfreeze is off', () => {
    jest
      .spyOn(session, 'memoryreadmainbook')
      .mockReturnValue(stubmainbook)
    session.memorywritefrozen(false)

    handleticktock(vm, msg)

    expect(memorytickloaders).toHaveBeenCalled()
  })
})
