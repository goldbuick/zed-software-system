import { SOFTWARE } from 'zss/device/session'
import { readbroadcastactive } from 'zss/feature/broadcast/broadcastactive'
import { broadcastconfigtablerows } from 'zss/feature/broadcast/broadcastconfig'
import { mediaqueuereadhelperforboard } from 'zss/feature/mediapipe/listenstate'
import {
  mediaqueuereadperplayerlimit,
  mediaqueuereadstate,
} from 'zss/feature/mediapipe/queue'
import {
  mediapipeisbound,
  mediapipereadboundpeerid,
  mediapipereadcachebytes,
  mediapipereadcookiesbrowser,
  mediapipereadstreaming,
} from 'zss/feature/mediapipe/session'
import { terminalwritelines } from 'zss/feature/terminalwritelines'
import {
  zssheaderlines,
  zsstextline,
  zsstexttablelines,
  zsstexttape,
  zsszedlinkline,
} from 'zss/feature/zsstextui'

function formatcachebytes(bytes: number): string {
  if (!bytes || bytes < 1) {
    return '0 B'
  }
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`
}

function durationlabel(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) {
    return 'unknown'
  }
  const mins = Math.max(1, Math.round(sec / 60))
  return `${mins}m`
}

/** Terminal #media menu (companion + board TV attach/admin). */
export function showmediamenu(player: string, boardid = '') {
  const rows: string[] = [...zssheaderlines('MEDIA')]

  if (!mediapipeisbound()) {
    rows.push(zsstextline('not bound $greenuse #media <mp_peerid> from helper'))
    terminalwritelines(SOFTWARE, player, zsstexttape(...rows))
    return
  }

  const helper = boardid ? mediaqueuereadhelperforboard(boardid) : ''
  const peerid = mediapipereadboundpeerid()
  const cookies = mediapipereadcookiesbrowser() || 'off'
  const cache = formatcachebytes(mediapipereadcachebytes())
  const destrows = broadcastconfigtablerows({
    mediapipelive: mediapipereadstreaming(),
    intablive: readbroadcastactive(),
  })
  const dest = destrows.find((row) => row[0] === 'dest')?.[1] ?? 'unset'
  const live = destrows.find((row) => row[0] === 'live')?.[1] ?? 'off'
  const queuelength = helper ? mediaqueuereadstate(helper).titles.length : 0

  // current state of things
  const statusrows: string[][] = [
    ['peer', peerid],
    ['cookies', cookies],
    ['cache', cache],
    ['tv', helper ? 'on' : 'off'],
    ['queue', String(queuelength)],
    ['dest', dest],
    ['live', live],
  ]
  if (helper) {
    const limit = mediaqueuereadperplayerlimit(helper)
    statusrows.push([
      'limit',
      `${limit} per player. use #media limit <count> to change`,
    ])
  }
  rows.push(...zsstexttablelines(statusrows))

  // actions
  rows.push(zsszedlinkline('media cookies chrome', 'Use chrome cookies'))
  rows.push(zsszedlinkline('media cookies firefox', 'Use firefox cookies'))
  rows.push(zsszedlinkline('media cookies safari', 'Use safari cookies'))
  rows.push(zsszedlinkline('media cookies off', 'Turn off cookies'))
  rows.push(zsszedlinkline('media clearcache', 'Clear unused downloads'))
  if (!helper) {
    rows.push(zsszedlinkline('media attach', 'Turn tv $greenon'))
  } else {
    const state = mediaqueuereadstate(helper)
    const current = state.titles[state.index] ?? ''
    rows.push(zsszedlinkline('media skip', `Skip $green${current}`))
    rows.push(
      zsszedlinkline(
        'media clear',
        `Clear queue of $green${state.titles.length}`,
      ),
    )
    rows.push(zsszedlinkline('media stop', 'Turn tv $redoff'))
    if (state.pendingurls.length > 0) {
      for (let i = 0; i < state.pendingurls.length; ++i) {
        const who = state.pendingnames[i] || '?'
        const title = state.pendingtitles[i] || state.pendingurls[i]
        const short = title.length > 28 ? `${title.slice(0, 25)}...` : title
        const dur = durationlabel(state.pendingdurations[i])
        rows.push(`$grey${dur} ${who} ${short}`)
        rows.push(zsszedlinkline(`media approve ${i}`, `$greenApprove`))
        rows.push(zsszedlinkline(`media reject ${i}`, `$redReject`))
      }
    }
  }
  terminalwritelines(SOFTWARE, player, zsstexttape(...rows))
}
