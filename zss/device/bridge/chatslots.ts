import type { CHAT_CONNECTOR } from 'zss/device/bridge/chatconnector'
import { ALL_CHAT_KINDS, type CHAT_KIND } from 'zss/device/bridge/chattypes'
import { ispresent } from 'zss/mapping/types'

const chatslots = new Map<CHAT_KIND, CHAT_CONNECTOR>()

export type CHAT_SLOT_STATUS = {
  kind: CHAT_KIND
  connected: boolean
  routekey: string
  phase?: string
  detail?: string
  username?: string
  canspeak: boolean
}

export function chatslotget(kind: CHAT_KIND) {
  return chatslots.get(kind)
}

export function chatslotset(kind: CHAT_KIND, connector: CHAT_CONNECTOR) {
  chatslots.set(kind, connector)
}

export function chatslotdelete(kind: CHAT_KIND) {
  chatslots.delete(kind)
}

/** Sync snapshot of every chat kind. Idle kinds are included. No secrets. */
export function readchatslotstatus(): CHAT_SLOT_STATUS[] {
  const rows: CHAT_SLOT_STATUS[] = []
  for (let i = 0; i < ALL_CHAT_KINDS.length; ++i) {
    const kind = ALL_CHAT_KINDS[i]
    const slot = chatslots.get(kind)
    if (!ispresent(slot)) {
      rows.push({
        kind,
        connected: false,
        routekey: '',
        canspeak: false,
      })
      continue
    }
    const status = slot.describestatus()
    rows.push({
      kind: status.kind,
      connected: status.connected,
      routekey: status.routekey,
      phase: status.phase,
      detail: status.detail,
      username: status.username,
      canspeak: slot.canspeak?.() === true,
    })
  }
  return rows
}
