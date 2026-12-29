import { useCallback, useContext, useMemo, useState } from 'react'
import { Color } from 'three'
import { RUNTIME } from 'zss/config'
import { chipmessage, vmclearscroll } from 'zss/device/api'
import { registerreaddisplayplayer } from 'zss/device/registerplayer'
import { SOFTWARE } from 'zss/device/session'
import { PANEL_ITEM } from 'zss/gadget/data/types'
import { Rect } from 'zss/gadget/rect'
import { useTiles } from 'zss/gadget/tiles'
import { TilesData, TilesRender } from 'zss/gadget/usetiles'
import { WriteTextContext } from 'zss/gadget/writetext'
import { ScrollContext } from 'zss/screens/panel/common'
import { PanelComponent } from 'zss/screens/panel/component'
import { ScreenUIFramed } from 'zss/screens/screenui/framed'
import { useGadgetInputBlocked } from 'zss/screens/screenui/gadgetinputblocked'
import { SidebarBackPlate } from 'zss/screens/screenui/sidebarbackplate'
import { SidebarCursor } from 'zss/screens/screenui/sidebarcursor'
import { ScreenUITickerText } from 'zss/screens/screenui/tickertext'
import {
  WRITE_TEXT_CONTEXT,
  createwritetextcontext,
} from 'zss/words/textformat'
import { COLOR } from 'zss/words/types'

import { RECT, RECT_TYPE, useScreenUILayoutContext } from './layoutstate'

const SCREEN_BACKDROP_COLOR = new Color(0.076, 0.076, 0)

type LayoutRectProps = {
  rect: RECT
}

function SidebarPanel({ rect }: { rect: RECT }) {
  const parent = useContext(ScrollContext)
  const [selected, setselected] = useState(-1)
  const setcursor = useCallback((index: number) => {
    setselected(index)
  }, [])
  const panelplayer = rect.player ?? registerreaddisplayplayer()
  const scroll = useMemo(
    () => ({
      sendmessage(chip: string, target: string, data: any[]) {
        chipmessage(SOFTWARE, panelplayer, chip, target, data)
      },
      sendclose() {
        vmclearscroll(SOFTWARE, panelplayer)
      },
      didclose: parent.didclose,
      setcursor,
      player: panelplayer,
    }),
    [panelplayer, parent.didclose, setcursor],
  )

  const tilesstore = useTiles(
    rect.width,
    rect.height,
    0,
    COLOR.WHITE,
    COLOR.DKBLUE,
  )
  const context: WRITE_TEXT_CONTEXT = useMemo(
    () => ({
      ...createwritetextcontext(
        rect.width,
        rect.height,
        COLOR.WHITE,
        COLOR.DKBLUE,
        0,
        0,
        rect.width - 1,
        rect.height - 1,
      ),
      ...tilesstore.getState(),
    }),
    [rect.height, rect.width, tilesstore],
  )

  const columns = rect.columns
  const columnpanels = useMemo(() => {
    if (!columns) {
      return null
    }
    const panels: {
      key: string
      x: number
      text: PANEL_ITEM[]
      start: number
      selected: number
    }[] = []
    for (let col = 0; col < columns.count; ++col) {
      const start = col * columns.rows
      const text = rect.text.slice(start, start + columns.rows)
      const localselected =
        selected >= start && selected < start + columns.rows
          ? selected - start
          : -1
      panels.push({
        key: `col-${col}`,
        x: columns.insetx + col * columns.width,
        text,
        start,
        selected: localselected,
      })
    }
    return panels
  }, [columns, rect.text, selected])

  return (
    <ScrollContext.Provider value={scroll}>
      <group position-z={512}>
        <TilesData store={tilesstore}>
          <TilesRender
            label="sidebar"
            width={rect.width}
            height={rect.height}
            mediasource="board"
            skipraycast
          />
          <WriteTextContext.Provider value={context}>
            <SidebarBackPlate width={rect.width} height={rect.height} />
            {columnpanels ? (
              <>
                {columnpanels.map((panel) =>
                  panel.selected >= 0 ? (
                    <SidebarCursor
                      key={`cursor-${panel.key}`}
                      row={panel.selected}
                      left={panel.x}
                      right={panel.x + (columns?.width ?? rect.width) - 1}
                    />
                  ) : null,
                )}
                {columnpanels.map((panel) => (
                  <group
                    key={panel.key}
                    position={[panel.x * RUNTIME.DRAW_CHAR_WIDTH(), 0, 0]}
                  >
                    <PanelComponent
                      width={columns?.width ?? rect.width}
                      height={rect.height}
                      color={COLOR.WHITE}
                      bg={COLOR.ONCLEAR}
                      text={panel.text}
                      xmargin={1}
                      ymargin={0}
                      selected={panel.selected}
                      mediasource="board"
                      onselectrow={(local) => setcursor(panel.start + local)}
                    />
                  </group>
                ))}
              </>
            ) : (
              <>
                {selected >= 0 ? <SidebarCursor row={selected} /> : null}
                <PanelComponent
                  width={rect.width}
                  height={rect.height}
                  color={COLOR.WHITE}
                  bg={COLOR.ONCLEAR}
                  text={rect.text}
                  xmargin={1}
                  ymargin={0}
                  selected={selected}
                  mediasource="board"
                  onselectrow={setcursor}
                />
              </>
            )}
          </WriteTextContext.Provider>
        </TilesData>
      </group>
    </ScrollContext.Provider>
  )
}

