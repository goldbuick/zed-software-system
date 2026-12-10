import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import {
  readgadgetclientfallbackrevision,
  readgadgetclientplayersidebar,
  subscribegadgetclientfallbacks,
} from 'zss/device/gadgetclient'
import { hostfamilylistcandidates } from 'zss/device/hostfamilyscroll'
import {
  registerreaddisplayplayer,
  registerreadplayer,
} from 'zss/device/registerplayer'
import { PANEL_ITEM } from 'zss/gadget/data/types'
import { useEqual } from 'zss/gadget/data/useequal'
import { useGadgetClient, useTape } from 'zss/gadget/data/zustandstores'
import { useDeviceData } from 'zss/gadget/device'
import { useScreenSize } from 'zss/gadget/userscreen'
import { clamp } from 'zss/mapping/number'
import {
  TOUCH_SIDEBAR_COLS,
  readportraitsidebarlayout,
} from 'zss/screens/touchui/layout'

import { buildsplitsidebarrects } from './splitsidebarrects'

export enum RECT_TYPE {
  PANEL,
  SCROLL,
  FRAMED,
}

export type SIDEBAR_COLUMNS = {
  count: number
  insetx: number
  width: number
  rows: number
}

export type RECT = {
  name: string
  type: RECT_TYPE
  x: number
  y: number
  width: number
  height: number
  text: PANEL_ITEM[]
  /** Portrait touch: single column inside the dock band. */
  columns?: SIDEBAR_COLUMNS
  /** Host-family player this panel speaks as (split sidebars). */
  player?: string
}

const SIDEBAR_SIZE = TOUCH_SIDEBAR_COLS

export type ScreenChromeLayout = {
  screensize: ReturnType<typeof useScreenSize>
  rects: RECT[]
  scrollrect: RECT
  scroll: PANEL_ITEM[]
  hasscroll: boolean
  isscrollempty: boolean
  /** Board / framed frame used for ticker and scroll centering. */
  frame: RECT
}

export const ScreenUILayoutContext = createContext<ScreenChromeLayout | null>(
  null,
)

export function useScreenUILayoutContext(): ScreenChromeLayout | null {
  return useContext(ScreenUILayoutContext)
}

