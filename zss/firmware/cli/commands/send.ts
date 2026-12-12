import {
  apichat,
  apilog,
  apitoast,
  gadgetclientbonk,
  gadgetclientfadein,
  gadgetclientfadeout,
  gadgetclientzap,
  vmloader,
  vmmakeitscroll,
} from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { formatchatmessagebody } from 'zss/device/vm/chatmessageformat'
import { mediaischatqueueurl } from 'zss/feature/mediapipe/urlnormalize'
import { chattextcontainsslur } from 'zss/feature/slurfilter'
import { zedlinkjointokens } from 'zss/feature/zedlinkparse'
import { FIRMWARE } from 'zss/firmware'
import { ispresent, isstring } from 'zss/mapping/types'
import { maptostring } from 'zss/mapping/value'
import { memorysettickerfromelement } from 'zss/memory/boardtickers'
import {
  memoryreadelementdisplay,
  memoryreadflags,
} from 'zss/memory/bookoperations'
import { memorysendtoelements } from 'zss/memory/gamesend'
import { memorycanruncommand } from 'zss/memory/permissions'
import { memoryelementtologprefix } from 'zss/memory/rendering'
import { READ_CONTEXT, readargsuntilend } from 'zss/words/reader'
import { parsesend } from 'zss/words/send'
import {
  hasbonk,
  hasfadein,
  hasfadeout,
  hasticker,
  hastoast,
  haszap,
  stripbonk,
  stripfadein,
  stripfadeout,
  stripzap,
} from 'zss/words/textformat'
import { ARG_TYPE, COLOR, type WORD } from 'zss/words/types'

function readscrolltextfromwords(words: WORD[]) {
  const [textwords] = readargsuntilend(words, 0, ARG_TYPE.NUMBER_OR_NAME)
  return textwords.join(' ')
}

export function registersendcommands(fw: FIRMWARE): FIRMWARE {
  return fw
    .command(
      'shortsend',
      ['message (short form, no target keyword needed)'],
      (chip, words) => {
        const send = parsesend(words)
        if (send.targetname === 'self') {
          vmloader(
            SOFTWARE,
            READ_CONTEXT.elementfocus,
            undefined,
            'text',
            `cli:${send.label}`,
            send.args.join(' '),
          )
        } else {
          memorysendtoelements(chip, READ_CONTEXT.element, send)
        }
        return 0
      },
    )
    .command('send', ['message to target elements'], (chip, words) => {
      const send = parsesend(words, true)
      memorysendtoelements(chip, READ_CONTEXT.element, send)
      return 0
    })
    .command('stat', ['text in a scroll window'], (_, words) => {
      vmmakeitscroll(
        SOFTWARE,
        READ_CONTEXT.elementfocus,
        readscrolltextfromwords(words),
      )
      return 0
    })
    .command('text', ['text on element or in sidebar'], (chip, words) => {
      let ticker = readscrolltextfromwords(words)
      if (READ_CONTEXT.elementisplayer && chattextcontainsslur(ticker)) {
        return 0
      }

      if (hasbonk(ticker)) {
        gadgetclientbonk(SOFTWARE, READ_CONTEXT.elementfocus)
        ticker = stripbonk(ticker)
      }
      if (haszap(ticker)) {
        gadgetclientzap(SOFTWARE, READ_CONTEXT.elementfocus)
        ticker = stripzap(ticker)
      }
      if (hasfadeout(ticker)) {
        gadgetclientfadeout(SOFTWARE, READ_CONTEXT.elementfocus)
        ticker = stripfadeout(ticker)
      }
      if (hasfadein(ticker)) {
        gadgetclientfadein(SOFTWARE, READ_CONTEXT.elementfocus)
        ticker = stripfadein(ticker)
      }

      let diverted = false

      const toasttext = hastoast(ticker)
      if (ispresent(toasttext)) {
        apitoast(SOFTWARE, READ_CONTEXT.elementfocus, toasttext)
        ticker = toasttext
        diverted = true
      }

      const tickertext = hasticker(ticker)
      if (
        ispresent(tickertext) &&
        ispresent(READ_CONTEXT.element) &&
        READ_CONTEXT.elementisplayer
      ) {
        memorysettickerfromelement(
          READ_CONTEXT.board,
          READ_CONTEXT.element,
          tickertext,
          READ_CONTEXT.timestamp,
        )
        diverted = true
      }

      if (diverted) {
        return 0
      }

      if (
        READ_CONTEXT.elementisplayer &&
        mediaischatqueueurl(ticker) &&
        memorycanruncommand(READ_CONTEXT.elementfocus, 'watch')
      ) {
        chip.command('watch', ticker)
        return 0
      }

      if (ispresent(READ_CONTEXT.element) && READ_CONTEXT.elementisplayer) {
        memorysettickerfromelement(
          READ_CONTEXT.board,
          READ_CONTEXT.element,
          ticker,
          READ_CONTEXT.timestamp,
        )
        apichat(
          SOFTWARE,
          READ_CONTEXT.elementid,
          `${memoryelementtologprefix(READ_CONTEXT.element)}${ticker}`,
        )
        const { user, voice } = memoryreadflags(
          READ_CONTEXT.book,
          READ_CONTEXT.elementid,
        )
        vmloader(
          SOFTWARE,
          READ_CONTEXT.elementid,
          undefined,
          'text',
          `chat:message:player`,
          formatchatmessagebody(user, voice, ticker),
        )
      }
      return 0
    })
    .command('hyperlink', ['clickable link in scroll or log'], (chip, args) => {
      const [label, ...words] = args
      const labelstr = chip.template([maptostring(label)], true)
      const linkstr = zedlinkjointokens(
        words.map((word) => chip.template([maptostring(word)], true)),
      )
      if (
        READ_CONTEXT.elementisplayer &&
        chattextcontainsslur(`${labelstr} ${linkstr}`)
      ) {
        return 0
      }
      const { user } = memoryreadflags(
        READ_CONTEXT.book,
        READ_CONTEXT.elementid,
      )
      const withuser = isstring(user) ? user : 'player'
      const icon = memoryreadelementdisplay(READ_CONTEXT.element)
      const player = `$${COLOR[icon.color]}$ON${COLOR[icon.bg]}$${icon.char}$ONCLEAR $WHITE${withuser}$BLUE `
      apilog(
        SOFTWARE,
        READ_CONTEXT.elementid,
        `!${linkstr};${player}${labelstr}`,
      )
      return 0
    })
}
