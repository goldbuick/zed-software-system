import { memoryreadcodepage, memoryreadflag } from './bookoperations'
import { memoryreadcodepagedata } from './codepageoperations'
import { memoryreadbooklist, memoryreadmainbook } from './session'
import { CODE_PAGE_TYPE } from './types'

export function memoryreadplayerboard(player: string) {
  const mainbook = memoryreadmainbook()
  const address = memoryreadflag(mainbook, player, 'board') as string
  const codepage = memoryreadcodepage(
    memoryreadbooklist(),
    address,
    CODE_PAGE_TYPE.BOARD,
  )
  return memoryreadcodepagedata<CODE_PAGE_TYPE.BOARD>(codepage)
}
