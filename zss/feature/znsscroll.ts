/** Gadget scroll chip + modem targets for the ZNS content manager. */

export const ZNS_SCROLL_CHIP = 'znsscroll'
export const ZNS_SCROLL_SCROLLNAME = 'zns'
export const ZNS_SCROLL_EMAIL_TARGET = 'znsemail'
export const ZNS_SCROLL_NAMESPACE_TARGET = 'znsnamespace'

export type ZNS_SCROLL_LIST_ROW = {
  key: string
  value?: string
  metadata?: { kind?: string; updatedAt?: number }
}

export type ZNS_SCROLL_SESSION = {
  email: string
  token: string
  namespace: string
}

export type ZNS_SCROLL_PAYLOAD = {
  session?: ZNS_SCROLL_SESSION
  pendingemail?: string
  pendingnamespace?: string
  list?: ZNS_SCROLL_LIST_ROW[]
}
