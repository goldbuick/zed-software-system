import type { DEVICE } from 'zss/device'
import { apierror, apitoast, registercopy } from 'zss/device/api'
import { doasync } from 'zss/device/doasync'
import { SOFTWARE } from 'zss/device/session'
import type { MESSAGE } from 'zss/device/types'
import { mediaqueueensurevideosink } from 'zss/feature/mediaqueue/attachvideo'
import {
  mediaqueueislistening,
  mediaqueuereadhelperforboard,
} from 'zss/feature/mediaqueue/listenstate'
import { mediapipereadboundpeerid, mediapipeisbound } from 'zss/feature/mediapipe/session'
import {
  mediareadcanmanagefrompayload,
  mediareaddisplaynamefrompayload,
  mediareadhelperpeeridfrompayload,
} from 'zss/feature/mediaqueue/mediaguards'
import { showmediamenu } from 'zss/feature/mediaqueue/mediamenu'
import {
  mediaqueueclipitemsfromstate,
  mediaqueuecliplines,
} from 'zss/feature/mediaqueue/playlistcopy'
import { mediaqueuereadstate } from 'zss/feature/mediaqueue/queue'
import { showqueuemenu } from 'zss/feature/mediaqueue/queuemenu'
import {
  mediaqueuehelperdatalinkup,
  mediaqueuelisten,
  mediaqueuesendtohelper,
  mediaqueuestop,
} from 'zss/feature/mediaqueue/receive'
import { netterminalensurehostready } from 'zss/feature/netterminal'
import { write } from 'zss/feature/writeui'
import { isarray, isstring } from 'zss/mapping/types'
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

function readurlfrompayload(message: MESSAGE): string {
  const payload = message.data as { url?: unknown } | undefined
  if (isstring(payload?.url)) {
    return payload.url.trim()
  }
  return readstringarg(message)?.trim() ?? ''
}

function readlimitfrompayload(message: MESSAGE): number | undefined {
  const payload = message.data as { limit?: unknown } | undefined
  if (payload?.limit !== undefined) {
    const limit = Number(payload.limit)
    if (Number.isFinite(limit)) {
      return limit
    }
  }
  const raw = readstringarg(message)
  const limit = Number(raw)
  return Number.isFinite(limit) ? limit : undefined
}

function readindexfrompayload(message: MESSAGE): number | undefined {
  const payload = message.data as { index?: unknown } | undefined
  if (payload?.index !== undefined) {
    const index = Number(payload.index)
    if (Number.isFinite(index)) {
      return Math.floor(index)
    }
  }
  const raw = readstringarg(message)
  const index = Number(raw)
  return Number.isFinite(index) ? Math.floor(index) : undefined
}

function readpeeridfrompayload(message: MESSAGE): string {
  const payload = message.data as { peerid?: unknown } | undefined
  if (isstring(payload?.peerid)) {
    return payload.peerid.trim()
  }
  return readstringarg(message)?.trim() ?? ''
}

function readboardidfrompayload(message: MESSAGE): string {
  const payload = message.data as { boardid?: unknown } | undefined
  if (isstring(payload?.boardid)) {
    return payload.boardid.trim()
  }
  return ''
}

function requiremanage(player: string, message: MESSAGE): boolean {
  if (mediareadcanmanagefrompayload(message.data)) {
    return true
  }
  apierror(SOFTWARE, player, 'queue', 'queue admin only')
  return false
}

function resolveboardhelper(
  player: string,
  message: MESSAGE,
  noun: string,
): string {
  const boardid = readboardidfrompayload(message)
  const helper = mediaqueuereadhelperforboard(boardid)
  if (!boardid || !helper) {
    apierror(SOFTWARE, player, noun, 'use #queue first to bind the board TV')
    return ''
  }
  if (!mediaqueuehelperdatalinkup(helper)) {
    apierror(
      SOFTWARE,
      player,
      noun,
      'use #media <peerid> first to bind mediapipe',
    )
    return ''
  }
  return helper
}

function requirepayloadhelper(player: string, message: MESSAGE): string {
  const helperpeerid = mediareadhelperpeeridfrompayload(message.data)
  if (!helperpeerid) {
    apierror(SOFTWARE, player, 'watch', 'use #queue first to bind the board TV')
    return ''
  }
  if (!mediaqueueislistening() || !mediaqueuehelperdatalinkup(helperpeerid)) {
    apierror(
      SOFTWARE,
      player,
      'watch',
      'use #media <peerid> first to bind mediapipe',
    )
    return ''
  }
  return helperpeerid
}

function mediabind(
  player: string,
  peerid: string,
  boardid: string,
  boardname: string,
): void {
  const trimmed = peerid.trim()
  if (!trimmed) {
    apierror(
      SOFTWARE,
      player,
      'queue',
      'use #media <peerid> first to bind mediapipe',
    )
    return
  }
  // Already attached: open admin menu only. Do not reconnect / tear down the TV sink.
  const existing = mediaqueuereadhelperforboard(boardid)
  if (existing === trimmed && mediaqueuehelperdatalinkup(trimmed)) {
    showqueuemenu(player, trimmed)
    return
  }
  doasync(SOFTWARE, player, async () => {
    mediaqueueensurevideosink()
    const ready = await netterminalensurehostready()
    if (!ready) {
      apierror(SOFTWARE, player, 'queue', 'could not start netterminal peer')
      return
    }
    mediaqueuelisten(player, trimmed, boardid, boardname)
    showqueuemenu(player, trimmed)
  })
}

