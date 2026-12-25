import { apierror, bridgemediapanel } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { mediapayloadwithboardhelper } from 'zss/feature/mediapipe/mediaguards'
import { mediasubmiturl } from 'zss/feature/mediapipe/mediasubmit'
import { mediaisqueueurl } from 'zss/feature/mediapipe/urlnormalize'
import { FIRMWARE } from 'zss/firmware'
import { READ_CONTEXT, readargs, readargsuntilend } from 'zss/words/reader'
import { ARG_TYPE, NAME } from 'zss/words/types'

/** `#watch` queue list; `#watch <url>` submits a URL. */
export function registerwatchcommands(fw: FIRMWARE): FIRMWARE {
  return fw.command(
    'watch',
    [ARG_TYPE.MAYBE_NAME, 'Board TV media queue list or URL submit'],
    (_, words) => {
      const [first, iii] = readargs(words, 0, [ARG_TYPE.MAYBE_NAME])
      const player = READ_CONTEXT.elementfocus
      if (!first) {
        const payload = mediapayloadwithboardhelper(player)
        if (!payload) {
          return 0
        }
        bridgemediapanel(SOFTWARE, player, 'menu', payload)
        return 0
      }
      if (NAME(String(first)) === 'playlist') {
        const payload = mediapayloadwithboardhelper(player)
        if (!payload) {
          return 0
        }
        bridgemediapanel(SOFTWARE, player, 'playlist', payload)
        return 0
      }
      if (!mediaisqueueurl(String(first))) {
        apierror(SOFTWARE, player, 'watch', 'usage: #watch <url>')
        return 0
      }
      const [urlwords] = readargsuntilend(
        words,
        iii - 1,
        ARG_TYPE.NUMBER_OR_STRING,
      )
      const url = Array.isArray(urlwords)
        ? urlwords.join(' ')
        : String(urlwords ?? '')
      mediasubmiturl(player, { url })
      return 0
    },
    { byposition: [['playlist']] },
  )
}
