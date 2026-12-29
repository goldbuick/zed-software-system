import type { DEVICE } from 'zss/device'
import { workstatus } from 'zss/device/api'
import { doasync } from 'zss/device/doasync'
import { SOFTWARE } from 'zss/device/session'
import type { MESSAGE } from 'zss/device/types'
import {
  writezztcontentlinks,
  writezztcontentwait,
} from 'zss/device/vm/helpers'
import { brickproxiedurl } from 'zss/feature/brickurl'
import { parsewebfile } from 'zss/feature/parse/file'
import {
  MOSTLY_ZZT_META,
  MUSEUMOFZZT_URL_BASE,
  museumofzztrandom,
  museumofzztsearch,
} from 'zss/feature/url'
import { isarray } from 'zss/mapping/types'

async function museumofzztdownload(
  player: string,
  content: string,
): Promise<void> {
  workstatus(SOFTWARE, player, 'zzt fetch')
  const target = `${MUSEUMOFZZT_URL_BASE}/zgames/${content}`
  const response = await fetch(brickproxiedurl(target))
  const zipdata = await response.arrayBuffer()
  const file = new File([zipdata], content)
  await parsewebfile(player, file)
}

export function handlezztsearch(vm: DEVICE, message: MESSAGE): void {
  doasync(vm, message.player, async () => {
    if (!isarray(message.data)) {
      return
    }
    const [field, text] = message.data as [string, string]
    let offset = 0
    const result: MOSTLY_ZZT_META[] = []
    while (result.length < 256) {
      writezztcontentwait(message.player)
      const list = await museumofzztsearch(field, text, offset)
      offset += list.length
      result.push(...list)
      if (list.length < 25) {
        break
      }
    }
    writezztcontentlinks(result, message.player)
  })
}

export function handlezztrandom(vm: DEVICE, message: MESSAGE): void {
  doasync(vm, message.player, async () => {
    writezztcontentwait(message.player)
    const list = await museumofzztrandom()
    writezztcontentlinks(list, message.player)
  })
}

export function handlezztbridge(vm: DEVICE, message: MESSAGE): void {
  doasync(vm, message.player, async () => {
    if (isarray(message.data)) {
      const [filename] = message.data
      await museumofzztdownload(message.player, filename)
    }
  })
}