/** CLI actions for #media (host MAIN thread via bridge:mediapanel). */
export function handlemediapanel(
  vm: DEVICE,
  message: MESSAGE,
  path: string,
): void {
  const player = message.player
  void vm
  switch (NAME(path)) {
    case 'menu': {
      const helper = requirepayloadhelper(player, message)
      if (!helper) {
        return
      }
      showmediamenu(player, helper)
      break
    }
    case 'add': {
      const url = readurlfrompayload(message)
      if (!url) {
        apierror(SOFTWARE, player, 'watch', 'usage: #watch <url>')
        return
      }
      const helper = requirepayloadhelper(player, message)
      if (!helper) {
        return
      }
      const displayname = mediareaddisplaynamefrompayload(message.data)
      if (!displayname) {
        apierror(SOFTWARE, player, 'watch', 'submitter name missing')
        return
      }
      const sent = mediaqueuesendtohelper(
        {
          type: 'mediaqueue:add',
          url,
          player,
          name: displayname,
        },
        helper,
      )
      if (sent) {
        apitoast(SOFTWARE, player, `watch requested: ${url}`)
      }
      break
    }
    case 'playlist': {
      const helper = requirepayloadhelper(player, message)
      if (!helper) {
        return
      }
      const items = mediaqueueclipitemsfromstate(mediaqueuereadstate(helper))
      if (items.length === 0) {
        apierror(SOFTWARE, player, 'media', 'playlist empty')
        return
      }
      registercopy(SOFTWARE, player, mediaqueuecliplines(items))
      break
    }
    default:
      break
  }
}

/** CLI actions for #queue (host MAIN thread via bridge:queuepanel). */
export function handlequeuepanel(
  vm: DEVICE,
  message: MESSAGE,
  path: string,
): void {
  const player = message.player
  void vm
  switch (NAME(path)) {
    case 'menu': {
      if (!requiremanage(player, message)) {
        return
      }
      const helper = resolveboardhelper(player, message, 'queue')
      if (!helper) {
        return
      }
      showqueuemenu(player, helper)
      break
    }
    case 'attach':
    case 'bind': {
      if (!requiremanage(player, message)) {
        return
      }
      if (!mediapipeisbound()) {
        apierror(
          SOFTWARE,
          player,
          'queue',
          'use #media <peerid> first to bind mediapipe',
        )
        return
      }
      const payload = message.data as
        | { peerid?: unknown; boardid?: unknown; boardname?: unknown }
        | undefined
      const peerid =
        mediapipereadboundpeerid() ||
        (isstring(payload?.peerid) ? payload.peerid.trim() : '') ||
        readpeeridfrompayload(message)
      const boardid = isstring(payload?.boardid) ? payload.boardid.trim() : ''
      const boardname = isstring(payload?.boardname)
        ? payload.boardname.trim()
        : ''
      mediabind(player, peerid, boardid, boardname)
      break
    }
    case 'skip': {
      if (!requiremanage(player, message)) {
        return
      }
      const helper = resolveboardhelper(player, message, 'queue')
      if (!helper) {
        return
      }
      mediaqueuesendtohelper({ type: 'mediaqueue:skip' }, helper)
      break
    }
    case 'limit': {
      if (!requiremanage(player, message)) {
        return
      }
      const helper = resolveboardhelper(player, message, 'queue')
      if (!helper) {
        return
      }
      const limit = readlimitfrompayload(message)
      if (limit === undefined) {
        apierror(SOFTWARE, player, 'queue', 'usage: #queue limit <N>')
        return
      }
      mediaqueuesendtohelper({ type: 'mediaqueue:setlimit', limit }, helper)
      break
    }
    case 'clear': {
      if (!requiremanage(player, message)) {
        return
      }
      const helper = resolveboardhelper(player, message, 'queue')
      if (!helper) {
        return
      }
      mediaqueuesendtohelper({ type: 'mediaqueue:clear' }, helper)
      break
    }
    case 'approve':
    case 'reject': {
      if (!requiremanage(player, message)) {
        return
      }
      const helper = resolveboardhelper(player, message, 'queue')
      if (!helper) {
        return
      }
      const index = readindexfrompayload(message)
      if (index === undefined) {
        apierror(SOFTWARE, player, 'queue', `usage: #queue ${NAME(path)} <N>`)
        return
      }
      mediaqueuesendtohelper(
        {
          type:
            NAME(path) === 'approve'
              ? 'mediaqueue:approve'
              : 'mediaqueue:reject',
          index,
        },
        helper,
      )
      break
    }
    case 'stop': {
      if (!requiremanage(player, message)) {
        return
      }
      const boardid = readboardidfrompayload(message)
      if (!boardid) {
        apierror(SOFTWARE, player, 'queue', 'need an active board to stop')
        return
      }
      mediaqueuestop(player, boardid)
      write(SOFTWARE, player, 'queue unbound')
      break
    }
    default:
      break
  }
}
