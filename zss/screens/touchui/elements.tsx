import { useTape } from 'zss/gadget/data/zustandstores'
import { resettiles, writetile } from 'zss/gadget/tiles'
import { useWriteText } from 'zss/gadget/writetext'
import {
  WRITE_TEXT_CONTEXT,
  tokenizeandwritetextformat,
} from 'zss/words/textformat'
import { COLOR } from 'zss/words/types'

import { ActionRow } from './actionrow'
import { STICK_REGION, TOUCH_STICK_LAYOUT, readstickregions } from './layout'

type ElementsProps = {
  width: number
  height: number
  showactionrow?: boolean
  sticklayout?: TOUCH_STICK_LAYOUT
}

const FG = COLOR.WHITE
const BG = COLOR.DKPURPLE
/** Light shade behind the SHOOT stick pad. */
const SHOOT_PAD_CHAR = 176

function writeverticallabel(
  context: WRITE_TEXT_CONTEXT,
  region: STICK_REGION,
  text: string,
) {
  const starty =
    region.pady + Math.max(0, Math.floor((region.padrows - text.length) * 0.5))
  for (let i = 0; i < text.length; ++i) {
    context.x = region.labelx
    context.y = starty + i
    tokenizeandwritetextformat(`$white${text[i]}`, context, false)
  }
}

function fillshootpad(context: WRITE_TEXT_CONTEXT, region: STICK_REGION) {
  for (let y = 0; y < region.padrows; ++y) {
    for (let x = 0; x < region.padcols; ++x) {
      writetile(
        context,
        context.width,
        context.height,
        region.padx + x,
        region.pady + y,
        {
          char: SHOOT_PAD_CHAR,
          color: FG,
          bg: BG,
        },
      )
    }
  }
}

export function Elements({
  width,
  height,
  showactionrow = true,
  sticklayout = 'stacked',
}: ElementsProps) {
  const context = useWriteText()
  // Subscribe so ActionRow mode changes re-run this parent and clear tiles
  // before keys redraw (ActionRow-only re-renders left ghost glyphs).
  useTape((state) => state.editor.open)
  useTape((state) => state.terminal.open)
  resettiles(context, 32, FG, BG)

  const regions = readstickregions({
    dockcols: width,
    dockrows: height,
    sticklayout,
  })
  if (regions) {
    // Soft keyboard: skip shoot-pad dither (plain dock bg); keep labels.
    if (showactionrow) {
      fillshootpad(context, regions.shoot)
    }
    writeverticallabel(context, regions.shoot, 'SHOOT')
    writeverticallabel(context, regions.move, 'MOVE')
  }

  if (!showactionrow) {
    return null
  }

  return <ActionRow width={width} y={0} />
}
