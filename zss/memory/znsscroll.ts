import {
  ZNS_SCROLL_CHIP,
  ZNS_SCROLL_EMAIL_TARGET,
  ZNS_SCROLL_NAMESPACE_TARGET,
  ZNS_SCROLL_SCROLLNAME,
  type ZNS_SCROLL_LIST_ROW,
  type ZNS_SCROLL_PAYLOAD,
} from 'zss/feature/znsscroll'
import { znsnormalizepathkey } from 'zss/feature/url'
import {
  zssheaderlines,
  zsssectionlines,
  zsstextline,
  zsstexttape,
  zsszedlinkline,
} from 'zss/feature/zsstextui'
import { scrollwritelines } from 'zss/gadget/data/scrollwritelines'
import { ispresent } from 'zss/mapping/types'
import { memorylistcodepage } from 'zss/memory/bookoperations'
import {
  memoryreadcodepagename,
  memoryreadcodepagetypeasstring,
} from 'zss/memory/codepageoperations'
import { memorycodepagetoprefix } from 'zss/memory/rendering'
import {
  memoryreadbookbyaddress,
  memoryreadbooklist,
  memoryreadmainbook,
} from 'zss/memory/session'
import type { BOOK, CODE_PAGE } from 'zss/memory/types'

const listcache = new Map<string, ZNS_SCROLL_PAYLOAD>()
const publishbookcache = new Map<string, string>()

export function memorycacheznsscrollpayload(
  player: string,
  payload: ZNS_SCROLL_PAYLOAD,
): void {
  listcache.set(player, payload)
}

export function memoryreadznsscrollpayload(
  player: string,
): ZNS_SCROLL_PAYLOAD | undefined {
  return listcache.get(player)
}

export function memorycacheznspublishbook(
  player: string,
  bookid: string,
): void {
  publishbookcache.set(player, bookid)
}

export function memoryreadznspublishbook(
  player: string,
): string | undefined {
  return publishbookcache.get(player)
}

export function memoryclearznspublishbook(player: string): void {
  publishbookcache.delete(player)
}

export function memoryfindlocalcodepageforkey(
  key: string,
): CODE_PAGE | undefined {
  const books = memoryreadbooklist()
  for (let b = 0; b < books.length; ++b) {
    const pages = memorylistcodepage(books[b], { sort: true })
    for (let i = 0; i < pages.length; ++i) {
      const page = pages[i]
      const slug = znsnormalizepathkey(memoryreadcodepagename(page))
      if (slug === key) {
        return page
      }
    }
  }
  return undefined
}

export function memorymainbookmatchesznkey(key: string): boolean {
  const mainbook = memoryreadmainbook()
  if (!ispresent(mainbook)) {
    return false
  }
  const slug = znsnormalizepathkey(mainbook.name)
  return slug === key
}

function publishedrows(
  list: ZNS_SCROLL_LIST_ROW[],
): string[] {
  const rows: string[] = []
  const filtered = list
    .filter((row) => {
      const kind = row.metadata?.kind ?? ''
      return kind === 'text' || kind === 'bytes'
    })
    .sort((a, b) => {
      const kinda = a.metadata?.kind ?? ''
      const kindb = b.metadata?.kind ?? ''
      if (kinda === kindb) {
        return a.key.localeCompare(b.key)
      }
      return kinda.localeCompare(kindb)
    })
  if (filtered.length === 0) {
    rows.push(zsstextline('$GRAY(none)'))
    rows.push(zsstextline('$GRAYpublish from local below'))
    return rows
  }
  for (let i = 0; i < filtered.length; ++i) {
    const row = filtered[i]
    const kind = row.metadata?.kind ?? ''
    rows.push(zsstextline(`$cyan${kind} $white${row.key}`))
    if (kind === 'text') {
      rows.push(
        zsszedlinkline(`znsimport hyperlink ${row.key}`, '$greenImport'),
      )
      if (ispresent(memoryfindlocalcodepageforkey(row.key))) {
        rows.push(
          zsszedlinkline(
            `znsrepublishcode hyperlink ${row.key}`,
            '$192$196 Republish',
          ),
        )
      }
    } else if (kind === 'bytes') {
      const value = row.value ?? ''
      if (value) {
        rows.push(
          zsszedlinkline(
            `openit https://bytes.zed.cafe/${value}`,
            `$greenOpen`,
          ),
        )
      }
      if (memorymainbookmatchesznkey(row.key)) {
        rows.push(
          zsszedlinkline(
            `znsrepublishbytes hyperlink ${row.key}`,
            '$192$196 Republish',
          ),
        )
      }
    }
    rows.push(
      zsszedlinkline(
        `znsdel hyperlink next ${row.key}`,
        '$RED$192$196 DELETE',
      ),
    )
    rows.push('$32')
  }
  return rows
}