function useGadgetclientfallbackrevision() {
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

export function useScreenChromeLayout(
  hasscroll: boolean,
  sethasscroll: (v: boolean) => void,
): ScreenChromeLayout | null {
  const screensize = useScreenSize()
  const showtouchcontrols = useDeviceData((state) => state.showtouchcontrols)
  const sidebarmode = useDeviceData((state) => state.sidebarmode)
  const connectedlocals = useDeviceData(
    (state) => state.connectedlocalplayerids,
  )
  const editoropen = useTape((state) => state.editor.open)
  const fallbackrevision = useGadgetclientfallbackrevision()
  const displayplayer = registerreaddisplayplayer()

  const scroll = useGadgetClient(useEqual((state) => state.gadget.scroll ?? []))
  const isscrollempty = scroll.length === 0
  const sidebar = useGadgetClient(
    useEqual((state) => state.gadget.sidebar ?? []),
  )

  useEffect(() => {
    if (!isscrollempty) {
      sethasscroll(true)
    }
  }, [isscrollempty, sethasscroll])

  return useMemo(() => {
    // Host-family sidebar bags live outside zustand; revision busts this memo.
    void fallbackrevision
    if (screensize.cols < 10 || screensize.rows < 10) {
      return null
    }

    const frame: RECT = {
      name: 'main',
      type: RECT_TYPE.FRAMED,
      x: 0,
      y: 0,
      text: [],
      width: screensize.cols,
      height: screensize.rows,
    }

    const rects: RECT[] = []
    const login = registerreadplayer()
    const candidates = hostfamilylistcandidates(login, connectedlocals)
    const usesplit = sidebarmode === 'split' && candidates.length >= 2

    if (usesplit) {
      const sidebarsbyplayer: Record<string, PANEL_ITEM[]> = {}
      let anycontent = false
      for (let i = 0; i < candidates.length; ++i) {
        const id = candidates[i]
        const lines = readgadgetclientplayersidebar(id)
        sidebarsbyplayer[id] = lines
        if (lines.length) {
          anycontent = true
        }
      }
      if (anycontent) {
        if (showtouchcontrols) {
          if (!editoropen && screensize.sidebarcols > 0) {
            const totalines = candidates.reduce(
              (sum, id) => sum + (sidebarsbyplayer[id]?.length ?? 0),
              0,
            )
            const portrait = readportraitsidebarlayout({
              dockrows: screensize.dockrows,
              linecount: Math.max(1, totalines),
              sidebarcols: screensize.sidebarcols,
            })
            if (portrait.sidebarrows > 0) {
              const split = buildsplitsidebarrects(
                {
                  x: screensize.sidebarx,
                  y: screensize.rows,
                  width: portrait.sidebarcols,
                  height: portrait.sidebarrows,
                },
                candidates,
                sidebarsbyplayer,
                login,
              )
              for (let i = 0; i < split.length; ++i) {
                const part = split[i]
                rects.push({
                  ...part,
                  type: RECT_TYPE.PANEL,
                })
              }
            }
          }
        } else {
          const stripx = frame.x + frame.width - SIDEBAR_SIZE
          const split = buildsplitsidebarrects(
            {
              x: stripx,
              y: frame.y,
              width: SIDEBAR_SIZE,
              height: frame.height,
            },
            candidates,
            sidebarsbyplayer,
            login,
          )
          frame.width -= SIDEBAR_SIZE
          for (let i = 0; i < split.length; ++i) {
            const part = split[i]
            rects.push({
              ...part,
              type: RECT_TYPE.PANEL,
            })
          }
        }
      }
    } else if (sidebar.length) {
      if (showtouchcontrols) {
        // Editor open: no sidebar column (full-width dock). Play: left dock band.
        if (!editoropen && screensize.sidebarcols > 0) {
          const portrait = readportraitsidebarlayout({
            dockrows: screensize.dockrows,
            linecount: sidebar.length,
            sidebarcols: screensize.sidebarcols,
          })
          if (portrait.sidebarrows > 0) {
            rects.push({
              name: 'sidebar',
              type: RECT_TYPE.PANEL,
              x: screensize.sidebarx,
              y: screensize.rows,
              width: portrait.sidebarcols,
              height: portrait.sidebarrows,
              text: sidebar,
              player: displayplayer,
              columns: {
                count: 1,
                insetx: 0,
                width: portrait.sidebarcols,
                rows: portrait.sidebarrows,
              },
            })
          }
        }
      } else {
        const rect: RECT = {
          name: 'sidebar',
          type: RECT_TYPE.PANEL,
          x: frame.x + frame.width - SIDEBAR_SIZE,
          y: frame.y,
          width: SIDEBAR_SIZE,
          height: frame.height,
          text: sidebar,
          player: displayplayer,
        }
        frame.width -= SIDEBAR_SIZE
        rects.push(rect)
      }
    }

    const scrollrect: RECT = {
      name: 'scroll',
      type: RECT_TYPE.SCROLL,
      x: 0,
      y: 0,
      width: clamp(50, 40, frame.width - 2),
      height: clamp(20, 8, frame.height - 2),
      text: scroll,
    }
    scrollrect.x = frame.x + Math.floor((frame.width - scrollrect.width) * 0.5)
    scrollrect.y =
      frame.y + Math.floor((frame.height - scrollrect.height) * 0.5)

    rects.unshift(frame)

    return {
      screensize,
      rects,
      scrollrect,
      scroll,
      hasscroll,
      isscrollempty,
      frame,
    }
  }, [
    connectedlocals,
    displayplayer,
    editoropen,
    fallbackrevision,
    hasscroll,
    isscrollempty,
    screensize,
    scroll,
    showtouchcontrols,
    sidebar,
    sidebarmode,
  ])
}
