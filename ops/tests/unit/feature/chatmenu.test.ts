import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  CHAT_KIND,
  type BRIDGE_CHAT_START_OBJECT,
} from 'zss/feature/chat/chattypes'
import {
  buildchatmenulines,
  type CHAT_MENU_SLOT,
} from 'zss/feature/chat/chatmenulines'

const TOKEN = 'oauth-super-secret-token'
const APP_PASSWORD = 'bsky-app-password-secret'
const FEED_SECRET = 'https://secret.example/feed.xml'

function idleslots(): CHAT_MENU_SLOT[] {
  return [
    { kind: CHAT_KIND.TWITCH, connected: false, routekey: '', canspeak: false },
    { kind: CHAT_KIND.RSS, connected: false, routekey: '', canspeak: false },
    {
      kind: CHAT_KIND.MASTODON,
      connected: false,
      routekey: '',
      canspeak: false,
    },
    {
      kind: CHAT_KIND.BLUESKY,
      connected: false,
      routekey: '',
      canspeak: false,
    },
  ]
}

describe('chat menu lines', () => {
  it('shows start hints for idle slots and hides secrets', () => {
    const profiles: Record<string, BRIDGE_CHAT_START_OBJECT> = {
      night: {
        kind: CHAT_KIND.TWITCH,
        routekey: 'zedcafe',
        twitchtoken: TOKEN,
        feedurl: FEED_SECRET,
        blueskyapppassword: APP_PASSWORD,
      },
    }
    const text = buildchatmenulines(idleslots(), profiles).join('\n')
    expect(text).toContain('idle')
    expect(text).toContain('#chat <channel>')
    expect(text).toContain('#chat start rss <routekey> <feedurl>')
    expect(text).toContain(
      '#chat start mastodon <routekey> <instance> <account>',
    )
    expect(text).toContain('#chat start bluesky <routekey> <handle>')
    expect(text).toContain('#chat profile save <name> <kind> ...')
    expect(text).toContain('chat start twitch @night')
    expect(text).toContain('chat profile delete night')
    expect(text).toContain('twitch zedcafe')
    expect(text).not.toContain('chat stop')
    expect(text).not.toContain('#chat say')
    expect(text).not.toContain(TOKEN)
    expect(text).not.toContain(APP_PASSWORD)
    expect(text).not.toContain(FEED_SECRET)
    expect(text).not.toContain('twitchtoken')
    expect(text).not.toContain('blueskyapppassword')
  })

  it('shows a stop link for a connected twitch slot and no token field', () => {
    const slots = idleslots()
    slots[0] = {
      kind: CHAT_KIND.TWITCH,
      connected: true,
      routekey: 'zedcafe',
      phase: 'ready',
      detail: 'zedcafe',
      canspeak: true,
    }
    const profiles: Record<string, BRIDGE_CHAT_START_OBJECT> = {
      night: {
        kind: CHAT_KIND.TWITCH,
        routekey: 'zedcafe',
        twitchtoken: TOKEN,
      },
    }
    const text = buildchatmenulines(slots, profiles).join('\n')
    expect(text).toContain('connected zedcafe ready')
    expect(text).toContain('chat stop twitch')
    expect(text).toContain('#chat say <text>')
    expect(text).not.toContain('#chat <channel>')
    expect(text).not.toContain(TOKEN)
    expect(text).not.toContain('twitchtoken')
  })
})

describe('multiplayer chat CLI', () => {
  it('opens the chat menu and does not register bridge', () => {
    const src = readFileSync(
      join(process.cwd(), 'zss/firmware/cli/commands/multiplayer.ts'),
      'utf8',
    )
    expect(src).toContain('showchatmenu(player)')
    expect(src).not.toContain(".command(\n      'bridge'")
    expect(src).not.toContain('bridgestatus')
    expect(src).not.toContain('BRIDGE_SUBCOMMANDS')
  })
})
