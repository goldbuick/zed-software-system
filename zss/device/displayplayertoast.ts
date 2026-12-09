import { apitoast } from 'zss/device/api'
import {
  registerreaddisplayplayer,
  registerreadplayer,
} from 'zss/device/registerplayer'
import { SOFTWARE } from 'zss/device/session'
import { type SIDEBAR_MODE, sidebarmodeother } from 'zss/feature/sidebarmode'

/** Short label for toast: main / local1 / … */
export function displayplayertoastlabel(player: string) {
  const login = registerreadplayer()
  if (player === login) {
    return 'main'
  }
  if (player.startsWith(login) && player.includes('local')) {
    return player.slice(login.length)
  }
  return player
}

/** Short-press Select: active player + hold hint for the other mode. */
export function toastselectcycledisplay(player: string) {
  const label = displayplayertoastlabel(player)
  const other = sidebarmodeother()
  apitoast(
    SOFTWARE,
    registerreadplayer(),
    `view ${label} - hold Select: sidebar ${other}`,
  )
}

/** Long-press Select: new sidebar mode + active display player. */
export function toastselecttoggledsidebarmode(mode: SIDEBAR_MODE) {
  const label = displayplayertoastlabel(registerreaddisplayplayer())
  apitoast(
    SOFTWARE,
    registerreadplayer(),
    `sidebar ${mode} - view ${label}`,
  )
}

export function toastselectscrollblocked() {
  apitoast(SOFTWARE, registerreadplayer(), 'scroll open')
}
