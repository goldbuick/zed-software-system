import {
  apierror,
  apilog,
  bridgechatsay,
  bridgechatstart,
  bridgechatstop,
  bridgebroadcastmenu,
  bridgemediapipe,
  bridgestart,
  bridgestatus,
  bridgestreamstart,
  bridgestreamstop,
  bridgetab,
  vmadmin,
} from 'zss/device/api'
import { CHAT_KIND, normalizechatkind } from 'zss/device/bridge/chattypes'
import { doasync } from 'zss/device/doasync'
import { SOFTWARE } from 'zss/device/session'
import {
  buildchatstartforkind,
  resolvechatstartwords,
} from 'zss/feature/bridgechatcli'
import {
  bridgedeleteprofile,
  bridgereadallprofiles,
  bridgereadprofile,
  bridgewriteprofile,
} from 'zss/feature/bridgeprofiles'
import {
  listwhipendpointaliases,
  resolvewhipendpoint,
} from 'zss/feature/broadcast/webbroadcastwhipaliases'
import { FIRMWARE } from 'zss/firmware'
import {
  BRIDGE_SUBCOMMANDS,
  BROADCAST_HEAD_KEYWORDS,
  BROADCAST_ONOFF_KEYWORDS,
  BROADCAST_WHIP_ALIASES,
  CHAT_FEED_KINDS,
  CHAT_HEAD_KEYWORDS,
  CHAT_PROFILE_KEYWORDS,
} from 'zss/firmware/autocompleteconstants'
import { ispresent } from 'zss/mapping/types'
import { memoryreadplayerboard } from 'zss/memory/playermanagement'
import { memoryopensessionlistscroll } from 'zss/memory/sessionlist'
import { READ_CONTEXT, readargs } from 'zss/words/reader'
import { ARG_TYPE, NAME } from 'zss/words/types'

function chatusagebridge() {
  return (
    'usage: chat <twitch-channel> [twitchtoken=] | chat say <text> | chat start <kind> … | chat stop [kind] | chat profile … ' +
    '(kinds: twitch, rss, mastodon, bluesky). ' +
    'Start with @profilename to load a saved profile; add key=value to override. ' +
    'RSS/feeds use browser fetch—URLs must allow CORS.'
  )
}

function chatusageprofile() {
  return (
    'usage: chat profile (lists) | chat profile list | chat profile show <name> | chat profile delete <name> | ' +
    'chat profile save <name> <kind> … (same fields as chat start <kind> …)'
  )
}

