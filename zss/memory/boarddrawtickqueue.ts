import { createsid } from 'zss/mapping/guid'
import { MAYBE, ispresent } from 'zss/mapping/types'

import { memoryreadidorindex } from './boardaccess'
import { BOARD, BOARD_ELEMENT } from './types'

export const DRAW_LABEL = 'drawdisplay'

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
  // memorydraindrawpending checks for :drawdisplay so this stays compiler-free.
  if (!element.kinddata?.code && !element.code) {
    return
  }
  const id = memoryelementdrawreadid(element)
  if (!ispresent(board.drawpendingids)) {
    board.drawpendingids = new Set()
  }
  board.drawpendingids.add(id)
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