function LayoutRect({ rect }: LayoutRectProps) {
  switch (rect.type) {
    case RECT_TYPE.PANEL: {
      if (rect.name === 'sidebar' || rect.name.startsWith('sidebar-')) {
        return <SidebarPanel rect={rect} />
      }
      return (
        <group position-z={512}>
          <PanelComponent
            width={rect.width}
            height={rect.height}
            color={14}
            bg={1}
            text={rect.text}
            ymargin={0}
            mediasource="board"
          />
        </group>
      )
    }
    case RECT_TYPE.FRAMED:
      return <ScreenUIFramed width={rect.width} height={rect.height} />
    default:
      return null
  }
}

export function ScreenUILayout() {
  const layout = useScreenUILayoutContext()
  const inputblocked = useGadgetInputBlocked()

  if (!layout) {
    return null
  }

  const { screensize, rects, frame } = layout

  return (
    <>
      <group
        position={[
          -RUNTIME.DRAW_CHAR_WIDTH(),
          -RUNTIME.DRAW_CHAR_HEIGHT(),
          -524,
        ]}
      >
        <Rect
          visible
          color={SCREEN_BACKDROP_COLOR}
          width={screensize.cols + 2}
          height={screensize.rows + 2}
        />
      </group>
      <group position={[0, 0, -512]}>
        {rects.map((rect) => {
          return (
            <group
              key={rect.name}
              position={[
                rect.x * RUNTIME.DRAW_CHAR_WIDTH(),
                rect.y * RUNTIME.DRAW_CHAR_HEIGHT(),
                0,
              ]}
            >
              <LayoutRect rect={rect} />
            </group>
          )
        })}
        {inputblocked && (
          // Local 511 -> world -1 with this group at -512: in front of the board
          // (-512), behind the sidebar (0), tape (2), editor (3) and scroll (900).
          <Rect
            blocking
            visible={false}
            width={screensize.cols}
            height={screensize.rows}
            z={511}
          />
        )}
        {/* Board frame only so the strip does not cover the portrait dock/sidebar.
            Local 510 -> world -2: in front of the board, behind sidebar and tape. */}
        <group
          position={[
            frame.x * RUNTIME.DRAW_CHAR_WIDTH(),
            frame.y * RUNTIME.DRAW_CHAR_HEIGHT(),
            510,
          ]}
        >
          <ScreenUITickerText width={frame.width} height={frame.height} />
        </group>
      </group>
    </>
  )
}
