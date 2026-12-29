import type { TICKER } from 'zss/gadget/data/types'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import { ispresent, isstring } from 'zss/mapping/types'
import { create } from 'zustand'

type TTSTICKEROVERLAY = {
  ticker: TICKER
  until: number
}

type TTSTICKEROVERLAYSTATE = {
  overlays: Record<string, TTSTICKEROVERLAY>
  suppress: Record<string, number>
  rev: number
}

const overlaytimers = new Map<string, ReturnType<typeof setTimeout>>()
const overlaygens = new Map<string, number>()

export const useTtsTickerOverlay = create<TTSTICKEROVERLAYSTATE>(() => ({
  overlays: {},
  suppress: {},
  rev: 0,
}))

function bumprev(
  overlays: Record<string, TTSTICKEROVERLAY>,
  suppress: Record<string, number>,
) {
  useTtsTickerOverlay.setState((state) => ({
    overlays,
    suppress,
    rev: state.rev + 1,
  }))
}

function cleartimer(id: string) {
  const timer = overlaytimers.get(id)
  if (ispresent(timer)) {
    clearTimeout(timer)
    overlaytimers.delete(id)
  }
}

function memorytickertime(id: string): number | undefined {
  const tickers = useGadgetClient.getState().gadget.tickers ?? []
  for (let i = 0; i < tickers.length; ++i) {
    if (tickers[i].id === id) {
      return tickers[i].tickertime
    }
  }
  return undefined
}

function suppressmemoryticker(
  suppress: Record<string, number>,
  id: string,
): Record<string, number> {
  const tickertime = memorytickertime(id)
  if (!ispresent(tickertime)) {
    return suppress
  }
  return { ...suppress, [id]: tickertime }
}

export function ttstickersetoverlay(
  id: string,
  prefix: string,
  text: string,
  durationsec: number,
) {
  if (!isstring(id) || !id.length || !isstring(text) || !text.length) {
    return
  }
  const durationms = Math.max(0, Math.round(durationsec * 1000))
  const now = Date.now()
  cleartimer(id)
  const gen = (overlaygens.get(id) ?? 0) + 1
  overlaygens.set(id, gen)
  const state = useTtsTickerOverlay.getState()
  const overlays = {
    ...state.overlays,
    [id]: {
      ticker: { id, prefix, text, tickertime: now },
      until: now + durationms,
    },
  }
  const suppress = { ...state.suppress }
  delete suppress[id]
  bumprev(overlays, suppress)
  overlaytimers.set(
    id,
    setTimeout(() => {
      if (overlaygens.get(id) !== gen) {
        return
      }
      ttstickerclearoverlay(id)
    }, durationms),
  )
}

export function ttstickerclearoverlay(id: string) {
  if (!isstring(id) || !id.length) {
    return
  }
  cleartimer(id)
  const state = useTtsTickerOverlay.getState()
  if (!ispresent(state.overlays[id]) && !ispresent(state.suppress[id])) {
    return
  }
  const overlays = { ...state.overlays }
  delete overlays[id]
  bumprev(overlays, suppressmemoryticker({ ...state.suppress }, id))
}

export function ttstickerclearall() {
  const state = useTtsTickerOverlay.getState()
  const ids = Object.keys(state.overlays)
  for (let i = 0; i < ids.length; ++i) {
    cleartimer(ids[i])
  }
  let suppress = { ...state.suppress }
  for (let i = 0; i < ids.length; ++i) {
    suppress = suppressmemoryticker(suppress, ids[i])
  }
  overlaygens.clear()
  bumprev({}, suppress)
}

export function mergetickerttsoverlay(tickers: TICKER[]): TICKER[] {
  const state = useTtsTickerOverlay.getState()
  const memory = tickers ?? []
  const suppress = state.suppress

  const merged: TICKER[] = []
  for (let i = 0; i < memory.length; ++i) {
    const ticker = memory[i]
    if (ispresent(state.overlays[ticker.id])) {
      continue
    }
    if (suppress[ticker.id] === ticker.tickertime) {
      continue
    }
    merged.push(ticker)
  }
  const overlayids = Object.keys(state.overlays)
  for (let i = 0; i < overlayids.length; ++i) {
    const overlay = state.overlays[overlayids[i]]
    if (!ispresent(overlay)) {
      continue
    }
    merged.push(overlay.ticker)
  }
  return merged
}

/** Test hook: drop overlays, suppress, and timers. */
export function ttstickeresetfortest() {
  const ids = [...overlaytimers.keys()]
  for (let i = 0; i < ids.length; ++i) {
    cleartimer(ids[i])
  }
  overlaygens.clear()
  useTtsTickerOverlay.setState({ overlays: {}, suppress: {}, rev: 0 })
}
