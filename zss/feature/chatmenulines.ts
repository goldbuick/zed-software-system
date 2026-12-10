import {
  CHAT_KIND,
  type BRIDGE_CHAT_START_OBJECT,
} from 'zss/device/bridge/chattypes'
import {
  zssheaderlines,
  zsstextline,
  zsstexttablelines,
  zsszedlinkline,
} from 'zss/feature/zsstextui'

/** Slot row for the #chat menu. Same public fields as a connector status. */
export type CHAT_MENU_SLOT = {
  kind: CHAT_KIND
  connected: boolean
  routekey: string
  phase?: string
  detail?: string
  canspeak: boolean
}

const CHAT_START_HINT: Record<CHAT_KIND, string> = {
  [CHAT_KIND.TWITCH]: '#chat <channel>',
  [CHAT_KIND.RSS]: '#chat start rss <routekey> <feedurl>',
  [CHAT_KIND.MASTODON]:
    '#chat start mastodon <routekey> <instance> <account>',
  [CHAT_KIND.BLUESKY]: '#chat start bluesky <routekey> <handle>',
}

function slotstate(slot: CHAT_MENU_SLOT): string {
  if (!slot.connected) {
    return 'idle'
  }
  const parts = ['connected']
  if (slot.routekey) {
    parts.push(slot.routekey)
  }
  if (slot.phase) {
    parts.push(slot.phase)
  }
  if (slot.detail && slot.detail !== slot.routekey) {
    parts.push(slot.detail)
  }
  return `$green${parts.join(' ')}`
}

/** Tape lines for the #chat menu. Prints kind and routekey only for profiles. */
export function buildchatmenulines(
  slots: CHAT_MENU_SLOT[],
  profiles: Record<string, BRIDGE_CHAT_START_OBJECT>,
): string[] {
  const lines: string[] = [
    ...zssheaderlines('CHAT'),
    ...zsstexttablelines(
      slots.map((slot) => [slot.kind, slotstate(slot)]),
      ['kind', 'state'],
    ),
  ]
  let twitchcanspeak = false
  for (let i = 0; i < slots.length; ++i) {
    const slot = slots[i]
    if (slot.kind === CHAT_KIND.TWITCH && slot.canspeak) {
      twitchcanspeak = true
    }
    if (!slot.connected) {
      continue
    }
    lines.push(zsszedlinkline(`chat stop ${slot.kind}`, 'Stop'))
  }

  const names = Object.keys(profiles).sort()
  if (names.length > 0) {
    lines.push(zsstextline('saved profiles'))
    for (let i = 0; i < names.length; ++i) {
      const name = names[i]
      const profile = profiles[name]
      lines.push(`${profile.kind} ${profile.routekey}`)
      lines.push(zsszedlinkline(`chat start ${profile.kind} @${name}`, 'Start'))
      lines.push(zsszedlinkline(`chat profile delete ${name}`, 'Delete'))
    }
  }

  lines.push(zsstextline('type these'))
  for (let i = 0; i < slots.length; ++i) {
    const slot = slots[i]
    if (slot.connected) {
      continue
    }
    lines.push(`$green${CHAT_START_HINT[slot.kind]}`)
  }
  lines.push('$green#chat profile save <name> <kind> ...')
  if (twitchcanspeak) {
    lines.push('$green#chat say <text>')
  }
  return lines
}
