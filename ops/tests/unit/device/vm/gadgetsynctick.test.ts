jest.mock('zss/memory/playerboard', () => ({
  memoryreadplayerboard: jest.fn(),
}))

jest.mock('zss/device/api', () => ({
  gadgetclientpaint: jest.fn(),
}))

jest.mock('zss/device/patchapi', () => ({
  gadgetclientpatch: jest.fn(),
}))

jest.mock('zss/memory/session', () => ({
  memoryreadmainbook: jest.fn(),
  memoryreadoperator: jest.fn(),
}))

jest.mock('zss/memory/playermanagement', () => ({
  memoryreadplayeractive: jest.fn(() => true),
  memoryreadeditboard: jest.fn(() => 'mid'),
}))

jest.mock('zss/memory/rendering', () => ({
  memoryreadgadgetviewgraphics: jest.fn(() => ({ graphics: 'iso' })),
  memoryconverttogadgetcontrollayer: jest.fn(() => ['control']),
  MEMORY_GADGET_LAYERS: {},
}))

jest.mock('zss/memory/gadgetlayersflags', () => ({
  memoryreadbookgadgetlayersforboard: jest.fn(() => ({
    iso: {
      id: 'board-1',
      board: 'board-1',
      exiteast: '',
      exitwest: '',
      exitnorth: '',
      exitsouth: '',
      exitne: '',
      exitnw: '',
      exitse: '',
      exitsw: '',
      over: [],
      under: [],
      layers: ['layer-a'],
      tickers: [],
    },
  })),
}))

jest.mock('zss/memory/synthstate', () => ({
  memoryreadsynth: jest.fn(() => ({})),
}))

jest.mock('zss/memory/bookoperations', () => ({
  memoryreadflag: jest.fn(),
  memorywriteflag: jest.fn(),
}))

jest.mock('zss/gadget/data/api', () => ({
  gadgetstate: jest.fn(),
  gadgetstateprovider: jest.fn(),
  initstate: jest.fn(() => ({})),
}))

jest.mock('zss/gadget/graphics/layerz', () => ({
  normalizelayerzvariant: jest.fn((v) => v),
}))

jest.mock('zss/mapping/guid', () => ({
  ...jest.requireActual<typeof import('zss/mapping/guid')>('zss/mapping/guid'),
  creategadgetid: jest.fn((p: string) => `gadget-${p}`),
  ispid: jest.fn(() => true),
}))

import type { DEVICE } from 'zss/device'
import { gadgetclientpaint } from 'zss/device/api'
import { gadgetclientpatch } from 'zss/device/patchapi'
import type { MESSAGE } from 'zss/device/types'
import {
  gadgetsynctick,
  handlegadgetdesync,
  handlegadgetlogout,
} from 'zss/device/vm/gadgetsynctick'
import { createjsonpipe } from 'zss/feature/jsonpipe/observe'
import { gadgetstate } from 'zss/gadget/data/api'
import type { GADGET_STATE, LAYER } from 'zss/gadget/data/types'
import { memoryreadbookgadgetlayersforboard } from 'zss/memory/gadgetlayersflags'
import { memoryreadplayerboard } from 'zss/memory/playerboard'
import {
  memoryreadeditboard,
  memoryreadplayeractive,
} from 'zss/memory/playermanagement'
import {
  memoryconverttogadgetcontrollayer,
  memoryreadgadgetviewgraphics,
} from 'zss/memory/rendering'
import type { MEMORY_GADGET_LAYERS } from 'zss/memory/rendering'
import { memoryreadmainbook, memoryreadoperator } from 'zss/memory/session'
import type { BOOK } from 'zss/memory/types'

const stubgadgetlayers = {
  id: 'board-1',
  board: 'board-1',
  exiteast: 'east-exit',
  exitwest: '',
  exitnorth: '',
  exitsouth: '',
  exitne: '',
  exitnw: '',
  exitse: '',
  exitsw: '',
  over: ['over-a'],
  under: ['under-a'],
  layers: ['layer-a'],
  tickers: [{ id: 'ticker-a', prefix: '', text: 'hello', tickertime: 1 }],
} as unknown as MEMORY_GADGET_LAYERS

