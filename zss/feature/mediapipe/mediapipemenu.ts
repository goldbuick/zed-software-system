import { SOFTWARE } from 'zss/device/session'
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
  zsssectionlines,
  zsstextline,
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

/** Terminal #media companion menu (bind status + cookies/cache controls). */
export function showmediapipemenu(player: string) {
  const rows: string[] = [...zssheaderlines('MEDIA')]
  if (!mediapipeisbound()) {
    rows.push(zsstextline('not bound -- paste #media <mp_peerid> from helper'))
    rows.push('$32')
    rows.push(
      zsstextline('$GRAYhelper: yarn task run mediapipe:dev (always headless)'),
    )
    terminalwritelines(SOFTWARE, player, zsstexttape(...rows))
    return
  }

  const peerid = mediapipereadboundpeerid()
  const cookies = mediapipereadcookiesbrowser() || 'off'
  const cache = formatcachebytes(mediapipereadcachebytes())
  const live = mediapipereadstreaming() ? 'yes' : 'no'
  rows.push(zsstextline(`peer ${peerid}`))
  rows.push(zsstextline(`streaming ${live}`))
  rows.push(zsstextline(`cookies ${cookies}`))
  rows.push(zsstextline(`cache ${cache}`))
  rows.push(...zsssectionlines('Cookies'))
  rows.push(zsszedlinkline('media cookies firefox', 'Firefox'))
  rows.push(zsszedlinkline('media cookies chrome', 'Chrome'))
  rows.push(zsszedlinkline('media cookies safari', 'Safari'))
  rows.push(zsszedlinkline('media cookies off', 'Off'))
  rows.push(...zsssectionlines('Cache'))
  rows.push(zsszedlinkline('media clear', 'Clear downloads'))
  rows.push('$32')
  rows.push(zsszedlinkline('media status', 'Refresh status'))

  terminalwritelines(SOFTWARE, player, zsstexttape(...rows))
}
