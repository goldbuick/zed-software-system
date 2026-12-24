import { useContext } from 'react'
import { maskbroadcastsecrets } from 'zss/feature/broadcast/broadcastsecrets'
import { useBroadcastSecretsPaint } from 'zss/feature/broadcast/broadcastsecretspaint'
import { parsezedlinkline } from 'zss/feature/zedlinkparse'
import { useTape } from 'zss/gadget/data/zustandstores'
import { useWriteText } from 'zss/gadget/writetext'
import { clamp } from 'zss/mapping/number'
import { ispresent } from 'zss/mapping/types'
import { resolvelinktypeandwords } from 'zss/screens/linkui/linktypes'
import { LinkRouter } from 'zss/screens/linkui/router'
import type { LinkSurface } from 'zss/screens/linkui/types'
import { bgcolorformode } from 'zss/screens/tape/colors'
import {
  TapeTerminalContext,
  TapeTerminalItemProps,
  setuplogitem,
} from 'zss/screens/tape/common'
import {
  hascenter,
  textformatreadedges,
  tokenizeandmeasuretextformat,
  tokenizeandwritetextformat,
} from 'zss/words/textformat'

export function TerminalItem({ active, text, y }: TapeTerminalItemProps) {
  const context = useWriteText()
  const cc = useContext(TapeTerminalContext)
  const terminalmode = useTape((state) => state.terminalmode)
  const edge = textformatreadedges(context)
  useBroadcastSecretsPaint()
  const painttext = maskbroadcastsecrets(text)
  const ishyperlink = text.startsWith('!')

  context.reset.bg = bgcolorformode(terminalmode)
  setuplogitem(!!active, 0, y, context)
  context.active.bottomedge = edge.bottom

  const centertext = hascenter(painttext)
  if (ispresent(centertext)) {
    const widthmax = edge.width - 3
    const measure = tokenizeandmeasuretextformat(centertext, widthmax, 3)
    const contentmax = measure?.measuredwidth ?? 1
    const padding = clamp(
      Math.floor(widthmax * 0.5 - contentmax * 0.5),
      0,
      widthmax,
    )
    tokenizeandwritetextformat(
      `${' '.repeat(padding)}$WHITE${centertext}`,
      context,
      true,
    )
  } else {
    tokenizeandwritetextformat(ishyperlink ? '' : painttext, context, true)
  }

  if (!ishyperlink) {
    return null
  }

  const parsed = parsezedlinkline(text)
  if (!parsed) {
    return null
  }

  const { linktype, words } = resolvelinktypeandwords(parsed.words)

  const surface: LinkSurface = {
    layout: 'terminal',
    active: !!active,
    label: maskbroadcastsecrets(parsed.label),
    words,
    chip: parsed.chip,
    modemprefix: parsed.modemprefix,
    row: y,
    striperow: y,
    sidebar: false,
    context,
    sendmessage: cc.sendmessage,
    sendclose: () => {},
  }

  return <LinkRouter linktype={linktype} surface={surface} />
}

export function TapeTerminalActiveItem({
  active,
  text,
  y,
}: TapeTerminalItemProps) {
  return <TerminalItem active={active} text={text} y={y} />
}
