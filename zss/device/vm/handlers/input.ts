import type { DEVICE } from 'zss/device'
import type { MESSAGE } from 'zss/device/types'
import { handlelocal } from 'zss/device/vm/handlers/auth'
import { lastinputtime } from 'zss/device/vm/state'
import { INPUT } from 'zss/gadget/data/types'
import { isarray } from 'zss/mapping/types'
import { memoryreadflags } from 'zss/memory/bookoperations'
import {
  memoryislocalplayerid,
  memoryreadplayeractive,
} from 'zss/memory/playermanagement'
import { memoryreadmainbook } from 'zss/memory/session'

export function handleinput(vm: DEVICE, message: MESSAGE): void {
  const islocal = memoryislocalplayerid(message.player)
  if (islocal && !memoryreadplayeractive(message.player)) {
    handlelocal(vm, message)
  }
  if (!islocal || memoryreadplayeractive(message.player)) {
    lastinputtime[message.player] = Date.now()
    const flags = memoryreadflags(memoryreadmainbook(), message.player)
    const [input = INPUT.NONE, mods = 0] = message.data ?? [INPUT.NONE, 0]
    if (!isarray(flags.inputqueue)) {
      flags.inputqueue = []
    }
    if (input !== INPUT.NONE) {
      flags.inputqueue.push([input, mods])
    }
  }
}
