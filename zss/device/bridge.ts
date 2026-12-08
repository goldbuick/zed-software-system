import { objectFromEntries } from 'ts-extras'
import { createdevice } from 'zss/device'
import { createblueskyfeedconnector } from 'zss/device/bridge/blueskyfeedconnector'
import type { CHAT_CONNECTOR } from 'zss/device/bridge/chatconnector'
import {
  chatpresenceclear,
  chatpresenceformat,
  chatpresencemarkemit,
  chatpresenceshouldemit,
  chatpresencetouch,
} from 'zss/device/bridge/chatpresence'
import {
  ALL_CHAT_KINDS,
  CHAT_KIND,
  normalizechatkind,
  parsechatstartpayload,
} from 'zss/device/bridge/chattypes'
import { createmastodonfeedconnector } from 'zss/device/bridge/mastodonfeedconnector'
import { createrssfeedconnector } from 'zss/device/bridge/rssfeedconnector'
import {
  type TWITCH_CHAT_HANDLERS,
  createtwitchchatconnector,
} from 'zss/device/bridge/twitchchatconnector'
import { settwitchchatlive } from 'zss/device/bridge/twitchchatstate'
import { doasync } from 'zss/device/doasync'
import { formatchatmessagebody } from 'zss/device/vm/chatmessageformat'
import { setbroadcastactive } from 'zss/feature/broadcast/broadcastactive'
import {
  broadcastconfigapplyintab,
  broadcastconfigclearintab,
} from 'zss/feature/broadcast/broadcastconfig'
import {
  createwebbroadcastclient,
  parsebroadcaststartpayload,
} from 'zss/feature/broadcast/webbroadcastclient'
import type { WebBroadcastClient } from 'zss/feature/broadcast/webbroadcastclient'
import {
  type ARMED_CLIPBOARD,
  armclipboardtext,
  withclipboard,
} from 'zss/feature/keyboard'
import {
  mediaqueuereadaudiogain,
  mediaqueuesetmainvolume,
  mediaqueuesetmediavolume,
  storemediavolconfig,
} from 'zss/feature/mediapipe/boardtvaudio'
import { mediaqueuebootstrap } from 'zss/feature/mediapipe/bootstrap'
import {
  mediaqueuesetbroadcastclient,
  mediaqueuesyncbroadcastaudio,
} from 'zss/feature/mediapipe/broadcastaudio'
import {
  handlemediapanel,
  handlequeuepanel,
} from 'zss/feature/mediapipe/panel'
import { mediaqueuereadaudiostream } from 'zss/feature/mediapipe/playerconnect'
import {
  mediapipebind,
  mediapipebroadcastmenu,
  mediapipecleardownloads,
  mediapipegolive,
  mediapipemenu,
  mediapipesetcookies,
  mediapipesetdest,
  mediapipesetencode,
  mediapipesettingsget,
  mediapipestopstream,
  mediapipestreamingactive,
  mediapipevizrandom,
} from 'zss/feature/mediapipe/host'
import {
  netterminalensurehostready,
  netterminalhost,
  netterminaljoin,
  readsubscribetopic,
} from 'zss/feature/netterminal'
import {
  sessionlistsethosting,
  sessionlistsettoken,
} from 'zss/feature/sessionlist/service'
import { chattextcontainsslur } from 'zss/feature/slurfilter'
import { isjoin } from 'zss/feature/url'
import { write, writecopyit } from 'zss/feature/writeui'
import { zssheaderlines, zssoptionline } from 'zss/feature/zsstextui'
import { waitfor } from 'zss/mapping/tick'
import { MAYBE, isarray, ispresent, isstring } from 'zss/mapping/types'
import { recordChatMessage } from 'zss/perf/chatmessagestats'
import {
  clearIvsBroadcastClient,
  setIvsBroadcastClient,
} from 'zss/perf/ivsbroadcaststats'
import { NAME } from 'zss/words/types'

