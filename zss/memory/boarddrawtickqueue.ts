import { compilescript } from 'zss/feature/lang/langcompileclient'
import { createsid } from 'zss/mapping/guid'
import { MAYBE, ispresent } from 'zss/mapping/types'
import { NAME } from 'zss/words/types'

import { memoryreadidorindex } from './boardaccess'
import { BOARD, BOARD_ELEMENT } from './types'

export const DRAW_LABEL = 'drawdisplay'

const LABELHASCACHE: Record<string, boolean> = {}

export function memorycodehaslabel(code: string, label: string) {
  const nlabel = NAME(label)
  const key = `${nlabel}:${code}`
  if (ispresent(LABELHASCACHE[key])) {
    return LABELHASCACHE[key]
  }
  const labels = compilescript('labelpass', code).labels ?? {}
  const result = ispresent(labels[nlabel])
  LABELHASCACHE[key] = result
  return result
}

export function memorycodehasdrawdisplay(code: string) {
  return memorycodehaslabel(code, DRAW_LABEL)
}

export function memoryelementdrawreadid(element: BOARD_ELEMENT) {
  return element.id ?? `${memoryreadidorindex(element) ?? createsid()}`
}

export function memoryqueuedrawdisplay(
  board: MAYBE<BOARD>,
  element: MAYBE<BOARD_ELEMENT>,
) {
  if (!ispresent(board) || !ispresent(element)) {
    return
  }
  // Caller must have resolved kinddata (memoryreadelementkind) before queue.
  const code = `${element.kinddata?.code ?? ''}\n${element.code ?? ''}`
  if (!code || !memorycodehasdrawdisplay(code)) {
    return
  }
  const id = memoryelementdrawreadid(element)
  if (!ispresent(board.drawqueue)) {
    board.drawqueue = []
  }
  board.drawqueue.push(id)
}

export function memorynextdrawdisplay(board: MAYBE<BOARD>) {
  if (!ispresent(board) || !ispresent(board.drawqueue)) {
    return undefined
  }
  return board.drawqueue.shift()
}

export function memorycleardrawdisplay(board: MAYBE<BOARD>) {
  if (!ispresent(board)) {
    return
  }
  board.drawqueue = []
}

export function memoryqueueobjecttick(
  board: MAYBE<BOARD>,
  element: MAYBE<BOARD_ELEMENT>,
) {
  if (!ispresent(board) || !ispresent(element?.id)) {
    return
  }
  if (!ispresent(board.tickqueue)) {
    board.tickqueue = []
  }
  board.tickqueue.push(element.id)
}

export function memorynextobjecttick(board: MAYBE<BOARD>) {
  if (!ispresent(board) || !ispresent(board.tickqueue)) {
    return undefined
  }
  return board.tickqueue.shift()
}

export function memorycleartickqueue(board: MAYBE<BOARD>) {
  if (!ispresent(board)) {
    return
  }
  board.tickqueue = []
}
