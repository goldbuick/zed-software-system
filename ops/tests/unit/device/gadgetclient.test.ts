jest.mock('zss/device/registerplayer', () => ({
  registerreadplayer: jest.fn(() => 'p1'),
  registerreaddisplayplayer: jest.fn(() => 'p1'),
  registerwriteplayer: jest.fn(),
  registerwritedisplayplayer: jest.fn(),
}))

jest.mock('zss/gadget/fx/crtanim', () => ({
  setcrtcurveamp: jest.fn(),
}))

jest.mock('zss/gadget/fx/glitchpulse', () => ({
  setglitchpulse: jest.fn(),
}))

const mockstartboardfade = jest.fn()
const mockstartboardfadeout = jest.fn()
const mockstartboardfadein = jest.fn()
const mockmarkboardfaderesetorigin = jest.fn()
const mockuseboardfadegetstate = jest.fn(() => ({
  alpha: 0,
  phase: 'idle' as const,
}))

jest.mock('zss/gadget/fx/boardfade', () => ({
  startboardfade: (...args: unknown[]) => mockstartboardfade(...args),
  startboardfadeout: (...args: unknown[]) => mockstartboardfadeout(...args),
  startboardfadein: (...args: unknown[]) => mockstartboardfadein(...args),
  resetboardfade: jest.fn(),
  markboardfaderesetorigin: (...args: unknown[]) =>
    mockmarkboardfaderesetorigin(...args),
  useBoardFade: {
    getState: () => mockuseboardfadegetstate(),
  },
}))

const mocksetstate = jest.fn()
const mockreply = jest.fn()

let gadgethandler: (message: import('zss/device/api').MESSAGE) => void
let resetgadgetclientboardfade: () => void

jest.mock('zss/device', () => ({
  createdevice: jest.fn((_name, _topics, handler) => {
    gadgethandler = handler
    return {
      session: () => true,
      reply: mockreply,
    }
  }),
}))

jest.mock('zss/gadget/data/zustandstores', () => ({
  applylayercacheupdate: jest.fn((cache) => cache),
  emptygadgetstate: () => ({ id: 'empty', board: '', layers: [] }),
  ismaybeblankgadgetstate: jest.fn(() => false),
  useGadgetClient: {
    setState: mocksetstate,
  },
}))

import type { MESSAGE } from 'zss/device/api'
import { createjsonpipe } from 'zss/feature/jsonpipe/observe'
import { encodepatchwire } from 'zss/feature/jsonpipe/wire'

