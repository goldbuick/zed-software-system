import {
  BINARY_READER,
  JSON_READER,
  TEXT_READER,
  apichat,
  apierror,
  apitoast,
  bridgechatsay,
  gadgetclientbonk,
  gadgetclientfadein,
  gadgetclientfadeout,
  gadgetclientzap,
  registerinput,
} from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { twitchchatstatus } from 'zss/feature/chat/twitchchatstate'
import { zedlinkjointokens } from 'zss/feature/zedlinkparse'
import { mediaqueuereadstate } from 'zss/feature/mediapipe/queue'
import { createfirmware } from 'zss/firmware'
import { USERINPUT_ACTIONS } from 'zss/firmware/autocompleteconstants'
import { INPUT } from 'zss/gadget/data/types'
import { ispid } from 'zss/mapping/guid'
import { randominteger } from 'zss/mapping/number'
import { ispresent } from 'zss/mapping/types'
import { maptostring } from 'zss/mapping/value'
import { READ_LAYER, memoryreadelement } from 'zss/memory/boardaccess'
import { memoryreadboardbyaddress } from 'zss/memory/boards'
import { memorysettickerfromelement } from 'zss/memory/boardtickers'
import { memorysendtoelements } from 'zss/memory/gamesend'
import { memoryloadercontent, memoryloaderformat } from 'zss/memory/loader'
import {
  memorypicknextactiveplayerboard,
  memoryreadplayerboard,
} from 'zss/memory/playermanagement'
import { memoryreadoperator } from 'zss/memory/session'
import { BOARD_HEIGHT, BOARD_WIDTH } from 'zss/memory/types'
import { READ_CONTEXT, readargs } from 'zss/words/reader'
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
import { ARG_TYPE, NAME } from 'zss/words/types'
// After words/types: media.ts re-enters this module while ARG_TYPE is still initializing.
// eslint-disable-next-line import/order
import { registermediacommands } from 'zss/firmware/cli/commands/media'

import { loaderbinary } from './loader/binary'
import { loaderjson } from './loader/json'
import { loadermedia } from './loader/media'
import {
  medialistflaglines,
  mediaqueueflaglines,
} from './loader/mediaqueueflags'
import { loadertext } from './loader/text'

