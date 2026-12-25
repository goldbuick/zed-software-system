import { registerznsscroll, vmpublish } from 'zss/device/api'
import { SOFTWARE } from 'zss/device/session'
import { rundeeplinks } from 'zss/feature/deeplinkrun'
import {
  storagereadznsemail,
  storagereadznsnamespace,
  storagereadznssession,
  storagereadznstoken,
} from 'zss/feature/storage'
import { terminalwritelines } from 'zss/feature/terminalwritelines'
import { znsnormalizepathkey } from 'zss/feature/url'
import { write } from 'zss/feature/writeui'
import {
  zsssectionlines,
  zsstextline,
  zsstexttape,
} from 'zss/feature/zsstextui'
import { ispresent } from 'zss/mapping/types'
import { memoryreadmainbook } from 'zss/memory/session'
import { READ_CONTEXT, readargs } from 'zss/words/reader'
import { ARG_TYPE, NAME, WORD } from 'zss/words/types'
type ZNS_SESSION = { email: string; token: string; namespace: string }

export async function znsreadsession(): Promise<ZNS_SESSION | undefined> {
  const session = await storagereadznssession()
  if (session) {
    return session
  }
  const email = await storagereadznsemail()
  const token = await storagereadznstoken()
  const namespace = await storagereadznsnamespace()
  if (email && token && namespace) {
    return { email, token, namespace }
  }
  return undefined
}

export function showznsloginguide(player: string) {
  terminalwritelines(
    SOFTWARE,
    player,
    zsstexttape(
      zsssectionlines('login'),
      zsstextline('type $green#zns$GRAY to open manager, or'),
      zsstextline('$green#zns <email> <namespace>'),
    ),
  )
}

export async function showznsmenu(player: string) {
  if (await rundeeplinks({ player, surface: 'menu' })) {
    return
  }
  registerznsscroll(SOFTWARE, player)
}

export function znsrunpublish(
  words: WORD[],
  start: number,
  session: ZNS_SESSION,
) {
  const player = READ_CONTEXT.elementfocus
  const [mode] = readargs(words, start, [ARG_TYPE.MAYBE_NAME])
  const modename = NAME(mode)
  if (modename !== 'bytes') {
    write(SOFTWARE, player, zsstextline(`$red invalid mode: ${modename}`))
    return
  }
  const mainbook = memoryreadmainbook()
  if (!ispresent(mainbook)) {
    write(SOFTWARE, player, zsstextline(`$red main book not found`))
    return
  }
  const znskey = znsnormalizepathkey(mainbook.name)
  if (!znskey) {
    write(SOFTWARE, player, zsstextline(`$red invalid zns key for bytes`))
    return
  }
  vmpublish(SOFTWARE, player, 'zns-bytes', session.email, session.token, znskey)
}

export async function znsrequiresession(player: string) {
  const session = await znsreadsession()
  if (!session) {
    write(
      SOFTWARE,
      player,
      zsstextline(
        `please login with $green#zns <email> <namespace>$blue first`,
      ),
    )
    return undefined
  }
  return session
}
