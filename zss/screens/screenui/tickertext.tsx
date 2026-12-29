import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useRef } from 'react'
import { useTickerLayout } from 'zss/gadget/data/tickerlayoutstore'
import {
  mergetickerttsoverlay,
  useTtsTickerOverlay,
} from 'zss/gadget/data/ttstickeroverlay'
import type { TICKER } from 'zss/gadget/data/types'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import { TILE_DATA, resettiles, useTiles } from 'zss/gadget/tiles'
import { TilesData, TilesRender } from 'zss/gadget/usetiles'
import { MAYBE } from 'zss/mapping/types'
import { layouttickers } from 'zss/screens/screenui/tickerlayout'
import {
  TICKER_ROW,
  steptickerrows,
  updatetickerrows,
  writetickerrows,
} from 'zss/screens/screenui/tickerrows'
import { createwritetextcontext } from 'zss/words/textformat'
import { COLOR } from 'zss/words/types'
import type { StoreApi } from 'zustand'

type ScreenUITickerTextProps = {
  width: number
  height: number
}

function readttsuntil(ticker: TICKER): MAYBE<number> {
  const overlay = useTtsTickerOverlay.getState().overlays[ticker.id]
  return overlay?.ticker.tickertime === ticker.tickertime
    ? overlay.until
    : undefined
}

function painttickerrows(
  store: StoreApi<TILE_DATA>,
  rows: TICKER_ROW[],
  width: number,
  height: number,
) {
  const state = store.getState()
  const context = {
    ...createwritetextcontext(width, height, COLOR.WHITE, COLOR.BLACK),
    ...state,
  }
  resettiles(state, 0, COLOR.WHITE, COLOR.ONCLEAR)
  // Bottom-left, newest first, grow upward -- no camera/board projection.
  writetickerrows(context, rows)
  state.changed()
}

export function ScreenUITickerText({ width, height }: ScreenUITickerTextProps) {
  const store = useTiles(width, height, 0, COLOR.WHITE, COLOR.ONCLEAR)
  const gadgettickers = useGadgetClient((state) => state.gadget.tickers)
  const overlayrev = useTtsTickerOverlay((state) => state.rev)
  const strip = useTickerLayout((state) => state.strip)
  const rows = useRef<TICKER_ROW[]>([])

  useLayoutEffect(() => {
    const withtickers = mergetickerttsoverlay(gadgettickers ?? [])
    const { setlayout, clear } = useTickerLayout.getState()
    if (withtickers.length === 0) {
      clear()
      return
    }
    const layout = layouttickers({ tickers: withtickers })
    setlayout(layout.bubbles, layout.strip, layout.slots)
  }, [gadgettickers, overlayrev])

  useLayoutEffect(() => {
    rows.current = updatetickerrows(
      rows.current,
      strip,
      width,
      height,
      Date.now(),
      readttsuntil,
    )
    painttickerrows(store, rows.current, width, height)
  }, [strip, width, height, store])

  useFrame(() => {
    if (rows.current.length > 0 && steptickerrows(rows.current, Date.now())) {
      painttickerrows(store, rows.current, width, height)
    }
  })

  return (
    <TilesData store={store}>
      <TilesRender
        label="tickertext"
        width={width}
        height={height}
        mediasource="board"
      />
    </TilesData>
  )
}
