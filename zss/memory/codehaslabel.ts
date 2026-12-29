import { compilescript } from 'zss/feature/lang/langcompileclient'
import { ispresent } from 'zss/mapping/types'
import { NAME } from 'zss/words/types'

import { DRAW_LABEL } from './boarddrawtickqueue'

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
