import { znsnormalizepathkey } from 'zss/feature/url'
import {
  ZNS_SCROLL_CHIP,
  ZNS_SCROLL_EMAIL_TARGET,
  type ZNS_SCROLL_LIST_ROW,
  ZNS_SCROLL_NAMESPACE_TARGET,
  type ZNS_SCROLL_PAYLOAD,
  ZNS_SCROLL_SCROLLNAME,
} from 'zss/feature/znsscroll'
import {
  zssheaderlines,
  zsssectionlines,
  zsstextline,
  zsstexttape,
  zsszedlinkline,
} from 'zss/feature/zsstextui'
import { scrollwritelines } from 'zss/gadget/data/scrollwritelines'
import { ispresent } from 'zss/mapping/types'
import { memoryreadmainbook } from 'zss/memory/session'

const listcache = new Map<string, ZNS_SCROLL_PAYLOAD>()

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

export function memorymainbookmatchesznkey(key: string): boolean {
  const mainbook = memoryreadmainbook()
  if (!ispresent(mainbook)) {
    return false
  }
  const slug = znsnormalizepathkey(mainbook.name)
  return slug === key
}

function publishedkind(row: ZNS_SCROLL_LIST_ROW): string {
  const kind = row.metadata?.kind ?? ''
  if (kind === 'peer' || kind === 'bytes') {
    return kind
  }
  if (row.key === 'peer') {
    return 'peer'
  }
  return ''
}

function publishedrows(list: ZNS_SCROLL_LIST_ROW[]): string[] {
  const rows: string[] = []
  const filtered = list
    .filter((row) => publishedkind(row) !== '')
    .sort((a, b) => {
      const kinda = publishedkind(a)
      const kindb = publishedkind(b)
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
    const kind = publishedkind(row)
    rows.push(zsstextline(`$cyan${kind} $white${row.key}`))
    const value = row.value ?? ''
    if (kind === 'bytes' && value) {
      rows.push(
        zsszedlinkline(`openit https://bytes.zed.cafe/${value}`, `$greenOpen`),
      )
      if (memorymainbookmatchesznkey(row.key)) {
        rows.push(
          zsszedlinkline(
            `znsrepublishbytes hyperlink ${row.key}`,
            '$192$196 Republish',
          ),
        )
      }
    } else if (kind === 'peer' && value) {
      rows.push(
        zsszedlinkline(`openit https://zed.cafe/join/#${value}`, `$greenOpen`),
      )
    }
    rows.push(
      zsszedlinkline(`znsdel hyperlink next ${row.key}`, '$RED$192$196 DELETE'),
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
  } else {
    lines.push(zsstextline('$GRAY(no main book)'))
  }
  return lines
}

export function memoryznsscrolldelprompt(player: string, key: string): void {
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
