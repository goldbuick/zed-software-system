jest.mock('zss/device/api', () => ({
  apierror: jest.fn(),
  ttsinfo: jest.fn(),
  ttsrequest: jest.fn(),
  synthaudiobytes: jest.fn(),
}))

jest.mock('zss/device/session', () => ({
  SOFTWARE: { session: () => 'test-session' },
}))

jest.mock('zss/feature/storage', () => ({
  storagereadconfigstring: jest.fn(),
}))

jest.mock('zss/feature/synth/backend/audiocontextunlock', () => ({
  getliveaudiocontext: jest.fn(() => ({
    decodeAudioData: jest.fn(async () => ({ duration: 1 })),
  })),
  unlockaudiocontext: jest.fn(),
}))

let workerhandler:
  | ((message: { target: string; data?: unknown }) => void)
  | undefined

jest.mock('zss/device', () => ({
  createdevice: jest.fn((_id, _subs, handler) => {
    workerhandler = handler
    return { disconnect: jest.fn() }
  }),
}))

import { synthaudiobytes, ttsrequest } from 'zss/device/api'
import { ttsclearqueue, ttsplay, ttsqueue } from 'zss/feature/tts/client'

describe('tts client ticker payload', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    workerhandler = undefined
    ttsclearqueue()
  })

  it('ttsplay emits bytes with tickerkey and prefix', async () => {
    const bytes = new ArrayBuffer(4)
    jest.mocked(ttsrequest).mockImplementation(() => {
      workerhandler?.({ target: 'tts:request', data: bytes })
    })
    await ttsplay(
      'player1',
      'board1',
      'default',
      'Halt.',
      'guard1',
      '$CYAN guard:$WHITE ',
    )
    expect(synthaudiobytes).toHaveBeenCalledWith(
      expect.anything(),
      'player1',
      'board1',
      bytes,
      'guard1',
      '$CYAN guard:$WHITE ',
      'Halt.',
    )
  })

  it('ttsqueue emits bytes with tickerkey and prefix', async () => {
    const bytes = new ArrayBuffer(4)
    jest.mocked(ttsrequest).mockImplementation(() => {
      workerhandler?.({ target: 'tts:request', data: bytes })
    })
    ttsqueue(
      'player1',
      'board1',
      'default',
      'Halt.',
      'guard1',
      '$CYAN guard:$WHITE ',
    )
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(synthaudiobytes).toHaveBeenCalledWith(
      expect.anything(),
      'player1',
      'board1',
      bytes,
      'guard1',
      '$CYAN guard:$WHITE ',
      'Halt.',
    )
  })
})
