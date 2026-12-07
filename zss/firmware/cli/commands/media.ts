import { apierror, bridgemediapipe } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { FIRMWARE } from 'zss/firmware'
import { READ_CONTEXT, readargs } from 'zss/words/reader'
import { ARG_TYPE, NAME } from 'zss/words/types'

const COOKIES_USAGE =
  'usage: #media cookies [off|chrome|safari|firefox]'

/** `#media` menu; `#media <mp_id>` binds; cookies/clear configure helper. */
export function registermediacommands(fw: FIRMWARE): FIRMWARE {
  return fw.command(
    'media',
    [
      ARG_TYPE.MAYBE_NAME,
      'Mediapipe menu, bind peer, or configure cookies/cache',
    ],
    (_, words) => {
      const [first, iii] = readargs(words, 0, [ARG_TYPE.MAYBE_NAME])
      const player = READ_CONTEXT.elementfocus
      if (!first) {
        bridgemediapipe(SOFTWARE, player, 'menu')
        return 0
      }
      const cmd = NAME(String(first))
      if (cmd === 'status') {
        bridgemediapipe(SOFTWARE, player, 'status')
        return 0
      }
      if (cmd === 'menu') {
        bridgemediapipe(SOFTWARE, player, 'menu')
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
      if (cmd === 'clear') {
        bridgemediapipe(SOFTWARE, player, 'clear')
        return 0
      }
      const peerid = String(first).trim()
      if (!peerid) {
        apierror(SOFTWARE, player, 'media', 'usage: #media <mp_peerid>')
        return 0
      }
      bridgemediapipe(SOFTWARE, player, 'bind', { peerid })
      return 0
    },
  )
}
