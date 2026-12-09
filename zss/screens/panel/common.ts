import { createContext } from 'react'
import { MAYBE, ispresent } from 'zss/mapping/types'
import { WRITE_TEXT_CONTEXT } from 'zss/words/textformat'
import { WORD } from 'zss/words/types'

import { rowlabelcolor } from './activerow'

export type PanelItemProps = {
  sidebar: boolean
  player: string
  chip: string
  row?: number
  active: boolean
  label: string
  args: WORD[]
  context: WRITE_TEXT_CONTEXT
}

type ScrollContextState = {
  sendmessage: (chip: string, target: string, data: any[]) => void
  sendclose: () => void
  didclose: () => void
  setcursor: (index: number) => void
  /** When set (split sidebar strips), panel links speak as this player. */
  player?: string
}

export const ScrollContext = createContext<ScrollContextState>({
  sendmessage() {},
  sendclose() {},
  didclose() {},
  setcursor() {},
})

export const theme = {
  input: {
    color: '$white',
    active: '$yellow',
  },
}

export function inputcolor(active: boolean) {
  return rowlabelcolor(active)
}

export function strsplice(
  source: string,
  index: number,
  removecount = 0,
  insert = '',
) {
  return `${source.substring(0, index)}${insert}${source.substring(
    index + removecount,
  )}`
}

export function setuppanelitem(
  sidebar: boolean,
  y: MAYBE<number>,
  context: WRITE_TEXT_CONTEXT,
) {
  if (ispresent(y)) {
    context.x = sidebar ? 1 : 0
    context.y = y
    context.disablewrap = true
  }
}