export function registermultiplayercommands(fw: FIRMWARE): FIRMWARE {
  return fw
    .command('admin', ['admin scroll'], () => {
      vmadmin(SOFTWARE, READ_CONTEXT.elementfocus)
      return 0
    })
    .command(
      'joincode',
      [ARG_TYPE.MAYBE_NAME, 'multiplayer session (operator only)'],
      (_, words) => {
        const [maybehidden] = readargs(words, 0, [ARG_TYPE.MAYBE_NAME])
        const playerboard = memoryreadplayerboard(READ_CONTEXT.elementfocus)
        if (ispresent(playerboard)) {
          bridgestart(SOFTWARE, READ_CONTEXT.elementfocus, !!maybehidden)
        } else {
          apierror(
            SOFTWARE,
            READ_CONTEXT.elementfocus,
            'multiplayer',
            'need to have an active player on a board in order to start multiplayer',
          )
        }
        return 0
      },
    )
    .command(
      'jointab',
      [ARG_TYPE.MAYBE_NAME, 'new tab with the join url (operator only)'],
      (_, words) => {
        const [maybehidden] = readargs(words, 0, [ARG_TYPE.MAYBE_NAME])
        bridgetab(SOFTWARE, READ_CONTEXT.elementfocus, !!maybehidden)
        return 0
      },
    )
    .command(
      'sessions',
      ['list active multiplayer games for this book'],
      () => {
        memoryopensessionlistscroll(READ_CONTEXT.elementfocus)
        return 0
      },
    )
    .command(
      'chat',
      [ARG_TYPE.MAYBE_NAME, 'chat bridge: twitch / feeds (operator only)'],
      (_, words) => {
        const w = words.map((x) => String(x))
        const player = READ_CONTEXT.elementfocus
        if (w.length === 0 || !w[0]?.trim()) {
          apierror(SOFTWARE, player, 'bridge', chatusagebridge())
          return 0
        }
        const head = NAME(w[0])
        if (head === 'profile') {
          const sub = NAME(w[1] ?? '')
          const listprofiles = () => {
            doasync(SOFTWARE, player, async () => {
              const all = await bridgereadallprofiles()
              const names = Object.keys(all).sort()
              if (names.length === 0) {
                apilog(SOFTWARE, player, 'bridge profiles: (none)')
                return
              }
              apilog(SOFTWARE, player, `bridge profiles: ${names.join(', ')}`)
            })
          }
          if (sub === 'list' || !w[1]?.trim()) {
            listprofiles()
            return 0
          }
          if (sub === 'show') {
            const name = w[2]?.trim()
            if (!name) {
              apierror(SOFTWARE, player, 'bridge', chatusageprofile())
              return 0
            }
            doasync(SOFTWARE, player, async () => {
              const p = await bridgereadprofile(name)
              if (!p) {
                apierror(SOFTWARE, player, 'bridge', `unknown profile ${name}`)
                return
              }
              const redacted = { ...p }
              if (redacted.mastodontoken) {
                redacted.mastodontoken = '***'
              }
              if (redacted.twitchtoken) {
                redacted.twitchtoken = '***'
              }
              if (redacted.blueskyapppassword) {
                redacted.blueskyapppassword = '***'
              }
              apilog(
                SOFTWARE,
                player,
                `profile ${name}: ${JSON.stringify(redacted)}`,
              )
            })
            return 0
          }
          if (sub === 'delete') {
            const name = w[2]?.trim()
            if (!name) {
              apierror(SOFTWARE, player, 'bridge', chatusageprofile())
              return 0
            }
            doasync(SOFTWARE, player, async () => {
              const ok = await bridgedeleteprofile(name)
              if (!ok) {
                apierror(SOFTWARE, player, 'bridge', `unknown profile ${name}`)
                return
              }
              apilog(SOFTWARE, player, `deleted bridge profile ${name}`)
            })
            return 0
          }
          if (sub === 'save') {
            const name = w[2]?.trim()
            const kind = normalizechatkind(w[3] ?? '')
            if (!name || !kind) {
              apierror(SOFTWARE, player, 'bridge', chatusageprofile())
              return 0
            }
            const rest = w.slice(4)
            const built = buildchatstartforkind(kind, rest)
            if (!built) {
              apierror(
                SOFTWARE,
                player,
                'bridge',
                'could not parse profile fields (try key=value or positional args like chat start)',
              )
              return 0
            }
            doasync(SOFTWARE, player, async () => {
              await bridgewriteprofile(name, built)
              apilog(SOFTWARE, player, `saved bridge profile ${name} (${kind})`)
            })
            return 0
          }
          apierror(SOFTWARE, player, 'bridge', chatusageprofile())
          return 0
        }
        if (head === 'start') {
          const kind = normalizechatkind(w[1] ?? '')
          if (!kind) {
            apierror(
              SOFTWARE,
              player,
              'bridge',
              'chat start needs kind: twitch, rss, mastodon, bluesky',
            )
            return 0
          }
          const rest = w.slice(2)
          doasync(SOFTWARE, player, async () => {
            const profiles = await bridgereadallprofiles()
            const resolved = resolvechatstartwords(kind, rest, profiles)
            if (!resolved.ok) {
              apierror(SOFTWARE, player, 'bridge', resolved.reason)
              return
            }
            bridgechatstart(SOFTWARE, player, resolved.payload)
          })
          return 0
        }
        if (head === 'stop') {
          const kind = w[1]?.trim()
            ? normalizechatkind(w[1] ?? '')
            : CHAT_KIND.TWITCH
          if (!kind) {
            apierror(
              SOFTWARE,
              player,
              'bridge',
              'chat stop kind must be twitch, rss, mastodon, or bluesky',
            )
            return 0
          }
          bridgechatstop(SOFTWARE, player, kind)
          return 0
        }
        if (head === 'say') {
          bridgechatsay(SOFTWARE, player, w.slice(1).join(' '))
          return 0
        }
        const built = buildchatstartforkind(CHAT_KIND.TWITCH, w)
        if (!built) {
          apierror(SOFTWARE, player, 'bridge', chatusagebridge())
          return 0
        }
        bridgechatstart(SOFTWARE, player, built)
        return 0
      },
      {
        byposition: [[...CHAT_HEAD_KEYWORDS]],
        whenfirst: {
          start: [[], [...CHAT_FEED_KINDS]],
          stop: [[], [...CHAT_FEED_KINDS]],
          profile: [[], [...CHAT_PROFILE_KEYWORDS]],
        },
      },
    )
    .command(
      'bridge',
      [ARG_TYPE.MAYBE_NAME, 'bridge integrations (operator only)'],
      (_, words) => {
        const [sub] = readargs(words, 0, [ARG_TYPE.MAYBE_NAME])
        const s = sub ? NAME(String(sub)) : ''
        if (!s || s === 'status') {
          bridgestatus(SOFTWARE, READ_CONTEXT.elementfocus)
        } else {
          apierror(
            SOFTWARE,
            READ_CONTEXT.elementfocus,
            'bridge',
            'unknown bridge command (try: bridge status)',
          )
        }
        return 0
      },
      { byposition: [[...BRIDGE_SUBCOMMANDS]] },
    )
    .command(
      'broadcast',
      [
        ARG_TYPE.MAYBE_NAME,
        'mediapipe RTMP, whip, or IVS broadcast (operator only)',
      ],
      (_, words) => {
        const [first, endpoint, bearer] = readargs(words, 0, [
          ARG_TYPE.MAYBE_NAME,
          ARG_TYPE.MAYBE_NAME,
          ARG_TYPE.MAYBE_NAME,
        ])
        const player = READ_CONTEXT.elementfocus
        if (!first) {
          bridgebroadcastmenu(SOFTWARE, player)
          return 0
        }
        const head = NAME(String(first))
        if (head === 'stop') {
          bridgestreamstop(SOFTWARE, player)
          return 0
        }
        if (head === 'start') {
          bridgemediapipe(SOFTWARE, player, 'golive')
          return 0
        }
        if (head === 'status') {
          bridgestatus(SOFTWARE, player)
          return 0
        }
        if (head === 'enhanced' || head === 'dualformat') {
          const flag = NAME(String(endpoint ?? ''))
          if (flag !== 'on' && flag !== 'off') {
            apierror(
              SOFTWARE,
              player,
              'broadcast',
              `usage: #broadcast ${head} on|off`,
            )
            return 0
          }
          bridgemediapipe(SOFTWARE, player, 'encode', {
            [head]: flag === 'on',
          })
          return 0
        }
        if (head === 'crop') {
          const crop = Number(endpoint)
          if (!Number.isFinite(crop) || crop < 0 || crop > 1) {
            apierror(
              SOFTWARE,
              player,
              'broadcast',
              'usage: #broadcast crop <0..1>',
            )
            return 0
          }
          bridgemediapipe(SOFTWARE, player, 'encode', { cropoffsetx: crop })
          return 0
        }
        if (head === 'bitrate') {
          const kbps = Number(endpoint)
          if (!Number.isFinite(kbps) || kbps < 500 || kbps > 8000) {
            apierror(
              SOFTWARE,
              player,
              'broadcast',
              'usage: #broadcast bitrate <500..8000>',
            )
            return 0
          }
          bridgemediapipe(SOFTWARE, player, 'encode', {
            bitratek: Math.round(kbps),
          })
          return 0
        }
        if (head === 'fps') {
          const rate = Number(endpoint)
          if (!Number.isFinite(rate) || rate < 15 || rate > 60) {
            apierror(
              SOFTWARE,
              player,
              'broadcast',
              'usage: #broadcast fps <15..60>',
            )
            return 0
          }
          bridgemediapipe(SOFTWARE, player, 'encode', {
            fps: Math.round(rate),
          })
          return 0
        }
        if (head === 'twitch') {
          if (!endpoint) {
            apierror(
              SOFTWARE,
              player,
              'broadcast',
              'usage: #broadcast twitch <streamkey>',
            )
            return 0
          }
          bridgemediapipe(SOFTWARE, player, 'destset', {
            id: 'twitch',
            kind: 'twitch',
            label: 'Twitch',
            rtmpurl: 'rtmp://live.twitch.tv/app',
            streamkey: String(endpoint),
            enabled: true,
          })
          return 0
        }
        if (head === 'youtube' || head === 'tiktok') {
          if (!endpoint || !bearer) {
            apierror(
              SOFTWARE,
              player,
              'broadcast',
              `usage: #broadcast ${head} <rtmp-url> <streamkey>`,
            )
            return 0
          }
          bridgemediapipe(SOFTWARE, player, 'destset', {
            id: head,
            kind: head,
            label: head === 'youtube' ? 'YouTube' : 'TikTok',
            rtmpurl: String(endpoint),
            streamkey: String(bearer),
            enabled: true,
          })
          return 0
        }
        if (head === 'custom') {
          if (!endpoint || !bearer) {
            apierror(
              SOFTWARE,
              player,
              'broadcast',
              'usage: #broadcast custom <rtmp-url> <streamkey>',
            )
            return 0
          }
          bridgemediapipe(SOFTWARE, player, 'destset', {
            id: 'custom',
            kind: 'custom',
            label: 'Custom RTMP',
            rtmpurl: String(endpoint),
            streamkey: String(bearer),
            enabled: true,
          })
          return 0
        }
        if (head === 'ivs-ll') {
          if (endpoint) {
            bridgestreamstart(SOFTWARE, player, {
              kind: 'ivs-low-latency',
              streamKey: String(endpoint),
            })
          } else {
            apierror(
              SOFTWARE,
              player,
              'broadcast',
              'usage: broadcast ivs-ll <stream-key>',
            )
          }
          return 0
        }
        if (head === 'ivs-rt') {
          if (endpoint) {
            bridgestreamstart(SOFTWARE, player, {
              kind: 'ivs-whip',
              token: String(endpoint),
            })
          } else {
            apierror(
              SOFTWARE,
              player,
              'broadcast',
              'usage: broadcast ivs-rt <participant-token>',
            )
          }
          return 0
        }
        if (head === 'whip') {
          if (endpoint && bearer) {
            const resolved = resolvewhipendpoint(String(endpoint))
            if (!resolved) {
              apierror(
                SOFTWARE,
                player,
                'broadcast',
                `unknown whip endpoint; use a URL or alias: ${listwhipendpointaliases().join(', ')}`,
              )
            } else {
              bridgestreamstart(SOFTWARE, player, {
                kind: 'whip',
                endpoint: resolved,
                bearer: String(bearer),
              })
            }
          } else {
            apierror(
              SOFTWARE,
              player,
              'broadcast',
              `usage: broadcast whip <endpoint|${listwhipendpointaliases().join('|')}> <bearer>`,
            )
          }
          return 0
        }
        bridgestreamstart(SOFTWARE, player, String(first))
        return 0
      },
      {
        byposition: [[...BROADCAST_HEAD_KEYWORDS]],
        whenfirst: {
          whip: [[], [...BROADCAST_WHIP_ALIASES]],
          enhanced: [[...BROADCAST_ONOFF_KEYWORDS]],
          dualformat: [[...BROADCAST_ONOFF_KEYWORDS]],
        },
      },
    )
}
