import {
  mergetickerttsoverlay,
  ttstickerclearall,
  ttstickeresetfortest,
  ttstickersetoverlay,
} from 'zss/gadget/data/ttstickeroverlay'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'

describe('tts ticker overlay', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    ttstickeresetfortest()
    useGadgetClient.setState({
      gadget: { ...useGadgetClient.getState().gadget, tickers: [] },
    })
  })

  afterEach(() => {
    ttstickeresetfortest()
    jest.useRealTimers()
  })

  it('replaces the same MEMORY ticker id while the overlay is live', () => {
    ttstickersetoverlay('guard1', '$CYAN guard:$WHITE ', 'overlay line', 2)
    const merged = mergetickerttsoverlay([
      { id: 'guard1', prefix: '', text: 'memory line', tickertime: 10 },
      { id: 'other', prefix: '', text: 'keep', tickertime: 11 },
    ])
    expect(merged).toEqual([
      { id: 'other', prefix: '', text: 'keep', tickertime: 11 },
      expect.objectContaining({
        id: 'guard1',
        prefix: '$CYAN guard:$WHITE ',
        text: 'overlay line',
      }),
    ])
  })

  it('clears after buffer duration and hides leftover MEMORY ticker', () => {
    useGadgetClient.setState({
      gadget: {
        ...useGadgetClient.getState().gadget,
        tickers: [
          { id: 'guard1', prefix: '', text: 'memory line', tickertime: 10 },
        ],
      },
    })
    ttstickersetoverlay('guard1', '$CYAN guard:$WHITE ', 'overlay line', 1.5)
    jest.advanceTimersByTime(1500)
    expect(
      mergetickerttsoverlay([
        { id: 'guard1', prefix: '', text: 'memory line', tickertime: 10 },
      ]),
    ).toEqual([])
  })

  it('shows a MEMORY ticker again after tickertime changes', () => {
    useGadgetClient.setState({
      gadget: {
        ...useGadgetClient.getState().gadget,
        tickers: [
          { id: 'guard1', prefix: '', text: 'memory line', tickertime: 10 },
        ],
      },
    })
    ttstickersetoverlay('guard1', '$CYAN guard:$WHITE ', 'overlay line', 1)
    jest.advanceTimersByTime(1000)
    expect(
      mergetickerttsoverlay([
        { id: 'guard1', prefix: '', text: 'new memory', tickertime: 20 },
      ]),
    ).toEqual([
      { id: 'guard1', prefix: '', text: 'new memory', tickertime: 20 },
    ])
  })

  it('clearall hides live overlays', () => {
    ttstickersetoverlay('guard1', '$CYAN guard:$WHITE ', 'overlay line', 4)
    ttstickerclearall()
    expect(mergetickerttsoverlay([])).toEqual([])
  })
})