import {
  apierror,
  apilog,
  apitoast,
  bridgeshowjoincode,
  bridgetabopen,
  vmloader,
} from './api'
import { registerreadplayer } from './registerplayer'
import { SOFTWARE } from './session'
import { synthbroadcastdestination } from './synth'

const chatslots = new Map<CHAT_KIND, CHAT_CONNECTOR>()
let broadcastclient: MAYBE<WebBroadcastClient>
let broadcastivsconnection = 'idle'
let broadcastlive = false

function setbroadcastclient(client: MAYBE<WebBroadcastClient>) {
  broadcastclient = client
  setbroadcastactive(ispresent(broadcastclient))
  mediaqueuesetbroadcastclient(client)
}

async function runnetworkfetch(
  player: string,
  arg: any,
  label: string,
  url: string,
  method: string,
  words: any[],
) {
  let response: MAYBE<Response>
  switch (NAME(method)) {
    case 'get': {
      response = await fetch(url)
      break
    }
    case 'post:json': {
      const entries: [string, any][] = []
      for (let i = 0; i < words.length; i += 2) {
        entries.push([words[i], words[i + 1]])
      }
      response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(objectFromEntries(entries)),
      })
      break
    }
  }
  if (!response?.ok) {
    return
  }
  const eventname = `fetch:${label}`
  const [contenttype] = (response.headers.get('content-type') ?? '').split(';')
  switch (contenttype) {
    case 'text/plain': {
      const content = await response.text()
      // apilog(SOFTWARE, player, JSON.stringify(content))
      vmloader(SOFTWARE, player, arg, 'text', eventname, content)
      break
    }
    case 'application/json': {
      const content = await response.json()
      // apilog(SOFTWARE, player, JSON.stringify(content))
      vmloader(SOFTWARE, player, arg, 'json', eventname, content)
      break
    }
    case 'application/octet-stream': {
      const content = await response.arrayBuffer()
      vmloader(
        SOFTWARE,
        player,
        arg,
        'binary',
        eventname,
        new Uint8Array(content),
      )
      break
    }
  }
}

function isbridgeheadless() {
  return (
    typeof (window as any).__nodeStorageReadContent === 'function' ||
    typeof (window as any).__nodeStorageReadPlayer === 'function'
  )
}

let joinclipboard: ARMED_CLIPBOARD | undefined

function buildjoinurl() {
  const isheadless = isbridgeheadless()
  const base = isheadless ? 'https://zed.cafe' : location.origin
  return `${base}/join/#${readsubscribetopic()}`
}

function copyjoinurl(joinurl: string): Promise<boolean> {
  const armed = joinclipboard
  joinclipboard = undefined
  if (armed) {
    armed.settle(joinurl)
    return armed.written.then(
      () => true,
      (err) => {
        console.error(err)
        return false
      },
    )
  }
  const clipboard = withclipboard()
  if (!ispresent(clipboard)) {
    return Promise.resolve(false)
  }
  return clipboard.writeText(joinurl).then(
    () => true,
    (err) => {
      console.error(err)
      return false
    },
  )
}

function writejoinurlheadless(joinurl: string): Promise<boolean> {
  if (!isbridgeheadless()) {
    return Promise.resolve(false)
  }
  const writenode = (
    window as unknown as {
      __nodeWriteJoinUrl?: (u: string) => Promise<void>
    }
  ).__nodeWriteJoinUrl
  if (typeof writenode !== 'function') {
    return Promise.resolve(false)
  }
  return writenode(joinurl).then(
    () => true,
    (err) => {
      console.error(err)
      return false
    },
  )
}

function emitchatroster(player: string, routekey: string, force: boolean) {
  const nowms = Date.now()
  if (!force && !chatpresenceshouldemit(routekey, nowms)) {
    return
  }
  const body = chatpresenceformat(routekey, nowms)
  chatpresencemarkemit(routekey, nowms)
  vmloader(bridge, player, undefined, 'text', `chat:roster:${routekey}`, body)
}

