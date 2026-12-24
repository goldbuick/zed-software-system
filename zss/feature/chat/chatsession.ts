import { apierror, apilog, vmloader } from 'zss/device/api'
import type { DEVICELIKE } from 'zss/device/types'
import { formatchatmessagebody } from 'zss/device/vm/chatmessageformat'
import { rememberchatstartsecrets } from 'zss/feature/broadcast/broadcastsecrets'
import { createblueskyfeedconnector } from 'zss/feature/chat/blueskyfeedconnector'
import {
  chatpresenceclear,
  chatpresenceformat,
  chatpresencemarkemit,
  chatpresenceshouldemit,
  chatpresencetouch,
} from 'zss/feature/chat/chatpresence'
import {
  chatslotdelete,
  chatslotget,
  chatslotset,
} from 'zss/feature/chat/chatslots'
import {
  CHAT_KIND,
  normalizechatkind,
  parsechatstartpayload,
} from 'zss/feature/chat/chattypes'
import { createmastodonfeedconnector } from 'zss/feature/chat/mastodonfeedconnector'
import { createrssfeedconnector } from 'zss/feature/chat/rssfeedconnector'
import {
  type TWITCH_CHAT_HANDLERS,
  createtwitchchatconnector,
} from 'zss/feature/chat/twitchchatconnector'
import { settwitchchatlive } from 'zss/feature/chat/twitchchatstate'
import { chattextcontainsslur } from 'zss/feature/slurfilter'
import { ispresent, isstring } from 'zss/mapping/types'
import { recordChatMessage } from 'zss/perf/chatmessagestats'

function emitchatroster(
  device: DEVICELIKE,
  player: string,
  routekey: string,
  force: boolean,
) {
  const nowms = Date.now()
  if (!force && !chatpresenceshouldemit(routekey, nowms)) {
    return
  }
  const body = chatpresenceformat(routekey, nowms)
  chatpresencemarkemit(routekey, nowms)
  vmloader(device, player, undefined, 'text', `chat:roster:${routekey}`, body)
}

function pushchatline(
  device: DEVICELIKE,
  player: string,
  kind: CHAT_KIND,
  routekey: string,
  mode: 'message' | 'action',
  user: string,
  text: string,
) {
  if (chattextcontainsslur(text)) {
    return
  }
  recordChatMessage(kind)
  const prefix = mode === 'action' ? 'chat:action' : 'chat:message'
  vmloader(
    device,
    player,
    undefined,
    'text',
    `${prefix}:${routekey}`,
    formatchatmessagebody(user, '', text),
  )
  chatpresencetouch(routekey, user, Date.now())
  emitchatroster(device, player, routekey, false)
}

function makechathandlers(
  device: DEVICELIKE,
  player: string,
  kind: CHAT_KIND,
): TWITCH_CHAT_HANDLERS {
  return {
    onconnect: (routekey) => {
      apilog(
        device,
        player,
        kind === CHAT_KIND.TWITCH
          ? 'twitch chat socket open'
          : 'chat connected',
      )
      vmloader(
        device,
        player,
        undefined,
        'text',
        `chat:connect:${routekey}`,
        '',
      )
    },
    ondisconnect: (routekey) => {
      apilog(
        device,
        player,
        kind === CHAT_KIND.TWITCH
          ? 'twitch chat socket closed'
          : 'chat disconnected',
      )
      chatpresenceclear(routekey)
      vmloader(
        device,
        player,
        undefined,
        'text',
        `chat:disconnect:${routekey}`,
        '',
      )
      emitchatroster(device, player, routekey, true)
    },
    onmessage: (routekey, mode, user, text) =>
      pushchatline(device, player, kind, routekey, mode, user, text),
    onnotice: (msg) => apilog(device, player, msg),
    onerror: (msg) => apierror(device, player, 'bridge', msg),
  }
}

function feedpollintervalms(sec: number | undefined) {
  const s =
    typeof sec === 'number' && Number.isFinite(sec) && sec > 0 ? sec : 120
  return Math.max(30_000, Math.min(3_600_000, Math.floor(s * 1000)))
}

const TWITCH_SAY_MAX = 500

function twitchsayrejectreason(text: string): string {
  if (!text) {
    return 'chat say needs text'
  }
  if (text.length > TWITCH_SAY_MAX) {
    return 'chat say text is longer than 500 characters'
  }
  for (let i = 0; i < text.length; ++i) {
    const c = text.charCodeAt(i)
    if (c < 32 || c > 126) {
      return 'chat say text must be printable ascii'
    }
  }
  return ''
}

function twitchchatsay(device: DEVICELIKE, player: string, text: string) {
  const trimmed = text.trim()
  const reason = twitchsayrejectreason(trimmed)
  if (reason) {
    apierror(device, player, 'bridge', reason)
    return
  }
  const conn = chatslotget(CHAT_KIND.TWITCH)
  if (!ispresent(conn) || !conn.canspeak?.() || !conn.say) {
    apierror(
      device,
      player,
      'bridge',
      'twitch chat cannot speak without a token',
    )
    return
  }
  void conn.say(trimmed).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err)
    apierror(device, player, 'bridge', `twitch chat say failed: ${message}`)
  })
}

