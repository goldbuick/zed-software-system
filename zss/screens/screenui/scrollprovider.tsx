import { useMemo, useState } from 'react'
import { chipmessage, vmclearscroll } from 'zss/device/api'
import { registerreaddisplayplayer } from 'zss/device/registerplayer'
import { SOFTWARE } from 'zss/device/session'
import { useGadgetClient } from 'zss/gadget/data/zustandstores'
import { ScrollContext } from 'zss/screens/panel/common'

import { ScreenUILayoutContext, useScreenChromeLayout } from './layoutstate'

type ScreenUIScrollProviderProps = {
  children: React.ReactNode
}

export function ScreenUIScrollProvider({
  children,
}: ScreenUIScrollProviderProps) {
  const [hasscroll, sethasscroll] = useState(false)
  // Re-read display player when painted gadget changes (Select / auto-switch).
  const gadgetid = useGadgetClient((state) => state.gadget.id)
  const scrolllen = useGadgetClient((state) => state.gadget.scroll?.length ?? 0)
  void gadgetid
  void scrolllen
  const player = registerreaddisplayplayer()
  const layout = useScreenChromeLayout(hasscroll, sethasscroll)

  const scrollcontextvalue = useMemo(
    () => ({
      sendmessage(chip: string, target: string, data: any[]) {
        chipmessage(SOFTWARE, player, chip, target, data)
      },
      sendclose() {
        vmclearscroll(SOFTWARE, player)
      },
      didclose() {
        sethasscroll(false)
      },
      setcursor() {},
    }),
    [player],
  )

  return (
    <ScrollContext.Provider value={scrollcontextvalue}>
      <ScreenUILayoutContext.Provider value={layout}>
        {children}
      </ScreenUILayoutContext.Provider>
    </ScrollContext.Provider>
  )
}
