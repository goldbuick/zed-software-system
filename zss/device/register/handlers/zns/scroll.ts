import type { DEVICE } from 'zss/device'
import { apitoast, vmznsscroll } from 'zss/device/api'
import { doasync } from 'zss/device/doasync'
import { modemreadtextsync } from 'zss/device/modem'
import { registerreadplayer } from 'zss/device/registerplayer'
import type { MESSAGE } from 'zss/device/types'
import {
  storagereadznsemail,
  storagereadznsnamespace,
  storagereadznssession,
  storagereadznstoken,
} from 'zss/feature/storage'
import {
  znslist,
  znslogin,
  znspersistlogin,
} from 'zss/feature/url'
import {
  ZNS_SCROLL_CHIP,
  ZNS_SCROLL_EMAIL_TARGET,
  ZNS_SCROLL_NAMESPACE_TARGET,
  type ZNS_SCROLL_LIST_ROW,
  type ZNS_SCROLL_PAYLOAD,
} from 'zss/feature/znsscroll'
import { paneladdress } from 'zss/gadget/data/types'
import { isarray } from 'zss/mapping/types'
import { isemail } from 'zss/mapping/validate'

async function buildznsscrollpayload(): Promise<ZNS_SCROLL_PAYLOAD> {
  const session = await storagereadznssession()
  if (session?.email && session.token && session.namespace) {
    const result = await znslist(session.email, session.token)
    const list: ZNS_SCROLL_LIST_ROW[] =
      result.success && isarray(result.list)
        ? (result.list as ZNS_SCROLL_LIST_ROW[])
        : []
    return {
      session: {
        email: session.email,
        token: session.token,
        namespace: session.namespace,
      },
      list,
    }
  }
  const email = await storagereadznsemail()
  const token = await storagereadznstoken()
  const namespace = await storagereadznsnamespace()
  if (email && token && namespace) {
    const result = await znslist(email, token)
    const list: ZNS_SCROLL_LIST_ROW[] =
      result.success && isarray(result.list)
        ? (result.list as ZNS_SCROLL_LIST_ROW[])
        : []
    return {
      session: { email, token, namespace },
      list,
    }
  }
  if (email) {
    return {
      pendingemail: email,
      pendingnamespace: namespace || undefined,
    }
  }
  return {}
}

export function handleznsscroll(device: DEVICE, message: MESSAGE): void {
  doasync(device, message.player, async () => {
    const payload = await buildznsscrollpayload()
    vmznsscroll(device, registerreadplayer(), payload)
  })
}

export function handleznssendlogin(device: DEVICE, message: MESSAGE): void {
  doasync(device, message.player, async () => {
    const player = registerreadplayer()
    const email = modemreadtextsync(
      paneladdress(ZNS_SCROLL_CHIP, ZNS_SCROLL_EMAIL_TARGET),
    ).trim()
    const namespace = modemreadtextsync(
      paneladdress(ZNS_SCROLL_CHIP, ZNS_SCROLL_NAMESPACE_TARGET),
    ).trim()
    if (!isemail(email) || !namespace) {
      apitoast(device, player, 'enter email and namespace first')
      return
    }
    const result = await znslogin(email, namespace)
    if (!result.success) {
      apitoast(
        device,
        player,
        `zns login failed: ${result.message ?? 'unknown error'}`,
      )
      return
    }
    await znspersistlogin(email, namespace)
    apitoast(device, player, 'check your email for magic link / QR')
    const payload = await buildznsscrollpayload()
    vmznsscroll(device, player, payload)
  })
}