const LOADER_BASE = createfirmware({
  get(chip, name) {
    if (name === 'chatconnected') {
      return [true, twitchchatstatus().connected]
    }
    if (name === 'chatchannel') {
      return [true, twitchchatstatus().channel]
    }
    if (name === 'chatusername') {
      return [true, twitchchatstatus().username]
    }
    if (name === 'mediaqueue' || name === 'medialist') {
      const board = memoryreadplayerboard(memoryreadoperator())
      const peer = board?.mediaqueuehelperpeerid ?? ''
      const state = mediaqueuereadstate(peer)
      if (name === 'mediaqueue') {
        return [true, mediaqueueflaglines(state)]
      }
      return [true, medialistflaglines(state)]
    }
    const type = memoryloaderformat(chip.id())
    if (name === 'format') {
      return [true, type]
    }
    switch (type) {
      case 'text': {
        const textreader: TEXT_READER = memoryloadercontent(chip.id())
        switch (name) {
          case 'filename':
            return [true, textreader.filename]
          case 'cursor':
            return [true, textreader.cursor]
          case 'lines':
            return [true, textreader.lines.length]
          case 'eof':
            return [true, textreader.cursor >= textreader.lines.length ? 1 : 0]
        }
        break
      }
      case 'json': {
        const jsonreader: JSON_READER = memoryloadercontent(chip.id())
        switch (name) {
          case 'filename':
            return [true, jsonreader.filename]
        }
        break
      }
      case 'binary': {
        const binaryreader: BINARY_READER = memoryloadercontent(chip.id())
        switch (name) {
          case 'filename':
            return [true, binaryreader.filename]
          case 'cursor':
            return [true, binaryreader.cursor]
          case 'bytes':
            return [true, binaryreader.bytes.length]
          case 'eof':
            return [
              true,
              binaryreader.cursor >= binaryreader.bytes.length ? 1 : 0,
            ]
        }
        break
      }
    }

    // return as unhandled
    return [false, undefined]
  },
})
  .command('endgame', ['health to 0'], () => {
    // no-op when called in loaders
    return 0
  })
  .command(
    'shortsend',
    ['message (short form, no target keyword needed)'],
    (chip, words) => {
      const send = parsesend(words)
      memorysendtoelements(chip, READ_CONTEXT.element, send)
      return 0
    },
  )
  .command('send', ['message to target elements'], (chip, words) => {
    const send = parsesend(words, true)
    memorysendtoelements(chip, READ_CONTEXT.element, send)
    return 0
  })
  .command('stat', ['text in a scroll window'], () => {
    // no-op
    return 0
  })
  .command('text', ['text on element or in sidebar'], (_, words) => {
    let text = words.map(maptostring).join(' ')

    if (hasbonk(text)) {
      gadgetclientbonk(SOFTWARE, READ_CONTEXT.elementfocus)
      text = stripbonk(text)
    }
    if (haszap(text)) {
      gadgetclientzap(SOFTWARE, READ_CONTEXT.elementfocus)
      text = stripzap(text)
    }
    if (hasfadeout(text)) {
      gadgetclientfadeout(SOFTWARE, READ_CONTEXT.elementfocus)
      text = stripfadeout(text)
    }
    if (hasfadein(text)) {
      gadgetclientfadein(SOFTWARE, READ_CONTEXT.elementfocus)
      text = stripfadein(text)
    }

    let diverted = false

    const toasttext = hastoast(text)
    if (ispresent(toasttext)) {
      apitoast(SOFTWARE, READ_CONTEXT.elementfocus, toasttext)
      text = toasttext
      diverted = true
    }

    const tickertext = hasticker(text)
    if (ispresent(tickertext) && ispresent(READ_CONTEXT.element)) {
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

    apichat(SOFTWARE, READ_CONTEXT.elementfocus, '$GREEN', text)
    return 0
  })
  .command('hyperlink', ['clickable link in scroll or log'], (chip, args) => {
    const [label, ...words] = args
    const labelstr = chip.template([maptostring(label)], true)
    const linkstr = zedlinkjointokens(
      words.map((word) => chip.template([maptostring(word)], true)),
    )
    apichat(
      SOFTWARE,
      READ_CONTEXT.elementfocus,
      `!${linkstr};${labelstr}`,
    )
    return 0
  })
  .command(
    'chat',
    ['say <text> to the connected twitch channel'],
    (_, words) => {
      const [head, ...rest] = words.map(maptostring)
      const operator = memoryreadoperator()
      if (NAME(head ?? '') !== 'say') {
        apierror(SOFTWARE, operator, 'chat', 'usage: chat say <text>')
        return 0
      }
      bridgechatsay(SOFTWARE, operator, rest.join(' '))
      return 0
    },
  )
  .command('readline', ['text data'], loadertext)
  .command('readjson', ['JSON data'], loaderjson)
  .command('readbin', ['binary data'], loaderbinary)
  .command(
    'watch',
    [ARG_TYPE.NAME, ARG_TYPE.NAME, 'submit URL as display name'],
    loadermedia,
  )
  .command(
    'withboard',
    [ARG_TYPE.NAME, 'to target board by id, name, or stat'],
    (_, words) => {
      const [stat] = readargs(words, 0, [ARG_TYPE.NAME])
      // this will update the READ_CONTEXT so element centric
      // commands will work
      const target = memoryreadboardbyaddress(stat)
      if (ispresent(target)) {
        READ_CONTEXT.board = target
        READ_CONTEXT.element = {
          x: randominteger(0, BOARD_WIDTH - 1),
          y: randominteger(0, BOARD_HEIGHT - 1),
        }
      }
      return 0
    },
    { lists: ['boards'] },
  )
  .command(
    'withplayerboard',
    ['cycle active player board (tracking shuffle)'],
    () => {
      const target = memorypicknextactiveplayerboard()
      if (ispresent(target)) {
        READ_CONTEXT.board = target
        READ_CONTEXT.element = {
          x: randominteger(0, BOARD_WIDTH - 1),
          y: randominteger(0, BOARD_HEIGHT - 1),
        }
      }
      return 0
    },
  )
  .command(
    'withobject',
    [ARG_TYPE.NAME, 'to target object id'],
    (_, words) => {
      // the idea here is we can give an object id
      // and it'll update the READ_CONTEXT to point to the given object
      // the intent here is afford !chat to drive behavior of a __specific__ object
      const [id] = readargs(words, 0, [ARG_TYPE.NAME])
      const maybeobject = memoryreadelement(
        READ_CONTEXT.board,
        id,
        READ_LAYER.OBJECT,
      )
      // #oneof chatuser chatdroid
      // #withobject chatuser
      // #go up ' <- this code
      if (ispresent(maybeobject)) {
        // write context
        READ_CONTEXT.element = maybeobject
        READ_CONTEXT.elementid = maybeobject.id ?? ''
        READ_CONTEXT.elementisplayer = ispid(READ_CONTEXT.elementid)
        READ_CONTEXT.elementfocus = READ_CONTEXT.elementisplayer
          ? READ_CONTEXT.elementid
          : (READ_CONTEXT.element?.player ?? memoryreadoperator())
      }
      return 0
    },
    { lists: ['objects'] },
  )
  .command(
    'userinput',
    [ARG_TYPE.NAME, 'user input actions (up/down/left/right/etc)'],
    (_, words) => {
      const [action] = readargs(words, 0, [ARG_TYPE.NAME])
      const player = memoryreadoperator()
      switch (NAME(action)) {
        case 'up':
          registerinput(SOFTWARE, player, INPUT.MOVE_UP, false)
          break
        case 'down':
          registerinput(SOFTWARE, player, INPUT.MOVE_DOWN, false)
          break
        case 'left':
          registerinput(SOFTWARE, player, INPUT.MOVE_RIGHT, false)
          break
        case 'right':
          registerinput(SOFTWARE, player, INPUT.MOVE_RIGHT, false)
          break
        case 'shootup':
          registerinput(SOFTWARE, player, INPUT.SHOOT_UP, false)
          break
        case 'shootdown':
          registerinput(SOFTWARE, player, INPUT.SHOOT_DOWN, false)
          break
        case 'shootleft':
          registerinput(SOFTWARE, player, INPUT.SHOOT_LEFT, false)
          break
        case 'shootright':
          registerinput(SOFTWARE, player, INPUT.SHOOT_RIGHT, false)
          break
        case 'a':
          registerinput(SOFTWARE, player, INPUT.BUTTON_A, false)
          break
        case 'b':
          registerinput(SOFTWARE, player, INPUT.BUTTON_B, false)
          break
        case 'x':
          registerinput(SOFTWARE, player, INPUT.BUTTON_X, false)
          break
        case 'y':
          registerinput(SOFTWARE, player, INPUT.BUTTON_Y, false)
          break
        case 'l1':
          registerinput(SOFTWARE, player, INPUT.BUTTON_L1, false)
          break
        case 'l2':
          registerinput(SOFTWARE, player, INPUT.BUTTON_L2, false)
          break
        case 'r1':
          registerinput(SOFTWARE, player, INPUT.BUTTON_R1, false)
          break
        case 'r2':
          registerinput(SOFTWARE, player, INPUT.BUTTON_R2, false)
          break
        case 'ok':
          registerinput(SOFTWARE, player, INPUT.OK_BUTTON, false)
          break
        case 'cancel':
          registerinput(SOFTWARE, player, INPUT.CANCEL_BUTTON, false)
          break
      }
      return 0
    },
    { byposition: [[...USERINPUT_ACTIONS]] },
  )

/** Same `#media` TV admin as the CLI. Loader focus is the operator, so ZSS must gate who may call it. */
export const LOADER_FIRMWARE = registermediacommands(LOADER_BASE)