function pushchatline(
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
    bridge,
    player,
    undefined,
    'text',
    `${prefix}:${routekey}`,
    formatchatmessagebody(user, '', text),
  )
  chatpresencetouch(routekey, user, Date.now())
  emitchatroster(player, routekey, false)
}

function makechathandlers(
  player: string,
  kind: CHAT_KIND,
): TWITCH_CHAT_HANDLERS {
  return {
    onconnect: (routekey) => {
      apilog(
        bridge,
        player,
        kind === CHAT_KIND.TWITCH
          ? 'twitch chat socket open'
          : 'chat connected',
      )
      vmloader(
        bridge,
        player,
        undefined,
        'text',
        `chat:connect:${routekey}`,
        '',
      )
    },
    ondisconnect: (routekey) => {
      apilog(
        bridge,
        player,
        kind === CHAT_KIND.TWITCH
          ? 'twitch chat socket closed'
          : 'chat disconnected',
      )
      chatpresenceclear(routekey)
      vmloader(
        bridge,
        player,
        undefined,
        'text',
        `chat:disconnect:${routekey}`,
        '',
      )
      emitchatroster(player, routekey, true)
    },
    onmessage: (routekey, mode, user, text) =>
      pushchatline(player, kind, routekey, mode, user, text),
    onnotice: (msg) => apilog(bridge, player, msg),
    onerror: (msg) => apierror(bridge, player, 'bridge', msg),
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

/** Post one message on the twitch slot. Fails loud when it cannot speak. */
export function twitchchatsay(player: string, text: string) {
  const trimmed = text.trim()
  const reason = twitchsayrejectreason(trimmed)
  if (reason) {
    apierror(bridge, player, 'bridge', reason)
    return
  }
  const conn = chatslots.get(CHAT_KIND.TWITCH)
  if (!ispresent(conn) || !conn.canspeak?.() || !conn.say) {
    apierror(
      bridge,
      player,
      'bridge',
      'twitch chat cannot speak without a token',
    )
    return
  }
  void conn.say(trimmed).catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err)
    apierror(bridge, player, 'bridge', `twitch chat say failed: ${message}`)
  })
}