function publishfromlocalsection(): string[] {
  const lines: string[] = [...zsssectionlines('Publish from local')]
  const mainbook = memoryreadmainbook()
  if (ispresent(mainbook)) {
    lines.push(
      zsszedlinkline(
        'znspublishbytes hyperlink',
        `$greenPublish $white${mainbook.name} bytes`,
      ),
    )
  }
  const list = memoryreadbooklist()
  if (list.length === 0) {
    lines.push(zsstextline('$GRAY(no books)'))
    return lines
  }
  lines.push(zsstextline('$GRAYlist codepages to publish'))
  for (let i = 0; i < list.length; ++i) {
    const book = list[i]
    lines.push(
      zsszedlinkline(`znspublishbook hyperlink ${book.id}`, book.name),
    )
  }
  return lines
}

function publishbookpagessection(book: BOOK): string[] {
  const lines: string[] = [
    ...zssheaderlines(book.name),
    ...zsssectionlines('Pages'),
    zsszedlinkline('znsback hyperlink', '$29 back'),
    '$32',
  ]
  const sorted = memorylistcodepage(book, { sort: true })
  if (sorted.length === 0) {
    lines.push(zsstextline('$GRAY(none)'))
    return lines
  }
  for (let i = 0; i < sorted.length; ++i) {
    const page = sorted[i]
    const name = memoryreadcodepagename(page)
    const type = memoryreadcodepagetypeasstring(page)
    const prefix = memorycodepagetoprefix(page)
    lines.push(
      zsszedlinkline(
        `znspublishcode hyperlink ${page.id}`,
        `$greenPublish $blue[${type}] ${prefix}$white${name}`,
      ),
    )
  }
  return lines
}

export function memoryznsscrolldelprompt(
  player: string,
  key: string,
): void {
  scrollwritelines(
    player,
    'delete zns key?',
    zsstexttape(
      `$cyan${key}`,
      zsszedlinkline(`znsdelconfirm hyperlink ${key}`, '$RED YES DELETE'),
      zsszedlinkline('znsdelcancel hyperlink next', 'cancel'),
    ),
    ZNS_SCROLL_CHIP,
  )
}

export function memoryznsscroll(
  player: string,
  payload: ZNS_SCROLL_PAYLOAD,
): void {
  memorycacheznsscrollpayload(player, payload)
  const publishbookid = memoryreadznspublishbook(player)
  if (publishbookid && payload.session?.token) {
    const book = memoryreadbookbyaddress(publishbookid)
    if (ispresent(book)) {
      scrollwritelines(
        player,
        ZNS_SCROLL_SCROLLNAME,
        zsstexttape(...publishbookpagessection(book)),
        ZNS_SCROLL_CHIP,
      )
      return
    }
    memoryclearznspublishbook(player)
  }

  if (payload.session?.token) {
    const { email, namespace } = payload.session
    const list = payload.list ?? []
    scrollwritelines(
      player,
      ZNS_SCROLL_SCROLLNAME,
      zsstexttape(
        zssheaderlines('ZNS'),
        zsstextline(`session: $green${email} @ ${namespace}`),
        '$32',
        zsssectionlines('Published content'),
        ...publishedrows(list),
        '$32',
        ...publishfromlocalsection(),
        '$32',
        zsssectionlines('Session'),
        zsszedlinkline('znsrestart hyperlink', 'Logout'),
        zsszedlinkline('znsrefresh hyperlink', 'Refresh list'),
      ),
      ZNS_SCROLL_CHIP,
    )
    return
  }

  if (payload.pendingemail) {
    const ns = payload.pendingnamespace ?? ''
    scrollwritelines(
      player,
      ZNS_SCROLL_SCROLLNAME,
      zsstexttape(
        zssheaderlines('ZNS'),
        zsstextline(
          `session: $yellowpending login for $green${payload.pendingemail}${ns ? ` @ ${ns}` : ''}`,
        ),
        zsstextline('$GRAYcheck email for magic link / QR'),
        zsstextline('$GRAYor confirm with $green#zns <code>$GRAY in cli'),
        '$32',
        zsssectionlines('Actions'),
        zsszedlinkline('znsrestart hyperlink', 'Restart / Cancel'),
      ),
      ZNS_SCROLL_CHIP,
    )
    return
  }

  scrollwritelines(
    player,
    ZNS_SCROLL_SCROLLNAME,
    zsstexttape(
      zssheaderlines('ZNS'),
      zsssectionlines('login'),
      zsszedlinkline(`${ZNS_SCROLL_EMAIL_TARGET} text`, 'email'),
      zsszedlinkline(`${ZNS_SCROLL_NAMESPACE_TARGET} text`, 'namespace'),
      zsszedlinkline('znssendlogin hyperlink', '$greenSend code'),
      zsstextline('$GRAYthen open magic link / QR, or $green#zns <code>'),
    ),
    ZNS_SCROLL_CHIP,
  )
}
