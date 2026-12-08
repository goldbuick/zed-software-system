import type { DEVICE } from 'zss/device'
import {
  apitoast,
  registerznsscroll,
  registerznssendlogin,
  vmpublish,
} from 'zss/device/api'
import { doasync } from 'zss/device/doasync'
import type { MESSAGE } from 'zss/device/types'
import { SOFTWARE } from 'zss/device/session'
import type { ZNS_SCROLL_PAYLOAD } from 'zss/feature/znsscroll'
import {
  znsdelete,
  znsnormalizepathkey,
  znspersistlogout,
  znsread,
} from 'zss/feature/url'
import { isarray, ispresent, isstring } from 'zss/mapping/types'
import { memoryensuremainbook } from 'zss/memory/books'
import {
  memoryreadcodepage,
  memorywritecodepage,
} from 'zss/memory/bookoperations'
import {
  memorycreatecodepage,
  memoryreadcodepagename,
} from 'zss/memory/codepageoperations'
import {
  memorycacheznspublishbook,
  memoryclearznspublishbook,
  memoryfindlocalcodepageforkey,
  memorymainbookmatchesznkey,
  memoryreadznsscrollpayload,
  memoryznsscroll,
  memoryznsscrolldelprompt,
} from 'zss/memory/znsscroll'
import {
  memoryreadbooklist,
  memoryreadfirstcontentbook,
  memoryreadmainbook,
} from 'zss/memory/session'
import { NAME } from 'zss/words/types'

function readstringarg(message: MESSAGE): string | undefined {
  if (isarray(message.data)) {
    const first = (message.data as unknown[])[0]
    if (isstring(first)) {
      return first
    }
  } else if (isstring(message.data)) {
    return message.data
  }
  return undefined
}

function refreshznsscroll(vm: DEVICE, player: string): void {
  registerznsscroll(vm, player)
}

export function handleznsscroll(vm: DEVICE, message: MESSAGE): void {
  const mainbook = memoryensuremainbook()
  if (!ispresent(mainbook)) {
    apitoast(vm, message.player, 'gadget scroll: need main book')
    return
  }
  if (!message.data || typeof message.data !== 'object') {
    return
  }
  const payload = message.data as ZNS_SCROLL_PAYLOAD
  memoryznsscroll(message.player, payload)
}