export function startchat(device: DEVICELIKE, player: string, data: unknown) {
  const parsed = parsechatstartpayload(data)
  if (!parsed) {
    apierror(
      device,
      player,
      'bridge',
      'invalid bridge chat start (need twitch channel string or { kind, routekey, … })',
    )
    return
  }
  rememberchatstartsecrets(parsed)
  const prev = chatslotget(parsed.kind)
  if (ispresent(prev)) {
    apilog(device, player, `replacing ${parsed.kind} chat connector`)
    prev.disconnect()
    chatslotdelete(parsed.kind)
    if (parsed.kind === CHAT_KIND.TWITCH) {
      settwitchchatlive(undefined)
    }
  }
  if (parsed.kind === CHAT_KIND.TWITCH) {
    const channel = parsed.channel?.trim() ?? parsed.routekey
    apilog(
      device,
      player,
      `twitch chat starting routekey=${parsed.routekey} channel=${channel}`,
    )
    const conn = createtwitchchatconnector(
      parsed.routekey,
      channel,
      makechathandlers(device, player, CHAT_KIND.TWITCH),
      parsed.twitchtoken,
    )
    chatslotset(CHAT_KIND.TWITCH, conn)
    settwitchchatlive(conn)
    return
  }
  if (parsed.kind === CHAT_KIND.RSS) {
    const feedurl = parsed.feedurl?.trim() ?? ''
    if (!feedurl) {
      apierror(
        device,
        player,
        'bridge',
        'rss needs feedurl (browser fetch; URL must allow CORS or be same-origin)',
      )
      return
    }
    let feedok = false
    try {
      new URL(feedurl)
      feedok = true
    } catch {
      feedok = false
    }
    if (!feedok) {
      apierror(device, player, 'bridge', 'rss feedurl is invalid')
      return
    }
    const pollms = feedpollintervalms(parsed.pollintervalsec)
    apilog(
      device,
      player,
      `rss feed starting routekey=${parsed.routekey} pollMs=${pollms}`,
    )
    chatslotset(
      CHAT_KIND.RSS,
      createrssfeedconnector({
        routekey: parsed.routekey,
        feedurl,
        pollintervalms: pollms,
        handlers: makechathandlers(device, player, CHAT_KIND.RSS),
      }),
    )
    return
  }
  if (parsed.kind === CHAT_KIND.MASTODON) {
    const instance = parsed.mastodoninstance?.trim() ?? ''
    const account = parsed.mastodonaccount?.trim() ?? ''
    const hashtag = parsed.mastodonhashtag?.trim() ?? ''
    if (!instance || (!account && !hashtag)) {
      apierror(
        device,
        player,
        'bridge',
        'mastodon needs mastodoninstance and mastodonaccount or mastodonhashtag',
      )
      return
    }
    const pollms = feedpollintervalms(parsed.pollintervalsec)
    apilog(
      device,
      player,
      `mastodon feed starting routekey=${parsed.routekey} pollMs=${pollms}`,
    )
    chatslotset(
      CHAT_KIND.MASTODON,
      createmastodonfeedconnector({
        routekey: parsed.routekey,
        instanceorigin: instance,
        hashtag,
        account,
        accesstoken: parsed.mastodontoken,
        pollintervalms: pollms,
        handlers: makechathandlers(device, player, CHAT_KIND.MASTODON),
      }),
    )
    return
  }
  if (parsed.kind === CHAT_KIND.BLUESKY) {
    const handle = parsed.blueskyhandle?.trim() ?? ''
    if (!handle) {
      apierror(device, player, 'bridge', 'bluesky needs blueskyhandle')
      return
    }
    const feeduri = parsed.blueskyfeeduri?.trim() ?? ''
    if (feeduri && !feeduri.startsWith('at://')) {
      apierror(device, player, 'bridge', 'blueskyfeeduri must be an at:// URI')
      return
    }
    const pollms = feedpollintervalms(parsed.pollintervalsec)
    apilog(
      device,
      player,
      `bluesky feed starting routekey=${parsed.routekey} pollMs=${pollms}`,
    )
    chatslotset(
      CHAT_KIND.BLUESKY,
      createblueskyfeedconnector({
        routekey: parsed.routekey,
        handle,
        feeduri: feeduri !== '' ? feeduri : undefined,
        pollintervalms: pollms,
        handlers: makechathandlers(device, player, CHAT_KIND.BLUESKY),
      }),
    )
  }
}

export function stopchat(device: DEVICELIKE, player: string, data: unknown) {
  const kind = normalizechatkind(isstring(data) ? data : '')
  if (!kind) {
    apierror(
      device,
      player,
      'bridge',
      'bridge chat stop requires kind: twitch, rss, mastodon, bluesky',
    )
    return
  }
  const conn = chatslotget(kind)
  if (!ispresent(conn)) {
    apierror(device, player, 'bridge', `chat is already stopped for ${kind}`)
    return
  }
  conn.disconnect()
  chatslotdelete(kind)
  if (kind === CHAT_KIND.TWITCH) {
    settwitchchatlive(undefined)
  }
  apilog(device, player, `${kind} chat stopped`)
}

export function saychat(device: DEVICELIKE, player: string, data: unknown) {
  twitchchatsay(device, player, isstring(data) ? data : '')
}
