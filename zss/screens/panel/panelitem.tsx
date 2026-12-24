import { useContext } from 'react'
import { registerreaddisplayplayer } from 'zss/device/registerplayer'
import { maskbroadcastsecrets } from 'zss/feature/broadcast/broadcastsecrets'
import { useBroadcastSecretsPaint } from 'zss/feature/broadcast/broadcastsecretspaint'
import { PANEL_ITEM } from 'zss/gadget/data/types'
import { UserInput } from 'zss/gadget/userinput.bridge'
import { useWriteText } from 'zss/gadget/writetext'
import { isarray } from 'zss/mapping/types'
import { maptostring } from 'zss/mapping/value'
import { resolvelinktypeandwords } from 'zss/screens/linkui/linktypes'
import { LinkRouter } from 'zss/screens/linkui/router'
import type { LinkSurface } from 'zss/screens/linkui/types'
import { useGadgetInputBlocked } from 'zss/screens/screenui/gadgetinputblocked'
import { scrolltextlineclosesonenter } from 'zss/screens/scroll/scrollpick'

import { applyactiverowpen } from './activerow'
import { ScrollContext, setuppanelitem } from './common'
import { PanelContent } from './content'

type PanelItemComponentProps = {
  sidebar: boolean
  row?: number
  striperow?: number
  item: PANEL_ITEM
  active: boolean
}

export function PanelItem({
  sidebar,
  row,
  striperow,
  item,
  active,
}: PanelItemComponentProps) {
  const context = useWriteText()
  const scroll = useContext(ScrollContext)
  const player = scroll.player ?? registerreaddisplayplayer()
  const overlayownsinput = useGadgetInputBlocked()
  useBroadcastSecretsPaint()

  setuppanelitem(sidebar, row, context)
  applyactiverowpen(context, active)

  if (typeof item === 'string') {
    return (
      <>
        {active && scrolltextlineclosesonenter(item, sidebar) && (
          <UserInput ACTION_OK={scroll.sendclose} />
        )}
        <PanelContent
          sidebar={sidebar}
          player={player}
          item={item}
          row={row}
          context={context}
        />
      </>
    )
  }

  if (!isarray(item)) {
    return null
  }

  const [chip, label, ...rest] = item

  if (typeof chip !== 'string' || typeof label !== 'string') {
    return null
  }

  const { linktype, words } = resolvelinktypeandwords(
    rest.map((w) => maptostring(w)),
  )

  const drawrow = row ?? 0
  const surface: LinkSurface = {
    layout: 'panel',
    active,
    label: maskbroadcastsecrets(label),
    words,
    chip,
    modemprefix: '',
    row: drawrow,
    striperow: striperow ?? drawrow,
    sidebar,
    // Letter hotkeys stay off while terminal/editor owns input.
    allowhotkeys: !(sidebar && overlayownsinput),
    context,
    sendmessage: scroll.sendmessage,
    sendclose: scroll.sendclose,
  }

  return <LinkRouter linktype={linktype} surface={surface} />
}