export function handleznsscrollpanel(
  vm: DEVICE,
  message: MESSAGE,
  path: string,
): void {
  const player = message.player
  switch (NAME(path)) {
    case 'znssendlogin':
      registerznssendlogin(vm, player)
      break
    case 'znsrestart':
      doasync(vm, player, async () => {
        await znspersistlogout()
        memoryclearznspublishbook(player)
        apitoast(vm, player, 'zns restarted')
        refreshznsscroll(vm, player)
      })
      break
    case 'znsrefresh':
      memoryclearznspublishbook(player)
      refreshznsscroll(vm, player)
      break
    case 'znsback':
      memoryclearznspublishbook(player)
      {
        const cached = memoryreadznsscrollpayload(player)
        if (cached) {
          memoryznsscroll(player, cached)
        } else {
          refreshznsscroll(vm, player)
        }
      }
      break
    case 'znsimport': {
      const key = readstringarg(message)
      if (!key) {
        return
      }
      doasync(vm, player, async () => {
        const cached = memoryreadznsscrollpayload(player)
        const session = cached?.session
        if (!session?.token) {
          apitoast(vm, player, 'zns: not logged in')
          return
        }
        const row = await znsread(session.namespace, key)
        const text = row.value ?? ''
        if (!text.trim()) {
          apitoast(vm, player, `zns code not found: ${key}`)
          return
        }
        const contentbook = memoryreadfirstcontentbook()
        if (!ispresent(contentbook)) {
          apitoast(vm, player, 'no content book to import into')
          return
        }
        const codepage = memorycreatecodepage(text, {})
        memorywritecodepage(contentbook, codepage)
        const name = memoryreadcodepagename(codepage)
        apitoast(vm, player, `imported $green${name} from zns [code] ${key}`)
      })
      break
    }
    case 'znsrepublishcode': {
      const key = readstringarg(message)
      if (!key) {
        return
      }
      const cached = memoryreadznsscrollpayload(player)
      const session = cached?.session
      if (!session?.token) {
        apitoast(vm, player, 'zns: not logged in')
        return
      }
      const page = memoryfindlocalcodepageforkey(key)
      if (!ispresent(page)) {
        apitoast(vm, player, `zns: no local page for ${key}`)
        return
      }
      vmpublish(
        SOFTWARE,
        player,
        'zns-code',
        session.email,
        session.token,
        key,
        page.code,
      )
      apitoast(vm, player, `republishing ${key}`)
      refreshznsscroll(vm, player)
      break
    }
    case 'znsrepublishbytes': {
      const key = readstringarg(message)
      if (!key) {
        return
      }
      const cached = memoryreadznsscrollpayload(player)
      const session = cached?.session
      if (!session?.token) {
        apitoast(vm, player, 'zns: not logged in')
        return
      }
      if (!memorymainbookmatchesznkey(key)) {
        apitoast(vm, player, `zns: main book does not match ${key}`)
        return
      }
      vmpublish(
        SOFTWARE,
        player,
        'zns-bytes',
        session.email,
        session.token,
        key,
      )
      apitoast(vm, player, `republishing ${key}`)
      refreshznsscroll(vm, player)
      break
    }
    case 'znspublishbytes': {
      const cached = memoryreadznsscrollpayload(player)
      const session = cached?.session
      if (!session?.token) {
        apitoast(vm, player, 'zns: not logged in')
        return
      }
      const mainbook = memoryreadmainbook()
      if (!ispresent(mainbook)) {
        apitoast(vm, player, 'zns: main book not found')
        return
      }
      const znskey = znsnormalizepathkey(mainbook.name)
      if (!znskey) {
        apitoast(vm, player, 'zns: invalid key for bytes')
        return
      }
      vmpublish(
        SOFTWARE,
        player,
        'zns-bytes',
        session.email,
        session.token,
        znskey,
      )
      apitoast(vm, player, `publishing ${znskey}`)
      refreshznsscroll(vm, player)
      break
    }
    case 'znspublishbook': {
      const bookid = readstringarg(message)
      if (!bookid) {
        return
      }
      memorycacheznspublishbook(player, bookid)
      const cached = memoryreadznsscrollpayload(player)
      if (cached) {
        memoryznsscroll(player, cached)
      }
      break
    }
    case 'znspublishcode': {
      const pageid = readstringarg(message)
      if (!pageid) {
        return
      }
      const cached = memoryreadznsscrollpayload(player)
      const session = cached?.session
      if (!session?.token) {
        apitoast(vm, player, 'zns: not logged in')
        return
      }
      const page = memoryreadcodepage(memoryreadbooklist(), pageid)
      if (!ispresent(page)) {
        apitoast(vm, player, `zns: codepage not found`)
        return
      }
      const znskey = znsnormalizepathkey(memoryreadcodepagename(page))
      if (!znskey) {
        apitoast(vm, player, 'zns: invalid key for codepage')
        return
      }
      vmpublish(
        SOFTWARE,
        player,
        'zns-code',
        session.email,
        session.token,
        znskey,
        page.code,
      )
      apitoast(vm, player, `publishing ${znskey}`)
      memoryclearznspublishbook(player)
      refreshznsscroll(vm, player)
      break
    }
    case 'znsdel': {
      const key = readstringarg(message)
      if (!key) {
        return
      }
      memoryznsscrolldelprompt(player, key)
      break
    }
    case 'znsdelconfirm': {
      const key = readstringarg(message)
      if (!key) {
        return
      }
      doasync(vm, player, async () => {
        const cached = memoryreadznsscrollpayload(player)
        const session = cached?.session
        if (!session?.token) {
          apitoast(vm, player, 'zns: not logged in')
          return
        }
        const result = await znsdelete(session.email, session.token, key)
        if (result.success) {
          apitoast(vm, player, `${key} has been deleted`)
        } else {
          apitoast(vm, player, `zns delete failed: ${key}`)
        }
        memoryclearznspublishbook(player)
        refreshznsscroll(vm, player)
      })
      break
    }
    case 'znsdelcancel': {
      const cached = memoryreadznsscrollpayload(player)
      if (cached) {
        memoryznsscroll(player, cached)
      } else {
        refreshznsscroll(vm, player)
      }
      break
    }
    default:
      break
  }
}