describe('gadgetclient paint/patch apply', () => {
  beforeAll(async () => {
    const mod = await import('zss/device/gadgetclient')
    resetgadgetclientboardfade = mod.resetgadgetclientboardfade
  })

  beforeEach(() => {
    mocksetstate.mockClear()
    mockreply.mockClear()
    mockstartboardfade.mockClear()
    mockstartboardfadeout.mockClear()
    mockstartboardfadein.mockClear()
    mockuseboardfadegetstate.mockReturnValue({ alpha: 0, phase: 'idle' })
    resetgadgetclientboardfade()
  })

  it('applies paint via setState', () => {
    const snapshot = { id: 'board-1', board: 'board-1', layers: [{ z: 1 }] }
    gadgethandler({
      player: 'p1',
      target: 'paint',
      data: snapshot,
    } as MESSAGE)
    expect(mocksetstate).toHaveBeenCalled()
  })

  it('applies patch against fallback snapshot', () => {
    type gadgetsnapshot = { id: string; board: string; layers: { z: number }[] }
    const pipe = createjsonpipe<gadgetsnapshot>(
      { id: 'board-1', board: 'board-1', layers: [] },
      () => true,
    )
    const snapshot: gadgetsnapshot = {
      id: 'board-1',
      board: 'board-1',
      layers: [{ z: 1 }],
    }
    pipe.applyfullsync(snapshot)
    const patch = pipe.emitdiff({ ...snapshot, board: 'board-2' })
    gadgethandler({
      player: 'p1',
      target: 'paint',
      data: snapshot,
    } as MESSAGE)
    mocksetstate.mockClear()
    gadgethandler({
      player: 'p1',
      target: 'patch',
      data: encodepatchwire(patch),
    } as MESSAGE)
    expect(mocksetstate).toHaveBeenCalled()
  })

  it('paints a host-family local into fallback without replacing display gadget', async () => {
    const { readgadgetclientplayergadget } = await import(
      'zss/device/gadgetclient'
    )
    const snapshot = {
      id: 'board-local',
      board: 'board-local',
      layers: [{ z: 1 }],
    }
    gadgethandler({
      player: 'p1local1',
      target: 'paint',
      data: snapshot,
    } as MESSAGE)
    expect(readgadgetclientplayergadget('p1local1').board).toBe('board-local')
    expect(mocksetstate).toHaveBeenCalled()
    const updater = mocksetstate.mock.calls[0][0] as (s: {
      gadget: { id: string }
      layercachemap: Map<string, unknown>
    }) => { gadget?: { id: string }; layercachemap: Map<string, unknown> }
    const displayed = { id: 'display', board: 'display', layers: [] }
    const next = updater({
      gadget: displayed,
      layercachemap: new Map(),
    })
    expect(next.gadget).toBeUndefined()
    expect(next.layercachemap).toEqual(expect.any(Map))
  })

  it('patches a host-family local fallback without replacing display gadget', async () => {
    const { readgadgetclientplayergadget } = await import(
      'zss/device/gadgetclient'
    )
    type gadgetsnapshot = { id: string; board: string; layers: { z: number }[] }
    const pipe = createjsonpipe<gadgetsnapshot>(
      { id: 'board-local', board: 'board-local', layers: [] },
      () => true,
    )
    const snapshot: gadgetsnapshot = {
      id: 'board-local',
      board: 'board-local',
      layers: [{ z: 1 }],
    }
    pipe.applyfullsync(snapshot)
    const patch = pipe.emitdiff({ ...snapshot, board: 'board-local-2' })
    gadgethandler({
      player: 'p1local1',
      target: 'paint',
      data: snapshot,
    } as MESSAGE)
    mocksetstate.mockClear()
    gadgethandler({
      player: 'p1local1',
      target: 'patch',
      data: encodepatchwire(patch),
    } as MESSAGE)
    expect(readgadgetclientplayergadget('p1local1').board).toBe('board-local-2')
    expect(mocksetstate).toHaveBeenCalled()
    const updater = mocksetstate.mock.calls[0][0] as (s: {
      gadget: { id: string }
      layercachemap: Map<string, unknown>
    }) => { gadget?: { id: string }; layercachemap: Map<string, unknown> }
    const next = updater({
      gadget: { id: 'display' },
      layercachemap: new Map(),
    })
    expect(next.gadget).toBeUndefined()
  })

  it('replies desync when a host-family local patch cannot apply', () => {
    gadgethandler({
      player: 'p1local1',
      target: 'patch',
      data: encodepatchwire([{ op: 'remove', path: '/layers/99' }]),
    } as MESSAGE)
    expect(mockreply).toHaveBeenCalled()
    expect(mocksetstate).not.toHaveBeenCalled()
  })

  it('ignores messages for other players', () => {
    gadgethandler({
      player: 'other',
      target: 'paint',
      data: { id: 'x', board: 'x', layers: [] },
    } as MESSAGE)
    expect(mocksetstate).not.toHaveBeenCalled()
  })

  it('gotofade starts boardfade', () => {
    gadgethandler({
      player: 'p1',
      target: 'gotofade',
      data: undefined,
    } as MESSAGE)
    expect(mockstartboardfade).toHaveBeenCalled()
    expect(mockmarkboardfaderesetorigin).not.toHaveBeenCalled()
  })

  it('gotofade with resetorigin marks boardfade origin reset', () => {
    gadgethandler({
      player: 'p1',
      target: 'gotofade',
      data: true,
    } as MESSAGE)
    expect(mockstartboardfade).toHaveBeenCalled()
    expect(mockmarkboardfaderesetorigin).toHaveBeenCalled()
  })

  it('fadeout starts boardfadeout', () => {
    gadgethandler({
      player: 'p1',
      target: 'fadeout',
      data: undefined,
    } as MESSAGE)
    expect(mockstartboardfadeout).toHaveBeenCalled()
  })

  it('fadein starts boardfadein', () => {
    gadgethandler({
      player: 'p1',
      target: 'fadein',
      data: undefined,
    } as MESSAGE)
    expect(mockstartboardfadein).toHaveBeenCalled()
  })

  it('defers board-changing paint during fade out then flushes', () => {
    mockuseboardfadegetstate.mockReturnValue({ alpha: 0.5, phase: 'out' })
    let outcomplete: (() => void) | undefined
    mockstartboardfade.mockImplementation(
      (opts?: { onoutcomplete?: () => void }) => {
        outcomplete = opts?.onoutcomplete
      },
    )

    const displayed = { id: 'board-1', board: 'board-1', layers: [{ z: 1 }] }

    gadgethandler({
      player: 'p1',
      target: 'gotofade',
      data: undefined,
    } as MESSAGE)

    const next = { id: 'board-2', board: 'board-2', layers: [{ z: 2 }] }
    mocksetstate.mockClear()
    gadgethandler({
      player: 'p1',
      target: 'paint',
      data: next,
    } as MESSAGE)

    expect(mocksetstate).toHaveBeenCalled()
    const updater = mocksetstate.mock.calls[0][0] as (s: {
      gadget: typeof displayed
      layercachemap: Map<string, unknown>
    }) => unknown
    const held = updater({
      gadget: displayed,
      layercachemap: new Map(),
    })
    expect(held).toEqual({
      gadget: displayed,
      layercachemap: expect.any(Map),
    })

    mocksetstate.mockClear()
    mockuseboardfadegetstate.mockReturnValue({ alpha: 1, phase: 'hold' })
    outcomplete?.()
    expect(mocksetstate).toHaveBeenCalled()
    const flushupdater = mocksetstate.mock.calls[0][0] as (s: {
      gadget: typeof displayed
      layercachemap: Map<string, unknown>
    }) => { gadget: typeof next }
    const flushed = flushupdater({
      gadget: displayed,
      layercachemap: new Map(),
    })
    expect(flushed.gadget.board).toBe('board-2')
  })
})
