import { useEffect, useState } from 'react'
import {
  readgadgetclientfallbackrevision,
  readgadgetclientplayergadget,
  subscribegadgetclientfallbacks,
} from 'zss/device/gadgetclient'
import { registerreaddisplayplayer } from 'zss/device/registerplayer'
import type { GADGET_STATE } from 'zss/gadget/data/types'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import { useShallow } from 'zustand/react/shallow'

export type BOARD_GRAPHICS_PROPS = {
  width: number
  height: number
  player: string
  isdisplay: boolean
  /** Pixel origin of this pane in the framed view (+Y up). */
  originx?: number
  originy?: number
  /** Full framed size in char cells, for ticker overlay. */
  framewidth?: number
  frameheight?: number
}

export function useGadgetclientfallbackrevision() {
  const [revision, setrevision] = useState(readgadgetclientfallbackrevision)
  useEffect(
    () =>
      subscribegadgetclientfallbacks(() => {
        setrevision(readgadgetclientfallbackrevision())
      }),
    [],
  )
  return revision
}

export function readpanegadget(
  player: string,
  isdisplay: boolean,
): GADGET_STATE {
  if (isdisplay && player === registerreaddisplayplayer()) {
    return useGadgetClient.getState().gadget
  }
  return readgadgetclientplayergadget(player)
}

export function gadgethasboard(gadget: GADGET_STATE) {
  const board = gadget.board ?? ''
  return !!board && board !== 'void'
}

/** Re-render a pane when its gadget updates. Display uses zustand; others fallback. */
export function usePanegadgetsubs(isdisplay: boolean) {
  useGadgetClient((state) => (isdisplay ? state.gadget.board : 0))
  useGadgetClient((state) => (isdisplay ? (state.gadget.over?.length ?? 0) : 0))
  useGadgetClient((state) =>
    isdisplay ? (state.gadget.under?.length ?? 0) : 0,
  )
  useGadgetClient((state) =>
    isdisplay ? (state.gadget.layers?.length ?? 0) : 0,
  )
  const editboard = useGadgetClient((state) =>
    isdisplay ? state.gadget.editboard : undefined,
  )
  useGadgetClient(
    useShallow((state) =>
      isdisplay
        ? {
            exiteast: state.gadget.exiteast,
            exitwest: state.gadget.exitwest,
            exitnorth: state.gadget.exitnorth,
            exitsouth: state.gadget.exitsouth,
            exiteast2: state.gadget.exiteast2,
            exitwest2: state.gadget.exitwest2,
            exitnorth2: state.gadget.exitnorth2,
            exitsouth2: state.gadget.exitsouth2,
            exitne: state.gadget.exitne,
            exitnw: state.gadget.exitnw,
            exitse: state.gadget.exitse,
            exitsw: state.gadget.exitsw,
          }
        : {},
    ),
  )
  const fallbackrevision = useGadgetclientfallbackrevision()
  return { editboard, fallbackrevision }
}
