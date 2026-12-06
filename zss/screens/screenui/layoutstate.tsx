import { createContext, useContext, useEffect, useMemo } from 'react'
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

export function useScreenChromeLayout(
  hasscroll: boolean,
  sethasscroll: (v: boolean) => void,
): ScreenChromeLayout | null {
  const screensize = useScreenSize()
  const showtouchcontrols = useDeviceData((state) => state.showtouchcontrols)
  const editoropen = useTape((state) => state.editor.open)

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

    if (sidebar.length) {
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
    editoropen,
    hasscroll,
    isscrollempty,
    screensize,
    scroll,
    showtouchcontrols,
    sidebar,
  ])
}
