import { memo, useMemo } from 'react'
import { RUNTIME } from 'zss/config'
import { readgadgetclientplayergadget } from 'zss/device/gadgetclient'
import {
  registerreaddisplayplayer,
  registerreadplayer,
} from 'zss/device/registerplayer'
import { readgadgetcontrol } from 'zss/gadget/data/types'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import { useDeviceData } from 'zss/gadget/device'
import { boardsplitbuildpanes } from 'zss/gadget/graphics/boardsplit'
import { FlatGraphics } from 'zss/gadget/graphics/flat'
import { FPVGraphics } from 'zss/gadget/graphics/fpv'
import { IsoGraphics } from 'zss/gadget/graphics/iso'
import { Mode7Graphics } from 'zss/gadget/graphics/mode7'
import {
  gadgethasboard,
  readpanegadget,
  useGadgetclientfallbackrevision,
} from 'zss/gadget/graphics/panegadget'

type BoardSplitGraphicsProps = {
  width: number
  height: number
}

function mountpanedriver(
  graphics: string,
  width: number,
  height: number,
  player: string,
  isdisplay: boolean,
  originx: number,
  originy: number,
  framewidth: number,
  frameheight: number,
) {
  const props = {
    width,
    height,
    player,
    isdisplay,
    originx,
    originy,
    framewidth,
    frameheight,
  }
  if (graphics === 'mode7') {
    return <Mode7Graphics {...props} />
  }
  if (graphics === 'iso') {
    return <IsoGraphics {...props} />
  }
  if (graphics === 'fpv') {
    return <FPVGraphics {...props} />
  }
  return <FlatGraphics {...props} />
}

export const BoardSplitGraphics = memo(function BoardSplitGraphics({
  width,
  height,
}: BoardSplitGraphicsProps) {
  const connectedlocals = useDeviceData((s) => s.connectedlocalplayerids)
  const fallbackrevision = useGadgetclientfallbackrevision()
  const drawwidth = RUNTIME.DRAW_CHAR_WIDTH()
  const drawheight = RUNTIME.DRAW_CHAR_HEIGHT()
  const viewwidth = width * drawwidth
  const viewheight = height * drawheight

  useGadgetClient((state) => state.gadget.board)
  useGadgetClient((state) => state.gadget.layers?.length ?? 0)
  useGadgetClient((state) => readgadgetcontrol(state.gadget).graphics)

  const login = registerreadplayer()
  const displayplayer = registerreaddisplayplayer()

  const panes = useMemo(() => {
    void fallbackrevision
    const playerswithboard = new Set<string>()
    const graphicsbyplayer: Record<string, string> = {}
    const addplayer = (id: string) => {
      if (!id || playerswithboard.has(id)) {
        return
      }
      const isdisplay = id === displayplayer
      const gadget = isdisplay
        ? useGadgetClient.getState().gadget
        : readgadgetclientplayergadget(id)
      if (!gadgethasboard(gadget)) {
        return
      }
      playerswithboard.add(id)
      graphicsbyplayer[id] = readgadgetcontrol(gadget).graphics
    }
    addplayer(displayplayer)
    addplayer(login)
    for (let i = 0; i < connectedlocals.length; ++i) {
      addplayer(connectedlocals[i])
    }
    return boardsplitbuildpanes({
      login,
      connectedlocalids: connectedlocals,
      displayplayer,
      playerswithboard,
      graphicsbyplayer,
      framewidth: viewwidth,
      frameheight: viewheight,
    })
  }, [
    login,
    displayplayer,
    connectedlocals,
    viewwidth,
    viewheight,
    fallbackrevision,
  ])

  return (
    <>
      {panes.map((pane) => {
        const isdisplay = pane.player === displayplayer
        const gadget = readpanegadget(pane.player, isdisplay)
        const graphics = readgadgetcontrol(gadget).graphics
        const panewidth = pane.rect.width / drawwidth
        const paneheight = pane.rect.height / drawheight
        const split = panes.length > 1
        return (
          <group
            key={pane.player}
            position={split ? [pane.rect.x, pane.rect.y, 0] : [0, 0, 0]}
          >
            {mountpanedriver(
              graphics,
              split ? panewidth : width,
              split ? paneheight : height,
              pane.player,
              isdisplay,
              split ? pane.rect.x : 0,
              split ? pane.rect.y : 0,
              width,
              height,
            )}
          </group>
        )
      })}
    </>
  )
})
