/* eslint-disable react-refresh/only-export-components */
import { useThree } from '@react-three/fiber'
import {
  PropsWithChildren,
  createContext,
  useContext,
  useEffect,
  useMemo,
} from 'react'
import { RUNTIME } from 'zss/config'
import { useEqual } from 'zss/gadget/data/useequal'
import { useGadgetClient, useTape } from 'zss/gadget/data/zustandstores'
import { type TOUCHPADS, useDeviceData } from 'zss/gadget/device'
import { ScreenShakeGroup } from 'zss/gadget/screenshakegroup'
import { TouchUI } from 'zss/screens/touchui/component'
import {
  TOUCH_STICK_LAYOUT,
  readstickregions,
  readtouchscreenlayout,
} from 'zss/screens/touchui/layout'
import { useShallow } from 'zustand/react/shallow'

type SCREENSIZE = {
  cols: number
  rows: number
  marginx: number
  marginy: number
  viewwidth: number
  viewheight: number
  /** Portrait dock band height in chars (0 when no touch dock). */
  dockrows: number
  /** Left inset of touch dock in chars. */
  dockx: number
  /** Sidebar column width when split. */
  sidebarcols: number
  /** Left edge of sidebar column when split. */
  sidebarx: number
  sticklayout: TOUCH_STICK_LAYOUT
}

// screensize in chars (game frame only when touch controls reserve space)
const Screensize = createContext<SCREENSIZE>({
  cols: 1,
  rows: 1,
  marginx: 1,
  marginy: 1,
  viewwidth: 1,
  viewheight: 1,
  dockrows: 0,
  dockx: 0,
  sidebarcols: 0,
  sidebarx: 0,
  sticklayout: 'sidebyside',
})

export function useScreenSize() {
  return useContext(Screensize)
}

function marginxfor(viewwidth: number, totalcols: number, cw: number) {
  return (viewwidth - totalcols * cw) * 0.5
}

function marginyfor(viewheight: number, totalrows: number, ch: number) {
  return (viewheight - totalrows * ch) * 0.5
}

type UserScreenProps = PropsWithChildren<any>

export function UserScreen({ children }: UserScreenProps) {
  const { viewport } = useThree()
  const { width: viewwidth, height: viewheight } = viewport.getCurrentViewport()
  const { saferows, showtouchcontrols, touchsidebarside } = useDeviceData(
    useShallow((state) => ({
      saferows: state.saferows,
      showtouchcontrols: state.showtouchcontrols,
      touchsidebarside: state.touchsidebarside,
    })),
  )
  const editoropen = useTape((state) => state.editor.open)
  const sidebar = useGadgetClient(
    useEqual((state) => state.gadget.sidebar ?? []),
  )
  const hassidebar = !editoropen && sidebar.length > 0

  const cw = RUNTIME.DRAW_CHAR_WIDTH()
  const ch = RUNTIME.DRAW_CHAR_HEIGHT()

  const rcols = viewwidth / cw
  const rrows = viewheight / ch
  const totalcols = Math.floor(rcols)
  const totalrows = Math.floor(rrows)

  const cols = totalcols
  const {
    rows,
    dockx,
    dockcols,
    sidebarcols,
    sidebarx,
    dockrows,
    dockrow,
    showdockui,
    showactionrow,
    sticklayout,
  } = readtouchscreenlayout({
    totalcols,
    totalrows,
    saferows,
    showtouchcontrols,
    hassidebar,
    editoropen,
    sidebarside: touchsidebarside,
  })
  const docky = dockrow * ch
  const dockleftpx = dockx * cw

  const marginx = marginxfor(viewwidth, totalcols, cw)
  const marginy = marginyfor(viewheight, totalrows, ch)

  const touchpads = useMemo((): TOUCHPADS | null => {
    if (!showdockui) {
      return null
    }
    const regions = readstickregions({
      dockcols,
      dockrows,
      sticklayout,
    })
    if (!regions) {
      return null
    }
    const padleft = marginx + dockleftpx
    const rowtop = (rowy: number) => marginy + docky + rowy * ch
    return {
      move: {
        left: padleft + regions.move.padx * cw,
        top: rowtop(regions.move.pady),
        width: regions.move.padcols * cw,
        height: regions.move.padrows * ch,
      },
      shoot: {
        left: padleft + regions.shoot.padx * cw,
        top: rowtop(regions.shoot.pady),
        width: regions.shoot.padcols * cw,
        height: regions.shoot.padrows * ch,
      },
    }
  }, [
    showdockui,
    marginx,
    marginy,
    cw,
    ch,
    dockcols,
    dockrows,
    docky,
    dockleftpx,
    sticklayout,
  ])

  useEffect(() => {
    useDeviceData.setState((state) => ({
      ...state,
      insetcols: dockcols || 1,
      insetrows: dockrows || totalrows || 1,
      touchpads,
    }))
  }, [dockcols, dockrows, totalrows, touchpads])

  const screensize = useMemo(
    () => ({
      cols,
      rows,
      marginx,
      marginy,
      viewwidth,
      viewheight,
      dockrows,
      dockx,
      sidebarcols,
      sidebarx,
      sticklayout,
    }),
    [
      cols,
      rows,
      marginx,
      marginy,
      viewwidth,
      viewheight,
      dockrows,
      dockx,
      sidebarcols,
      sidebarx,
      sticklayout,
    ],
  )

  return (
    <Screensize.Provider value={screensize}>
      {cols >= 10 && rows >= 10 && (
        <group scale-x={-1} rotation-z={Math.PI}>
          <ScreenShakeGroup
            x={viewwidth * -0.5 + marginx}
            y={viewheight * -0.5 + marginy}
          >
            {children}
            {showdockui && dockrows > 0 && (
              <>
                <group position={[dockleftpx, docky, 3]}>
                  <TouchUI
                    width={dockcols}
                    height={dockrows}
                    showactionrow={showactionrow}
                    sticklayout={sticklayout}
                  />
                </group>
              </>
            )}
          </ScreenShakeGroup>
        </group>
      )}
    </Screensize.Provider>
  )
}