const bridge = createdevice('bridge', [], (message) => {
  if (!bridge.session(message)) {
    return
  }

  // player filter -- mediapanel/queuepanel stay on the listening host
  // even when the CLI player is a join (queue state is not on the join tab)
  const player = registerreadplayer()
  switch (message.target) {
    case 'mediapanel':
    case 'queuepanel':
      break
    default:
      if (message.player !== player) {
        return
      }
      break
  }

  switch (message.target) {
    case 'fetch':
      if (isarray(message.data)) {
        // arg, label, url, method, words
        const [maybearg, label, url, method, words] = message.data as [
          any,
          string,
          string,
          string,
          any[],
        ]
        doasync(SOFTWARE, message.player, async () => {
          await runnetworkfetch(
            message.player,
            maybearg,
            label,
            url,
            method,
            words,
          )
        })
      }
      break
    case 'start':
      joinclipboard = armclipboardtext()
      doasync(bridge, message.player, async () => {
        await netterminalhost()
        mediaqueuebootstrap()
        if (!message.data) {
          sessionlistsethosting(readsubscribetopic())
        }
        // show join code
        bridgeshowjoincode(SOFTWARE, message.player, !!message.data)
      })
      break
    case 'tab':
      doasync(bridge, message.player, async () => {
        await netterminalhost()
        mediaqueuebootstrap()
        sessionlistsethosting(readsubscribetopic())
        // open a join tab
        bridgetabopen(SOFTWARE, message.player)
      })
      break
    case 'tabopen': {
      const joinurl = buildjoinurl()
      window.open(joinurl, '_blank', 'noopener,noreferrer')
      break
    }
    case 'sessionlisttoken':
      if (isstring(message.data) && !isjoin()) {
        sessionlistsettoken(message.data)
      }
      break
    case 'join':
      if (isstring(message.data)) {
        mediaqueuebootstrap()
        netterminaljoin(message.data)
      }
      break
    case 'showjoincode': {
      const joinurl = buildjoinurl()
      const player = message.player
      void Promise.all([
        copyjoinurl(joinurl),
        writejoinurlheadless(joinurl),
      ]).then(([copied, headlesscopied]) => {
        if (copied || headlesscopied) {
          apitoast(bridge, player, '$greenjoin url copied')
        }
      })
      if (message.data) {
        writecopyit(bridge, message.player, joinurl, `secret join url`, false)
      } else {
        writecopyit(bridge, message.player, joinurl, joinurl)
      }
      break
    }
    case 'chatstart': {
      const parsed = parsechatstartpayload(message.data)
      if (!parsed) {
        apierror(
          bridge,
          message.player,
          'bridge',
          'invalid bridge chat start (need twitch channel string or { kind, routekey, … })',
        )
        break
      }
      const prev = chatslots.get(parsed.kind)
      if (ispresent(prev)) {
        apilog(
          bridge,
          message.player,
          `replacing ${parsed.kind} chat connector`,
        )
        prev.disconnect()
        chatslots.delete(parsed.kind)
        if (parsed.kind === CHAT_KIND.TWITCH) {
          settwitchchatlive(undefined)
        }
      }
      if (parsed.kind === CHAT_KIND.TWITCH) {
        const channel = parsed.channel?.trim() ?? parsed.routekey
        apilog(
          bridge,
          message.player,
          `twitch chat starting routekey=${parsed.routekey} channel=${channel}`,
        )
        const conn = createtwitchchatconnector(
          parsed.routekey,
          channel,
          makechathandlers(message.player, CHAT_KIND.TWITCH),
          parsed.twitchtoken,
        )
        chatslots.set(CHAT_KIND.TWITCH, conn)
        settwitchchatlive(conn)
        break
      }
      if (parsed.kind === CHAT_KIND.RSS) {
        const feedurl = parsed.feedurl?.trim() ?? ''
        if (!feedurl) {
          apierror(
            bridge,
            message.player,
            'bridge',
            'rss needs feedurl (browser fetch; URL must allow CORS or be same-origin)',
          )
          break
        }
        let feedok = false
        try {
          new URL(feedurl)
          feedok = true
        } catch {
          feedok = false
        }
        if (!feedok) {
          apierror(bridge, message.player, 'bridge', 'rss feedurl is invalid')
          break
        }
        const pollms = feedpollintervalms(parsed.pollintervalsec)
        apilog(
          bridge,
          message.player,
          `rss feed starting routekey=${parsed.routekey} pollMs=${pollms}`,
        )
        chatslots.set(
          CHAT_KIND.RSS,
          createrssfeedconnector({
            routekey: parsed.routekey,
            feedurl,
            pollintervalms: pollms,
            handlers: makechathandlers(message.player, CHAT_KIND.RSS),
          }),
        )
        break
      }
      if (parsed.kind === CHAT_KIND.MASTODON) {
        const instance = parsed.mastodoninstance?.trim() ?? ''
        const account = parsed.mastodonaccount?.trim() ?? ''
        const hashtag = parsed.mastodonhashtag?.trim() ?? ''
        if (!instance || (!account && !hashtag)) {
          apierror(
            bridge,
            message.player,
            'bridge',
            'mastodon needs mastodoninstance and mastodonaccount or mastodonhashtag',
          )
          break
        }
        const pollms = feedpollintervalms(parsed.pollintervalsec)
        apilog(
          bridge,
          message.player,
          `mastodon feed starting routekey=${parsed.routekey} pollMs=${pollms}`,
        )
        chatslots.set(
          CHAT_KIND.MASTODON,
          createmastodonfeedconnector({
            routekey: parsed.routekey,
            instanceorigin: instance,
            hashtag,
            account,
            accesstoken: parsed.mastodontoken,
            pollintervalms: pollms,
            handlers: makechathandlers(message.player, CHAT_KIND.MASTODON),
          }),
        )
        break
      }
      if (parsed.kind === CHAT_KIND.BLUESKY) {
        const handle = parsed.blueskyhandle?.trim() ?? ''
        if (!handle) {
          apierror(
            bridge,
            message.player,
            'bridge',
            'bluesky needs blueskyhandle',
          )
          break
        }
        const feeduri = parsed.blueskyfeeduri?.trim() ?? ''
        if (feeduri && !feeduri.startsWith('at://')) {
          apierror(
            bridge,
            message.player,
            'bridge',
            'blueskyfeeduri must be an at:// URI',
          )
          break
        }
        const pollms = feedpollintervalms(parsed.pollintervalsec)
        apilog(
          bridge,
          message.player,
          `bluesky feed starting routekey=${parsed.routekey} pollMs=${pollms}`,
        )
        chatslots.set(
          CHAT_KIND.BLUESKY,
          createblueskyfeedconnector({
            routekey: parsed.routekey,
            handle,
            feeduri: feeduri !== '' ? feeduri : undefined,
            pollintervalms: pollms,
            handlers: makechathandlers(message.player, CHAT_KIND.BLUESKY),
          }),
        )
        break
      }
      break
    }
    case 'chatstop': {
      const kind = normalizechatkind(String(message.data ?? ''))
      if (!kind) {
        apierror(
          bridge,
          message.player,
          'bridge',
          'bridge chat stop requires kind: twitch, rss, mastodon, bluesky',
        )
        break
      }
      const conn = chatslots.get(kind)
      if (!ispresent(conn)) {
        apierror(
          bridge,
          message.player,
          'bridge',
          `chat is already stopped for ${kind}`,
        )
        break
      }
      conn.disconnect()
      chatslots.delete(kind)
      if (kind === CHAT_KIND.TWITCH) {
        settwitchchatlive(undefined)
      }
      apilog(bridge, message.player, `${kind} chat stopped`)
      break
    }
    case 'chatsay':
      twitchchatsay(message.player, isstring(message.data) ? message.data : '')
      break
    case 'status':
      for (let i = 0; i < ALL_CHAT_KINDS.length; ++i) {
        const k = ALL_CHAT_KINDS[i]
        const slot = chatslots.get(k)
        if (ispresent(slot)) {
          const s = slot.describestatus()
          apilog(
            bridge,
            message.player,
            `${s.kind}: connected=${s.connected} routekey=${s.routekey}` +
              (s.phase ? ` phase=${s.phase}` : '') +
              (s.detail ? ` detail=${s.detail}` : ''),
          )
        } else {
          apilog(bridge, message.player, `${k}: idle`)
        }
      }
      apilog(
        bridge,
        message.player,
        `broadcast: client=${ispresent(broadcastclient) ? 'present' : 'absent'} ivs=${broadcastivsconnection} live=${broadcastlive} mediapipe=${mediapipestreamingactive() ? 'live' : 'idle'}`,
      )
      break
    case 'streamstart':
      doasync(bridge, message.player, async () => {
        if (mediapipestreamingactive()) {
          apierror(
            bridge,
            message.player,
            'bridge',
            'mediapipe companion is live; use broadcast stop first',
          )
          return
        }
        const startpayload = parsebroadcaststartpayload(message.data)
        if (ispresent(broadcastclient)) {
          apierror(bridge, message.player, 'bridge', 'stream is already open')
        } else {
          broadcastivsconnection = 'starting'
          broadcastlive = false
          const client = createwebbroadcastclient()
          setbroadcastclient(client)
          setIvsBroadcastClient(client)

          client.on('activestatechange', function (activestate: unknown) {
            broadcastlive = Boolean(activestate)
          })

          client.on('connectionstatechange', function (state: unknown) {
            broadcastivsconnection = String(state)
            apilog(bridge, message.player, String(state))
          })

          client.on('error', function (error: unknown) {
            broadcastivsconnection = 'error'
            broadcastlive = false
            apierror(bridge, message.player, 'bridge', String(error))
            client.delete()
            setbroadcastclient(undefined)
            clearIvsBroadcastClient()
          })

          const video = document.querySelector('canvas')
          if (ispresent(video)) {
            client.addimagesource(video, 'video', { index: 1 })
          } else {
            apierror(
              bridge,
              message.player,
              'video',
              'unabled to find canvas element',
            )
            client.delete()
            setbroadcastclient(undefined)
            broadcastivsconnection = 'idle'
            broadcastlive = false
            clearIvsBroadcastClient()
            return
          }

          const audio = synthbroadcastdestination()
          if (ispresent(audio)) {
            await client.addaudioinputdevice(audio.stream, 'audio')
          } else {
            apierror(
              bridge,
              message.player,
              'video',
              'unable create media audio node destination',
            )
            client.delete()
            setbroadcastclient(undefined)
            broadcastivsconnection = 'idle'
            broadcastlive = false
            clearIvsBroadcastClient()
            return
          }

          mediaqueuesyncbroadcastaudio(
            mediaqueuereadaudiostream(),
            mediaqueuereadaudiogain(),
          )

          apilog(bridge, message.player, `created client`)
        }
        if (ispresent(startpayload) && ispresent(broadcastclient)) {
          for (const line of zssheaderlines('broadcasting in')) {
            write(bridge, message.player, line)
          }
          write(bridge, message.player, zssoptionline('3', '...'))
          await waitfor(1000)
          write(bridge, message.player, zssoptionline('2', '...'))
          await waitfor(1000)
          write(bridge, message.player, zssoptionline('1', '...'))
          await waitfor(1000)
          for (const line of zssheaderlines('GOING LIVE')) {
            write(bridge, message.player, line)
          }
          try {
            await broadcastclient.start(startpayload)
            if (startpayload.kind === 'whip') {
              broadcastconfigapplyintab({
                kind: 'whip',
                url: startpayload.endpoint,
                keyset: !!startpayload.bearer,
              })
            } else if (startpayload.kind === 'ivs-whip') {
              broadcastconfigapplyintab({
                kind: 'ivs-rt',
                url: startpayload.endpoint || '',
                keyset: !!startpayload.token,
              })
            } else if (startpayload.kind === 'ivs-low-latency') {
              broadcastconfigapplyintab({
                kind: 'ivs-ll',
                url: startpayload.ingestEndpoint || '',
                keyset: !!startpayload.streamKey,
              })
            }
          } catch (error) {
            broadcastivsconnection = 'error'
            broadcastlive = false
            broadcastconfigclearintab()
            apierror(
              bridge,
              message.player,
              'bridge',
              error instanceof Error ? error.message : String(error),
            )
            broadcastclient?.delete()
            setbroadcastclient(undefined)
            clearIvsBroadcastClient()
          }
        }
      })
      break
    case 'streamstop':
      if (mediapipestopstream(message.player)) {
        break
      }
      if (ispresent(broadcastclient)) {
        broadcastclient.stop()
        broadcastclient.delete()
        setbroadcastclient(undefined)
        broadcastivsconnection = 'idle'
        broadcastlive = false
        broadcastconfigclearintab()
        clearIvsBroadcastClient()
        apilog(bridge, message.player, `stream stopped`)
      } else {
        apierror(bridge, message.player, 'bridge', 'stream already stopped')
      }
      break
    case 'broadcastmenu':
      mediapipebroadcastmenu(message.player)
      break
    case 'mediapipe': {
      const payload = message.data as
        | { path?: unknown; data?: unknown }
        | undefined
      if (!payload || !isstring(payload.path)) {
        apierror(bridge, message.player, 'bridge', 'mediapipe: need path')
        break
      }
      const path = NAME(payload.path)
      doasync(bridge, message.player, async () => {
        switch (path) {
          case 'bind': {
            const peerid =
              payload.data &&
              typeof payload.data === 'object' &&
              isstring((payload.data as { peerid?: unknown }).peerid)
                ? String((payload.data as { peerid: string }).peerid)
                : isstring(payload.data)
                  ? String(payload.data)
                  : ''
            if (!peerid.trim()) {
              apierror(
                bridge,
                message.player,
                'media',
                'usage: #media <mp_peerid>',
              )
              return
            }
            await netterminalensurehostready()
            mediapipebind(message.player, peerid)
            break
          }
          case 'golive':
            mediapipegolive(message.player)
            break
          case 'menu': {
            const boardid =
              payload.data &&
              typeof payload.data === 'object' &&
              isstring((payload.data as { boardid?: unknown }).boardid)
                ? String((payload.data as { boardid: string }).boardid)
                : ''
            mediapipemenu(message.player, boardid)
            break
          }
          case 'cookies': {
            const browser =
              payload.data &&
              typeof payload.data === 'object' &&
              isstring((payload.data as { browser?: unknown }).browser)
                ? String((payload.data as { browser: string }).browser)
                : isstring(payload.data)
                  ? String(payload.data)
                  : ''
            if (!browser.trim()) {
              mediapipesettingsget(message.player)
            } else {
              mediapipesetcookies(message.player, browser)
            }
            break
          }
          case 'clear':
          case 'clearcache':
            mediapipecleardownloads(message.player)
            break
          case 'viz':
            mediapipevizrandom(message.player)
            break
          case 'encode':
            if (payload.data && typeof payload.data === 'object') {
              mediapipesetencode(
                message.player,
                payload.data as {
                  enhanced?: boolean
                  dualformat?: boolean
                  cropoffsetx?: number
                  fps?: number
                  bitratek?: number
                },
              )
            }
            break
          case 'destset':
            if (payload.data && typeof payload.data === 'object') {
              mediapipesetdest(
                message.player,
                payload.data as {
                  id: string
                  kind: 'twitch' | 'youtube' | 'tiktok' | 'custom'
                  label: string
                  rtmpurl: string
                  streamkey?: string
                  enabled: boolean
                },
              )
            }
            break
          default:
            apierror(
              bridge,
              message.player,
              'bridge',
              `unknown mediapipe path ${path}`,
            )
        }
      })
      break
    }
    case 'mediapanel': {
      const payload = message.data as
        | { path?: unknown; data?: unknown }
        | undefined
      if (!payload || !isstring(payload.path)) {
        apierror(bridge, message.player, 'bridge', 'media panel: need path')
        break
      }
      handlemediapanel(bridge, { ...message, data: payload.data }, payload.path)
      break
    }
    case 'queuepanel': {
      const payload = message.data as
        | { path?: unknown; data?: unknown }
        | undefined
      if (!payload || !isstring(payload.path)) {
        apierror(bridge, message.player, 'bridge', 'queue panel: need path')
        break
      }
      handlequeuepanel(bridge, { ...message, data: payload.data }, payload.path)
      break
    }
    case 'mediavol': {
      const volume = Number(message.data)
      if (!Number.isFinite(volume)) {
        apierror(bridge, message.player, 'bridge', 'mediavol: need a number')
        break
      }
      mediaqueuesetmediavolume(volume)
      storemediavolconfig(volume)
      break
    }
    case 'mainvol': {
      const volume = Number(message.data)
      if (!Number.isFinite(volume)) {
        apierror(bridge, message.player, 'bridge', 'mainvol: need a number')
        break
      }
      mediaqueuesetmainvolume(volume)
      break
    }
  }
})