function createstubgadget(): GADGET_STATE {
  return {
    id: '',
    board: '',
    exiteast: '',
    exitwest: '',
    exitnorth: '',
    exitsouth: '',
    exitne: '',
    exitnw: '',
    exitse: '',
    exitsw: '',
    over: [],
    under: [],
    layers: [],
    tickers: [],
    sidebar: [],
    scrollname: '',
    scroll: [],
    boardname: '',
  } as GADGET_STATE
}

const stubbook: BOOK = {
  id: 'main',
  name: 'main',
  timestamp: 0,
  activelist: ['p1'],
  pages: [],
  flags: {},
}

describe('gadgetsynctick', () => {
  const vm = {} as DEVICE
  let stubgadget = createstubgadget()

  beforeEach(() => {
    stubgadget = createstubgadget()
    jest.mocked(gadgetstate).mockReturnValue(stubgadget)
    jest.mocked(memoryreadmainbook).mockReturnValue(stubbook)
    jest.mocked(memoryreadoperator).mockReturnValue('p1')
    jest.mocked(memoryreadplayeractive).mockReturnValue(true)
    jest.mocked(memoryreadplayerboard).mockReturnValue({
      id: 'board-1',
      name: 'Test Board',
    } as ReturnType<typeof memoryreadplayerboard> extends infer T
      ? NonNullable<T>
      : never)
    jest.mocked(memoryreadeditboard).mockReturnValue('mid')
    jest
      .mocked(memoryreadgadgetviewgraphics)
      .mockReturnValue({ graphics: 'iso', camera: '', facing: '' })
    jest
      .mocked(memoryreadbookgadgetlayersforboard)
      .mockReturnValue({ iso: stubgadgetlayers })
    jest
      .mocked(memoryconverttogadgetcontrollayer)
      .mockReturnValue(['control'] as unknown as LAYER[])
    jest.mocked(gadgetclientpatch).mockClear()
  })

  it('skips when main book is missing', () => {
    jest.mocked(memoryreadmainbook).mockReturnValue(undefined)
    gadgetsynctick(vm)
    expect(gadgetclientpatch).not.toHaveBeenCalled()
  })

  it('skips when operator is unset', () => {
    jest.mocked(memoryreadoperator).mockReturnValue('')
    gadgetsynctick(vm)
    expect(gadgetclientpatch).not.toHaveBeenCalled()
  })

  it('emits gadget patch for active players and skips when unchanged', () => {
    gadgetsynctick(vm)
    expect(gadgetclientpatch).toHaveBeenCalled()
    const [, player] = jest.mocked(gadgetclientpatch).mock.calls[0]
    expect(player).toBe('p1')
    expect(stubgadget.editboard).toBe('mid')
    jest.mocked(gadgetclientpatch).mockClear()
    gadgetsynctick(vm)
    expect(gadgetclientpatch).not.toHaveBeenCalled()
  })

  it('emits again when the edited board changes', () => {
    gadgetsynctick(vm)
    jest.mocked(gadgetclientpatch).mockClear()
    jest.mocked(memoryreadeditboard).mockReturnValue('over')
    gadgetsynctick(vm)
    expect(stubgadget.editboard).toBe('over')
    expect(gadgetclientpatch).toHaveBeenCalled()
  })

  it('paints the flat layer stack while under-editing from iso flags', () => {
    const flatlayers = {
      ...stubgadgetlayers,
      id: 'board-flat',
      board: 'board-flat',
      layers: ['flat-layer'],
      under: ['flat-under'],
    } as unknown as MEMORY_GADGET_LAYERS
    jest.mocked(memoryreadeditboard).mockReturnValue('under')
    jest
      .mocked(memoryreadgadgetviewgraphics)
      .mockReturnValue({ graphics: 'flat', camera: 'far', facing: '' })
    jest.mocked(memoryreadbookgadgetlayersforboard).mockReturnValue({
      iso: stubgadgetlayers,
      flat: flatlayers,
    })

    gadgetsynctick(vm)

    expect(stubgadget.id).toBe('board-flat')
    expect(stubgadget.board).toBe('board-flat')
    expect(stubgadget.under).toEqual(['flat-under'])
    expect(stubgadget.layers).toEqual(['flat-layer', 'control'])
    expect(stubgadget.editboard).toBe('under')
  })

  it('reuses cached layer stack in void branch after a happy tick', () => {
    stubgadget.sidebar = ['sidebar-a']
    jest.mocked(memoryconverttogadgetcontrollayer).mockClear()
    gadgetsynctick(vm)
    expect(stubgadget.over).toEqual(['over-a'])
    expect(stubgadget.under).toEqual(['under-a'])
    expect(stubgadget.layers).toEqual(['layer-a', 'control'])
    expect(stubgadget.tickers).toEqual([
      { id: 'ticker-a', prefix: '', text: 'hello', tickertime: 1 },
    ])
    expect(stubgadget.sidebar).toEqual(['sidebar-a'])
    expect(stubgadget.id).toBe('board-1')
    expect(stubgadget.board).toBe('board-1')
    expect(stubgadget.boardname).toBe('Test Board')

    jest.mocked(memoryreadbookgadgetlayersforboard).mockReturnValue({})
    gadgetsynctick(vm)

    expect(stubgadget.id).toBe('board-1')
    expect(stubgadget.board).toBe('board-1')
    expect(stubgadget.boardname).toBe('Test Board')
    expect(stubgadget.exiteast).toBe('east-exit')
    expect(stubgadget.over).toEqual(['over-a'])
    expect(stubgadget.under).toEqual(['under-a'])
    expect(stubgadget.layers).toEqual(['layer-a', 'control'])
    // tickers are never restored from void/transition cache
    expect(stubgadget.tickers).toEqual([])
    expect(stubgadget.sidebar).toEqual(['sidebar-a'])
    expect(memoryconverttogadgetcontrollayer).toHaveBeenCalledTimes(1)
  })

  it('leaves layer stack empty on void tick when nothing was cached', () => {
    jest.mocked(memoryreadoperator).mockReturnValue('p2')
    jest.mocked(memoryreadmainbook).mockReturnValue({
      ...stubbook,
      activelist: ['p2'],
    })
    jest.mocked(memoryreadbookgadgetlayersforboard).mockReturnValue({})
    jest.mocked(memoryconverttogadgetcontrollayer).mockClear()

    gadgetsynctick(vm)

    expect(stubgadget.id).toBe('')
    expect(stubgadget.board).toBe('')
    expect(stubgadget.over).toEqual([])
    expect(stubgadget.under).toEqual([])
    expect(stubgadget.layers).toEqual([])
    expect(stubgadget.tickers).toEqual([])
    expect(stubgadget.sidebar).toEqual([])
    expect(memoryconverttogadgetcontrollayer).not.toHaveBeenCalled()
  })

  it('emits void state when player is inactive and layers are missing', () => {
    jest.mocked(memoryreadoperator).mockReturnValue('p-inactive')
    jest.mocked(memoryreadmainbook).mockReturnValue({
      ...stubbook,
      activelist: ['p-inactive'],
    })
    jest.mocked(memoryreadbookgadgetlayersforboard).mockReturnValue({})

    stubgadget.scrollname = 'old-scroll'
    stubgadget.scroll = ['scroll-a']

    jest.mocked(memoryreadplayeractive).mockReturnValue(false)
    gadgetsynctick(vm)

    expect(stubgadget.id).toBe('void')
    expect(stubgadget.board).toBe('void')
    expect(stubgadget.boardname).toBe('void')
    expect(stubgadget.layers).toEqual([])
    expect(stubgadget.over).toEqual([])
    expect(stubgadget.under).toEqual([])
    expect(stubgadget.tickers).toEqual([])
    expect(stubgadget.sidebar).toEqual([])
    expect(stubgadget.scrollname).toBe('old-scroll')
    expect(stubgadget.scroll).toEqual(['scroll-a'])
    expect(gadgetclientpatch).toHaveBeenCalled()

    jest.mocked(memoryreadplayeractive).mockReturnValue(true)
    gadgetsynctick(vm)

    expect(stubgadget.id).toBe('')
    expect(stubgadget.layers).toEqual([])
  })

  it('preserves scroll and exit fields in fallback', () => {
    stubgadget.scrollname = 'my-scroll'
    stubgadget.scroll = ['scroll-line']
    jest.mocked(memoryconverttogadgetcontrollayer).mockClear()

    gadgetsynctick(vm)
    expect(stubgadget.exiteast).toBe('east-exit')
    expect(stubgadget.scrollname).toBe('my-scroll')
    expect(stubgadget.scroll).toEqual(['scroll-line'])

    jest.mocked(memoryreadbookgadgetlayersforboard).mockReturnValue({})
    gadgetsynctick(vm)

    expect(stubgadget.exiteast).toBe('east-exit')
    expect(stubgadget.scrollname).toBe('my-scroll')
    expect(stubgadget.scroll).toEqual(['scroll-line'])
    expect(memoryconverttogadgetcontrollayer).toHaveBeenCalledTimes(1)
  })

  it('rebases the sim pipe on desync so the next layer patch applies', () => {
    const player = 'p-history'
    jest.mocked(memoryreadoperator).mockReturnValue(player)
    jest.mocked(memoryreadmainbook).mockReturnValue({
      ...stubbook,
      activelist: [player],
    })
    const previous = createstubgadget()
    jest.mocked(gadgetstate).mockReturnValue(previous)
    gadgetsynctick(vm)
    expect(gadgetclientpatch).toHaveBeenCalled()

    const resetgadget = createstubgadget()
    resetgadget.id = 'snap-empty'
    jest.mocked(gadgetstate).mockReturnValue(resetgadget)
    jest.mocked(gadgetclientpaint).mockClear()
    const message = { player } as MESSAGE
    handlegadgetdesync(vm, message)

    expect(gadgetclientpaint).toHaveBeenCalledWith(
      vm,
      player,
      expect.objectContaining({ id: 'snap-empty', layers: [] }),
    )
    const painted = jest.mocked(gadgetclientpaint).mock
      .calls[0][2] as GADGET_STATE

    jest.mocked(memoryreadplayerboard).mockReturnValue({
      id: 'board-2',
      name: 'Next Board',
    } as NonNullable<ReturnType<typeof memoryreadplayerboard>>)
    jest.mocked(memoryreadbookgadgetlayersforboard).mockReturnValue({
      iso: {
        id: 'board-2',
        board: 'board-2',
        exiteast: '',
        exitwest: '',
        exitnorth: '',
        exitsouth: '',
        exitne: '',
        exitnw: '',
        exitse: '',
        exitsw: '',
        over: [],
        under: [],
        layers: ['layer-b'],
        tickers: [],
      } as unknown as MEMORY_GADGET_LAYERS,
    })
    jest.mocked(gadgetclientpatch).mockClear()
    gadgetsynctick(vm)

    const patch = jest.mocked(gadgetclientpatch).mock.calls[0][2]
    const client = createjsonpipe<GADGET_STATE>({} as GADGET_STATE, () => true)
    const baseline = client.applyfullsync(painted)
    const next = client.applyremote(baseline, patch)
    expect(next?.id).toBe('board-2')
    expect(next?.board).toBe('board-2')
    expect(next?.layers).toEqual(['layer-b', 'control'])
  })

  it('paints void on logout so the client drops the last board frame', () => {
    jest.mocked(gadgetclientpaint).mockClear()
    handlegadgetlogout(vm, 'p-logout')
    expect(gadgetclientpaint).toHaveBeenCalledWith(
      vm,
      'p-logout',
      expect.objectContaining({
        id: 'void',
        board: 'void',
        boardname: 'void',
        layers: [],
      }),
    )
  })
})
