import { afterdisplayplayerchanged } from 'zss/device/gadgetclient'
import {
  registerreaddisplayplayer,
  registerreadplayer,
  registerwritedisplayplayer,
} from 'zss/device/registerplayer'

/** Switch painted display player and request a full gadget paint. */
export function setdisplayplayer(
  player: string,
  opts: { toast?: boolean } = {},
) {
  const next = player || registerreadplayer()
  const prev = registerreaddisplayplayer()
  if (next === prev) {
    return false
  }
  registerwritedisplayplayer(next)
  // Select path owns richer toasts; default silent here when toast:false.
  afterdisplayplayerchanged(next, opts.toast === true)
  return true
}
