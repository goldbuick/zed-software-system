import { apierror, bridgemediapipe, bridgequeuepanel } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import {
  mediapayloadwithmanage,
  mediarequiremanageonvm,
} from 'zss/feature/mediapipe/mediaguards'
import { FIRMWARE } from 'zss/firmware'
import { MEDIA_TV_ACTION_KEYWORDS } from 'zss/firmware/autocompleteconstants'
import { memoryreadplayerboard } from 'zss/memory/playermanagement'
import { READ_CONTEXT, readargs } from 'zss/words/reader'
import { ARG_TYPE, NAME } from 'zss/words/types'

const COOKIES_USAGE =
  'usage: #media cookies [off|chrome|safari|firefox]'

const MEDIA_USAGE =
  'usage: #media | #media <mp_peerid> | #media cookies|clearcache|viz|attach|stop|skip|clear|limit|approve|reject'

const TV_RESERVED = new Set([
  'skip',
  'limit',
  'clear',
  'stop',
  'approve',
  'reject',
  'attach',
])

function mediaboardpayload(player: string, data?: Record<string, unknown>) {
  const board = memoryreadplayerboard(player)
  return mediapayloadwithmanage(player, {
    ...data,
    boardid: board?.id ?? '',
    boardname: board?.name ?? '',
  })
}

function mediaboardidpayload(player: string) {
  const board = memoryreadplayerboard(player)
  return {
    boardid: board?.id ?? '',
    boardname: board?.name ?? '',
  }
}

/** `#media` menu/bind/cookies; TV attach + admin; clearcache for downloads. */
export function registermediacommands(fw: FIRMWARE): FIRMWARE {
  return fw.command(
    'media',
    [
      ARG_TYPE.MAYBE_NAME,
      'Mediapipe menu, bind peer, cookies/cache, or board TV',
    ],
    (_, words) => {
      const [first, iii] = readargs(words, 0, [ARG_TYPE.MAYBE_NAME])
      const player = READ_CONTEXT.elementfocus
      if (!first) {
        bridgemediapipe(SOFTWARE, player, 'menu', mediaboardidpayload(player))
        return 0
      }
      const cmd = NAME(String(first))
      if (cmd === 'menu') {
        bridgemediapipe(SOFTWARE, player, 'menu', mediaboardidpayload(player))
        return 0
      }
      if (cmd === 'cookies') {
        const [browserarg] = readargs(words, iii, [ARG_TYPE.MAYBE_NAME])
        if (!browserarg) {
          bridgemediapipe(SOFTWARE, player, 'cookies')
          return 0
        }
        const browser = String(browserarg).trim().toLowerCase()
        if (
          browser !== 'off' &&
          browser !== 'chrome' &&
          browser !== 'safari' &&
          browser !== 'firefox'
        ) {
          apierror(SOFTWARE, player, 'media', COOKIES_USAGE)
          return 0
        }
        bridgemediapipe(SOFTWARE, player, 'cookies', { browser })
        return 0
      }
      if (cmd === 'clearcache') {
        bridgemediapipe(SOFTWARE, player, 'clearcache')
        return 0
      }
      if (cmd === 'viz') {
        bridgemediapipe(SOFTWARE, player, 'viz')
        return 0
      }
      if (cmd === 'limit') {
        if (!mediarequiremanageonvm(player, 'media')) {
          return 0
        }
        const [limitarg] = readargs(words, iii, [ARG_TYPE.NUMBER])
        bridgequeuepanel(
          SOFTWARE,
          player,
          'limit',
          mediaboardpayload(player, { limit: String(limitarg) }),
        )
        return 0
      }
      if (cmd === 'skip' || cmd === 'clear' || cmd === 'stop') {
        if (!mediarequiremanageonvm(player, 'media')) {
          return 0
        }
        bridgequeuepanel(SOFTWARE, player, cmd, mediaboardpayload(player))
        return 0
      }
      if (cmd === 'approve' || cmd === 'reject') {
        if (!mediarequiremanageonvm(player, 'media')) {
          return 0
        }
        const [indexarg] = readargs(words, iii, [ARG_TYPE.NUMBER])
        bridgequeuepanel(
          SOFTWARE,
          player,
          cmd,
          mediaboardpayload(player, { index: String(indexarg) }),
        )
        return 0
      }
      if (cmd === 'attach') {
        if (!mediarequiremanageonvm(player, 'media')) {
          return 0
        }
        bridgequeuepanel(
          SOFTWARE,
          player,
          'attach',
          mediaboardpayload(player),
        )
        return 0
      }
      if (TV_RESERVED.has(cmd)) {
        bridgequeuepanel(SOFTWARE, player, cmd, mediaboardpayload(player))
        return 0
      }
      const peerid = String(first).trim()
      if (!peerid || TV_RESERVED.has(NAME(peerid))) {
        apierror(SOFTWARE, player, 'media', MEDIA_USAGE)
        return 0
      }
      bridgemediapipe(SOFTWARE, player, 'bind', { peerid })
      return 0
    },
    {
      byposition: [
        [
          'menu',
          'cookies',
          'clearcache',
          'viz',
          ...MEDIA_TV_ACTION_KEYWORDS,
        ],
      ],
    },
  )
}
