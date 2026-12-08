import type { DEVICE } from 'zss/device'
import type { MESSAGE } from 'zss/device/types'
import { handlegadgetdesync } from 'zss/device/vm/gadgetsynctick'

import { handleadmin } from './admin'
import {
  handlelocal,
  handlelogin,
  handlelogout,
  handleplayertoken,
  handlesearch,
} from './auth'
import {
  handlebookmarkdeleteprompt,
  handlebookmarkscroll,
} from './bookmarkscroll'
import { handlebooks } from './books'
import { handlecli, handleclirepeatlast } from './cli'
import { handlecoderelease, handlecodewatch } from './codewatch'
import { handledoot } from './doot'
import { handleeditorbookmarkscroll } from './editorbookmarkscroll'
import { handleflush } from './flush'
import { handlefork } from './fork'
import { handlehalt } from './halt'
import { handlereadimageimport } from './imageimport'
import { handleinput } from './input'
import { handlefindany, handleinspect } from './inspect'
import { handlelastinputtouch } from './lastinputtouch'
import { handleloader } from './loader'
import { handlemediaqueueboard } from './mediaqueueboard'
import { handlemediaqueuenowplaying } from './mediaqueuenowplaying'
import {
  handlememoryfsapply,
  handlememoryfsattached,
  handlememoryfsdetached,
} from './memoryfs'
import { handleoperator } from './operator'
import { handlepage } from './page'
import { handleplayergotoboard } from './playergotoboard'
import { handleplayermovetoboard } from './playermovetoboard'
import { handlepublish } from './publish'
import { handlerestart } from './restart'
import {
  handleclearscroll,
  handlegadgetscroll,
  handlemakeitscroll,
  handlerefscroll,
} from './scroll'
import { handlesecond } from './second'
import { handlesessionlist } from './sessionlist'
import { handleticktock } from './ticktock'
import { handletopic } from './topic'
import { handlereadzipfilelist } from './zipfile'
import { handlezsswords } from './zsswords'
import { handleznsscroll } from './znsscroll'
import { handlezztrandom, handlezztsearch } from './zzt'

export type VM_HANDLER = (vm: DEVICE, message: MESSAGE) => void

export const vmhandlers: Record<string, VM_HANDLER> = {
  operator: handleoperator,
  topic: handletopic,
  sessionlist: handlesessionlist,
  admin: handleadmin,
  zsswords: handlezsswords,
  books: handlebooks,
  page: handlepage,
  search: handlesearch,
  logout: handlelogout,
  login: handlelogin,
  playertoken: handleplayertoken,
  local: handlelocal,
  doot: handledoot,
  input: handleinput,
  lastinputtouch: handlelastinputtouch,
  codewatch: handlecodewatch,
  coderelease: handlecoderelease,
  clearscroll: handleclearscroll,
  gadgetdesync: handlegadgetdesync,
  halt: handlehalt,
  ticktock: handleticktock,
  playermovetoboard: handleplayermovetoboard,
  playergotoboard: handleplayergotoboard,
  second: handlesecond,
  makeitscroll: handlemakeitscroll,
  refscroll: handlerefscroll,
  gadgetscroll: handlegadgetscroll,
  readzipfilelist: handlereadzipfilelist,
  readimageimport: handlereadimageimport,
  fork: handlefork,
  zztsearch: handlezztsearch,
  zztrandom: handlezztrandom,
  publish: handlepublish,
  flush: handleflush,
  bookmarkscroll: handlebookmarkscroll,
  bookmarkdeleteprompt: handlebookmarkdeleteprompt,
  editorbookmarkscroll: handleeditorbookmarkscroll,
  znsscroll: handleznsscroll,
  cli: handlecli,
  clirepeatlast: handleclirepeatlast,
  restart: handlerestart,
  inspect: handleinspect,
  findany: handlefindany,
  loader: handleloader,
  memoryfsattached: handlememoryfsattached,
  memoryfsdetached: handlememoryfsdetached,
  memoryfsapply: handlememoryfsapply,
  mediaqueueboard: handlemediaqueueboard,
  mediaqueuenowplaying: handlemediaqueuenowplaying,
}
